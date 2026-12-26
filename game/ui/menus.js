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
const CAPS = {
  grizz: ['Shotgun: 5 pellets', 'SUPER: shockwave'], pip: ['One piercing slug', 'SUPER: rail beam'],
  jolt: ['Rapid arcing shots', 'SUPER: overdrive'], cinder: ['Lobbed pods burst', 'SUPER: meteor rain'],
  thorn: ['Triple burst', 'SUPER: bull rush'], moss: ['Twin seeds', 'SUPER: heal + ring'],
  sable: ['One heavy blade', 'SUPER: cull slash'], wren: ['Twin heavy pellets', 'SUPER: hedge ring'],
  nix: ['Fast blades', 'SUPER: shadow step'], quill: ['3 needles converge', 'SUPER: triple rails'],
  bram: ['One huge rock', 'SUPER: earthsplit'], fern: ['Twin seeds', 'SUPER: root + poison'],
  puff: ['Hold to charge, release to pop', 'SUPER: radial torpedoes'], hornet: ['Stingers curve in', 'SUPER: steer the scout'],
  trill: ['Blooms form a triangle', 'SUPER: mega bloom'],
};
// Animated preview, driven by the brawler's real fire data: pellet counts, spread,
// speeds, ranges, lob arcs and converge points all mirror the game (canvas-scaled).
function startPreview(b) {
  cancelAnimationFrame(prevRaf);
  const cv = $('brawlerPreview');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const C2 = b.color;
  const W = cv.width, H = cv.height, S = 15;                       // px per world unit
  const F = b.fire;
  const hero = { x: W * 0.14, y: H * 0.58 };
  const dummies = [{ x: W * 0.68, y: H * 0.3, hp: 100 }, { x: W * 0.82, y: H * 0.64, hp: 100 }, { x: W * 0.56, y: H * 0.82, hp: 100 }];
  const rangePx = Math.min(F.range * S, W - hero.x - 14);
  const spdPx = F.speed * S * 0.72;
  const meet = F.converge ? { x: hero.x + rangePx * 0.72, y: hero.y } : null;
  let shots = [], parts = [], rings = [], beams = [], sched = [], phase = 0, t = 0, last = performance.now(), tri = null, sac = 0, scout = null, heroAt = { ...hero };
  const shot = (a, o = {}) => shots.push({ x: heroAt.x + 13, y: heroAt.y, a, sp: o.sp ?? spdPx, curve: o.curve || 0, home: o.home || null, size: Math.max(5, o.size ?? F.size * S * 1.7), lob: o.lob || 0, tx: o.tx, ty: o.ty, sx: heroAt.x + 13, sy: heroAt.y, t: 0, life: o.life ?? (rangePx / spdPx) * 1.15, col: o.col || null });
  const burst = (x, y, n, col) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 30 + Math.random() * 120; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: .35 + Math.random() * .4, col }); } };
  const ring = (x, y, r, col, w = 2.5) => rings.push({ x, y, r: 2, max: r, t: 0, life: .55, col, w });
  const every = (dt, n, fn) => { for (let i = 0; i < n; i++) sched.push({ at: i * dt, fn }); };
  // the attack, exactly as fireBrawler lays it out: N pellets, (i/(N-1)-0.5)*spread
  function volley() {
    const n = F.pellets;
    for (let i = 0; i < n; i++) {
      const off = n > 1 ? (i / (n - 1) - 0.5) * F.spread : 0;
      if (F.lob || F.thrower) {
        const tx = dummies[i % 3].x, ty = dummies[i % 3].y;
        shot(Math.atan2(ty - heroAt.y, tx - heroAt.x), { lob: 1, tx, ty, life: 1.2 });
      } else shot(off, { home: meet && Math.abs(off) > 1e-4 ? meet : null, curve: meet && Math.abs(off) > 1e-4 ? Math.sign(off) * 0.35 : 0 });
    }
  }

  function attackDemo() {
    if (b.id === 'puff') {                                        // hold to swell (chargeUp), release to pop
      every(1.5, 2, () => { sac = 0.01; sched.push({ at: 1.15, fn: () => { const c = sac; sac = 0; shot(0, { size: F.size * S * (0.65 + c * 1.4) * 1.5, sp: F.speed * S, life: fLife() }); ring(heroAt.x + 16, heroAt.y, 8 + c * 30, b.trim, 3); burst(heroAt.x + 16, heroAt.y, 6 + Math.round(c * 10), b.color); } }); });
    } else if (b.id === 'trill') {                                // two blooms, then the triangle closes
      every(1.5, 2, () => { const d = dummies[Math.floor(Math.random() * 3)]; shot(Math.atan2(d.y - heroAt.y, d.x - heroAt.x), { lob: 1, tx: d.x, ty: d.y, life: 1.2, size: 7 }); sched.push({ at: .5, fn: () => { (tri ??= []).push({ x: d.x, y: d.y }); if (tri.length === 2) tri = [{ x: heroAt.x, y: heroAt.y }, ...tri]; } }); });
    } else {
      const dt = b.id === 'jolt' ? .16 : b.id === 'pip' ? .6 : F.cooldown * 0.9;
      every(dt, Math.max(2, Math.round(2.6 / dt)), volley);
    }
  }
  const fLife = () => (F.range / F.speed) * 1.1;

  // the super, drawn at its real size/shape (world units × S, capped to the canvas)
  function superDemo() {
    const C = b.color, hx = heroAt.x, hy = heroAt.y;
    const R = w => Math.min(w * S, W * 0.62);
    switch (b.id) {
      case 'grizz': ring(hx, hy, R(6.5), C, 5); burst(hx, hy, 26, C); dummies.forEach(d => { if (Math.hypot(d.x - hx, d.y - hy) < R(6.5)) burst(d.x, d.y, 8, '#ffd7d7'); }); break;
      case 'pip': beams.push({ x1: hx, y1: hy, x2: hx + R(20), y2: hy, t: 0, life: .45, col: C, w: 7 }); break;
      case 'jolt': ring(hx, hy, 42, C, 3); every(.13, 12, () => { const d = dummies[Math.floor(Math.random() * 3)]; beams.push({ x1: hx, y1: hy, x2: d.x, y2: d.y, t: 0, life: .22, col: C, w: 2.2, jag: true }); shot((Math.random() - .5) * .35, { size: 3.5 }); }); break;
      case 'cinder': dummies.forEach((d, i) => sched.push({ at: i * .18, fn: () => shot(-1.1, { lob: 1, tx: d.x, ty: d.y, life: 1.2, size: 7 }) })); break;
      case 'thorn': { const ex = hx + R(7.5), ey = hy - 12; beams.push({ x1: hx, y1: hy, x2: ex, y2: ey, t: 0, life: .3, col: C, w: 6 }); burst(ex, ey, 16, C); } break;
      case 'moss': ring(hx, hy, R(7), C, 4); for (let i = 0; i < 10; i++) parts.push({ x: hx + (Math.random() - .5) * 70, y: hy + 10, vx: 0, vy: -46, t: 0, life: 1, col: '#7de08a' }); break;
      case 'sable': beams.push({ arc: true, x: hx + 40, y: hy, r: R(5.4), t: 0, life: .35, col: C, w: 6 }); break;
      case 'wren': { const cx = hx + 170, cy = hy; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; ring(cx + Math.cos(a) * R(2.2), cy + Math.sin(a) * R(2.2), 10, C, 2.5); } burst(cx, cy, 12, C); } break;
      case 'nix': { const ex = hx + R(8), ey = hy - 18; beams.push({ x1: hx, y1: hy, x2: ex, y2: ey, t: 0, life: .4, col: C, w: 3, jag: true }); burst(ex, ey, 12, C); } break;
      case 'quill': [-0.28, 0, 0.28].forEach(off => beams.push({ x1: hx, y1: hy, x2: hx + Math.cos(off) * R(22), y2: hy + Math.sin(off) * R(22), t: 0, life: .45, col: C, w: 5 })); break;
      case 'bram': ring(hx + 120, hy, R(6), C, 5); burst(hx + 120, hy, 22, C); break;
      case 'fern': ring(hx + 160, hy, R(5.5), C, 4); dummies.forEach(d => parts.push({ x: d.x, y: d.y, vx: 0, vy: -22, t: 0, life: 1.4, col: '#8fe388' })); break;
      case 'puff': for (let i = 0; i < 6; i++) shot(i / 6 * 6.28 + .26, { size: 6, sp: 11 * S, curve: .8, life: .9 }); ring(hx, hy, 46, b.trim, 3); break;
      case 'hornet': scout = { x: hx + 16, y: hy, a: 0, t: 0 }; break;
      case 'trill': { tri = [{ x: hx, y: hy }, ...dummies.map(d => ({ x: d.x, y: d.y }))]; dummies.forEach((d, i) => sched.push({ at: i * .45, fn: () => { ring(d.x, d.y, 36, C, 4); burst(d.x, d.y, 16, C); } })); } break;
      default: ring(hx, hy, 70, C, 4);
    }
  }

  function frame(now) {
    if (!$('brawlerPreview') || !$('selectScreen').classList.contains('show')) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    if (t > 3.4) { t = 0; phase = 1 - phase; dummies.forEach(d => d.hp = 100); shots = []; parts = []; rings = []; beams = []; sched = []; tri = null; sac = 0; scout = null; heroAt = { ...hero }; $('previewTag').textContent = phase ? 'SUPER' : 'ATTACK'; (phase ? superDemo : attackDemo)(); }
    for (let i = sched.length - 1; i >= 0; i--) if (t >= sched[i].at) { const f = sched[i].fn; sched.splice(i, 1); f(); }
    if (sac > 0) sac = Math.min(1, sac + dt / 1.15);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.045)';
    ctx.beginPath(); ctx.ellipse(W / 2, H / 2, W * .46, H * .42, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.5; ctx.stroke();
    for (const d of dummies) {
      ctx.fillStyle = d.hp > 0 ? '#5b6472' : '#39404c'; ctx.beginPath(); ctx.arc(d.x, d.y, 12, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(d.x - 14, d.y - 24, 28, 6);
      ctx.fillStyle = d.hp > 40 ? '#7de08a' : '#e35d5d'; ctx.fillRect(d.x - 13, d.y - 23, 26 * d.hp / 100, 4);
    }
    if (tri && tri.length > 1) {
      ctx.strokeStyle = b.trim; ctx.lineWidth = 3; ctx.globalAlpha = .85;
      ctx.beginPath();
      if (tri.length === 2) { ctx.moveTo(tri[0].x, tri[0].y); ctx.lineTo(tri[1].x, tri[1].y); }
      else { ctx.moveTo(tri[0].x, tri[0].y); tri.slice(1).forEach(p => ctx.lineTo(p.x, p.y)); ctx.closePath(); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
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
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; s.t += dt;
      if (s.home) {                                             // converge, as in game: slight bow, then a gentle steer at 2.4 rad/s
        const flown = Math.hypot(s.x - s.sx, s.y - s.sy) / rangePx;
        if (s.curve && flown < 0.7) s.a += s.curve * dt;
        else {
          const want = Math.atan2(s.home.y - s.y, s.home.x - s.x);
          let diff = want - s.a; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
          s.a += Math.max(-2.4 * dt, Math.min(2.4 * dt, diff));
        }
      } else if (s.curve) s.a += s.curve * dt * (s.t < s.life * .45 ? 1 : -0.6);
      if (s.lob) {
        const k = Math.min(1, s.t / .55);
        const tx = s.tx ?? (s.sx + Math.cos(s.a) * 220), ty = s.ty ?? (s.sy + Math.sin(s.a) * 150);
        s.x = s.sx + (tx - s.sx) * k; s.y = s.sy + (ty - s.sy) * k;
        const lift = Math.sin(k * Math.PI) * 42;
        ctx.fillStyle = s.col || b.color; ctx.beginPath(); ctx.arc(s.x, s.y - lift, s.size, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(s.x, s.y, s.size * .8, s.size * .35, 0, 0, 6.29); ctx.fill();
        if (k >= 1) { ring(tx, ty, 26, b.color, 3); burst(tx, ty, 12, b.color); shots.splice(i, 1); }
        continue;
      }
      s.x += Math.cos(s.a) * s.sp * dt; s.y += Math.sin(s.a) * s.sp * dt;
      ctx.fillStyle = s.col || b.color; ctx.beginPath(); ctx.arc(s.x, s.y, s.size, 0, 6.29); ctx.fill();
      ctx.globalAlpha = .35; ctx.beginPath(); ctx.arc(s.x - Math.cos(s.a) * 8, s.y - Math.sin(s.a) * 8, s.size * .6, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1;
      let dead = s.t > s.life || s.x > W + 20 || s.x < -20 || s.y < -20 || s.y > H + 20;
      for (const d of dummies) if (d.hp > 0 && Math.hypot(s.x - d.x, s.y - d.y) < 14 + s.size) { d.hp = Math.max(0, d.hp - F.damage * 0.12); burst(s.x, s.y, 7, b.color); dead = true; break; }
      if (dead) shots.splice(i, 1);
    }
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; ctx.globalAlpha = Math.max(0, 1 - p.t / p.life); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1; if (p.t > p.life) parts.splice(i, 1); }
    for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.t += dt; const k = r.t / r.life; ctx.globalAlpha = Math.max(0, 1 - k); ctx.strokeStyle = r.col; ctx.lineWidth = r.w; ctx.beginPath(); ctx.arc(r.x, r.y, 2 + (r.max - 2) * k, 0, 6.29); ctx.stroke(); ctx.globalAlpha = 1; if (k >= 1) rings.splice(i, 1); }
    if (scout) {
      scout.t += dt;
      scout.a += Math.sin(scout.t * 3) * 0.55 * dt;
      const spd = 150 + scout.t * 160;
      scout.x += Math.cos(scout.a) * spd * dt; scout.y += Math.sin(scout.a) * spd * dt;
      ctx.strokeStyle = b.trim; ctx.globalAlpha = .55; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(heroAt.x, heroAt.y); ctx.lineTo(scout.x, scout.y); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = C2; ctx.beginPath(); ctx.arc(scout.x, scout.y, 6, 0, 6.29); ctx.fill();
      if (scout.t > 1.5 || scout.x > W - 30) { ring(scout.x, scout.y, 44, C2, 4); burst(scout.x, scout.y, 18, C2); scout = null; }
    }
    const cap = (CAPS[b.id] ?? [])[phase] ?? '';
    if (cap) { ctx.font = '700 27px "Trebuchet MS", sans-serif'; const tw = ctx.measureText(cap).width; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.roundRect(10, H - 44, tw + 24, 36, 10); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(cap, 22, H - 17); }
    ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(heroAt.x, heroAt.y, 13, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(heroAt.x, heroAt.y, 13, 0, 6.29); ctx.stroke();
    if (sac > 0) { ctx.fillStyle = b.trim; ctx.globalAlpha = .85; ctx.beginPath(); ctx.arc(heroAt.x, heroAt.y - 16, 4 + sac * 11, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1; }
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
