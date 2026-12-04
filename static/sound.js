const gameSound = (() => {
  const byId = id => document.getElementById(id);
  const levels = {music:22, effects:45};
  let ctx, gains, phase, previous, loop, beat = 0;
  const melody = [64,0,67,0,71,69,67,0,62,0,66,69,0,66,0,0,
                  60,0,64,67,0,64,62,0,59,0,62,0,66,0,62,0];
  const bass = [48,43,50,45,48,43,47,43];

  function gain(channel) { return (levels[channel]/100)**1.5; }
  function note(channel, midi, when, length, volume, type) {
    if (!ctx || ctx.state !== "running" || document.hidden || !levels[channel]) return;
    const oscillator = ctx.createOscillator(), envelope = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = 440 * 2**((midi-69)/12);
    envelope.gain.setValueAtTime(0.0001,when);
    envelope.gain.exponentialRampToValueAtTime(volume,when+0.009);
    envelope.gain.exponentialRampToValueAtTime(0.0001,when+length);
    oscillator.connect(envelope).connect(gains[channel]);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
    oscillator.start(when);
    oscillator.stop(when+length);
  }
  function musicStep() {
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    if (melody[beat]) note("music",melody[beat],now,.33,.23,"triangle");
    if (beat%4===0) note("music",bass[beat/4],now,.64,.26,"sine");
    beat=(beat+1)%melody.length;
  }
  function manageLoop() {
    if (phase==="lobby" && levels.music && ctx?.state==="running" && !document.hidden) {
      if (!loop) { musicStep(); loop=setInterval(musicStep,280); }
    } else {
      clearInterval(loop); loop=null; beat=0;
    }
  }
  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!ctx) {
      ctx = new Audio();
      gains = {};
      for (const channel of Object.keys(levels)) {
        const node = ctx.createGain();
        node.gain.value=gain(channel);
        node.connect(ctx.destination);
        gains[channel]=node;
      }
    }
    if (ctx.state==="suspended") ctx.resume().then(manageLoop).catch(()=>{});
    else manageLoop();
  }
  function effect(notes) {
    if (!ctx) return;
    notes.forEach((midi,i)=>note("effects",midi,ctx.currentTime+i*.14,.22,.28,"triangle"));
  }
  for (const channel of Object.keys(levels)) {
    try {
      const saved=localStorage.getItem("kim-yazdi-volume-"+channel);
      if (saved!==null && Number.isFinite(+saved)) levels[channel]=Math.max(0,Math.min(100,+saved));
    } catch {}
    const slider=byId(channel), value=byId(channel+"Value");
    slider.value=levels[channel];
    value.textContent="%"+slider.value;
    slider.oninput=()=>{
      levels[channel]=Number(slider.value);
      value.textContent="%"+slider.value;
      unlock();
      if (ctx) gains[channel].gain.setTargetAtTime(gain(channel),ctx.currentTime,.015);
      try { localStorage.setItem("kim-yazdi-volume-"+channel,slider.value); } catch {}
      manageLoop();
    };
  }
  const card = byId("crewCard");
  byId("cameraButton").onclick = async () => {
    card.showModal();
    unlock();
    if (!ctx || !levels.effects) return;
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    note("effects", 53, now, .026, .19, "sawtooth");
    note("effects", 45, now + .055, .034, .14, "square");
  };
  card.addEventListener("click", event => {
    if (event.target !== card) return;
    const box = card.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) card.close();
  });
  byId("settingsButton").onclick=()=>byId("settingsDialog").showModal();
  byId("infoButton").onclick=()=>byId("infoDialog").showModal();
  byId("previewSound").onclick=()=>{ unlock(); effect([72,76]); };
  for (const event of ["click","keydown"]) document.addEventListener(event,unlock,{once:true,capture:true});
  document.addEventListener("visibilitychange",manageLoop);
  return {update(s) {
    phase=s.phase;
    manageLoop();
    if (previous) {
      if (s.phase==="finished" && previous.phase!=="finished") effect([67,71,76]);
      else if (s.phase==="result" && previous.phase!=="result") {
        const me=s.players.find(p=>p.me);
        effect(me.points ? [72,76] : [62,57]);
      } else if (previous.phase==="playing" && !previous.submitted && s.submitted) effect([83]);
    }
    previous=s;
  }};
})();
