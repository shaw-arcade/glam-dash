"use strict";
/* ============ GLAM DASH: the walkable boutique ============
   A long boutique hall. Your mannequin runs to racks and taps
   items to wear them (walk-up equipping), stands on floor pads
   to dye skin, visits the Dye Studio to recolor the last thing
   worn, and unlocks the VIP Boutique with cash. Bots wander,
   shop, and dress themselves when you play alone. */

const World = (() => {

  const SPEED = 470;              // px/s
  const STAND_W = 92;
  const PAD_W = 62;
  const SECTION_GAP = 150;

  const PREMIUM = {               // id -> {price, cat}
    'royal-cape-gown':  { price: 900, cat: 'dresses' },
    'mermaid-gown':     { price: 700, cat: 'dresses' },
    'fairy-wings':      { price: 600, cat: 'accessories' },
    'sparkle-blazer':   { price: 500, cat: 'accessories' },
    'royal-tiara':      { price: 400, cat: 'hats' },
    'witch-hat':        { price: 350, cat: 'hats' },
    'cowboy-boots':     { price: 300, cat: 'shoes' },
    'star-backpack':    { price: 300, cat: 'accessories' },
    'star-sunnies':     { price: 250, cat: 'accessories' },
    'spiky-mohawk':     { price: 250, cat: 'hair' },
  };
  const isPremium = id => !!PREMIUM[id];

  const CROPS = {
    hair:'25 0 150 190', tops:'35 80 130 145', bottoms:'30 165 140 245',
    dresses:'15 80 170 300', shoes:'25 300 150 115', hats:'25 0 150 100',
  };
  const SLOT_CROPS = {
    glasses:'50 25 100 70', earrings:'50 35 100 70', necklace:'50 75 100 75',
    bag:'40 85 130 165', extra:'10 75 180 140', outer:'35 85 130 160',
    lips:'55 30 90 75', blush:'55 30 90 75', eyes:'55 30 90 75', freckles:'55 30 90 75',
  };

  const W = {
    built: false, width: 0,
    stands: [],          // {x, kind:'item'|'skin'|'dye'|'pattern', cat, id, color, pid, el}
    sections: [],        // {key, label, x}
    player: { x: 240, targetX: 240, facing: 1, el: null, action: null, padAt: null },
    bots: [],            // {id, name, outfit, el, x, targetX, facing, plan, planIdx, nextThink, wander}
    raf: null, lastT: 0,
    camX: 0, active: false, freeplay: false,
    armId: null, armUntil: 0,   // premium purchase arming
    api: null,           // callbacks into game.js
  };

  const wrap = () => document.getElementById('worldWrap');
  const scroll = () => document.getElementById('worldScroll');

  /* ---------------- build ---------------- */
  function thumbSvg(it, cat){
    const vb = SLOT_CROPS[it.slot] || CROPS[cat] || '10 0 180 420';
    const tdefs = newDefs();
    const back = renderItemBack(it, it.defaultColor, null, tdefs);
    const front = renderItem(it, it.defaultColor, null, tdefs);
    const defsStr = tdefs.size ? `<defs>${[...tdefs.values()].join('')}</defs>` : '';
    return `<svg viewBox="${vb}">${defsStr}${back}<g opacity="0.2">${bodySvg('#8a80a8')}${cat==='makeup'?faceSvg():''}</g>${front}</svg>`;
  }

  function build(api){
    if(W.built){ W.api = api; return; }
    W.api = api; W.built = true;
    const sc = scroll();
    let x = 330;
    const addSection = (key, label) => {
      W.sections.push({ key, label, x });
      const s = document.createElement('div');
      s.className = 'wSign';
      s.style.left = x + 'px';
      s.textContent = label;
      sc.appendChild(s);
      x += 120;
    };
    const addItemStand = (cat, it) => {
      const el = document.createElement('div');
      const prem = isPremium(it.id);
      el.className = 'stand' + (prem ? ' vip' : '');
      el.style.left = x + 'px';
      el.innerHTML = `<div class="standThumb">${thumbSvg(it, cat)}</div>
        <div class="standName">${it.name}</div>
        ${prem ? `<div class="priceTag" data-tag="${it.id}">🔒 ${PREMIUM[it.id].price} 💰</div>` : ''}
        <div class="wornTick" data-tick="${it.id}">✔</div>`;
      const stand = { x: x + STAND_W/2 - 8, kind:'item', cat, id: it.id, el };
      el.addEventListener('click', ev => { ev.stopPropagation(); walkTo(stand.x, () => W.api.standAction(stand)); });
      sc.appendChild(el);
      W.stands.push(stand);
      x += STAND_W;
    };
    const addPad = (kind, val, cls, style, label) => {
      const el = document.createElement('div');
      el.className = 'wPad ' + cls;
      el.style.left = x + 'px';
      if(style) el.setAttribute('style', el.getAttribute('style') + ';' + style);
      if(label) el.innerHTML = `<span>${label}</span>`;
      const pad = { x: x + PAD_W/2 - 6, kind, el };
      if(kind === 'skin') pad.color = val;
      if(kind === 'dye') pad.color = val;
      if(kind === 'pattern') pad.pid = val;
      el.addEventListener('click', ev => { ev.stopPropagation(); walkTo(pad.x, () => triggerPad(pad)); });
      sc.appendChild(el);
      W.stands.push(pad);
      x += PAD_W;
    };

    // spawn corner: big mirror
    const mirror = document.createElement('div');
    mirror.className = 'wMirror';
    mirror.style.left = '110px';
    sc.appendChild(mirror);

    addSection('spa', '🎨 SKIN SPA');
    SKINS.forEach(s => addPad('skin', s, 'skinPad', 'background:' + s));
    x += SECTION_GAP;

    addSection('hair', '💇 HAIR SALON');
    WARDROBE.hair.filter(i => !isPremium(i.id)).forEach(i => addItemStand('hair', i));
    x += SECTION_GAP;

    addSection('dresses', '👗 DRESSES');
    WARDROBE.dresses.filter(i => !isPremium(i.id)).forEach(i => addItemStand('dresses', i));
    x += SECTION_GAP;

    addSection('tops', '👚 TOPS');
    WARDROBE.tops.forEach(i => addItemStand('tops', i));
    x += SECTION_GAP;

    addSection('bottoms', '👖 BOTTOMS');
    WARDROBE.bottoms.forEach(i => addItemStand('bottoms', i));
    x += SECTION_GAP;

    addSection('shoes', '👟 SHOES');
    WARDROBE.shoes.filter(i => !isPremium(i.id)).forEach(i => addItemStand('shoes', i));
    x += SECTION_GAP;

    addSection('hats', '👒 HATS');
    WARDROBE.hats.filter(i => !isPremium(i.id)).forEach(i => addItemStand('hats', i));
    x += SECTION_GAP;

    addSection('extras', '👜 EXTRAS');
    WARDROBE.accessories.filter(i => !isPremium(i.id)).forEach(i => addItemStand('accessories', i));
    x += SECTION_GAP;

    addSection('makeup', '💄 MAKEUP');
    WARDROBE.makeup.forEach(i => addItemStand('makeup', i));
    x += SECTION_GAP;

    addSection('dye', '🖌 DYE STUDIO');
    COLORS.forEach(c => addPad('dye', c, 'dyePad', 'background:' + c));
    addPad('pattern', null, 'patPad solid', '', 'Solid');
    addPad('pattern', 'dots', 'patPad', '', '•');
    addPad('pattern', 'stripes', 'patPad', '', '⁄');
    addPad('pattern', 'stars', 'patPad', '', '★');
    addPad('pattern', 'hearts', 'patPad', '', '♥');
    addPad('pattern', 'zigzag', 'patPad', '', '∿');
    x += SECTION_GAP;

    addSection('vip', '💎 VIP BOUTIQUE');
    Object.keys(PREMIUM).forEach(id => {
      const it = findItem(PREMIUM[id].cat, id);
      if(it) addItemStand(PREMIUM[id].cat, it);
    });

    W.width = x + 420;
    sc.style.width = W.width + 'px';

    // player doll
    const p = document.createElement('div');
    p.className = 'doll player';
    p.innerHTML = `<div class="dollFlip"><div class="dollSvg"></div></div><div class="dollName me">you</div>`;
    sc.appendChild(p);
    W.player.el = p;

    // floor tap-to-move
    wrap().addEventListener('click', ev => {
      if(!W.active) return;
      const rect = wrap().getBoundingClientRect();
      const wx = ev.clientX - rect.left + W.camX;
      walkTo(wx, null);
    });
    // keyboard
    document.addEventListener('keydown', ev => {
      if(!W.active) return;
      if(ev.key === 'ArrowLeft'){ W.player.targetX = Math.max(60, W.player.x - 4000); W.player.action = null; }
      if(ev.key === 'ArrowRight'){ W.player.targetX = Math.min(W.width - 60, W.player.x + 4000); W.player.action = null; }
    });
    document.addEventListener('keyup', ev => {
      if(!W.active) return;
      if(ev.key === 'ArrowLeft' || ev.key === 'ArrowRight'){ W.player.targetX = W.player.x; }
    });

    buildRibbon();
  }

  function buildRibbon(){
    const rib = document.getElementById('worldRibbon');
    rib.innerHTML = W.sections.map(s =>
      `<button class="ribBtn" data-x="${s.x}">${s.label}</button>`).join('');
    rib.querySelectorAll('.ribBtn').forEach(b => b.addEventListener('click', () => {
      walkTo(+b.dataset.x + 70, null);
    }));
  }

  /* ---------------- movement ---------------- */
  function walkTo(wx, action){
    W.player.targetX = Math.max(60, Math.min(W.width - 60, wx));
    if(Math.abs(W.player.targetX - W.player.x) <= 3 && action){
      W.player.action = null;
      action();                      // already standing here
      return;
    }
    W.player.action = action || null;
  }

  function triggerPad(pad){
    if(pad.kind === 'skin') W.api.skinAction(pad.color);
    if(pad.kind === 'dye') W.api.dyeAction(pad.color);
    if(pad.kind === 'pattern') W.api.patternAction(pad.pid);
    sparkleAt(pad.x);
  }

  function sparkleAt(wx){
    const sc = scroll();
    for(let i=0;i<5;i++){
      const s = document.createElement('div');
      s.className = 'wSpark';
      s.textContent = '✨';
      s.style.left = (wx - 20 + Math.random()*40) + 'px';
      s.style.bottom = (12 + Math.random()*30) + '%';
      s.style.animationDelay = (Math.random()*0.2) + 's';
      sc.appendChild(s);
      setTimeout(() => s.remove(), 1100);
    }
  }

  /* interval-driven loop (~30fps): keeps working in throttled/background
     tabs and embedded webviews where requestAnimationFrame stalls */
  function step(){
    if(!W.active) return;
    const t = Date.now();
    const dt = Math.min(0.06, (t - W.lastT) / 1000 || 0.033);
    W.lastT = t;
    movDoll(W.player, dt, true);
    W.bots.forEach(b => {
      botThink(b, t);
      movDoll(b, dt, false);
    });
    const vw = wrap().clientWidth;
    W.camX = Math.max(0, Math.min(W.width - vw, W.player.x - vw * 0.45));
    scroll().style.transform = `translateX(${-W.camX}px)`;
  }

  function movDoll(d, dt, isPlayer){
    const dx = d.targetX - d.x;
    const dist = Math.abs(dx);
    if(dist > 2){
      const mv = Math.min(dist, SPEED * (isPlayer ? 1 : 0.62) * dt);
      d.x += Math.sign(dx) * mv;
      d.facing = Math.sign(dx) || d.facing;
      d.el.classList.add('walking');
    } else {
      if(d.el.classList.contains('walking')){
        d.el.classList.remove('walking');
        if(isPlayer && d.action){ const a = d.action; d.action = null; a(); }
      }
    }
    d.el.style.left = d.x + 'px';
    const flip = d.el.querySelector('.dollFlip');
    if(flip) flip.style.transform = d.facing < 0 ? 'scaleX(-1)' : '';
  }

  /* ---------------- bots ---------------- */
  function spawnBots(list, themeTags){
    clearBots();
    const sc = scroll();
    list.forEach((b, i) => {
      const el = document.createElement('div');
      el.className = 'doll bot';
      el.innerHTML = `<div class="dollFlip"><div class="dollSvg"></div></div><div class="dollName">${b.name}</div>`;
      sc.appendChild(el);
      const bot = {
        id: b.id, name: b.name, el,
        outfit: blankOutfit(),
        x: 420 + i * 130, targetX: 420 + i * 130, facing: 1,
        plan: makePlan(themeTags), planIdx: 0, nextThink: Date.now() + 1500 + i * 2200,
      };
      renderDoll(bot);
      W.bots.push(bot);
    });
  }
  function clearBots(){
    W.bots.forEach(b => b.el.remove());
    W.bots = [];
  }
  function makePlan(themeTags){
    const plan = [{ kind:'skin', color: SKINS[Math.floor(Math.random()*SKINS.length)] }];
    const grab = cat => {
      const pool = WARDROBE[cat].filter(i => !isPremium(i.id));
      if(!pool.length) return null;
      if(themeTags && Math.random() < 0.75){
        const match = pool.filter(i => i.tags.some(t => themeTags.includes(t)));
        if(match.length) return match[Math.floor(Math.random()*match.length)];
      }
      return pool[Math.floor(Math.random()*pool.length)];
    };
    const add = (cat) => { const it = grab(cat); if(it) plan.push({ kind:'item', cat, id: it.id }); };
    add('hair');
    if(Math.random() < 0.55) add('dresses'); else { add('tops'); add('bottoms'); }
    add('shoes');
    if(Math.random() < 0.6) add('hats');
    if(Math.random() < 0.6) add('accessories');
    if(Math.random() < 0.5) add('makeup');
    return plan;
  }
  function botThink(b, t){
    if(t < b.nextThink) return;
    if(Math.abs(b.targetX - b.x) > 4) return;       // still walking
    const stepPlan = b.plan[b.planIdx];
    if(stepPlan){
      // walk to the station for this step, then equip on arrival
      let stand = null;
      if(stepPlan.kind === 'skin') stand = W.stands.find(s => s.kind === 'skin' && s.color === stepPlan.color);
      else stand = W.stands.find(s => s.kind === 'item' && s.id === stepPlan.id);
      if(stand){
        b.targetX = stand.x + (Math.random()*30 - 15);
        b.planIdx++;
        b.pendingEquip = stepPlan;
        b.nextThink = t + 800;
        return;
      }
      b.planIdx++;
      return;
    }
    if(b.pendingEquip){
      applyBotEquip(b, b.pendingEquip);
      b.pendingEquip = null;
      b.nextThink = t + 2600 + Math.random()*4200;
      return;
    }
    // wander
    b.targetX = 300 + Math.random() * (W.width - 700);
    b.nextThink = t + 5000 + Math.random()*6000;
  }
  function applyBotEquip(b, stepPlan){
    if(stepPlan.kind === 'skin'){ b.outfit.skin = stepPlan.color; }
    else {
      const it = findItem(stepPlan.cat, stepPlan.id);
      if(!it) return;
      const wear = { id: it.id, color: COLORS[Math.floor(Math.random()*COLORS.length)] };
      if(Math.random() < 0.2) wear.pattern = Object.keys(PATTERNS)[Math.floor(Math.random()*5)];
      if(stepPlan.cat === 'hair') b.outfit.hair = wear;
      else if(stepPlan.cat === 'tops'){ b.outfit.top = wear; b.outfit.dress = null; }
      else if(stepPlan.cat === 'bottoms'){ b.outfit.bottom = wear; b.outfit.dress = null; }
      else if(stepPlan.cat === 'dresses'){ b.outfit.dress = wear; b.outfit.top = null; b.outfit.bottom = null; }
      else if(stepPlan.cat === 'shoes') b.outfit.shoes = wear;
      else if(stepPlan.cat === 'hats') b.outfit.hat = wear;
      else if(stepPlan.cat === 'accessories') b.outfit.acc[it.slot] = wear;
      else if(stepPlan.cat === 'makeup') b.outfit.makeup[it.slot] = wear;
    }
    renderDoll(b);
    sparkleAt(b.x);
  }
  function botOutfit(id){
    const b = W.bots.find(x => x.id === id);
    return b ? b.outfit : null;
  }

  /* ---------------- doll rendering ---------------- */
  function renderDoll(d){
    const target = d.el.querySelector('.dollSvg');
    if(target) target.innerHTML = renderAvatar(d.outfit || blankOutfit(), 'worldAvatar');
  }
  function renderPlayer(outfit){
    W.player.outfit = outfit;
    renderDoll(W.player);
  }
  function refreshTicks(outfit, unlocked, cash){
    // worn checkmarks
    document.querySelectorAll('.wornTick').forEach(el => el.classList.remove('show'));
    const mark = wear => {
      if(!wear) return;
      const el = document.querySelector(`.wornTick[data-tick="${wear.id}"]`);
      if(el) el.classList.add('show');
    };
    mark(outfit.hair); mark(outfit.top); mark(outfit.bottom); mark(outfit.dress);
    mark(outfit.shoes); mark(outfit.hat);
    Object.values(outfit.acc).forEach(mark);
    Object.values(outfit.makeup).forEach(mark);
    // premium tags
    document.querySelectorAll('.priceTag').forEach(el => {
      const id = el.dataset.tag;
      if(unlocked.includes(id)){ el.textContent = '✔ OWNED'; el.classList.add('owned'); }
      else {
        el.textContent = '🔒 ' + PREMIUM[id].price + ' 💰';
        el.classList.toggle('afford', cash >= PREMIUM[id].price);
      }
    });
  }

  /* ---------------- lifecycle ---------------- */
  function enter(opts){
    W.freeplay = !!opts.freeplay;
    W.active = true;
    W.player.x = 240; W.player.targetX = 240; W.player.action = null;
    W.camX = 0; W.armId = null;
    renderPlayer(opts.outfit);
    W.lastT = Date.now();
    clearInterval(W.raf);
    W.raf = setInterval(step, 33);
  }
  function exit(){
    W.active = false;
    clearInterval(W.raf);
    clearBots();
  }

  return {
    build, enter, exit, spawnBots, clearBots, botOutfit, renderPlayer, refreshTicks,
    sparkleAt: () => sparkleAt(W.player.x),
    PREMIUM, isPremium,
    arm(id, ms){ W.armId = id; W.armUntil = Date.now() + (ms || 3500); },
    armed(id){ return W.armId === id && Date.now() < W.armUntil; },
    disarm(){ W.armId = null; },
    playerX(){ return W.player.x; },
    _W: W,     // debug/testing access
  };
})();
