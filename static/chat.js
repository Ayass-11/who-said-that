// Export headers on Android and iOS. A dated system event ends the previous message.
const header = /^\[?(\d{1,4}[./-]\d{1,2}[./-]\d{1,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?)\s*(?:\]\s*| [-–]\s*)(.*)$/i;
const media = /(?:<medya dahil edilmedi>|<media omitted>|\b(?:görüntü|video|ses|belge|çıkartma|gif|image|sticker|audio|document) (?:dahil edilmedi|omitted)\b|^(?:bu mesaj silindi|bu mesajı sildiniz|this message was deleted|you deleted this message)[.!]?$|<attached:|\(dosya ekli\))/iu;
const filler = /^(?:evet|hayır|aynen|tamam|hmm+|tamamdır|ok(?:ay)?|tm+|peki|sağ ol|teşekkürler|yok|var|yes|no|yeah|yep|yup|nope|sure|thanks|thank you|alright|lmao|lmfao)$/iu;
function shareable(body) {
  const normalized = body.normalize("NFKC").replace(/[\p{Cf}]/gu, "");
  if (contactLabel(normalized) || /(?:şifre|parola|password|iban|doğrulama kodu|verification code|konumum|ev adresi|maps\.app|wa\.me)/iu.test(normalized)) return false;
  return body.length > 0 && body.length <= 420 && !media.test(body) && ! /https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.\w+|(?:\d[ ()-]*){9}/i.test(body);
}
function usable(body) {
  if (!shareable(body)) return false;
  const words = body.toLowerCase().match(/\p{L}+/gu) || [];
  const meaningful = words.filter(w => w.length > 1 && /[aeıioöuü]/u.test(w) &&
    !/^(?:(?:ha|ah|he|ja|js|xd)+|lol+)$/.test(w) &&
    !/^[asdfghjklş]{4,}$/.test(w) && !/[^aeıioöuü]{5}/.test(w));
  return meaningful.length > 0 && !filler.test(meaningful.join(" ")) && meaningful.join("").length >= 3;
}
function contactLabel(name) {
  const normalized = name.normalize("NFKC").replace(/[\p{Cf}]/gu,"");
  return /@|(?:\p{Nd}[\s().+\-–—/]*){6}/u.test(normalized);
}

function parseChat(text) {
  const authors = new Set(), messages = new Map();
  let author = "", parts = [], total = 0, multiline = 0;
  const timeline = [];
  let day = "", minute = 0, excluded = 0;
  function finish() {
    if (!author) return;
    total++;
    if (parts.length > 1) multiline++;
    const body = parts.join("\n").trim();
    const index = timeline.length;
    timeline.push({author, body:shareable(body) ? body : "", day, minute});
    if (!usable(body)) return;
    const key = body.toLocaleLowerCase("tr").replace(/\s+/g," ");
    if (!messages.has(key)) messages.set(key,{author,body,index});
    else if (messages.get(key)?.author !== author) messages.set(key,null);
  }
  for (const raw of text.split(/\r\n|\n|\r/)) {
    const line = raw.replace(/[\u200e\u200f\ufeff\u202a-\u202e\u2066-\u2069]/g,"");
    const match = header.exec(line);
    if (!match) { if (author && line.trim()) parts.push(line); continue; }
    finish();
    day = match[1];
    const [hours, minutes] = match[2].split(":");
    let hour = Number(hours);
    if (/[ap]/i.test(match[2])) hour = hour % 12 + (/p/i.test(match[2]) ? 12 : 0);
    minute = hour * 60 + parseInt(minutes, 10);
    const sender = /^(.{1,140}?):(?:\s+|$)(.*)$/u.exec(match[3]);
    author = sender ? sender[1].trim() : "";
    if (author && contactLabel(author)) {
      // Keep the original three-message follow-up window without storing this message.
      timeline.push(null);
      excluded++;
      author = "";
    }
    parts = author ? [sender[2]] : [];
    if (author) authors.add(author);
  }
  finish();
  const groups = new Map();
  for (const m of messages.values()) {
    if (!m) continue;
    const name = m.author;
    if (!groups.has(name)) groups.set(name,[]);
    groups.get(name).push(m.index);
  }
  return {authors:[...authors],excluded,groups,total,multiline,timeline,
    eligible:[...groups.values()].reduce((n,items)=>n+items.length,0)};
}
function shuffled(items) {
  const list = [...items];
  for (let i=list.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
}
function isoDate(raw, us) {
  let [d,m,y] = raw.split(/[.\/-]/);
  if (d.length===4) [y,d]=[d,y];
  else if (us) [d,m]=[m,d];
  if (y.length===2) y="20"+y;
  return [y,m.padStart(2,"0"),d.padStart(2,"0")].join("-");
}

// Reuse the original timeline so a hidden author never extends the context window.
function filterChat(chat, filters, skip) {
  const authors = chat.authors.filter((_,i)=>filters.enabled[i]);
  const allowed = new Set(authors);
  const groups = new Map();
  let eligible = 0;
  function included(line) {
    if (!line || !allowed.has(line.author)) return false;
    const date = isoDate(line.day,filters.us);
    return (!filters.from || date>=filters.from) && (!filters.to || date<=filters.to);
  }
  for (const author of authors) {
    const names = author.toLocaleLowerCase("tr").match(/\p{L}{3,}/gu) || [];
    const indices = (chat.groups.get(author) || []).filter(i=>{
      const line = chat.timeline[i];
      if (!included(line) || skip.has(line.body)) return false;
      const words = line.body.toLocaleLowerCase("tr").match(/\p{L}+/gu) || [];
      if (names.some(n=>words.includes(n))) return false;
      return !filters.quality || (words.length>=3 && words.join("").length>=10);
    });
    if (indices.length) groups.set(author,indices);
    eligible += indices.length;
  }
  return {authors,groups,eligible,timeline:chat.timeline,included};
}

function makeDeck(chat, count, allowContext = false, skip = new Set()) {
  const pool = new Map();
  for (const [author,indices] of chat.groups) {
    const available = indices.filter(i => !skip.has(chat.timeline[i].body));
    if (available.length) pool.set(author,shuffled(available));
  }
  const deck = [];
  while (deck.length < count && pool.size) {
    for (const author of shuffled(pool.keys())) {
      const items=pool.get(author);
      const others=shuffled(chat.authors.filter(a=>a!==author)).slice(0,3);
      const index = items.pop();
      const original = chat.timeline[index];
      const question = {body:original.body,author,choices:shuffled([author,...others])};
      if (allowContext) {
        question.context = [];
        for (const line of chat.timeline.slice(index+1,index+4)) {
          if (!line || (chat.included && !chat.included(line))) continue;
          const gap = line.minute - original.minute;
          if (line.day !== original.day || gap < 0 || gap > 30) break;
          if (line.body) question.context.push({author:line.author,body:line.body});
        }
      }
      deck.push(question);
      if (!items.length) pool.delete(author);
      if (deck.length===count) break;
    }
  }
  return deck;
}

// Read the ZIP central directory to support archives with data descriptors.
async function readChat(file) {
  const limit=96*1024*1024;
  if (file.size>limit) throw Error("Dosya çok büyük. Medyasız TXT veya ZIP seç.");
  if (/\.txt$/i.test(file.name)) return file.text();
  if (!/\.zip$/i.test(file.name)) throw Error("WhatsApp’tan aldığın .zip veya .txt dosyasını seç.");
  const bytes=new Uint8Array(await file.arrayBuffer()), v=new DataView(bytes.buffer);
  let end=bytes.length-22;
  while (end>=Math.max(0,bytes.length-65557) && v.getUint32(end,true)!==0x06054b50) end--;
  if (end<Math.max(0,bytes.length-65557)) throw Error("ZIP dizini okunamadı.");
  let pos=v.getUint32(end+16,true);
  const entries=[];
  for (let i=0;i<v.getUint16(end+10,true);i++) {
    if(v.getUint32(pos,true)!==0x02014b50) throw Error("ZIP içeriği okunamadı.");
    const len=v.getUint16(pos+28,true);
    const name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+len));
    if (/\.txt$/i.test(name) && !/(^|\/)(?:__MACOSX\/|\._)/.test(name)) {
      entries.push({name,offset:v.getUint32(pos+42,true),method:v.getUint16(pos+10,true),
        crc:v.getUint32(pos+16,true),size:v.getUint32(pos+24,true),compressed:v.getUint32(pos+20,true)});
    }
    pos+=46+len+v.getUint16(pos+30,true)+v.getUint16(pos+32,true);
  }
  if (!entries.length) throw Error("ZIP içinde sohbet TXT dosyası bulunamadı.");
  const entry=entries.find(e=>/(^|\/)_chat\.txt$/i.test(e.name)) || (entries.length===1 && entries[0]);
  if (!entry || entry.size>limit) throw Error("ZIP içinden sohbet TXT dosyasını çıkarıp seç.");
  const off=entry.offset;
  const start=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true);
  if (v.getUint32(off,true)!==0x04034b50 || start+entry.compressed>pos) throw Error("ZIP içeriği eksik veya bozuk.");
  let stream=new Blob([bytes.subarray(start,start+entry.compressed)]).stream();
  if (entry.method===8) stream=stream.pipeThrough(new DecompressionStream("deflate-raw"));
  else if (entry.method!==0) throw Error("Bu ZIP için içindeki TXT dosyasını seç.");
  const reader=stream.getReader(), chunks=[];
  const table=Uint32Array.from({length:256},(_,i)=>{
    let n=i;
    for(let bit=0;bit<8;bit++) n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
  });
  let size=0, crc=0xffffffff;
  for (;;) {
    const {value,done}=await reader.read();
    if(done) break;
    size+=value.length;
    if(size>entry.size || size>limit) { await reader.cancel(); throw Error("ZIP boyutu geçersiz."); }
    for (const byte of value) crc=(crc>>>8)^table[(crc^byte)&255];
    chunks.push(value);
  }
  if(size!==entry.size) throw Error("ZIP eksik okunmuş.");
  if ((~crc>>>0)!==entry.crc) throw Error("ZIP bozuk görünüyor. Sohbeti yeniden dışa aktar.");
  return new Blob(chunks).text();
}
