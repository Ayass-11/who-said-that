const el = id => document.getElementById(id);
let lastView = "", current, deadline, busy = false;
let chat = null;
let customOpen = false, roundDraft = "";
const reader = new Worker("/static/import-worker.js");
let pendingRead = null;
function askReader(message) {
  return new Promise((resolve,reject) => {
    pendingRead = {resolve,reject};
    reader.postMessage(message);
  });
}
reader.onmessage = ({data}) => {
  if (!pendingRead) return;
  if (data.error) pendingRead.reject(new Error(data.error));
  else pendingRead.resolve(data.value);
  pendingRead = null;
};
reader.onerror = () => {
  pendingRead?.reject(new Error("Dosya okuyucu başlatılamadı. Sayfayı yenileyip tekrar dene."));
  pendingRead = null;
};
let importing = false;
let starting = false;
const declaration = el("hostDeclaration");
declaration.checked = false;
const importHelp = "Medyasız TXT veya ZIP seç. Devam mesajları yalnızca oda sahibi tur sonunda paylaşırsa gönderilir.";
function showAuthorEditor() {
  const rows = el("aliasRows");
  rows.replaceChildren();
  el("aliasEditor").open = !!chat;
  el("aliasEditor").hidden = !chat;
  el("filters").hidden = !chat;
  if (!chat) return;
  chat.authors.forEach((name) => {
    const label = document.createElement("label");
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = true;
    toggle.setAttribute("aria-label",name);
    const row = document.createElement("div");
    label.textContent = name;
    const input = document.createElement("input");
    input.maxLength = 48;
    input.required = true;
    input.autocomplete = "off";
    label.append(input);
    toggle.onchange = () => { input.disabled = !toggle.checked; recount(); };
    input.placeholder = t("Takma ad");
    row.append(toggle,label);
    rows.append(row);
  });
}
const rejected = new Set();
const localFollowUps = new Map();
const followDialog = el("followDialog");
let previewTurn = null;
function offerFollowUp(state) {
  const lines = localFollowUps.get(state.message);
  if (!state.host || !state.canReveal || !lines?.length) return;
  const preview = button(t("Devamına göz at"), "preview");
  preview.className = "outline";
  preview.onclick = () => {
    previewTurn = state.turn;
    el("privateLines").replaceChildren();
    for (const line of lines) {
      const p = document.createElement("p");
      p.textContent = line.author + " · " + line.body;
      el("privateLines").append(p);
    }
    followDialog.showModal();
  };
}
followDialog.onclose = () => {
  previewTurn = null;
  el("privateLines").replaceChildren();
};
el("shareLines").onclick = () => {
  const lines = localFollowUps.get(current.message);
  if (current.turn !== previewTurn || !current.host || !current.canReveal || !lines?.length) return;
  followDialog.close();
  sync({action:"reveal",turn:current.turn,context:lines});
};
const reviewDialog = el("reviewDialog");
let review = null;
function stillReady(turn) {
  return current?.phase === "lobby" && current.turn === turn && current.host &&
    declaration.checked && current.players.every(p => p.ready);
}
function drawReview() {
  const rows = el("reviewRows");
  rows.replaceChildren();
  review.deck.forEach((question,index) => {
    const row = document.createElement("li");
    const body = document.createElement("p");
    body.textContent = question.body;
    const remove = document.createElement("button");
    remove.className = "outline";
    remove.textContent = t("Bunu çıkar");
    remove.onclick = () => replaceQuestion(index);
    row.append(body,remove);
    rows.append(row);
  });
}
async function previewQuestions(s) {
  if (starting || importing || pendingRead || !stillReady(s.turn)) return;
  const inputs = [...el("aliasRows").querySelectorAll("input:not([type=checkbox])")];
  const missing = inputs.find(input => !input.disabled && !input.value.trim());
  if (missing) {
    el("aliasEditor").open = true;
    missing.focus();
    el("report").textContent = t("Her yazar için bir takma ad gir.");
    return;
  }
  starting = true;
  updateImportControls();
  const options = {filters:filters(),context:s.allowContext,aliases:inputs.map(input => input.value)};
  try {
    const deck = await askReader({...options,count:s.total,skip:skipped()});
    if (!stillReady(s.turn) || deck.length !== s.total) return;
    review = {deck,options,turn:s.turn};
    drawReview();
    el("reviewStatus").textContent = "";
    el("confirmDeck").disabled = false;
    reviewDialog.showModal();
  } catch (error) {
    el("aliasEditor").open=true;
    el("report").textContent = t(error.message);
    toast(t(error.message));
  } finally {
    starting = false;
    updateImportControls();
  }
}
async function replaceQuestion(index) {
  if (!review || pendingRead) return;
  const active = review;
  const removedBody = active.deck[index].body;
  rejected.add(removedBody);
  el("confirmDeck").disabled = true;
  try {
    const skip = [...skipped(),...active.deck.map(q => q.body)];
    const [replacement] = await askReader({...active.options,count:1,skip});
    if (review !== active) { recount(); return; }
    if (!replacement) {
      reviewDialog.close();
      el("report").textContent = t("Başka uygun mesaj kalmadı. Daha az tur seç veya sohbeti değiştir.");
      return;
    }
    active.deck[index] = replacement;
    drawReview();
    el("reviewRows").children[index].querySelector("button").focus();
    el("confirmDeck").disabled = false;
  } catch (error) {
    if (review === active) {
      reviewDialog.close();
      toast(t("Başka uygun mesaj kalmadı. Daha az tur seç veya sohbeti değiştir."));
    } else recount();
  }
}
reviewDialog.onclose = () => {
  review = null;
  if (current.phase==="lobby" && rejected.size && !pendingRead) recount();
  el("reviewRows").replaceChildren();
  lastView = "";
  render(current);
};
el("confirmDeck").onclick = () => {
  if (!review || pendingRead || !stillReady(review.turn)) return;
  const {turn,deck} = review;
  const key = body => body.toLocaleLowerCase("tr").replace(/\s+/g," ").trim();
  const removed = new Set(Array.from(rejected,key));
  for (const question of deck) {
    if (removed.has(key(question.body))) return;
    if (question.context) question.context = question.context.filter(line => !removed.has(key(line.body)));
  }
  // The order seen in the review should not reveal the order of play.
  for (let i=deck.length-1; i>0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [deck[i],deck[j]] = [deck[j],deck[i]];
  }
  reviewDialog.close();
  localFollowUps.clear();
  const future = new Set(deck.map(q => key(q.body)));
  const publicDeck = deck.map(({body,author,choices,context = []}) => {
    future.delete(key(body));
    const lines = [];
    for (const line of context) {
      if (future.has(key(line.body))) break;
      lines.push(line);
    }
    if (lines.length) localFollowUps.set(body,lines);
    return {body,author,choices,hasFollowUp:lines.length > 0};
  });
  staged=publicDeck.map(q=>q.body);
  sync({action:"start",turn,hostDeclared:true,deck:publicDeck});
};
function updateImportControls() {
  declaration.disabled = importing || starting || checking;
  el("file").disabled = declaration.disabled || !declaration.checked || !!chat;
  el("replaceHint").hidden = !chat;
}
declaration.onchange = () => {
  if (!declaration.checked) {
    chat = null;
    rejected.clear();
    played.clear();
    staged=[];
    el("from").value=el("to").value="";
    showAuthorEditor();
    reader.postMessage({clear:true});
    el("report").textContent = t(importHelp);
  }
  updateImportControls();
  lastView = "";
  render(current);
};
el("file").onchange = async () => {
  const file = el("file").files[0];
  if (!file || !current?.host || !declaration.checked || chat || importing || starting) return;
  importing = true;
  updateImportControls();
  lastView = "";
  render(current);
  el("report").textContent = t("Sohbet bu cihazda okunuyor…");
  try {
    chat = await askReader({file});
    showAuthorEditor();
    await recount();
  } catch (error) {
    declaration.checked = false;
    el("report").textContent = t(error.message);
  } finally {
    importing = false;
    el("file").value = "";
    updateImportControls();
    lastView = "";
    render(current);
  }
};
function button(label, action, choice = "") {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = () => sync({action, choice, turn: current.turn});
  el("actions").append(b);
  return b;
}
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
function accent(node) {
  if (node && !reduceMotion.matches) node.animate([
    {transform:"translateY(4px) scale(.98)", opacity:.75},
    {transform:"translateY(-1px) scale(1.012)", opacity:1, offset:.6},
    {transform:"none", opacity:1}
  ], {duration:320,easing:"ease-out"});
}
let beatKey = "";
function clock() {
  if (!current || current.phase !== "playing") return;
  const seconds = Math.ceil((deadline - performance.now()) / 1000);
  const urgent = seconds > 0 && seconds <= 3 && !current.submitted;
  el("summary").classList.toggle("last-seconds", urgent);
  if (urgent && beatKey !== current.turn + seconds) {
    beatKey = current.turn + seconds;
    accent(el("summary"));
  }
  el("message").hidden = seconds > current.seconds;
  el("timer").value = Math.max(0, (deadline-performance.now())/1000);
  el("summary").textContent = seconds > current.seconds ? t("Tur başlıyor…") :
    (urgent ? t("Son ") : "") + Math.max(0, seconds) + t(" sn · ") + current.count + "/" + current.players.length + t(" tahmin");
  for (const b of el("actions").querySelectorAll("button")) {
    b.disabled = current.submitted || seconds > current.seconds || seconds <= 0;
  }
}
function render(s) {
  gameSound.update(s);
  const before = current;
  current = s;
  if (!s.host || (s.phase === "lobby" && before && before.phase !== "lobby")) localFollowUps.clear();
  if (followDialog.open && (!s.host || !s.canReveal || s.turn !== previewTurn)) followDialog.close();
  if (reviewDialog.open && review && !stillReady(review.turn)) reviewDialog.close();
  deadline = performance.now() + s.remaining * 1000;
  const key = JSON.stringify({...s, remaining: 0});
  if (lastView === key) { clock(); return; }
  lastView = key;
  if (s.phase !== "playing") el("summary").classList.remove("last-seconds");
  document.body.dataset.phase = s.phase;
  partyPhase(s,before);
  document.body.dataset.verdict = "";
  const editingRounds = document.activeElement.id === "roundDraft";
  el("code").textContent = s.code;
  el("playerCount").textContent = s.players.length;
  const inRound = ["playing","result"].includes(s.phase);
  el("roundCount").hidden = !inRound;
  el("roundCount").textContent = s.number + " / " + s.total;
  el("actions").replaceChildren();
  el("context").replaceChildren();
  for (const line of s.context) {
    const p = document.createElement("p"), author = document.createElement("b");
    author.textContent = line.author + " · ";
    p.append(author, line.body);
    el("context").append(p);
  }
  el("cameraButton").hidden = s.phase !== "lobby";
  if (s.phase !== "lobby" && el("crewCard").open) el("crewCard").close();
  el("infoButton").hidden = !s.host || s.phase !== "lobby";
  el("importBox").hidden = !s.host || s.phase !== "lobby";
  el("timer").max = s.seconds;
  el("timer").hidden = s.phase !== "playing";
  el("sideTitle").textContent = {lobby:t("Oyuncular"),playing:t("Puanlar"),result:t("Kim kimi seçti?"),sealed:t("Final öncesi puanlar"),finished:t("Sıralama")}[s.phase];
  el("message").hidden = !["playing","result"].includes(s.phase);
  if (before?.turn!==s.turn || before?.phase!==s.phase) {
    el("message").textContent = "“" + s.message + "”";
    el("message").scrollTop = 0;
  }
  el("title").textContent = {lobby:t("Oyun lobisi"),sealed:t("Son tahminler kilitlendi"),finished:t("Maç podyumu"),playing:t("Kim yazdı?"),result:t("Tur sonucu")}[s.phase];
  el("finale").hidden = s.phase !== "finished";
  if (s.phase === "playing") {
    for (const name of s.choices) {
      const option = button(name, "select", name);
      const selected = name === s.selected;
      option.className = selected ? "option chosen" : "option";
      option.setAttribute("aria-pressed", String(selected));
      if (selected) option.textContent = "✓ " + name;
    }
    if (s.selected && !s.submitted) button(t("{name} seçimini kilitle",{name:s.selected}), "lock", s.selected);
    if (s.submitted) {
      const note = document.createElement("p");
      note.className = "locked";
      note.textContent = t("🔒 Seçimin kilitlendi · ") + s.selected;
      el("actions").append(note);
      if (before?.turn === s.turn && !before.submitted) accent(note);
    }
    clock();
  } else if (s.phase === "result") {
    const me = s.players.find(p => p.me);
    const correct = s.answer === me.guess;
    document.body.dataset.verdict = correct ? "correct" : "miss";
    el("summary").textContent = correct ? t("✓ Bildin! +{n} puan",{n:me.points}) : "";
    for (const name of s.choices) {
      const line = document.createElement("div");
      line.className = "option outcome";
      line.textContent = name;
      if (name === s.answer) {
        line.classList.add("correct");
        line.textContent += t(" · ✓ Doğru cevap");
      } else if (name === me.guess) {
        line.classList.add("miss");
        line.textContent += t(" · Senin tahminin");
      }
      votes(line,s,name);
      el("actions").append(line);
    }
    if (!me.guess) el("summary").textContent = t("Süre doldu · Mesajı {name} yazdı.",{name:s.answer});
    else if (me.guess !== s.answer) el("summary").textContent = t("Sen {guess} dedin · {name} yazmış.",{guess:me.guess,name:s.answer});
    if (before?.phase === "playing") accent(el("summary"));
    offerFollowUp(s);
    if (s.host) button(s.number === s.total ? t("Sonuçları gör") : t("Sonraki tur"),"next");
  } else if (s.phase === "lobby") {
    const readyCount = s.players.filter(p => p.ready).length;
    const myReady = s.players.find(p => p.me).ready;
    el("summary").textContent = s.total + t(" tur · ") + s.seconds + t(" sn · ") + readyCount + "/" + s.players.length + t(" hazır");
    el("summary").textContent += s.allowContext ? t(" · Mesaj devamı açık") : t(" · Mesaj devamı kapalı");
    if (s.host) {
      addSettings(s);
      if (editingRounds) el("roundDraft")?.focus();
    }
    const readyButton = button(myReady ? t("Hazır durumunu geri al") : t("Hazırım"), "ready");
    readyButton.onclick = () => sync({action:"ready", value:myReady ? "no" : "yes", turn:s.turn});
    if (myReady) readyButton.className = "outline";
    if (s.host) {
      const start = button(t("Soruları gözden geçir"),"review");
      start.disabled = !declaration.checked || checking || chat?.active < 2 || starting || importing || readyCount !== s.players.length || !chat || chat.eligible < s.total;
      start.onclick = () => previewQuestions(s);
      if (chat && chat.eligible < s.total) el("summary").textContent += t(" · Daha az tur seç.");
    }
  } else if (s.phase === "sealed") {
    el("summary").textContent = s.host ? t("Son mesajın yazarı ve final puanları hazır.") : t("Oda sahibi sonuçları açıyor…");
    if (s.host) button(t("Sonuçları göster"), "publish");
  } else {
    const me = s.players.find(p => p.me);
    el("summary").textContent = t("Son mesajı {name} yazdı. ",{name:s.answer}) +
      (me.guess === s.answer ? t("Bildin! ") : me.guess ? t("Tahminin ") + me.guess + ". " : t("Tahmin gelmedi. ")) +
      "+" + me.points + t(" puan");
    showFinale(s);
    offerFollowUp(s);
    if (s.host) button(t("Yeniden oynamak için lobiye dön"),"replay");
  }
  const list = el("players");
  const previous = new Map(Array.from(list.children, (node, index) => [
    node.dataset.player, {index, top:node.offsetTop}
  ]));
  list.replaceChildren();
  let rank = 0, position = 0, previousScore = null;
  for (const p of [...s.players].sort((a,b) => b.score-a.score)) {
    const row = document.createElement("div");
    row.className = "row";
    row.dataset.player = p.name;
    position++;
    if (p.score !== previousScore) rank = position;
    previousScore = p.score;
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden","true");
    avatar.append(face(p.avatar));
    const palette = ["#dfed9e","#ffbe9f","#cbceff","#b3dbd2","#f8d698"];
    const tint = Array.from(p.name).reduce((n,c)=>n+c.codePointAt(0),0);
    avatar.style.background = palette[tint % palette.length];
    const identity = document.createElement("span");
    identity.className = "identity";
    identity.textContent = p.name;
    const meta = document.createElement("small");
    meta.textContent = [s.phase !== "lobby" ? rankLabel(rank) : "",
      p.locked ? t("✓ Kilitledi") : "", p.host ? t("Oda sahibi") : "", p.me ? t("Sen") : ""].filter(Boolean).join(" · ");
    if (meta.textContent) identity.append(meta);
    const points = document.createElement("span");
    points.className = p.ready ? "points ready" : "points";
    points.textContent = s.phase === "lobby" ? (p.ready ? t("✓ Hazır") : t("Bekliyor")) : p.score + t(" puan");
    row.append(avatar,identity,points);
    playerTools(row,p,s);
    if (s.phase === "result") {
      const vote = document.createElement("small");
      vote.className = "vote";
      vote.textContent = p.guess ? t("Tahmin: ") + p.guess + " · +" + p.points : t("Tahmin gelmedi");
      row.append(vote);
    }
    list.append(row);
  }
  if (s.phase === "result" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    Array.from(list.children).forEach((row, index) => {
      const old = previous.get(row.dataset.player);
      if (old && old.index !== index) {
        row.animate([{transform:"translateY(" + (old.top - row.offsetTop) + "px)"},
                     {transform:"translateY(0)"}],
                    {duration:550, delay:160, fill:"backwards", easing:"ease-in-out"});
      }
    });
  }
}
function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function showFinale(s) {
  const box = el("finale");
  box.replaceChildren();
  const players = [...s.players].sort((a,b) => b.score-a.score);
  const podium = document.createElement("div");
  podium.className = "podium";
  const table = document.createElement("table");
  table.append(element("caption",t("Maç sıralaması")));
  const head = table.createTHead().insertRow();
  for (const label of [t("Sıra"),t("Oyuncu"),t("Son tur"),t("Toplam")]) head.append(element("th",label));
  const body = table.createTBody();
  let rank = 0, lastScore = null;
  const tiers = new Map();
  players.forEach((p,index) => {
    if (lastScore !== p.score) rank = index+1;
    lastScore = p.score;
    const row = body.insertRow();
    if (p.me) row.className = "mine";
    for (const value of [rank+".",p.name+(p.me ? t(" (sen)") : ""), "+"+p.points,p.score]) {
      row.append(element("td",value));
    }
    if (rank <= 3 && p.score > 0) {
      if (!tiers.has(rank)) tiers.set(rank,[]);
      tiers.get(rank).push(p);
    }
  });
  for (const rank of [2,1,3]) {
    const group = tiers.get(rank);
    if (!group) continue;
    const step = document.createElement("section");
    step.className = "place place-"+rank;
    step.append(element("span",rankLabel(rank)),element("strong",group.map(p=>p.name).join(" · ")),
                element("small",group[0].score+t(" puan")));
    podium.append(step);
  }
  if (tiers.size) box.append(podium);
  else box.append(element("p",t("Bu maçta kimse puan alamadı.")));
  box.append(table);
  showAwards(box,s);
}
function addSettings(s) {
  const settings = document.createElement("div");
  settings.className = "settings";
  function change(rounds, seconds, context) {
    el("actions").inert = true;
    sync({action:"settings",turn:s.turn,rounds,seconds,context:context ? "yes" : "no"});
  }
  function group(title) {
    const field = document.createElement("fieldset"), legend = document.createElement("legend");
    legend.textContent = title;
    const chips = document.createElement("div");
    chips.className = "chips";
    field.append(legend,chips);
    settings.append(field);
    return chips;
  }
  function chip(parent,label,selected,click) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = label;
    b.setAttribute("aria-pressed",String(selected));
    b.onclick = click;
    parent.append(b);
    return b;
  }
  const rounds = group(t("Tur sayısı"));
  const presets = [5,10,15];
  for (const n of presets) {
    const b = chip(rounds,n,n === s.total,() => {
      customOpen = false;
      roundDraft = "";
      change(n,s.seconds,s.allowContext);
      lastView = "";
    });
    b.disabled = Boolean(chat && n > chat.eligible);
  }
  const form = document.createElement("form");
  form.className = "custom";
  const custom = chip(rounds,t("Özel"),!presets.includes(s.total),() => {
    customOpen = form.hidden;
    form.hidden = !customOpen;
    if (customOpen) input.focus();
  });
  form.hidden = !customOpen && presets.includes(s.total);
  const input = document.createElement("input");
  input.id = "roundDraft";
  input.type = "number";
  input.min = 1;
  input.required = true;
  if (chat) input.max = chat.eligible;
  input.value = roundDraft || s.total;
  input.setAttribute("aria-label",t("Özel tur sayısı"));
  input.oninput = () => { roundDraft = input.value; };
  const apply = document.createElement("button");
  apply.textContent = t("Uygula");
  form.append(input,apply);
  rounds.parentNode.append(form);
  form.onsubmit = event => {
    event.preventDefault();
    change(input.valueAsNumber,s.seconds,s.allowContext);
    custom.setAttribute("aria-pressed","true");
  };
  const duration = group(t("Soru süresi"));
  for (const n of [10,15,30]) chip(duration,n+t(" sn"),n===s.seconds,()=>change(s.total,n,s.allowContext));
  const label = document.createElement("label"), toggle = document.createElement("input");
  label.className = "switch";
  toggle.type = "checkbox";
  toggle.checked = s.allowContext;
  toggle.onchange = () => change(s.total,s.seconds,toggle.checked);
  label.append(toggle,t("Tur sonunda mesajın devamı açılabilsin"));
  settings.append(label);
  el("actions").append(settings);
}
const pending = [];
async function sync(data) {
  if (busy) {
    if (data) pending.push(data);
    return;
  }
  busy = true;
  try {
    let options = {};
    if (data?.action === "start" || data?.action === "reveal") {
      options = {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)};
    } else if (data) {
      options = {method:"POST",body:new URLSearchParams(data)};
    }
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),10000);
    let r;
    try { r = await fetch("/state",{...options,signal:controller.signal}); }
    finally { clearTimeout(timeout); }
    if (r.status === 403) { location.replace("/#expired"); return; }
    if (r.status===400) { toast(t("İşlem kabul edilmedi.")); return; }
    if (!r.ok) throw Error();
    render(await r.json());
    el("status").textContent = current.phase === "playing" && !current.submitted ? t("Süre dolarsa seçili şık otomatik kilitlenir.") : "";
  } catch { el("status").textContent = t("Bağlantı kesildi. Yeniden bağlanılıyor…"); }
  finally {
    if (data?.action === "settings") el("actions").inert = false;
    busy = false;
    if (pending.length) sync(pending.shift());
  }
}
setupParty();
sync();
setInterval(()=>{ if(current?.phase==="playing") sync(); },350);
setInterval(()=>{ if(current?.phase!=="playing") sync(); },950);
setInterval(clock, 100);

window.addEventListener("languagechange-game", () => {
  if (!current) return;
  lastView = "";
  render(current);
  if (chat && !importing) reportPool();
  for (const input of el("aliasRows").querySelectorAll("input[placeholder]")) input.placeholder=t("Takma ad");
});
