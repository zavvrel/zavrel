import { BRAWLERS } from '../data/brawlers.js';
import { MAPS } from '../data/maps.js';
import { cardDetail } from '../systems/chests.js';
import { ICONS, INFO } from '../data/brawlerInfo.js';

let viewing = 0, selectedIdx = 0;
function iconSvg(b, big = false) {
  return `<svg class="bicon${big ? ' big' : ''}" viewBox="0 0 24 24" style="--c:${b.color}">${ICONS[b.id] ?? ''}</svg>`;
}

// The read on a brawler: portrait, blurb, how the super works, a tip — and SELECT.
function paintBrawlerDetail(b, i, chooseBrawler, isSel = false, onBrawl = null) {
  viewing = i;
  if (isSel) selectedIdx = i;
  const info = INFO[b.id] ?? { about: b.blurb, super: '', tip: '' };
  const selected = i === selectedIdx;
  $('brawlerDetail').innerHTML = `
    <div class="detailTop" style="--c:${b.color}">
      ${iconSvg(b, true)}
      <div><h2>${b.name}</h2><p class="role" style="color:${b.color}">${b.role}</p></div>
    </div>
    <p class="detailAbout">${info.about}</p>
    <p class="detailSuper"><span class="key">E</span> ${info.super}</p>
    <p class="detailTip">${info.tip}</p>
    <div class="previewWrap"><canvas id="brawlerPreview" width="520" height="220"></canvas><span class="previewTag" id="previewTag">ATTACK</span></div>
    <div class="detailStats">
      ${statRow('HP', b.stats.hp, b.color)}${statRow('SPD', b.stats.speed, b.color)}${statRow('RNG', b.stats.range, b.color)}
    </div>
    <button class="menuBtn detailSelect" id="detailSelect">${selected ? 'BRAWL AS ' + b.name : 'SELECT ' + b.name}</button>`;
  $('detailSelect').addEventListener('click', () => { if (selected) onBrawl?.(); else chooseBrawler(viewing); });
  startPreview(b);
}

const $ = id => document.getElementById(id);
const BANISH_LIMIT = 3;

function statRow(label, value, color) {
  return `<div class="stat"><span>${label}</span><i><b style="width:${Math.round(value * 100)}%;background:${color}"></b></i></div>`;
}

const CLASSES = [
  ['TANKS', ['grizz', 'bram', 'wren', 'puff']],
  ['SNIPERS', ['pip', 'quill', 'hornet']],
  ['ASSASSINS', ['thorn', 'sable', 'nix']],
  ['SPECIALISTS', ['jolt', 'cinder', 'moss', 'fern', 'trill']],
];

// ---- animated preview in the detail panel: the brawler's shots, then their super, on loop
let prevRaf = null;
function startPreview(b) {
  cancelAnimationFrame(prevRaf);
  const cv = $('brawlerPreview');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const hero = { x: W * 0.16, y: H * 0.58 };
  const dummies = [{ x: W * 0.66, y: H * 0.34 }, { x: W * 0.8, y: H * 0.62 }, { x: W * 0.58, y: H * 0.8 }];
  let shots = [], parts = [], rings = [], beams = [], sched = [], phase = 0, t = 0, last = performance.now(), tri = null, sac = 0;
  const every = (dt, n, fn) => { for (let i = 0; i < n; i++) sched.push({ at: i * dt, fn }); };
  const shot = (a, sp, o = {}) => shots.push({ x: hero.x + 14, y: hero.y, a, sp, curve: o.curve || 0, home: o.home || null, size: o.size || 4, lob: o.lob || 0, sx: hero.x + 14, sy: hero.y, t: 0, life: o.life || 1.15, col: o.col || null });
  const burst = (x, y, n, col) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 30 + Math.random() * 110; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: .35 + Math.random() * .4, col }); } };
  const ring = (x, y, r, col, w = 2.5) => rings.push({ x, y, r: 2, max: r, t: 0, life: .5, col, w });
  const volley = (angles, sp, o = {}) => angles.forEach(a => shot(a, sp, o));

  function attackDemo() {
    const C = b.color;
    switch (b.id) {
      case 'grizz': every(.45, 3, () => volley([-.28, -.14, 0, .14, .28], 270, { size: 5 })); break;
      case 'pip': every(.6, 3, () => shot(0, 440, { size: 7 })); break;
      case 'jolt': every(.14, 9, () => shot((Math.random() - .5) * .16, 310, { size: 3.5 })); break;
      case 'cinder': every(.5, 3, () => shot(-0.1 + Math.random() * .2, 300, { lob: 1, size: 6 })); break;
      case 'thorn': every(.5, 3, () => volley([-.13, 0, .13], 330, { size: 4.5, life: .5 })); break;
      case 'moss': every(.5, 3, () => volley([-.1, .1], 250, { size: 4.5 })); break;
      case 'sable': every(.55, 3, () => shot(0, 320, { size: 8, life: .7 })); break;
      case 'wren': every(.6, 3, () => volley([-.07, .07], 210, { size: 6.5 })); break;
      case 'nix': every(.3, 4, () => shot((Math.random() - .5) * .1, 400, { size: 3.5 })); break;
      case 'quill': every(.7, 3, () => [-0.16, 0, 0.16].forEach(off => shot(off, 360, { size: 4, home: off ? { x: hero.x + 230, y: hero.y } : null }))); break;
      case 'bram': every(.65, 3, () => shot(0, 190, { size: 9 })); break;
      case 'fern': every(.45, 3, () => volley([-.09, .09], 230, { size: 4 })); break;
      case 'puff': every(1.15, 3, () => { sac = 0.01; sched.push({ at: .95, fn: () => { sac = 0; shot(0, 300, { size: 11, life: .8 }); ring(hero.x + 16, hero.y, 30, C, 3); burst(hero.x + 16, hero.y, 10, C); } }); }); break;
      case 'hornet': every(.65, 3, () => [-0.3, 0, 0.3].forEach(off => shot(off, 230, { size: 6, curve: Math.sign(off) * 1.5, home: off ? { x: hero.x + 240, y: hero.y } : null }))); break;
      case 'trill': every(1.1, 2, () => { const tx = W * .62, ty = H * .3 + Math.random() * H * .4; shot(Math.atan2(ty - hero.y, tx - hero.x), 320, { lob: 1, size: 7, life: 1.3 }); sched.push({ at: .32, fn: () => { tri = [{ x: hero.x, y: hero.y }, { x: tx, y: ty }]; } }); }); break;
      default: every(.5, 3, () => shot(0, 300));
    }
  }

  function superDemo() {
    const C = b.color, hx = hero.x, hy = hero.y;
    switch (b.id) {
      case 'grizz': ring(hx, hy, 95, C, 5); burst(hx, hy, 26, C); break;
      case 'pip': beams.push({ x1: hx, y1: hy, x2: W - 8, y2: hy, t: 0, life: .4, col: C, w: 7 }); burst(W * .7, hy, 12, C); break;
      case 'jolt': ring(hx, hy, 60, C, 3); dummies.forEach(d => beams.push({ x1: hx, y1: hy, x2: d.x, y2: d.y, t: 0, life: .3, col: C, w: 2.5, jag: true })); break;
      case 'cinder': dummies.forEach((d, i) => sched.push({ at: i * .16, fn: () => { shot(Math.atan2(d.y - 20, d.x - (hx + 14)) * 0 + -0.9, 340, { lob: 1, size: 7 }); shots[shots.length - 1].tx = d.x; shots[shots.length - 1].ty = d.y; } })); break;
      case 'thorn': beams.push({ x1: hx, y1: hy, x2: hx + 210, y2: hy - 14, t: 0, life: .35, col: C, w: 6 }); burst(hx + 200, hy - 10, 14, C); break;
      case 'moss': ring(hx, hy, 80, C, 4); burst(hx, hy - 8, 16, '#7de08a'); break;
      case 'sable': beams.push({ arc: true, x: hx + 60, y: hy, r: 58, t: 0, life: .35, col: C, w: 6 }); break;
      case 'wren': for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; ring(hx + 190 + Math.cos(a) * 40, hy + Math.sin(a) * 40, 9, C, 2); } burst(hx + 190, hy, 12, C); break;
      case 'nix': beams.push({ x1: hx - 10, y1: hy + 16, x2: hx + 200, y2: hy - 24, t: 0, life: .35, col: C, w: 3, jag: true }); break;
      case 'quill': [-26, 0, 26].forEach(dy => beams.push({ x1: hx, y1: hy + dy, x2: W - 8, y2: hy + dy, t: 0, life: .4, col: C, w: 5 })); break;
      case 'bram': ring(hx + 130, hy, 85, C, 5); burst(hx + 130, hy, 20, C); break;
      case 'fern': ring(hx + 170, hy, 75, C, 4); burst(hx + 170, hy, 18, '#8fe388'); break;
      case 'puff': for (let i = 0; i < 8; i++) shot(i / 8 * 6.28, 240, { size: 6, curve: .9 }); ring(hx, hy, 55, b.trim, 3); break;
      case 'hornet': sched.push({ at: 0, fn: () => shot(0, 210, { size: 6, curve: 2.6, life: 1.6 }) }); break;
      case 'trill': { const pts = [dummies[0], dummies[1], dummies[2]]; pts.forEach((d, i) => sched.push({ at: i * .4, fn: () => { ring(d.x, d.y, 34, C, 4); burst(d.x, d.y, 16, C); } })); tri = [{ x: hx, y: hy }, ...pts.map(d => ({ x: d.x, y: d.y }))]; } break;
      default: ring(hx, hy, 70, C, 4);
    }
  }

  function frame(now) {
    const cv2 = $('brawlerPreview');
    if (!cv2 || !$('selectScreen').classList.contains('show')) return;   // stop when the panel closes
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    if (t > 3.4) { t = 0; phase = 1 - phase; shots = []; parts = []; rings = []; beams = []; sched = []; tri = null; sac = 0; $('previewTag').textContent = phase ? 'SUPER' : 'ATTACK'; (phase ? superDemo : attackDemo)(); }
    for (let i = sched.length - 1; i >= 0; i--) if (t >= sched[i].at) { const f = sched[i].fn; sched.splice(i, 1); f(); }
    if (sac > 0) sac = Math.min(1, sac + dt / .95);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.045)';
    ctx.beginPath(); ctx.ellipse(W / 2, H / 2, W * .46, H * .42, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.5; ctx.stroke();
    // dummies
    for (const d of dummies) { ctx.fillStyle = '#5b6472'; ctx.beginPath(); ctx.arc(d.x, d.y, 11, 0, 6.29); ctx.fill(); ctx.fillStyle = '#ffd7d7'; ctx.fillRect(d.x - 5, d.y - 17, 10, 3); }
    // triangle lines (trill)
    if (tri && tri.length > 1) {
      ctx.strokeStyle = b.trim; ctx.lineWidth = 3; ctx.globalAlpha = .85;
      ctx.beginPath();
      if (tri.length === 2) { ctx.moveTo(tri[0].x, tri[0].y); ctx.lineTo(tri[1].x, tri[1].y); }
      else { ctx.moveTo(tri[0].x, tri[0].y); tri.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.closePath(); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    // beams
    for (let i = beams.length - 1; i >= 0; i--) {
      const bm = beams[i]; bm.t += dt;
      ctx.strokeStyle = bm.col; ctx.globalAlpha = Math.max(0, 1 - bm.t / bm.life); ctx.lineWidth = bm.w; ctx.lineCap = 'round';
      ctx.beginPath();
      if (bm.arc) ctx.arc(bm.x, bm.y, bm.r, -1.1, 0.7);
      else if (bm.jag) { ctx.moveTo(bm.x1, bm.y1); const n = 5; for (let k = 1; k < n; k++) { const u = k / n; ctx.lineTo(bm.x1 + (bm.x2 - bm.x1) * u + (Math.random() - .5) * 16, bm.y1 + (bm.y2 - bm.y1) * u + (Math.random() - .5) * 16); } ctx.lineTo(bm.x2, bm.y2); }
      else { ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); }
      ctx.stroke(); ctx.globalAlpha = 1;
      if (bm.t > bm.life) beams.splice(i, 1);
    }
    // shots
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; s.t += dt;
      if (s.curve) s.a += s.curve * dt * (s.t < s.life * .45 ? 1 : -0.6);
      if (s.home) {
        const want = Math.atan2(s.home.y - s.y, s.home.x - s.x);
        let diff = want - s.a; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
        s.a += Math.max(-3.4 * dt, Math.min(3.4 * dt, diff));
      }
      if (s.lob) {
        const k = Math.min(1, s.t / .55);
        const tx = s.tx ?? (s.sx + Math.cos(s.a) * 220), ty = s.ty ?? (s.sy + Math.sin(s.a) * 150);
        s.x = s.sx + (tx - s.sx) * k; s.y = s.sy + (ty - s.sy) * k;
        const lift = Math.sin(Math.min(1, k) * Math.PI) * 42;
        ctx.fillStyle = s.col || b.color; ctx.beginPath(); ctx.arc(s.x, s.y - lift, s.size, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(s.x, s.y, s.size * .8, s.size * .35, 0, 0, 6.29); ctx.fill();
        if (k >= 1) { ring(tx, ty, 26, b.color, 3); burst(tx, ty, 12, b.color); shots.splice(i, 1); }
        continue;
      }
      s.x += Math.cos(s.a) * s.sp * dt; s.y += Math.sin(s.a) * s.sp * dt;
      ctx.fillStyle = s.col || b.color; ctx.beginPath(); ctx.arc(s.x, s.y, s.size, 0, 6.29); ctx.fill();
      ctx.globalAlpha = .35; ctx.beginPath(); ctx.arc(s.x - Math.cos(s.a) * 8, s.y - Math.sin(s.a) * 8, s.size * .6, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1;
      for (const d of dummies) if (Math.hypot(s.x - d.x, s.y - d.y) < 13 + s.size) { burst(s.x, s.y, 7, b.color); shots.splice(i, 1); break; }
      if (shots.includes(s) && (s.t > s.life || s.x > W + 20 || s.x < -20 || s.y < -20 || s.y > H + 20)) shots.splice(i, 1);
    }
    // particles + rings
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; ctx.globalAlpha = Math.max(0, 1 - p.t / p.life); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1; if (p.t > p.life) parts.splice(i, 1); }
    for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt; const k = r.t / r.life; ctx.globalAlpha = Math.max(0, 1 - k); ctx.strokeStyle = r.col; ctx.lineWidth = r.w; ctx.beginPath(); ctx.arc(r.x, r.y, 2 + (r.max - 2) * k, 0, 6.29); ctx.stroke(); ctx.globalAlpha = 1; if (k >= 1) rings.splice(i, 1); }
    // hero (+ puff sac)
    ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(hero.x, hero.y, 13, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(hero.x, hero.y, 13, 0, 6.29); ctx.stroke();
    if (sac > 0) { ctx.fillStyle = b.trim; ctx.globalAlpha = .85; ctx.beginPath(); ctx.arc(hero.x, hero.y - 16, 4 + sac * 11, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1; }
    prevRaf = requestAnimationFrame(frame);
  }
  attackDemo();
  $('previewTag').textContent = 'ATTACK';
  prevRaf = requestAnimationFrame(frame);
}


function buildBrawlerCards(brawlerIndex, chooseBrawler, showDetail = null) {
  viewing = brawlerIndex;
  const cardHtml = (b, i) => `
    <div class="card${i === brawlerIndex ? ' sel' : ''}" data-i="${i}">
      <div class="disc" style="--c:${b.color}">${iconSvg(b)}</div>
      <h2>${b.name}</h2>
      <p class="role" style="color:${b.color}">${b.role}</p>
      <p class="blurb dim">${b.blurb}</p>
      ${statRow('HP', b.stats.hp, b.color)}
      ${statRow('SPD', b.stats.speed, b.color)}
      ${statRow('RNG', b.stats.range, b.color)}
    </div>`;
  $('brawlers').innerHTML = CLASSES.map(([cls, ids]) => `
    <div class="roleHead">${cls}</div>
    ${ids.map(id => { const i = BRAWLERS.findIndex(b => b.id === id); return cardHtml(BRAWLERS[i], i); }).join('')}
  `).join('');
  $('brawlers').querySelectorAll('.card').forEach(card => card.addEventListener('click', () => chooseBrawler(Number(card.dataset.i))));   // click = select: ring + detail follow
  const sel = $('brawlers').querySelector('.card.sel');
  if (sel) sel.scrollIntoView({ block: 'nearest' });
}

function buildMapTabs(mapIndex, chooseMap) {
  $('mapRow').innerHTML = MAPS.map((m, i) => `
    <button class="map-tab${i === mapIndex ? ' sel' : ''}" type="button" data-i="${i}">${m.name} <small>${m.ax * 2} × ${m.az * 2}</small></button>`).join('');
  $('mapRow').querySelectorAll('.map-tab').forEach(tab => tab.addEventListener('click', () => chooseMap(Number(tab.dataset.i))));
}

function paintCards({ banish, fresh, cardChoices, run, brawler, isTouch, chooseCard }) {
  const remaining = BANISH_LIMIT - run.banned.length;
  $('reroll').textContent = 'REROLL · ' + run.rerolls;
  $('reroll').disabled = banish || !run.rerolls || fresh.length < cardChoices.length;
  $('banish').disabled = !fresh.length || !remaining;
  $('banish').textContent = banish ? 'CANCEL' : 'BANISH · ' + remaining;
  $('banish').setAttribute('aria-pressed', String(banish));
  $('cardHint').textContent = banish ? 'Replace one card and exclude it for this run' :
    isTouch ? 'Tap a card to choose' : 'Pick one · 1 to ' + cardChoices.length + ' or click';
  $('cardRow').innerHTML = cardChoices.map((u, i) => `
    <button class="pick ${u.rarity}" data-i="${i}">
      <span class="num">${i + 1}</span>
      <h2>${u.name}</h2>
      <p>${u.desc}</p>
      <small>${cardDetail(u, run, brawler)}</small>
      <span class="rar">${banish ? 'BANISH' : u.rarity.toUpperCase()}</span>
    </button>`).join('');
  $('cardRow').querySelectorAll('.pick').forEach(btn => btn.addEventListener('click', () => chooseCard(Number(btn.dataset.i))));
}

export { buildBrawlerCards, buildMapTabs, paintCards, paintBrawlerDetail };
