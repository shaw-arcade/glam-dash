"use strict";
/* ============ GLAM DASH: game flow ============
   Every round starts you as a blank gray mannequin. Run the
   boutique, dress for the theme, walk the runway, collect the
   stars. Stars build a 14-tier modeling career; cash prizes
   unlock the VIP Boutique. Freeplay skips the clock entirely. */

const DRESS_MS = 300000;
const WALK_MS = 15000;
const INTERMISSION_S = 30;
const MAX_PLAYERS = 8;
const PRO_MIN_STARS = 3000;
const NPC_NAMES = ['Coco','Remy','Blair','Juno','Pixel'];

/* career stars: every vote star you receive, forever (per device) */
const CASH_AWARDS = [100, 70, 50];
const CASH_PLAY = 20;
const RANKS = [
  { min:0,     title:'New Face',      icon:'🌱' },
  { min:50,    title:'Up-and-Comer',  icon:'✨' },
  { min:120,   title:'Catwalk Cadet', icon:'👟' },
  { min:240,   title:'Rising Star',   icon:'🌟' },
  { min:450,   title:'Trendsetter',   icon:'🔥' },
  { min:750,   title:'Stylist',       icon:'✂️' },
  { min:1200,  title:'Cover Model',   icon:'📸' },
  { min:2000,  title:'Runway Royal',  icon:'👑' },
  { min:3000,  title:'Pro Stylist',   icon:'💼' },
  { min:5000,  title:'Elite Model',   icon:'💫' },
  { min:8000,  title:'Supernova',     icon:'☄️' },
  { min:13000, title:'Top Model',     icon:'🏆' },
  { min:20000, title:'Style Mogul',   icon:'💰' },
  { min:32000, title:'Fashion Icon',  icon:'💎' },
];
function getStars(){ return parseInt(localStorage.getItem('gd.stars')) || 0; }
function addStars(n){ localStorage.setItem('gd.stars', String(getStars() + n)); }
function getCash(){ return parseInt(localStorage.getItem('gd.cash')) || 0; }
function addCash(n){ localStorage.setItem('gd.cash', String(Math.max(0, getCash() + n))); }
function getUnlocks(){ try{ const a = JSON.parse(localStorage.getItem('gd.unlocks')); return Array.isArray(a) ? a : []; }catch(e){ return []; } }
function addUnlock(id){ const a = getUnlocks(); if(!a.includes(id)){ a.push(id); localStorage.setItem('gd.unlocks', JSON.stringify(a)); } }
function rankFor(st){ let r = RANKS[0]; RANKS.forEach(x => { if(st >= x.min) r = x; }); return r; }
function nextRank(st){ return RANKS.find(x => x.min > st) || null; }
function myRankTitle(){ const r = rankFor(getStars()); return r.icon + ' ' + r.title; }

const POSES = {
  twirl: { label:'💫 Twirl',  emoji:'💫' },
  hop:   { label:'🌟 Hop',    emoji:'⭐' },
  kiss:  { label:'💖 Kiss',   emoji:'💖' },
  strike:{ label:'📸 Pose',   emoji:'✨' },
};
const IS_LOCAL = (location.hostname === 'localhost' || location.hostname === '127.0.0.1');

const ME = {
  id: 'p' + Math.random().toString(16).slice(2, 10),
  name: (localStorage.getItem('gd.name') || localStorage.getItem('styletime.name') || '').slice(0, 14),
};

const G = {
  mode: null, room: null, phase: 'home', pro: false,
  theme: null, lastThemeName: null, endsAt: 0, seq: 0,
  myOutfit: null, ready: false, spectator: false,
  roster: [], order: [], walkIdx: -1,
  votes: {}, myVotes: {}, results: null,
  timers: { tick:null, ping:null, hb:null, hostWatch:null, inter:null, hbOutfit:null },
  lastWear: null,          // the wear object the Dye Studio recolors
};

/* ---------------- tiny audio ---------------- */
let AC = null;
function ac(){ if(!AC){ AC = new (window.AudioContext||window.webkitAudioContext)(); } return AC; }
function sfx(kind){
  try{
    const c = ac(), t = c.currentTime;
    const mk = (f, f2, dur, type, vol, when) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type||'triangle'; o.frequency.setValueAtTime(f, t+when);
      if(f2) o.frequency.exponentialRampToValueAtTime(f2, t+when+dur);
      g.gain.setValueAtTime(vol, t+when);
      g.gain.exponentialRampToValueAtTime(0.0001, t+when+dur);
      o.connect(g).connect(c.destination); o.start(t+when); o.stop(t+when+dur+0.05);
    };
    if(kind==='click') mk(660, 880, 0.07, 'triangle', 0.08, 0);
    if(kind==='wear') mk(520, 780, 0.12, 'sine', 0.12, 0);
    if(kind==='ding') mk(880, 1320, 0.3, 'sine', 0.14, 0);
    if(kind==='cash'){ mk(980, 1240, 0.09, 'square', 0.06, 0); mk(1240, 1560, 0.12, 'square', 0.05, 0.08); }
    if(kind==='star'){ mk(740, 1100, 0.12, 'triangle', 0.12, 0); mk(1100, 1480, 0.15, 'triangle', 0.1, 0.07); }
    if(kind==='reveal'){ [440,554,659].forEach((f,i)=>mk(f, null, 0.35, 'triangle', 0.12, i*0.12)); }
    if(kind==='fanfare'){ [523,659,784,1047].forEach((f,i)=>mk(f, null, 0.4, 'triangle', 0.13, i*0.14)); mk(1319,null,0.7,'triangle',0.12,0.56); }
    if(kind==='flash') mk(2200, 900, 0.08, 'square', 0.03, 0);
    if(kind==='deny') mk(220, 140, 0.25, 'sawtooth', 0.08, 0);
  }catch(e){}
}

/* ---------------- helpers ---------------- */
const $ = id => document.getElementById(id);
function esc(s){ return String(s).replace(/[<>&"']/g, m => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[m])); }
function cleanName(s){ return String(s||'').replace(/[<>&"'\\]/g,'').trim().slice(0,14); }
function showScreen(id){
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}
let toastTimer = null;
function toast(msg, ms){
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms||2600);
}
function meRow(){ return G.roster.find(p => p.id === ME.id); }
function pickTheme(){
  let t;
  do { t = THEMES[Math.floor(Math.random()*THEMES.length)]; } while(THEMES.length > 1 && t.name === G.lastThemeName);
  G.lastThemeName = t.name;
  return t;
}
function stopTimers(){
  Object.keys(G.timers).forEach(k => { clearInterval(G.timers[k]); clearTimeout(G.timers[k]); G.timers[k] = null; });
}
function hudMoney(){
  $('hudStars').textContent = '⭐ ' + getStars();
  $('hudCash').textContent = '💰 ' + getCash();
}

/* ---------------- home ---------------- */
function initHome(){
  $('nameInput').value = ME.name;
  const rk = rankFor(getStars()), nx = nextRank(getStars());
  $('rankBadge').innerHTML = `${rk.icon} <b>${esc(rk.title)}</b> · ⭐ ${getStars()} · 💰 ${getCash()}` +
    (nx ? `<div class="rankNext">next: ${nx.icon} ${esc(nx.title)} at ⭐ ${nx.min}</div>` : `<div class="rankNext">top of the ladder!</div>`);
  $('proWrap').style.display = getStars() >= PRO_MIN_STARS ? '' : 'none';
  const params = new URLSearchParams(location.search);
  const r = (params.get('room')||'').toUpperCase().replace(/[^A-Z]/g,'').slice(0,5);
  if(r){ $('joinCode').value = r; }
  showScreen('scrHome');
}
function grabName(){
  const n = cleanName($('nameInput').value);
  if(!n){ toast('Pick a name first! ✏️'); $('nameInput').focus(); return null; }
  ME.name = n; localStorage.setItem('gd.name', n);
  return n;
}

/* ---------------- world callbacks ---------------- */
const WORLD_API = {
  standAction(stand){
    if(G.locked) return;
    if(stand.kind !== 'item') return;
    const id = stand.id, cat = stand.cat;
    if(World.isPremium(id) && !getUnlocks().includes(id)){
      const price = World.PREMIUM[id].price;
      if(World.armed(id)){
        if(getCash() >= price){
          addCash(-price); addUnlock(id); World.disarm();
          sfx('cash'); toast('Unlocked! It is yours forever 💎');
          hudMoney(); equip(cat, id);
        } else {
          sfx('deny'); toast('Not enough cash! Win rounds to earn 💰');
        }
      } else {
        World.arm(id);
        sfx('click');
        toast(getCash() >= price
          ? `Unlock for ${price} 💰? Tap it again to buy!`
          : `That costs ${price} 💰. You have ${getCash()}. Win rounds!`);
      }
      refreshWorld();
      return;
    }
    equip(cat, id);
  },
  skinAction(color){
    if(G.locked) return;
    G.myOutfit.skin = color;
    sfx('wear'); onOutfitChanged();
  },
  dyeAction(color){
    if(G.locked) return;
    if(!G.lastWear){ toast('Put something on first, then dye it! 🖌'); return; }
    G.lastWear.color = color;
    sfx('wear'); onOutfitChanged();
  },
  patternAction(pid){
    if(G.locked) return;
    if(!G.lastWear){ toast('Put something on first, then pattern it! ✨'); return; }
    G.lastWear.pattern = pid || null;
    sfx('wear'); onOutfitChanged();
  },
};
function equip(cat, id){
  const o = G.myOutfit;
  const it = findItem(cat, id);
  if(!it) return;
  const wearObj = { id: it.id, color: it.defaultColor };
  const worn = isWornNow(cat, it);
  if(cat === 'accessories'){ o.acc[it.slot] = worn ? null : wearObj; }
  else if(cat === 'makeup'){ o.makeup[it.slot] = worn ? null : wearObj; }
  else if(cat === 'hair'){ o.hair = worn ? null : wearObj; }
  else if(cat === 'tops'){ o.top = worn ? null : wearObj; if(!worn) o.dress = null; }
  else if(cat === 'bottoms'){ o.bottom = worn ? null : wearObj; if(!worn) o.dress = null; }
  else if(cat === 'dresses'){ o.dress = worn ? null : wearObj; if(!worn){ o.top = null; o.bottom = null; } }
  else if(cat === 'shoes'){ o.shoes = worn ? null : wearObj; }
  else if(cat === 'hats'){ o.hat = worn ? null : wearObj; }
  G.lastWear = worn ? null : wearObj;
  sfx('wear'); World.sparkleAt();
  onOutfitChanged();
}
function isWornNow(cat, it){
  const o = G.myOutfit;
  if(cat==='accessories') return o.acc[it.slot] && o.acc[it.slot].id === it.id;
  if(cat==='makeup') return o.makeup[it.slot] && o.makeup[it.slot].id === it.id;
  if(cat==='hair') return o.hair && o.hair.id === it.id;
  if(cat==='tops') return o.top && o.top.id === it.id;
  if(cat==='bottoms') return o.bottom && o.bottom.id === it.id;
  if(cat==='dresses') return o.dress && o.dress.id === it.id;
  if(cat==='shoes') return o.shoes && o.shoes.id === it.id;
  if(cat==='hats') return o.hat && o.hat.id === it.id;
  return false;
}
function onOutfitChanged(){
  refreshWorld();
  if(G.mode === 'free'){
    try{ localStorage.setItem('gd.freeOutfit', JSON.stringify(G.myOutfit)); }catch(e){}
  }
  if(G.phase === 'dress' && G.mode === 'guest' && !G.ready){
    clearTimeout(G.timers.hbOutfit);
    G.timers.hbOutfit = setTimeout(submitOutfit, 1200);
  }
}
function refreshWorld(){
  World.renderPlayer(G.myOutfit);
  World.refreshTicks(G.myOutfit, getUnlocks(), getCash());
}

/* ---------------- freeplay ---------------- */
function startFreeplay(){
  if(!grabName()) return;
  ac(); sfx('ding');
  G.mode = 'free'; G.phase = 'free'; G.locked = false; G.lastWear = null;
  try{ G.myOutfit = cleanOutfit(JSON.parse(localStorage.getItem('gd.freeOutfit'))); }
  catch(e){ G.myOutfit = blankOutfit(); }
  if(!G.myOutfit) G.myOutfit = blankOutfit();
  $('themeBanner').innerHTML = '🛍 <b>FREEPLAY</b> · dress up forever';
  $('timeWrap').style.display = 'none';
  $('btnDone').style.display = 'none';
  $('btnExitWorld').style.display = '';
  hudMoney();
  showScreen('scrWorld');
  World.build(WORLD_API);
  World.enter({ freeplay: true, outfit: G.myOutfit });
  World.spawnBots(NPC_NAMES.slice(0,2).map((n,i)=>({ id:'npc'+i, name:n })), null);
  refreshWorld();
  toast('Freeplay! No timer, no votes. Just style. 💖', 3200);
}

/* ---------------- solo show ---------------- */
function startSolo(){
  if(!grabName()) return;
  ac(); sfx('ding');
  G.mode = 'solo'; G.spectator = false;
  const npcs = [...NPC_NAMES].sort(() => Math.random()-0.5).slice(0,3);
  G.roster = [
    { id: ME.id, name: ME.name, npc:false, outfit:null, ready:false, rank: myRankTitle() },
    ...npcs.map((n,i) => {
      const r = RANKS[Math.floor(Math.random()*8)];
      return { id:'npc'+i, name:n, npc:true, outfit:null, ready:true, rank: r.icon + ' ' + r.title };
    }),
  ];
  startRound(pickTheme());
}

/* ---------------- multiplayer ---------------- */
async function hostGame(){
  if(!grabName()) return;
  ac();
  $('btnHost').disabled = true; $('btnJoin').disabled = true;
  toast('Connecting... 📡', 6000);
  try{ await NET.connect(); }
  catch(e){ toast('Could not reach the party line. Try again or play solo!', 4200); $('btnHost').disabled=false; $('btnJoin').disabled=false; return; }
  G.mode = 'host'; G.room = NET.code(); G.spectator = false;
  G.pro = $('proToggle').checked && getStars() >= PRO_MIN_STARS;
  G.roster = [{ id: ME.id, name: ME.name, npc:false, outfit:null, ready:false, lastSeen: Date.now(), rank: myRankTitle() }];
  await NET.join(G.room, onNetMsg);
  $('btnHost').disabled = false; $('btnJoin').disabled = false;
  G.phase = 'lobby';
  G.timers.ping = setInterval(hostPing, 4000);
  renderLobby(); showScreen('scrLobby'); sfx('ding');
}
async function joinGame(){
  if(!grabName()) return;
  ac();
  const code = ($('joinCode').value||'').toUpperCase().replace(/[^A-Z]/g,'').slice(0,5);
  if(code.length !== 5){ toast('Type the 5-letter room code'); return; }
  $('btnHost').disabled = true; $('btnJoin').disabled = true;
  toast('Connecting... 📡', 6000);
  try{ await NET.connect(); }
  catch(e){ toast('Could not reach the party line. Try again in a minute!', 4200); $('btnHost').disabled=false; $('btnJoin').disabled=false; return; }
  G.mode = 'guest'; G.room = code;
  await NET.join(code, onNetMsg);
  G.awaitingWelcome = true;
  NET.send({ t:'hello', from: ME.id, name: ME.name, rank: myRankTitle(), stars: getStars() });
  let answered = false;
  G.onWelcome = () => { answered = true; };
  setTimeout(() => {
    if(!answered && G.awaitingWelcome){
      G.awaitingWelcome = false;
      NET.leave(); G.mode = null;
      toast('No room with that code is open right now 🤔', 3600);
      $('btnHost').disabled = false; $('btnJoin').disabled = false;
    }
  }, 6000);
}

function hostPing(){
  if(G.mode !== 'host') return;
  const now = Date.now();
  if(G.phase !== 'runway'){
    const before = G.roster.length;
    G.roster = G.roster.filter(p => p.id === ME.id || p.npc || (now - (p.lastSeen||0)) < 40000);
    if(G.roster.length !== before) broadcastRoster();
  }
  NET.send({ t:'ping', from: ME.id, seq: G.seq, phase: G.phase, theme: G.theme,
    remainMs: Math.max(0, G.endsAt - now),
    roster: G.roster.map(p => ({ id:p.id, name:p.name })) });
}
function broadcastRoster(){
  NET.send({ t:'roster', from: ME.id, pro: G.pro, players: G.roster.map(p => ({ id:p.id, name:p.name, rank:p.rank })) });
  if(G.phase === 'lobby') renderLobby();
}
function cleanRank(s){
  const hit = RANKS.find(r => (r.icon + ' ' + r.title) === s);
  return hit ? (hit.icon + ' ' + hit.title) : (RANKS[0].icon + ' ' + RANKS[0].title);
}

function onNetMsg(m){
  if(!m || m.from === ME.id) return;
  const host = G.mode === 'host';

  if(host){
    if(m.t === 'hello'){
      if(G.pro && (+m.stars || 0) < PRO_MIN_STARS && !G.roster.some(x => x.id === m.from)){
        NET.send({ t:'pro', from: ME.id, to: m.from }); return;
      }
      if(G.roster.length >= MAX_PLAYERS && !G.roster.some(x => x.id === m.from)){
        NET.send({ t:'full', from: ME.id, to: m.from }); return;
      }
      let p = G.roster.find(x => x.id === m.from);
      if(!p){
        let name = cleanName(m.name) || 'Model';
        while(G.roster.some(x => x.name === name)) name = name.slice(0,12) + '​' + Math.floor(Math.random()*90+10);
        p = { id: m.from, name, npc:false, outfit:null, ready:false, lastSeen: Date.now(),
              spectator: G.phase !== 'lobby', rank: cleanRank(m.rank) };
        G.roster.push(p);
        sfx('ding'); if(G.phase === 'lobby') toast(name + ' joined! 🎉');
      }
      p.lastSeen = Date.now(); p.rank = cleanRank(m.rank);
      NET.send({ t:'welcome', from: ME.id, to: m.from, name: p.name, pro: G.pro,
        phase: G.phase, theme: G.theme, remainMs: Math.max(0, G.endsAt - Date.now()),
        roster: G.roster.map(x => ({ id:x.id, name:x.name, rank:x.rank })) });
      broadcastRoster();
      return;
    }
    const p = G.roster.find(x => x.id === m.from);
    if(!p) return;
    p.lastSeen = Date.now();
    if(m.t === 'hb') return;
    if(m.t === 'pose'){ applyRemotePose(m); return; }
    if(m.t === 'bye'){
      G.roster = G.roster.filter(x => x.id !== m.from);
      broadcastRoster(); return;
    }
    if(m.t === 'outfit' && (G.phase === 'dress' || G.phase === 'collect')){
      p.outfit = cleanOutfit(m.outfit); p.ready = !!m.ready;
      if(G.phase === 'dress' && activePlayers().every(x => x.ready || x.npc)) hostEndDress();
      return;
    }
    if(m.t === 'vote' && G.phase === 'runway'){
      recordVote(m.from, m.for, m.stars); return;
    }
    return;
  }

  /* ----- guest side ----- */
  if(m.t === 'full'){ if(m.to === ME.id && G.awaitingWelcome){ G.awaitingWelcome = false; NET.leave(); G.mode = null; toast('That room is full (8 max)!', 3600); $('btnHost').disabled=false; $('btnJoin').disabled=false; } return; }
  if(m.t === 'pro'){ if(m.to === ME.id && G.awaitingWelcome){ G.awaitingWelcome = false; NET.leave(); G.mode = null; sfx('deny'); toast('That is a PRO SHOW! You need 💼 Pro Stylist rank (3,000+ ⭐) to enter.', 4600); $('btnHost').disabled=false; $('btnJoin').disabled=false; } return; }
  if(m.t === 'welcome'){
    if(m.to !== ME.id) return;
    G.hostId = m.from; G.hostSeen = Date.now();
    if(!G.awaitingWelcome) return;
    G.awaitingWelcome = false;
    if(G.onWelcome) G.onWelcome();
    G.phase = 'lobby'; G.pro = !!m.pro;
    G.roster = (m.roster||[]).map(x => ({ id:x.id, name:cleanName(x.name), npc:false, rank:cleanRank(x.rank) }));
    G.timers.hb = setInterval(() => NET.send({ t:'hb', from: ME.id }), 4000);
    G.timers.hostWatch = setInterval(guestWatchHost, 4000);
    renderLobby(); showScreen('scrLobby'); sfx('ding');
    if(m.phase !== 'lobby') toast('Round in progress. You are in for the NEXT round! 🍿', 5000);
    return;
  }
  if(G.mode !== 'guest') return;
  if(m.t === 'pose'){ applyRemotePose(m); return; }
  if(m.from === G.hostId) G.hostSeen = Date.now();
  else return;
  if(m.t === 'roster'){
    G.pro = !!m.pro;
    G.roster = (m.players||[]).map(x => ({ id:x.id, name:cleanName(x.name), npc:false, rank:cleanRank(x.rank) }));
    if(G.phase === 'lobby') renderLobby();
    return;
  }
  if(m.t === 'ping'){
    if(m.phase === 'dress' && G.phase === 'dress'){ G.endsAt = Date.now() + m.remainMs; }
    return;
  }
  if(m.t === 'phase' && m.phase === 'dress'){
    if(m.seq <= G.seq) return;
    G.seq = m.seq; G.theme = m.theme; G.spectator = false;
    G.endsAt = Date.now() + m.remainMs;
    beginDress(); return;
  }
  if(m.t === 'runway'){
    if(m.seq < G.seq) return;
    G.seq = m.seq;
    G.order = (m.order||[]).map(w => ({ id:w.id, name:cleanName(w.name), rank:cleanRank(w.rank), outfit: cleanOutfit(w.outfit) }));
    beginRunway(m.perMs || WALK_MS, m.startInMs || 1200);
    return;
  }
  if(m.t === 'results'){
    G.results = (m.rows||[]).map(r => ({ id:r.id, name:cleanName(r.name), avg:+r.avg||0, count:+r.count||0, outfit: cleanOutfit(r.outfit) }));
    showPodium(); return;
  }
  if(m.t === 'backlobby'){ G.phase = 'lobby'; renderLobby(); showScreen('scrLobby'); return; }
}
function guestWatchHost(){
  if(G.mode !== 'guest') return;
  if(Date.now() - (G.hostSeen||0) > 40000){
    leaveToHome('The host left, so the room closed. 💨');
  }
}
function activePlayers(){ return G.roster.filter(p => !p.spectator); }

/* ---------------- round flow ---------------- */
function startRound(theme){
  G.theme = theme; G.seq++;
  G.roster.forEach(p => { p.ready = p.npc ? true : false; p.spectator = false; p.outfit = null; });
  G.endsAt = Date.now() + DRESS_MS;
  if(G.mode === 'host'){
    NET.send({ t:'phase', from: ME.id, seq: G.seq, phase:'dress', theme, remainMs: DRESS_MS });
  }
  beginDress();
}

function beginDress(){
  G.phase = 'dress'; G.ready = false; G.awarded = false; G.locked = false;
  clearInterval(G.timers.inter); G.timers.inter = null;
  G.votes = {}; G.myVotes = {}; G.results = null;
  G.myOutfit = blankOutfit();          // every show starts as the gray mannequin
  G.lastWear = null;
  $('themeBanner').innerHTML = `${G.theme.emoji} <b>${esc(G.theme.name)}</b>`;
  $('timeWrap').style.display = '';
  $('btnDone').style.display = ''; $('btnDone').disabled = false; $('btnDone').textContent = 'DONE ✨';
  $('btnExitWorld').style.display = 'none';
  $('dressLocked').classList.remove('show');
  hudMoney();
  showScreen('scrWorld');
  World.build(WORLD_API);
  World.enter({ freeplay: false, outfit: G.myOutfit });
  if(G.mode === 'solo'){
    World.spawnBots(G.roster.filter(p => p.npc).map(p => ({ id:p.id, name:p.name })), G.theme.tags);
  } else {
    World.clearBots();
  }
  refreshWorld();
  sfx('reveal');
  revealTheme();
  clearInterval(G.timers.tick);
  G.timers.tick = setInterval(dressTick, 250);
}
function revealTheme(){
  const r = $('themeReveal');
  r.innerHTML = `<div class="revealCard"><div class="revealKicker">TONIGHT'S THEME</div>
    <div class="revealEmoji">${G.theme.emoji}</div>
    <div class="revealName">${esc(G.theme.name)}</div>
    <div class="revealSub">You are a blank mannequin. RUN and get dressed!</div></div>`;
  r.classList.add('show');
  setTimeout(() => r.classList.remove('show'), 3000);
}
function dressTick(){
  const left = Math.max(0, G.endsAt - Date.now());
  const pct = 100 * left / DRESS_MS;
  $('timeFill').style.width = pct + '%';
  const s = Math.ceil(left/1000);
  $('timeText').textContent = Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
  $('timeFill').classList.toggle('low', left < 30000);
  if(left <= 0){
    clearInterval(G.timers.tick);
    if(G.mode === 'guest'){ submitOutfit(); lockDress(); }
    else hostEndDress();
  }
}
function markDone(){
  if(G.ready) return;
  G.ready = true; sfx('ding');
  $('btnDone').disabled = true; $('btnDone').textContent = 'WAITING 💅';
  const mine = meRow(); if(mine) mine.ready = true;
  if(G.mode === 'guest'){ submitOutfit(); return; }
  if(activePlayers().every(p => p.ready || p.npc)) hostEndDress();
}
function submitOutfit(){
  if(G.mode === 'guest') NET.send({ t:'outfit', from: ME.id, outfit: G.myOutfit, ready: G.ready });
}
function lockDress(){
  G.locked = true;
  clearInterval(G.timers.tick);
  $('dressLocked').classList.add('show');
}
function hostEndDress(){
  if(G.phase !== 'dress') return;
  G.phase = 'collect';
  clearInterval(G.timers.tick);
  lockDress();
  const mine = meRow(); if(mine) mine.outfit = G.myOutfit;
  G.roster.forEach(p => {
    if(p.npc){
      const worldFit = World.botOutfit(p.id);
      p.outfit = worldFit && (worldFit.dress || worldFit.top) ? worldFit : randomOutfit(G.theme.tags);
    }
  });
  const waitMs = (G.mode === 'host') ? 3000 : 600;
  setTimeout(() => {
    const walkers = activePlayers().filter(p => p.outfit);
    G.order = walkers.map(p => ({ id:p.id, name:p.name, rank:p.rank, outfit:p.outfit }))
                     .sort(() => Math.random()-0.5);
    World.exit();
    if(G.mode === 'host'){
      G.seq++;
      NET.send({ t:'runway', from: ME.id, seq: G.seq, perMs: WALK_MS, startInMs: 1500, order: G.order });
      beginRunway(WALK_MS, 1500);
    } else {
      beginRunway(WALK_MS, 800);
    }
  }, waitMs);
}

/* ---------------- runway ---------------- */
function beginRunway(perMs, startInMs){
  G.phase = 'runway'; G.walkIdx = -1;
  World.exit();
  showScreen('scrRunway');
  $('walkStage').innerHTML = '';
  $('voteRow').classList.remove('show');
  $('walkerName').textContent = 'Lights... camera...';
  $('walkCount').textContent = '';
  sfx('reveal');
  clearInterval(G.timers.tick);
  setTimeout(() => nextWalk(perMs), startInMs);
}
function nextWalk(perMs){
  G.walkIdx++;
  if(G.walkIdx >= G.order.length){ endRunway(); return; }
  const w = G.order[G.walkIdx];
  const isMe = w.id === ME.id;
  const rankChip = w.rank ? ' <span class="rankChip">' + esc(w.rank) + '</span>' : '';
  $('walkerName').innerHTML = (isMe ? '⭐ <b>' + esc(w.name) + '</b> (you!)' : '<b>' + esc(w.name) + '</b>') + rankChip;
  $('walkCount').textContent = (G.walkIdx+1) + ' of ' + G.order.length;
  const stage = $('walkStage');
  stage.innerHTML = `<div class="walker" id="walker"><div class="wob">${renderAvatar(w.outfit, 'walkAvatar')}</div></div>
    <div class="flashes"><span class="fl f1">✦</span><span class="fl f2">✦</span><span class="fl f3">✦</span><span class="fl f4">✦</span></div>`;
  requestAnimationFrame(() => { const el = $('walker'); if(el) el.classList.add('go'); });
  const fls = setInterval(() => sfx('flash'), 1400);
  buildVoteRow(w, isMe);
  G.timers.tick = setTimeout(() => { clearInterval(fls); nextWalk(perMs); }, perMs);
}
function buildVoteRow(w, isMe){
  const row = $('voteRow');
  row.classList.add('show');
  if(isMe){
    row.innerHTML = `<div class="voteHint">Everyone is rating YOUR look. Work it! 😎</div>
      <div class="poseRow">` + Object.keys(POSES).map(k =>
        `<button class="poseBtn" data-p="${k}">${POSES[k].label}</button>`).join('') + `</div>`;
    row.querySelectorAll('.poseBtn').forEach(btn => {
      btn.addEventListener('click', () => {
        if(row.dataset.poseLock) return;
        row.dataset.poseLock = '1';
        setTimeout(() => delete row.dataset.poseLock, 1300);
        sfx('star');
        applyPose(btn.dataset.p);
        if(G.mode === 'host' || G.mode === 'guest') NET.send({ t:'pose', from: ME.id, pose: btn.dataset.p });
      });
    });
    return;
  }
  const cur = G.myVotes[w.id] || 0;
  row.innerHTML = `<div class="voteHint">Rate this look!</div><div class="stars">` +
    [1,2,3,4,5].map(n => `<button class="star ${n<=cur?'on':''}" data-n="${n}">★</button>`).join('') + `</div>`;
  row.querySelectorAll('.star').forEach(btn => {
    btn.addEventListener('click', () => {
      const n = +btn.dataset.n;
      G.myVotes[w.id] = n; sfx('star');
      row.querySelectorAll('.star').forEach(b => b.classList.toggle('on', +b.dataset.n <= n));
      if(G.mode === 'guest') NET.send({ t:'vote', from: ME.id, for: w.id, stars: n });
      else recordVote(ME.id, w.id, n);
    });
  });
}
function applyPose(pose){
  if(!POSES[pose]) return;
  const wob = document.querySelector('#walker .wob');
  if(!wob) return;
  Object.keys(POSES).forEach(k => wob.classList.remove('pz-' + k));
  void wob.offsetWidth;
  wob.classList.add('pz-' + pose);
  setTimeout(() => wob.classList.remove('pz-' + pose), 1200);
  const stage = $('walkStage');
  for(let i=0;i<6;i++){
    const e = document.createElement('div');
    e.className = 'poseFx';
    e.textContent = POSES[pose].emoji;
    e.style.left = (38 + Math.random()*24) + '%';
    e.style.top = (46 + Math.random()*20) + '%';
    e.style.animationDelay = (Math.random()*0.35) + 's';
    stage.appendChild(e);
    setTimeout(() => e.remove(), 1600);
  }
}
function applyRemotePose(m){
  if(G.phase !== 'runway') return;
  const w = G.order[G.walkIdx];
  if(!w || w.id !== m.from || m.from === ME.id) return;
  applyPose(String(m.pose));
}
function recordVote(voter, contestant, stars){
  stars = Math.max(1, Math.min(5, Math.round(+stars||0)));
  if(!stars || voter === contestant) return;
  if(!G.order.some(w => w.id === contestant)) return;
  if(!G.votes[contestant]) G.votes[contestant] = {};
  G.votes[contestant][voter] = stars;
}
function endRunway(){
  if(G.mode === 'guest'){
    $('walkerName').textContent = 'Adding up the stars...';
    $('voteRow').classList.remove('show');
    return;
  }
  G.roster.filter(p => p.npc).forEach(npc => {
    G.order.forEach(w => {
      if(w.id === npc.id) return;
      const match = themeScore(w.outfit, G.theme.tags);
      let stars = 2 + Math.min(3, match) + (Math.random() < 0.25 ? -1 : 0);
      recordVote(npc.id, w.id, Math.max(1, Math.min(5, stars)));
    });
  });
  const rows = G.order.map(w => {
    const v = Object.values(G.votes[w.id] || {});
    const avg = v.length ? v.reduce((a,b)=>a+b,0)/v.length : 3;
    return { id:w.id, name:w.name, outfit:w.outfit, avg: Math.round(avg*10)/10, count: v.length,
             fives: v.filter(x=>x===5).length };
  }).sort((a,b) => b.avg - a.avg || b.fives - a.fives || b.count - a.count);
  G.results = rows;
  if(G.mode === 'host'){
    NET.send({ t:'results', from: ME.id, rows: rows.map(r => ({ id:r.id, name:r.name, avg:r.avg, count:r.count, outfit:r.outfit })) });
  }
  showPodium();
}

/* ---------------- podium ---------------- */
function showPodium(){
  G.phase = 'podium';
  showScreen('scrPodium');
  sfx('fanfare'); confetti();
  const rows = G.results || [];
  const top = rows.slice(0, 3);
  const spots = ['second','first','third'];
  const order = [top[1], top[0], top[2]];
  $('podium').innerHTML = order.map((r, i) => {
    if(!r) return `<div class="pspot ${spots[i]}"></div>`;
    const medal = ['🥈','🥇','🥉'][i];
    return `<div class="pspot ${spots[i]}">
      <div class="pavatar">${renderAvatar(r.outfit, 'podAvatar')}</div>
      <div class="pblock"><div class="pmedal">${medal}</div>
      <div class="pname">${esc(r.name)}${r.id===ME.id?' (you!)':''}</div>
      <div class="pscore">★ ${r.avg.toFixed(1)}</div></div>
    </div>`;
  }).join('');
  $('podiumList').innerHTML = rows.length > 3
    ? rows.slice(3).map((r,i) => `<div class="plrow">${i+4}. ${esc(r.name)}${r.id===ME.id?' (you)':''} <span>★ ${r.avg.toFixed(1)}</span></div>`).join('')
    : '';
  const winner = rows[0];
  $('podiumTitle').textContent = winner
    ? (winner.id === ME.id ? 'YOU WON THE ROUND! 🎉' : winner.name + ' wins the round!')
    : 'The round is over!';

  const earnEl = $('podiumEarn');
  if(!G.awarded && G.order.some(w => w.id === ME.id)){
    G.awarded = true;
    const idx = rows.findIndex(r => r.id === ME.id);
    const mine = idx >= 0 ? rows[idx] : null;
    const starsEarned = mine ? Math.round(mine.avg * mine.count) : 0;
    const cash = (idx >= 0 && idx < CASH_AWARDS.length) ? CASH_AWARDS[idx] : CASH_PLAY;
    const beforeRank = rankFor(getStars()).title;
    addStars(starsEarned); addCash(cash);
    const after = rankFor(getStars());
    earnEl.innerHTML = `+${starsEarned} ⭐ career stars · +${cash} 💰 <span>(⭐ ${getStars()} · 💰 ${getCash()})</span>`;
    if(after.title !== beforeRank){
      earnEl.innerHTML += `<div class="rankUp">RANK UP! You are now ${after.icon} ${esc(after.title)}!</div>`;
      sfx('fanfare');
    }
  } else if(earnEl){
    earnEl.innerHTML = '';
  }

  const canDrive = G.mode !== 'guest';
  $('btnNextRound').style.display = canDrive ? '' : 'none';
  $('guestWait').style.display = canDrive ? 'none' : '';
  clearInterval(G.timers.inter);
  if(canDrive){
    let left = INTERMISSION_S;
    $('btnNextRound').textContent = `🛍 NEXT ROUND (${left})`;
    G.timers.inter = setInterval(() => {
      left--;
      if(G.phase !== 'podium'){ clearInterval(G.timers.inter); return; }
      if(left <= 0){ clearInterval(G.timers.inter); nextRound(); return; }
      $('btnNextRound').textContent = `🛍 NEXT ROUND (${left})`;
    }, 1000);
  } else {
    $('guestWait').textContent = 'Next round starts soon... 🍿';
  }
}
function nextRound(){
  if(G.mode === 'guest') return;
  startRound(pickTheme());
}
function confetti(){
  const glyphs = ['✨','💖','⭐','💜','💛','🌟'];
  for(let i=0;i<50;i++){
    const c = document.createElement('div');
    c.className = 'confetti';
    c.textContent = glyphs[Math.floor(Math.random()*glyphs.length)];
    c.style.left = Math.random()*100 + 'vw';
    c.style.animationDuration = (2.5 + Math.random()*2.5) + 's';
    c.style.animationDelay = (Math.random()*1) + 's';
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 6000);
  }
}

/* ---------------- leaving ---------------- */
function leaveToHome(msg){
  if(G.mode === 'guest' || G.mode === 'host'){
    try{ NET.send({ t:'bye', from: ME.id }); }catch(e){}
    NET.leave();
  }
  World.exit();
  stopTimers();
  G.mode = null; G.phase = 'home'; G.roster = []; G.pro = false;
  initHome();
  if(msg) toast(msg, 3600);
}

/* ---------------- lobby ---------------- */
function renderLobby(){
  $('lobbyCode').textContent = G.room || '';
  $('proBanner').style.display = G.pro ? '' : 'none';
  const link = location.origin + location.pathname + '?room=' + G.room;
  $('lobbyLink').value = link;
  $('lobbyPlayers').innerHTML = G.roster.map(p =>
    `<div class="lp"><div class="lpAvatar">${renderAvatar(p.id===ME.id ? (G.myOutfit||blankOutfit()) : (p.outfit||blankOutfit()), 'miniAvatar')}</div>
     <div class="lpName">${esc(p.name)}${p.id===ME.id?' (you)':''}</div>
     ${p.rank ? '<div class="lpRank">' + esc(p.rank) + '</div>' : ''}</div>`).join('');
  const isHost = G.mode === 'host';
  $('btnStartRound').style.display = isHost ? '' : 'none';
  $('lobbyWait').style.display = isHost ? 'none' : '';
  $('btnStartRound').disabled = false;
}
function copyLink(){
  const inp = $('lobbyLink');
  inp.select(); inp.setSelectionRange(0, 200);
  try{ navigator.clipboard.writeText(inp.value); toast('Link copied! Send it to your friends 💌'); }
  catch(e){ document.execCommand('copy'); toast('Link copied!'); }
}

/* ---------------- boot ---------------- */
function boot(){
  if(typeof STYLE_WARDROBE !== 'undefined') mergeWardrobe(STYLE_WARDROBE);
  initHome();
  $('btnFree').addEventListener('click', startFreeplay);
  $('btnSolo').addEventListener('click', startSolo);
  $('btnHost').addEventListener('click', hostGame);
  $('btnJoin').addEventListener('click', joinGame);
  $('btnStartRound').addEventListener('click', () => { $('btnStartRound').disabled = true; startRound(pickTheme()); });
  $('btnCopyLink').addEventListener('click', copyLink);
  $('btnDone').addEventListener('click', markDone);
  $('btnExitWorld').addEventListener('click', () => leaveToHome());
  $('btnQuitShow').addEventListener('click', () => leaveToHome('You left the show. Your stars are safe! ⭐'));
  $('btnNextRound').addEventListener('click', nextRound);
  document.querySelectorAll('.btnLeave').forEach(b => b.addEventListener('click', () => leaveToHome()));
  window.addEventListener('beforeunload', () => { if(G.mode==='guest'||G.mode==='host') NET.send({ t:'bye', from: ME.id }); });
  const rehello = () => {
    if(G.mode === 'guest' && G.room){
      G.hostSeen = Date.now();
      NET.send({ t:'hello', from: ME.id, name: ME.name, rank: myRankTitle(), stars: getStars() });
    }
  };
  NET.onReconnect = rehello;
  document.addEventListener('visibilitychange', () => { if(!document.hidden) rehello(); });
}
function mergeWardrobe(gen){
  Object.keys(gen).forEach(cat => {
    if(!WARDROBE[cat]) return;
    gen[cat].forEach(it => {
      if(!it || !it.id || !it.svg) return;
      if(WARDROBE[cat].some(x => x.id === it.id)) return;
      if(!Array.isArray(it.tags)) it.tags = [];
      WARDROBE[cat].push(it);
    });
  });
}
document.addEventListener('DOMContentLoaded', boot);
