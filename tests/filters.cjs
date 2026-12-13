// Run with node tests/filters.cjs. Only synthetic data.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const chat = {};
vm.runInNewContext(fs.readFileSync("static/chat.js","utf8"),chat);
assert.equal(chat.isoDate("1/31/26",true),"2026-01-31");
assert.equal(chat.isoDate("2026-01-31",false),"2026-01-31");
for(const body of ["telefon 0505 999 99 99","şifre burada yazıyor","@ayaz","https://example.org"]) {
  assert.equal(chat.shareable(body),false);
}
const raw = [
  "01.03.26, 12:00 - Ada: dün akşam oradaydım",
  "02.03.26, 12:00 - Ada: maça ne zaman gidiyoruz",
  "02.03.26, 12:01 - Ela: beni burada gösterme",
  "02.03.26, 12:02 - Ali: otobüsle gitsek daha iyi",
  "02.03.26, 12:03 - Ali: ben Ali geldim",
  "02.03.26, 12:04 - Ada: kahvaltı",
  "02.03.26, 12:05 - +90 500 000 00 00: beni de gösterme",
].join("\n");
const parsed=chat.parseChat(raw);
const filters={enabled:[true,false,true],from:"2026-03-02",quality:true};
const pool=chat.filterChat(parsed,filters,new Set());
assert.equal(pool.eligible,2);
const deck=chat.makeDeck(pool,2,true);
assert.equal(deck.length,2);
assert.ok(!JSON.stringify(deck).includes("gösterme"));
assert.ok(!JSON.stringify(deck).includes("Ela"));
assert.equal(chat.filterChat(parsed,filters,new Set(deck.map(q=>q.body))).eligible,0);
assert.equal(chat.filterChat(parsed,{...filters,quality:false},new Set()).eligible,3);
