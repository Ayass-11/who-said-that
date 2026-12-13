import unittest
import time
from app import app, rooms, lock, expire_players, GRACE_SECONDS, valid_deck


class Match(unittest.TestCase):
    def setUp(self):
        self.host = app.test_client()
        self.guest = app.test_client()
        self.host.post("/", data=dict(name="Ada", action="create", avatar="🐥"))
        self.code = self.state(self.host)["code"]
        self.guest.post("/", data=dict(name="Can", action="join", code=self.code))

    def tearDown(self):
        with lock:
            rooms.pop(self.code, None)

    def state(self, player):
        return player.get("/state").get_json()

    def send(self, player, action, **data):
        return player.post("/state", data=dict(action=action, turn=self.state(player)["turn"], **data)).get_json()

    def test_moderation(self):
        self.send(self.guest, "kick", target="Ada")
        self.assertEqual(len(self.state(self.host)["players"]), 2)
        self.send(self.host, "nudge", target="Can")
        first = self.state(self.guest)["nudge"]
        self.assertIsNotNone(first)
        self.send(self.host, "nudge", target="Can")
        self.assertEqual(self.state(self.guest)["nudge"], first)
        self.send(self.host, "kick", target="Can")
        self.assertEqual(self.guest.get("/state").status_code, 403)
        self.assertEqual(self.guest.get("/invite.svg").status_code, 403)

    def test_disconnect_and_transfer(self):
        with lock:
            room = rooms[self.code]
            room["presence"][room["host"]] -= GRACE_SECONDS - 5
            expire_players(time.monotonic())
        self.assertTrue(self.state(self.host)["host"])
        with lock:
            room["presence"][room["host"]] -= GRACE_SECONDS + 1
            expire_players(time.monotonic())
        self.assertTrue(self.state(self.guest)["host"])

    def test_alias(self):
        for name in ("", "123456789", "a@b", "1\u200b23456", " " * 24):
            self.assertFalse(valid_deck([dict(body="ok", author="Ada", choices=["Ada",name])], 1, False))

    def test_private_follow_up_final_and_replay(self):
        self.send(self.host,"settings",rounds=2,seconds=10,context="yes")
        for player in (self.guest,self.host):
            self.send(player,"ready",value="yes")
        deck = [dict(author="Ada", body=msg, choices=["Ada","Can"], hasFollowUp=True)
                for msg in ("first question", "second question")]
        start = dict(action="start",turn=self.state(self.host)["turn"],deck=deck)
        self.assertEqual(self.host.post("/state", json=start).status_code,400)
        self.host.post("/state",json=dict(start,hostDeclared=True))
        for i in range(2):
            with lock:
                rooms[self.code]["start"]=time.monotonic()-1
            self.assertIsNone(self.state(self.guest)["answer"])
            for player,choice in [(self.host,"Can"),(self.guest,"Ada")]:
                self.send(player,"select",choice=choice)
                self.send(player,"lock",choice=choice)
            state = self.state(self.guest)
            if i==0:
                self.assertEqual(state["context"],[])
                reveal = dict(action="reveal",turn=state["turn"],context=[dict(author="Ada",body="second question")])
                self.assertEqual(self.host.post("/state",json=reveal).status_code,400)
                reveal["context"][0]["body"]="safe follow up"
                self.guest.post("/state",json=reveal)
                self.assertEqual(self.state(self.guest)["context"],[])
                self.host.post("/state",json=reveal)
                self.assertEqual(self.state(self.guest)["context"],reveal["context"])
                self.send(self.host,"next")
        self.assertEqual(state["phase"],"sealed")
        self.assertIsNone(state["answer"])
        self.assertEqual(state["awards"],[])
        self.assertTrue(all(p["streak"]==0 and p["guess"] is None for p in state["players"]))
        end=self.send(self.host,"publish")
        self.assertEqual(end["players"][1]["score"],2000)
        awards={a["title"]:a["winners"] for a in end["awards"]}
        self.assertEqual(awards["Kendini tanımıyor"],["Ada"])
        self.assertEqual(awards["Ruh ikizi"],["Can → Ada"])
        self.assertEqual(self.send(self.host,"replay")["awards"],[])
        self.assertFalse(rooms[self.code]["order"])
