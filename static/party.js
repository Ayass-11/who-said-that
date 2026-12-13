// Private filters and replay history live only in this host tab.
const played = new Set();
let staged = [], filterVersion = 0, checking = false;
function filters() {
  return {enabled:[...el("aliasRows").querySelectorAll("input[type=checkbox]")].map(i=>i.checked),
          from:el("from").value,to:el("to").value,us:el("us").checked,quality:el("quality").checked};
}
function skipped() { return [...played,...rejected]; }
function reportPool() {
  el("resetSeen").hidden = !played.size;
  el("report").textContent = chat.active<2 ? t("En az iki yazar seç.") :
    t("{a} yazar · {n} uygun mesaj",{a:chat.active,n:chat.eligible});
}
async function recount() {
  if (!chat) return;
  filterVersion++;
  if (checking) return;
  checking = true;
  updateImportControls();
  lastView = "";
  render(current);
  try {
    let version;
    do {
      version=filterVersion;
      const counts=await askReader({check:true,filters:filters(),skip:skipped()});
      if (!chat) return;
      Object.assign(chat,counts);
    } while (version!==filterVersion);
    reportPool();
  } catch (e) {
    if (chat) chat.eligible=0;
    el("report").textContent=t(e.message);
  } finally {
    checking=false;
    updateImportControls();
    lastView="";
    render(current);
  }
}
function setupParty() {
  el("filters").onchange=recount;
  el("resetSeen").onclick=()=>{ played.clear(); recount(); };
  el("inviteButton").onclick=openInvite;
  el("copyButton").onclick=copyInvite;
  el("sendInvite").onclick=async()=>{
    if (!navigator.share) return copyInvite();
    try { await navigator.share({title:document.title,url:inviteUrl()}); }
    catch(e) { if(e.name!=="AbortError") copyInvite(); }
  };
  window.addEventListener("online",()=>sync());
  document.addEventListener("visibilitychange",()=>{ if (!document.hidden) sync(); });
}
function inviteUrl() { return location.origin+"/#join="+current.code; }
function openInvite() {
  el("qr").src="/invite.svg";
  el("inviteUrl").value=inviteUrl();
  el("whatsapp").href="https://wa.me/?text="+encodeURIComponent(inviteUrl());
  if (!el("inviteDialog").open) el("inviteDialog").showModal();
  el("sendInvite").textContent=t(navigator.share?"Paylaş":"Bağlantıyı kopyala");
}
async function copyInvite() {
  try {
    await navigator.clipboard.writeText(inviteUrl());
    el("inviteDialog").close();
    toast(t("Bağlantı kopyalandı"));
  } catch { openInvite(); el("inviteUrl").select(); }
}
let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  el("toast").textContent=message;
  el("toast").hidden=false;
  toastTimer=setTimeout(()=>el("toast").hidden=true,3000);
}
function playerTools(row,p,s) {
  if (!s.host || s.phase!=="lobby" || p.me) return;
  const tools=element("div","");
  tools.className="player-tools";
  for (const action of p.ready?["kick"]:["nudge","kick"]) {
    const b=element("button",t(action==="kick"?"Çıkar":"Dürt"));
    b.className="exit";
    b.onclick=()=>{
      if (action==="kick" && !confirm(t("{name} lobiden çıkarılsın mı?",{name:p.name}))) return;
      sync({action,turn:s.turn,target:p.name});
      if (action==="nudge") {
        b.disabled=true;
        setTimeout(()=>b.disabled=false,8000);
      }
    };
    tools.append(b);
  }
  row.append(tools);
}
function partyPhase(s,before) {
  el("inviteBar").hidden=s.phase!=="lobby";
  if (s.phase!=="lobby") el("inviteDialog").close();
  if (s.nudge && s.nudge!==before?.nudge) toast(t("Oda sahibi seni bekliyor!"));
  if (s.phase!==before?.phase || s.turn!==before?.turn) {
    if(s.phase!=="lobby") {
      el("toast").hidden=true;
      window.scrollTo(0,0);
    }
    if(s.phase==="playing") {
      for (const body of staged) played.add(body);
      staged=[];
      for(const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    }
    if (s.phase==="lobby" && chat && before?.phase==="finished") queueMicrotask(recount);
  }
  const note=el("highlight");
  note.hidden=true;
  if (s.phase!=="result") return;
  const correct=s.players.filter(p=>p.guess===s.answer);
  const top=Math.max(...s.players.map(p=>p.streak));
  const leaders=s.players.filter(p=>p.streak===top);
  note.hidden=false;
  note.textContent=correct.length===0?t("Kimse bilemedi!") :
    correct.length===1 && s.players.length>1?t("Sadece {name} bildi!",{name:correct[0].name}):
    top>=3?t("{name} · Üst üste {n} doğru!",{name:leaders.map(p=>p.name).join(", "),n:top}):
    t("{n} kişiden {k} doğru tahmin",{n:s.players.length,k:correct.length});
  const lead = Math.max(...s.players.map(p=>p.score));
  const winners = s.players.filter(p=>p.score===lead);
  const oldLead = Math.max(...s.players.map(p=>p.score-p.points));
  if (s.number>1 && winners.length===1 && winners[0].score-winners[0].points<oldLead) {
    note.textContent+=" · "+t("{name} liderliği aldı!",{name:winners[0].name});
  }
}
function votes(line,s,name) {
  const group=element("div","");
  group.className="votes";
  for (const p of s.players.filter(p=>p.guess===name)) {
    const badge=element("span",p.name); badge.prepend(face(p.avatar));
    badge.style.animationDelay=group.children.length*60+"ms";
    group.append(badge);
  }
  line.append(group);
}
function showAwards(box,s) {
  if (!s.awards.length) return;
  const grid=element("div","");
  grid.className="awards";
  const icons={"Grubun hafızası":"🧠","Refleks canavarı":"⚡","Gruba yabancı":"🛸",
    "Saplantılı":"🎯","Bukalemun":"🦎","Ruh ikizi":"💜","Kendini tanımıyor":"🫣"};
  for (const a of s.awards) {
    const card=element("section","");
    const value=a.title==="Refleks canavarı"?a.value+t(" sn"):
      ["Grubun hafızası","Gruba yabancı"].includes(a.title)?t("{n} doğru",{n:a.value}):
      a.title==="Bukalemun"?a.value+"% "+t("yanlış"):a.value+" ×";
    card.append(element("b",icons[a.title]+" "+t(a.title)),element("div",a.winners.join(" · ")),element("small",value));
    grid.append(card);
  }
  box.append(element("h2",t("Maç ödülleri")),grid);
}
