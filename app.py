import math
import qrcode
from qrcode.image.svg import SvgPathImage
from collections import Counter
import os
import re
import unicodedata
from xml.sax.saxutils import escape
import json
import secrets
import threading
import time

from flask import Response, Flask, abort, jsonify, redirect, render_template, request, session

TOTAL = 5
GRACE_SECONDS = 60
AVATARS = ("🐸", "🐙", "🐥", "🦊", "🐼", "👾", "🐳", "🐱")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 96 * 1024 * 1024
app.secret_key = secrets.token_bytes(32)
rooms = {}
lock = threading.Lock()


def record_round(room):
    author = room["order"][room["index"]]["author"]
    for pid, stats in room["stats"].items():
        guess = room["answers"].get(pid, (None, 0))[0]
        if guess:
            stats["picks"][guess] += 1
        if guess == author:
            stats["hits"][author] += 1
            stats["streak"] += 1
            stats["best"] = min(stats["best"], room["times"].get(pid, room["seconds"]))
        else:
            stats["streak"] = 0
            if guess and room["names"][pid].casefold() == author.casefold():
                stats["own"] += 1


def awards(room):
    result = []

    def award(title, values, minimum=1, lowest=False):
        if not values:
            return
        target = (min if lowest else max)(values.values())
        if target < minimum:
            return
        winners = [label for label, val in values.items() if val == target]
        result.append(dict(title=title, winners=winners, value=target))

    players = {room["names"][pid]: stats for pid, stats in room["stats"].items()}
    hits = {name: sum(s["hits"].values()) for name, s in players.items()}
    award("Grubun hafızası", hits)
    if len(set(hits.values())) > 1:
        award("Gruba yabancı", hits, 0, True)
    award("Refleks canavarı", {n: round(s["best"], 2) for n,s in players.items() if hits[n]}, 0, True)
    award("Kendini tanımıyor", {n:s["own"] for n,s in players.items()})
    for field, title in (("picks","Saplantılı"), ("hits","Ruh ikizi")):
        award(title, {f"{n} → {a}":count for n,s in players.items()
                      for a,count in s[field].items() if n.casefold() != a.casefold()}, 2)
    appearances = Counter(q["author"] for q in room["order"])
    missed = {a: 100 - round(100 * sum(s["hits"][a] for s in players.values()) /
                               (count * len(players))) for a,count in appearances.items()}
    award("Bukalemun", missed)
    return result


def close_round(room):
    record_round(room)
    room["phase"] = "sealed" if room["index"] + 1 == room["rounds"] else "result"


def remove_player(code, player):
    room = rooms.get(code)
    if not room or player not in room["names"]:
        return
    for field in ("names", "scores", "answers", "presence", "drafts", "avatars", "nudges", "times", "stats"):
        room[field].pop(player, None)
    room["ready"].discard(player)
    if not room["names"]:
        del rooms[code]
        return
    if room["host"] == player:
        room["host"] = next(iter(room["names"]))
    if room["phase"] == "playing" and len(room["answers"]) == len(room["names"]):
        close_round(room)


def expire_players(now):
    for code, room in list(rooms.items()):
        for player, seen in list(room["presence"].items()):
            if now - seen >= GRACE_SECONDS:
                remove_player(code, player)


def sweep_rooms():
    while True:
        time.sleep(2)
        with lock:
            expire_players(time.monotonic())


threading.Thread(target=sweep_rooms, daemon=True).start()


def public_root():
    return os.environ.get("RENDER_EXTERNAL_URL", request.url_root).rstrip("/") + "/"


app.jinja_env.globals["public_root"] = public_root


@app.get("/robots.txt")
def robots():
    return Response(f"User-agent: *\nAllow: /\nSitemap: {public_root()}sitemap.xml\n", mimetype="text/plain")


@app.get("/sitemap.xml")
def sitemap():
    return Response(f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{escape(public_root())}</loc></url></urlset>', mimetype="application/xml")


@app.after_request
def search_visibility(response):
    if request.endpoint in {"play", "state", "leave", "invite"}:
        response.headers["X-Robots-Tag"] = "noindex"
    return response


@app.post("/leave")
def leave():
    with lock:
        remove_player(session.get("room"), session.get("player"))
        session.clear()
    return redirect("/", code=303)


@app.route("/", methods=["GET", "POST"])
def home():
    error = ""
    if request.method == "POST":
        name = request.form.get("name", "").strip()
        code = request.form.get("code", "").strip().upper()
        create = request.form.get("action") == "create"
        with lock:
            now = time.monotonic()
            expire_players(now)
            if not 1 <= len(name) <= 24:
                error = "1–24 karakterlik bir isim gir."
            elif not create and code not in rooms:
                error = "Bu kodla bir lobi bulunamadı."
            elif not create and rooms[code]["phase"] != "lobby":
                error = "Bu maç başlamış."
            elif not create and name.casefold() in {n.casefold() for n in rooms[code]["names"].values()}:
                error = "Bu isim lobide kullanılıyor."
            else:
                if session.get("room") != code or create:
                    remove_player(session.get("room"), session.get("player"))
                elif session.get("player") in rooms[code]["names"]:
                    return redirect("/play", code=303)
                player = secrets.token_urlsafe(16)
                if create:
                    while True:
                        code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(5))
                        if code not in rooms:
                            break
                    rooms[code] = dict(host=player, avatars={}, nudges={}, stats={}, times={}, names={}, presence={}, scores={}, drafts={}, answers={}, order=[],
                                       phase="lobby", index=-1, turn=secrets.token_hex(8), start=0,
                                       rounds=TOTAL, seconds=15, ready=set(), allow_context=False, revealed=False)
                room = rooms[code]
                avatar = request.form.get("avatar")
                room["avatars"][player] = avatar if avatar in AVATARS else secrets.choice(AVATARS)
                room["presence"][player] = now
                room["names"][player] = name
                room["scores"][player] = 0
                session["room"], session["player"] = code, player
                return redirect("/play", code=303)
    return render_template("home.html", error=error, avatars=AVATARS)


@app.get("/invite.svg")
def invite():
    with lock:
        code = session.get("room")
        room = rooms.get(code)
        if not room or session.get("player") not in room["names"] or room["phase"] != "lobby":
            abort(403)
    url = public_root() + "#join=" + code
    svg = qrcode.make(url, image_factory=SvgPathImage).to_string()
    return Response(svg, mimetype="image/svg+xml", headers={"Cache-Control":"no-store"})


@app.get("/play")
def play():
    if session.get("player") not in rooms.get(session.get("room"), {}).get("names", {}):
        return redirect("/")
    return render_template("play.html")


def begin_round(room, now):
    room.pop("shared_context", None)
    room.update(index=room["index"] + 1, start=now + 1, phase="playing", times={}, revealed=False,
                turn=secrets.token_hex(8), drafts={}, answers={})


def contact_label(name):
    normalized = unicodedata.normalize("NFKC", name)
    normalized = "".join(c for c in normalized if unicodedata.category(c) != "Cf")
    return re.search(r"@|(?:\d[\s().+\-–—/]*){6}", normalized)


def valid_deck(deck, count, allow_context):
    if not isinstance(deck, list) or len(deck) != count:
        return False
    seen = set()
    for question in deck:
        if not isinstance(question, dict):
            return False
        body, choices = question.get("body"), question.get("choices")
        if not isinstance(body, str) or not 0 < len(body) <= 420 or body in seen:
            return False
        if not isinstance(choices, list) or not 2 <= len(choices) <= 4:
            return False
        if not all(isinstance(name, str) and 0 < len(name.strip()) <= 48 and len(name) <= 48 and not contact_label(name) for name in choices):
            return False
        if len(set(choices)) != len(choices) or question.get("author") not in choices:
            return False
        if question.keys() - {"body", "author", "choices", "hasFollowUp"}:
            return False
        flag = question.get("hasFollowUp", False)
        if not isinstance(flag, bool) or (flag and not allow_context):
            return False
        seen.add(body)
    return True


def message_key(body):
    return " ".join(body.translate(str.maketrans({"I": "ı", "İ": "i"})).lower().split())


def valid_follow_up(lines, room):
    if not isinstance(lines, list) or not 1 <= len(lines) <= 3:
        return False
    future = {message_key(q["body"]) for q in room["order"][room["index"] + 1:]}
    for line in lines:
        if not isinstance(line, dict) or line.keys() != {"author", "body"}:
            return False
        author, body = line["author"], line["body"]
        if not isinstance(author, str) or not 1 <= len(author.strip()) <= 48 or len(author) > 48:
            return False
        if contact_label(author):
            return False
        if not isinstance(body, str) or not body.strip() or len(body) > 420 or message_key(body) in future:
            return False
    return True


@app.route("/state", methods=["GET", "POST"])
def state():
    code, player = session.get("room"), session.get("player")
    with lock:
        expire_players(time.monotonic())
        room = rooms.get(code)
        if not room or player not in room["names"]:
            abort(403)
        now = time.monotonic()
        room["presence"][player] = now
        duration = room["seconds"]
        elapsed = now - room["start"]
        if room["phase"] == "playing" and elapsed >= duration:
            author = room["order"][room["index"]]["author"]
            for pid, draft in room["drafts"].items():
                room["answers"].setdefault(pid, (draft, int(draft == author)))
            close_round(room)
        payload = request.get_json() if request.is_json else request.form
        if not isinstance(payload, dict):
            abort(400)
        if request.method == "POST" and payload.get("turn") == room["turn"]:
            action = payload.get("action")
            if room["phase"] == "lobby" and action in ("kick", "nudge") and player == room["host"]:
                target = next((pid for pid, name in room["names"].items()
                               if name == payload.get("target") and pid != player), None)
                if target and action == "kick":
                    remove_player(code, target)
                elif target and target not in room["ready"] and now - room["nudges"].get(target, -10) >= 8:
                    room["nudges"][target] = now
            elif room["phase"] == "lobby" and action == "settings" and player == room["host"]:
                rounds = request.form.get("rounds", type=int)
                seconds = request.form.get("seconds", type=int)
                if rounds is not None and rounds >= 1 and seconds in (10, 15, 30):
                    allow = request.form.get("context") == "yes"
                    if (rounds, seconds, allow) != (room["rounds"], duration, room["allow_context"]):
                        room.update(rounds=rounds, seconds=seconds, allow_context=allow, ready=set(), turn=secrets.token_hex(8))
            elif room["phase"] == "lobby" and action == "ready":
                if request.form.get("value") == "yes":
                    room["ready"].add(player)
                else:
                    room["ready"].discard(player)
            elif action in ("select", "lock") and room["phase"] == "playing" and 0 <= elapsed < duration:
                choice = request.form.get("choice")
                if player not in room["answers"] and choice in room["order"][room["index"]]["choices"]:
                    if action == "select":
                        room["drafts"][player] = choice
                    elif room["drafts"].get(player) == choice:
                        author = room["order"][room["index"]]["author"]
                        points = min(1000, math.ceil((duration - elapsed) * 1000 / (duration - 3))) if choice == author else 0
                        room["times"][player] = elapsed
                        room["answers"][player] = choice, points
                        if len(room["answers"]) == len(room["names"]):
                            close_round(room)
            elif player == room["host"] and action == "start" and room["phase"] == "lobby" and room["ready"] == set(room["names"]):
                if payload.get("hostDeclared") is not True:
                    abort(400)
                try:
                    deck = payload.get("deck") if request.is_json else json.loads(request.form.get("deck", ""))
                except ValueError:
                    deck = None
                if not valid_deck(deck, room["rounds"], room["allow_context"]):
                    abort(400)
                room["stats"] = {pid: dict(picks=Counter(), hits=Counter(), streak=0, best=duration, own=0)
                                 for pid in room["names"]}
                room.update(index=-1, order=deck,
                            scores=dict.fromkeys(room["names"], 0))
                begin_round(room, now)
            elif player == room["host"] and action == "reveal" and room["phase"] in ("result", "finished") and room["allow_context"]:
                question = room["order"][room["index"]]
                if not room["revealed"]:
                    lines = payload.get("context")
                    if not question.get("hasFollowUp") or not valid_follow_up(lines, room):
                        abort(400)
                    room["shared_context"] = lines
                    room["revealed"] = True
            elif player == room["host"] and action == "next" and room["phase"] == "result":
                for pid, (_, points) in room["answers"].items():
                    room["scores"][pid] += points
                begin_round(room, now)
            elif player == room["host"] and action == "publish" and room["phase"] == "sealed":
                for pid, (_, points) in room["answers"].items():
                    room["scores"][pid] += points
                room.update(phase="finished", turn=secrets.token_hex(8))
            elif player == room["host"] and action == "replay" and room["phase"] == "finished":
                room.pop("shared_context", None)
                room.update(phase="lobby", index=-1, order=[], ready=set(), answers={}, stats={}, drafts={}, times={}, nudges={},
                            turn=secrets.token_hex(8), scores=dict.fromkeys(room["names"], 0))
        phase = room["phase"]
        visible = phase in ("result", "finished")
        question = room["order"][room["index"]] if phase in ("playing", "result", "finished") else {}
        message, author = question.get("body", ""), question.get("author")
        rows = []
        for pid, name in room["names"].items():
            choice, points = room["answers"].get(pid, (None, 0))
            rows.append(dict(name=name, avatar=room["avatars"][pid],
                             streak=room["stats"][pid]["streak"] if visible else 0,
                             locked=phase == "playing" and pid in room["answers"], host=pid == room["host"], ready=pid in room["ready"], me=pid == player, score=room["scores"][pid] + (points if phase == "result" else 0),
                             guess=choice if visible else None,
                             points=points if visible else 0))
        data = dict(code=code, awards=awards(room) if phase == "finished" else [],
                    nudge=room["nudges"].get(player) if phase == "lobby" else None, phase=phase, host=player == room["host"], turn=room["turn"],
                    number=room["index"] + 1, total=room["rounds"], seconds=room["seconds"], players=rows,
                    remaining=max(0, room["start"] + room["seconds"] - now), message=message,
                    choices=question.get("choices", []), answer=author if visible else None,
                    allowContext=room["allow_context"],
                    canReveal=visible and bool(question.get("hasFollowUp")) and not room["revealed"],
                    context=room.get("shared_context", []) if visible and room["revealed"] else [],
                    selected=room["drafts"].get(player) if phase in ("playing", "result") else None,
                    submitted=player in room["answers"], count=len(room["answers"]))
        response = jsonify(data)
        response.headers["Cache-Control"] = "no-store"
        return response
