import { createEnemyUpdate } from './systems/enemies.js';
import { createMeshBuilders } from './core/meshes.js';
import { buildBrawlerCards, buildMapTabs, paintCards } from './ui/menus.js';
import { PALETTE, launchParam } from './core/theme.js';
import { saved, savedIndex } from './core/storage.js';
import { renderer, scene, camera, fitCamera, sun } from './core/renderer.js';
import { sound, noise, _unlockSound, toggleMute } from './core/audio.js';
import { ACTIONS, KEYBINDABLE, BIND_LABELS, binds, applyBinds, keyName } from './core/input.js';
import { BRAWLERS } from './data/brawlers.js';
import { ENEMY_TYPES } from './data/enemies.js';
import { MAPS } from './data/maps.js';
import { UPGRADES, newRun } from './data/upgrades.js';
import { shuffle, waveComposition } from './systems/waves.js';
import { eligibleCards, sampleCards } from './systems/chests.js';
import { recordRun, renderBoard, syncBoard } from './ui/leaderboard.js';
import { buildStats, drawPointers } from './ui/hud.js';
import { clamp, segAabb, rampForWave, refundPerShot } from './systems/combat.js';

const formatScore = value => Math.floor(value).toLocaleString();

// Seeded randomness, so #seed=1 plays the same round on every run.
const fixedSeed = launchParam('seed');
let _seed = Number(launchParam('seed') ?? Date.now()) >>> 0;
function random() {
  _seed = (_seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(_seed ^ (_seed >>> 15), _seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  resized();
});

// Keys. isHeld() is what is down now. wasPressed() is what went down since it was last asked: once per
// frame for the screens, and once per simulation step inside update(), so a press is never lost or doubled.
let editingBind = null;
const _held = new Set(), _pressed = new Set(), _stepPressed = new Set();
let _inStep = false;
const isHeld = action => ACTIONS[action].some(code => _held.has(code));
const wasPressed = action => ACTIONS[action].some(code => (_inStep ? _stepPressed : _pressed).has(code));
addEventListener('keydown', event => {
  if (event.target instanceof HTMLInputElement) return;    // typing a name is not playing the game
  if (Object.values(ACTIONS).flat().includes(event.code)) event.preventDefault();
  if (!event.repeat) { _pressed.add(event.code); _stepPressed.add(event.code); }
  _held.add(event.code);
  _unlockSound();
});
addEventListener('keyup', event => _held.delete(event.code));
addEventListener('blur', () => _held.clear());

const pointer = new THREE.Vector2(), _clicks = new Set(), _stepClicks = new Set(), _heldButtons = new Set(), _raycaster = new THREE.Raycaster();
const wasClicked = (button = 0) => (_inStep ? _stepClicks : _clicks).has(button);
const isMouseHeld = (button = 0) => _heldButtons.has(button);
renderer.domElement.addEventListener('pointermove', event => pointer.set(event.clientX / innerWidth * 2 - 1, -(event.clientY / innerHeight) * 2 + 1));
renderer.domElement.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch' && state === 'playing') return;   // in a fight, touch fires from the aim stick
  _clicks.add(event.button); _stepClicks.add(event.button); _heldButtons.add(event.button); _unlockSound();
});
addEventListener('pointerup', event => _heldButtons.delete(event.button));
addEventListener('pointercancel', () => _heldButtons.clear());
addEventListener('blur', () => _heldButtons.clear());
renderer.domElement.addEventListener('contextmenu', event => event.preventDefault());
document.addEventListener('mousedown', event => { if (event.target.closest('button')) event.preventDefault(); });  // a clicked button must not keep focus for Space
function pickPlane(y = 0) {
  _raycaster.setFromCamera(pointer, camera);
  return _raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
}

// Touch screens get twin sticks instead of keys and mouse. #touch=1 forces them on for testing.
const isTouch = navigator.maxTouchPoints > 0 || launchParam('touch') !== null;
let touchMove = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
let touchAim = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
let touchAimAngle = Math.PI;
let touchFire = false, touchDash = false, touchSuper = false;

// A light pull toward the bot nearest your thumb, so a thumb is not a handicap.
function touchAssist(angle) {
  let bestDiff = null, bestScore = Infinity;
  for (const e of enemies) {
    const d = Math.hypot(e.x - hero.x, e.z - hero.z);
    if (d > 9) continue;
    const a = Math.atan2(e.x - hero.x, e.z - hero.z);
    let diff = a - angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 0.4) continue;
    const score = Math.abs(diff) + d * 0.02;
    if (score < bestScore) { bestScore = score; bestDiff = diff; }
  }
  return bestDiff === null ? angle : angle + bestDiff * 0.6;
}

function clearTouch() {
  touchMove = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
  touchAim = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
  touchFire = touchDash = touchSuper = false;
  $('stickBase').classList.remove('on');
  $('aimBase').classList.remove('on');
}

function setupTouch() {
  const el = renderer.domElement, base = $('stickBase'), knob = $('stickKnob');
  const aimBase = $('aimBase'), aimKnob = $('aimKnob');
  el.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || state !== 'playing' || cardsOpen) return;
    if (event.clientX < innerWidth * 0.45 && touchMove.id === null) {
      touchMove = { active: true, id: event.pointerId, ox: event.clientX, oy: event.clientY, x: 0, y: 0 };
      base.classList.add('on');
      base.style.left = `${event.clientX}px`;
      base.style.top = `${event.clientY}px`;
      knob.style.transform = 'translate(0,0)';
    } else if (touchAim.id === null) {
      touchAim = { active: true, id: event.pointerId, ox: event.clientX, oy: event.clientY, x: 0, y: 0 };
      touchAimAngle = aim;
      touchFire = true;
      aimBase.classList.add('on');
      aimBase.style.left = `${event.clientX}px`;
      aimBase.style.top = `${event.clientY}px`;
      aimKnob.style.transform = 'translate(0,0)';
    }
  });
  addEventListener('pointermove', event => {
    if (event.pointerId === touchMove.id) {
      let dx = event.clientX - touchMove.ox, dy = event.clientY - touchMove.oy;
      const max = 40, len = Math.hypot(dx, dy);
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      touchMove.x = dx / max;
      touchMove.y = dy / max;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    } else if (event.pointerId === touchAim.id) {
      let dx = event.clientX - touchAim.ox, dy = event.clientY - touchAim.oy;
      const max = 40, len = Math.hypot(dx, dy);
      if (len > max) { dx = dx / len * max; dy = dy / len * max; }
      touchAim.x = dx / max;
      touchAim.y = dy / max;
      aimKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    }
  });
  const release = event => {
    if (event.pointerId === touchMove.id) {
      touchMove = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
      base.classList.remove('on');
    }
    if (event.pointerId === touchAim.id) {
      touchAim = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
      touchFire = false;
      aimBase.classList.remove('on');
    }
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  $('btnDash').addEventListener('pointerdown', event => { event.preventDefault(); touchDash = true; });
  $('btnSuper').addEventListener('pointerdown', event => { event.preventDefault(); touchSuper = true; });
  $('btnPause').addEventListener('pointerdown', event => { event.preventDefault(); if (state === 'playing' && !cardsOpen) show('paused'); });
  $('btnFull').addEventListener('pointerdown', event => {   // phones have no F11
    event.preventDefault();
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().then(() => {
      screen.orientation?.lock?.('landscape').catch(() => {});
    }).catch(() => {});
  });
  document.addEventListener('fullscreenchange', () => {
    $('btnFull').textContent = document.fullscreenElement ? 'EXIT' : 'FULL';
  });

}

const $ = id => document.getElementById(id);
let state = 'title', score = 0, best = saved.get('best', null), shake = 0;
let _helpFrom = 'title';

// =============================================================================
// THE GAME
// =============================================================================
let ARENA_X = 14, ARENA_Z = 9;     // half extents of the garden being played, set by buildMap()
const WIN_WAVE = Infinity;         // the garden never ends: outlast your own best

let brawlerIndex = savedIndex(BRAWLERS, 'brawler');
let brawler = BRAWLERS[brawlerIndex];

let mapIndex = savedIndex(MAPS, 'map'), map = MAPS[mapIndex];
let WALLS = [], BUSHES = [], SPAWNS = [], mapGroup = null;

const geo = {
  disc: new THREE.CylinderGeometry(1, 1, 1, 24),
  ring: new THREE.RingGeometry(0.8, 1, 24),
  enemyRing: new THREE.RingGeometry(0.7, 1, 6),
  hex: new THREE.RingGeometry(0.72, 1, 6),
  eye: new THREE.SphereGeometry(0.09, 8, 6),
  bullet: new THREE.SphereGeometry(1, 8, 6),
  shard: new THREE.CircleGeometry(0.1, 5),
  bar: new THREE.PlaneGeometry(1, 0.14),
  box: new THREE.BoxGeometry(1, 1, 1),
  bush: new THREE.CircleGeometry(1, 16),
  cone: new THREE.ConeGeometry(1, 1, 8),
};

let hero, enemies = [], shots = [], bombs = [], chests = [], effects = [], spawnQueue = [];
let wave = 0, waveBreak = 1, kills = 0, superCharge = 0, ammo = 3, shotT = 0, clearShown = false;
let combo = 0, comboT = 0;               // takedowns that keep coming score heavier
let sinceHit = 99, overdrive = 0, facing = Math.PI, aim = Math.PI, bannerT = 0, rootT = 0;
// Ammo never refills on its own: every shot you land pays part of itself back, a takedown refills a
// whole pip, and running dry slowly creeps one pip back so you are never stuck.
let ammoFill = 0, volley = 0, refundedVolley = -1;
let ammoPips = [], ammoFills = [], dashPips = [];
let shieldT = 0;                            // MOSS's Bloom: a few seconds of armor
let fovPunch = 0, superReadyPrev = false;
let run = null;
let cardsOpen = false, cardChoices = [], banishing = false;
let healing = false, grace = 0, lastHit = '', previousHp = 0;
let damageNumbers = saved.get('numbers', true), shakeScale = saved.get('shakeScale', 1);
let chestCharge = 0;                      // after wave 10, two chests make one pick: less stopping, more playing
let playerGroup, playerRing, playerMarker, playerGunPivot, playerBodyMat, playerTrimMat, playerMarkerMat;
let aimGuide, aimLine, crosshair, aimArrowMat, splitGuide;
let makeEnemyMesh, makeChestMesh;
let eyeMat, barTrackMat, barFillMat, shotMatPlayer, shotMatEnemy;
let bombMat, shieldMat, auraMat, beamMat, chestMat, chestLidMat, chestBandMat, chestGlowMat;
let rootRing, rootRingMat;
let bloomRing, bloomRingMat;
let gloomT = 0;                            // the hexer's dark, while it lasts
let heroMoving = false;
let tempWalls = [];                        // bramble blocks the mason grows
let bossArena = null;                      // the garden's mood while a boss is alive
let fires = [];                           // flames the pyro and the cannoneer leave behind
let dashT = 0, dashCd = 0, dashCharges = 3, dashX = 0, dashZ = 1;   // three short dashes, each with a breath of invulnerability
const DASH_CHARGES = 3, DASH_RECHARGE = 0.9, DASH_TIME = 0.12, DASH_SPEED = 11.7;   // 1.4 tiles per charge
let doubtT = 0;                           // the illusionist's wobble: a little slower to fire while it lasts
let weakT = 0;                            // the wrecker's sap: hits land softer for a moment
let pressure = 0, pressureWarned = false;  // the garden closing in: a way to lose that is not dying
const _proj = new THREE.Vector3();         // reused for putting labels over the world
const enemyMats = {}, particleMats = {}, particlePool = [];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function mix(a, b, t) { return '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString(); }
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; }
function flat(mesh) { mesh.rotation.x = -Math.PI / 2; return mesh; }
const maxHp = () => Math.max(1, brawler.hp + run.maxHpBonus);

// The world point under the cursor, clamped to the weapon's reach.
function aimPoint() {
  if (touchAim.active) {                                    // the right thumb stick points the shot
    const mag = Math.hypot(touchAim.x, touchAim.y);
    if (mag > 0.2) touchAimAngle = Math.atan2(touchAim.x, touchAim.y);
    const angle = touchAssist(touchAimAngle);
    const max = Math.max(2, brawler.fire.range * run.rangeMul * 1.15);
    return { x: hero.x + Math.sin(angle) * max, z: hero.z + Math.cos(angle) * max, angle, dist: max, cursor: max };
  }
  const p = pickPlane(0.44);                                // the plane the crosshair actually floats on, so it sits dead under the mouse
  let dx = p ? p.x - hero.x : Math.sin(aim);
  let dz = p ? p.z - hero.z : Math.cos(aim);
  let len = Math.hypot(dx, dz);
  if (len < 0.01) { dx = Math.sin(aim); dz = Math.cos(aim); len = 1; }
  const max = Math.max(2, brawler.fire.range * run.rangeMul * 1.15);
  const dist = Math.min(len, max);
  // The crosshair is the cursor, so it sits under the mouse, not at gun range. 26 keeps a
  // grazing ray from throwing it to the horizon.
  const cursor = Math.min(len, 26);
  return { x: hero.x + dx / len * dist, z: hero.z + dz / len * dist, angle: Math.atan2(dx, dz), dist, cursor };
}

// ---------------------------------------------------------------------------
// Arena floor texture
// ---------------------------------------------------------------------------
function makeArenaTexture() {
  // Drawn in the original's 1024 × 660 space and scaled with the garden, so the markings keep
  // their size in world units instead of stretching with the arena.
  const k = (ARENA_X * 2 + 2.8) / 30.8;
  const W = 1024, H = 660;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
  const g = canvas.getContext('2d');
  g.scale(k, k);
  const light = PALETTE.mode === 'light';
  const base = mix(PALETTE.background, PALETTE.green, light ? 0.42 : 0.22);
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  const cell = 60;
  for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) {
    const odd = ((x / cell) + (y / cell)) % 2 === 0;
    g.fillStyle = odd ? mix(base, PALETTE.green, light ? 0.2 : 0.12) : mix(base, PALETTE.background, light ? 0.2 : 0.12);
    g.fillRect(x, y, cell, cell);
  }
  for (let i = 0; i < 900 * k * k; i++) {
    g.fillStyle = rgba(i % 2 ? PALETTE.green : PALETTE.background, 0.18);
    g.fillRect(Math.random() * W, Math.random() * H, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  g.strokeStyle = rgba(PALETTE.muted, 0.9);
  g.lineWidth = 22;
  g.strokeRect(11, 11, W - 22, H - 22);
  g.strokeStyle = rgba(PALETTE.accent, 0.25);
  g.lineWidth = 4;
  g.strokeRect(30, 30, W - 60, H - 60);
  g.strokeStyle = rgba(PALETTE.accent, 0.3);
  g.lineWidth = 5;
  g.beginPath(); g.arc(W / 2, H / 2, 95, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(W / 2, H / 2, 55, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(W / 2 - 40, H / 2); g.lineTo(W / 2 + 40, H / 2); g.stroke();
  g.beginPath(); g.moveTo(W / 2, H / 2 - 40); g.lineTo(W / 2, H / 2 + 40); g.stroke();
  for (const [cx, cy] of [[46, 46], [W - 46, 46], [46, H - 46], [W - 46, H - 46]]) {
    g.strokeStyle = rgba(PALETTE.yellow, 0.35);
    g.lineWidth = 3;
    g.beginPath(); g.arc(cx, cy, 14, 0, Math.PI * 2); g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// ---------------------------------------------------------------------------
// Collision helpers
// ---------------------------------------------------------------------------
function collideCircle(e) {
  for (const w of WALLS) {
    if (w.broken) continue;
    const hx = w.w / 2, hz = w.d / 2;
    const cx = clamp(e.x, w.x - hx, w.x + hx);
    const cz = clamp(e.z, w.z - hz, w.z + hz);
    const dx = e.x - cx, dz = e.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= e.radius * e.radius) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      e.x = cx + (dx / d) * e.radius;
      e.z = cz + (dz / d) * e.radius;
    } else {
      const px = hx + e.radius - Math.abs(e.x - w.x);
      const pz = hz + e.radius - Math.abs(e.z - w.z);
      if (px < pz) e.x = w.x + Math.sign(e.x - w.x || 1) * (hx + e.radius);
      else e.z = w.z + Math.sign(e.z - w.z || 1) * (hz + e.radius);
    }
  }
}

function clampArena(e) {
  e.x = clamp(e.x, -ARENA_X + e.radius, ARENA_X - e.radius);
  e.z = clamp(e.z, -ARENA_Z + e.radius, ARENA_Z - e.radius);
}

function pointInWalls(x, z, pad) {
  return WALLS.some(w => !w.broken && Math.abs(x - w.x) <= w.w / 2 + pad && Math.abs(z - w.z) <= w.d / 2 + pad);
}

function lineHitsWall(x1, z1, x2, z2) {
  return WALLS.some(w => !w.broken && segAabb(x1, z1, x2, z2, w.x - w.w / 2, w.z - w.d / 2, w.x + w.w / 2, w.z + w.d / 2));
}

function bushAt(x, z) {
  return BUSHES.some(b => !b.burned && (x - b.x) ** 2 + (z - b.z) ** 2 < b.r * b.r);
}

function nearestEnemyTo(x, z, maxDist) {
  let best = null, bestD = maxDist * maxDist;
  for (const e of enemies) {
    const d = (e.x - x) ** 2 + (e.z - z) ** 2;
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------
// The garden itself: border, floor, walls and bushes. Rebuilt whenever the map changes, so every
// piece of map state (burned bushes, health, temp walls) lives on the fresh arrays buildMap makes.
function buildMap() {
  map = MAPS[mapIndex];
  ARENA_X = map.ax;
  ARENA_Z = map.az;
  WALLS = [
    { x: 0, z: -ARENA_Z - 0.7, w: ARENA_X * 2 + 2.8, d: 1.4 },
    { x: 0, z: ARENA_Z + 0.7, w: ARENA_X * 2 + 2.8, d: 1.4 },
    { x: -ARENA_X - 0.7, z: 0, w: 1.4, d: ARENA_Z * 2 + 2.8 },
    { x: ARENA_X + 0.7, z: 0, w: 1.4, d: ARENA_Z * 2 + 2.8 },
    ...map.walls.map(w => ({ ...w })),
  ];
  BUSHES = map.bushes.map(b => ({ ...b, burned: false }));
  SPAWNS = map.spawns.map(p => [...p]);

  if (mapGroup) {
    scene.remove(mapGroup);
    const freed = new Set();
    mapGroup.traverse(o => {
      if (!o.isMesh) return;
      if (o.geometry !== geo.bush && !freed.has(o.geometry)) { freed.add(o.geometry); o.geometry.dispose(); }
      if (!freed.has(o.material)) {
        freed.add(o.material);
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
  }
  mapGroup = new THREE.Group();
  scene.add(mapGroup);

  // ---- arena floor: flat and unlit so it matches the page; a shadow catcher takes the shadows
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA_X * 2 + 2.8, ARENA_Z * 2 + 2.8), new THREE.MeshBasicMaterial({ map: makeArenaTexture() }));
  floor.rotation.x = -Math.PI / 2;
  mapGroup.add(floor);

  const shadows = new THREE.Mesh(floor.geometry, new THREE.ShadowMaterial({ opacity: 0.22 }));
  shadows.rotation.x = -Math.PI / 2;
  shadows.position.y = 0.02;
  shadows.receiveShadow = true;
  mapGroup.add(shadows);

  // ---- garden walls, with a mossy top
  const wallMat = new THREE.MeshStandardMaterial({ color: mix(PALETTE.muted, PALETTE.background, 0.15), roughness: 0.85 });
  const wallTopMat = new THREE.MeshStandardMaterial({ color: mix(PALETTE.green, PALETTE.muted, 0.4), roughness: 0.8 });
  for (const w of WALLS) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w, 1.1, w.d), wallMat);
    mesh.position.set(w.x, 0.55, w.z);
    mesh.castShadow = mesh.receiveShadow = true;
    mapGroup.add(mesh);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w.w * 1.02, 0.06, w.d * 1.02), wallTopMat);
    top.position.set(w.x, 1.13, w.z);
    mapGroup.add(top);
    w.mesh = mesh;                                          // the trapper can break these, and the map remembers
    w.top = top;
    w.broken = 0;
  }

  // ---- hedges: hiding spots
  const bushMat = new THREE.MeshBasicMaterial({ color: mix(PALETTE.green, PALETTE.background, 0.05), transparent: true, opacity: 0.9 });
  const bushDark = new THREE.MeshBasicMaterial({ color: mix(PALETTE.green, PALETTE.background, 0.45), transparent: true, opacity: 0.9 });
  for (const b of BUSHES) {
    const leaf = flat(new THREE.Mesh(geo.bush, bushMat));
    leaf.scale.setScalar(b.r);
    leaf.position.set(b.x, 0.03, b.z);
    mapGroup.add(leaf);
    const shade = flat(new THREE.Mesh(geo.bush, bushDark));
    shade.scale.setScalar(b.r * 0.55);
    shade.position.set(b.x + b.r * 0.25, 0.035, b.z - b.r * 0.2);
    mapGroup.add(shade);
    const shade2 = flat(new THREE.Mesh(geo.bush, bushDark));
    shade2.scale.setScalar(b.r * 0.4);
    shade2.position.set(b.x - b.r * 0.3, 0.035, b.z + b.r * 0.25);
    mapGroup.add(shade2);
    b.meshes = [leaf, shade, shade2];                        // the boss can burn them, and the map remembers
  }

  // ---- the sun's shadow camera covers the whole garden, however big it is
  const ext = Math.max(24, Math.hypot(ARENA_X, ARENA_Z) * 1.5);
  Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext });
  sun.shadow.camera.updateProjectionMatrix();
}

function build() {
  eyeMat = new THREE.MeshBasicMaterial({ color: PALETTE.background });

  // ---- the ground beyond the garden: flat and unlit so it matches the page
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshBasicMaterial({ color: PALETTE.background }));
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.03;
  scene.add(outer);

  // ---- the brawler
  playerGroup = new THREE.Group();
  playerBodyMat = new THREE.MeshStandardMaterial({ color: brawler.color, roughness: 0.45, emissive: brawler.color, emissiveIntensity: 0.2, transparent: true });
  playerTrimMat = new THREE.MeshStandardMaterial({ color: mix(brawler.trim, PALETTE.foreground, 0.45), roughness: 0.35, emissive: brawler.trim, emissiveIntensity: 0.35, transparent: true });
  const body = new THREE.Mesh(geo.disc, playerBodyMat);
  body.name = 'body';
  body.scale.set(brawler.radius * 1.3, 0.6, brawler.radius * 1.3);
  body.position.y = 0.25;
  body.castShadow = true;
  playerGroup.add(body);

  playerRing = flat(new THREE.Mesh(geo.ring, playerTrimMat));
  playerRing.position.y = 0.52;
  playerRing.scale.setScalar(brawler.radius * 1.58);
  playerGroup.add(playerRing);

  // a ring that always draws on top, so you can find yourself in a pile of bots
  playerMarkerMat = new THREE.MeshBasicMaterial({ color: brawler.color, transparent: true, opacity: 0.45, depthWrite: false, depthTest: false });
  playerMarker = flat(new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 32), playerMarkerMat));
  playerMarker.position.y = 0.5;
  playerMarker.scale.setScalar(brawler.radius * 2.6);
  playerGroup.add(playerMarker);

  playerGunPivot = new THREE.Group();
  playerGunPivot.position.y = 0.55;
  playerGroup.add(playerGunPivot);
  const gun = new THREE.Mesh(geo.box, playerTrimMat);
  gun.scale.set(0.2, 0.16, 0.8);
  gun.position.z = 0.48;
  playerGunPivot.add(gun);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(geo.eye, eyeMat);
    eye.position.set(sx * 0.16, 0.03, 0.22);
    playerGunPivot.add(eye);
  }
  scene.add(playerGroup);

  // ---- cursor aim: a line and a crosshair on the ground
  aimGuide = new THREE.Group();
  aimArrowMat = new THREE.MeshBasicMaterial({ color: brawler.color, transparent: true, opacity: 0.3, depthWrite: false });
  aimLine = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 1), aimArrowMat);
  aimLine.position.y = 0.02;
  aimGuide.add(aimLine);
  crosshair = new THREE.Group();
  // White with a dark edge under it, so the pointer reads on any floor, dark or light.
  const crossMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false });
  const crossEdgeMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false });
  const crossPart = (geometry, material, y) => {
    const part = flat(new THREE.Mesh(geometry, material));
    part.position.y = y;
    crosshair.add(part);
    return part;
  };
  crossPart(new THREE.RingGeometry(0.22, 0.42, 20), crossEdgeMat, 0.02);
  crossPart(new THREE.RingGeometry(0.27, 0.36, 20), crossMat, 0.025);
  crossPart(new THREE.CircleGeometry(0.13, 12), crossEdgeMat, 0.02);   // where you are actually aiming
  crossPart(new THREE.CircleGeometry(0.08, 12), crossMat, 0.025);
  for (const a of [0, Math.PI / 2]) {
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.55), crossMat);
    tick.rotation.y = a;
    tick.position.y = 0.025;
    crosshair.add(tick);
  }
  aimGuide.add(crosshair);
  // Where the shot ends: the true projectile range, with the split legs when Split Seed is owned.
  splitGuide = new THREE.Group();
  const splitMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.55, depthWrite: false });
  for (const off of [-0.4, 0.4]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 1.1), splitMat);
    leg.rotation.y = off;
    leg.position.set(Math.sin(off) * 0.55, 0.02, Math.cos(off) * 0.55);
    splitGuide.add(leg);
  }
  splitGuide.visible = false;
  aimGuide.add(splitGuide);
  scene.add(aimGuide);

  // ---- vines that hold you in place
  rootRingMat = new THREE.MeshBasicMaterial({ color: PALETTE.green, transparent: true, opacity: 0.7, depthWrite: false });
  rootRing = flat(new THREE.Mesh(new THREE.RingGeometry(0.6, 1, 20), rootRingMat));
  rootRing.position.y = 0.06;
  rootRing.visible = false;
  scene.add(rootRing);

  // ---- MOSS's Bloom armor, a living shell while it lasts
  bloomRingMat = new THREE.MeshBasicMaterial({ color: PALETTE.green, transparent: true, opacity: 0.7, depthWrite: false });
  bloomRing = flat(new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 26), bloomRingMat));
  bloomRing.position.y = 0.07;
  bloomRing.visible = false;
  scene.add(bloomRing);

  // ---- bots
  for (const [type, def] of Object.entries(ENEMY_TYPES)) {
    const bodyCol = mix(def.color, PALETTE.background, type === 'wisp' ? 0.1 : 0.3);
    enemyMats[type] = {
      body: new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.5, emissive: bodyCol, emissiveIntensity: 0.18, transparent: type === 'wisp' || type === 'phantom', opacity: type === 'wisp' ? 0.62 : type === 'phantom' ? 0.42 : 1 }),
      trim: new THREE.MeshStandardMaterial({ color: mix(def.color, PALETTE.background, 0.55), roughness: 0.5 }),
      glow: new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.8 }),
    };
  }
  barTrackMat = new THREE.MeshBasicMaterial({ color: mix(PALETTE.background, PALETTE.foreground, 0.25), depthTest: false, depthWrite: false });
  barFillMat = new THREE.MeshBasicMaterial({ color: PALETTE.green, depthTest: false, depthWrite: false });
  shieldMat = new THREE.MeshBasicMaterial({ color: PALETTE.blue, transparent: true, opacity: 0.75 });
  auraMat = new THREE.MeshBasicMaterial({ color: PALETTE.green, transparent: true, opacity: 0.25 });
  beamMat = new THREE.MeshBasicMaterial({ color: PALETTE.red, transparent: true, opacity: 0.55 });
  bombMat = new THREE.MeshStandardMaterial({ color: mix(PALETTE.foreground, PALETTE.background, 0.4), roughness: 0.4, emissive: PALETTE.red, emissiveIntensity: 0.5 });

  // ---- shots
  shotMatPlayer = new THREE.MeshStandardMaterial({ color: brawler.trim, emissive: brawler.trim, emissiveIntensity: 1.2, roughness: 0.3 });
  shotMatEnemy = new THREE.MeshStandardMaterial({ color: PALETTE.red, emissive: PALETTE.red, emissiveIntensity: 1.1, roughness: 0.3 });

  // ---- chests
  chestMat = new THREE.MeshStandardMaterial({ color: PALETTE.yellow, roughness: 0.5, emissive: PALETTE.yellow, emissiveIntensity: 0.25 });
  chestLidMat = new THREE.MeshStandardMaterial({ color: mix(PALETTE.yellow, PALETTE.foreground, 0.35), roughness: 0.45 });
  chestBandMat = new THREE.MeshStandardMaterial({ color: mix(PALETTE.orange, PALETTE.background, 0.35), roughness: 0.5 });
  chestGlowMat = new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.5, depthWrite: false });

  // ---- particles
  particleMats.spark = new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.9 });
  particleMats.hurt = new THREE.MeshBasicMaterial({ color: PALETTE.red, transparent: true, opacity: 0.9 });
  particleMats.kill = new THREE.MeshBasicMaterial({ color: PALETTE.magenta, transparent: true, opacity: 0.9 });
  particleMats.ghost = new THREE.MeshBasicMaterial({ color: PALETTE.muted, transparent: true, opacity: 0.8 });
  particleMats.heal = new THREE.MeshBasicMaterial({ color: PALETTE.green, transparent: true, opacity: 0.9 });
  for (let i = 0; i < 110; i++) {
    const mesh = new THREE.Mesh(geo.shard, particleMats.spark);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    particlePool.push({ mesh, life: 0, maxLife: 1, vx: 0, vz: 0 });
  }

  // ---- HUD bits
  ammoPips = [...$('deckPips').querySelectorAll('.pip')];
  ammoFills = ammoPips.map(p => p.querySelector('i'));
  dashPips = [...$('dashRow').querySelectorAll('.dashPip')];
  ({ makeEnemyMesh, makeChestMesh } = createMeshBuilders({
    geo, flat, enemyMats, eyeMat, bombMat, shieldMat, beamMat, auraMat,
    barTrackMat, barFillMat, chestMat, chestLidMat, chestBandMat, chestGlowMat
  }));
  buildBrawlerCards(brawlerIndex, chooseBrawler);

  // ---- your name, and the board of best runs
  const nameInput = $('nameInput');
  nameInput.value = saved.get('name', 'PLAYER');
  nameInput.addEventListener('input', () => saved.set('name', nameInput.value.trim().slice(0, 12) || 'PLAYER'));
  nameInput.addEventListener('keydown', event => {
    if (event.code === 'Enter' || event.code === 'Escape') { event.preventDefault(); nameInput.blur(); }
  });
  renderBoard();
  syncBoard();

  // ---- the title scrolls on small screens; a real button starts, and tapping empty space still does
  setupRunControls();
  $('playBtn').addEventListener('click', () => startRound());
  $('title').addEventListener('click', event => {
    if (event.target.closest('.card, .map-tab, input, button')) return;
    startRound();
  });

  // ---- touch screens: twin sticks instead of keys and mouse
  document.body.classList.toggle('touch', isTouch);
  if (isTouch) setupTouch();
  buildMapTabs(mapIndex, chooseMap);
  paintMap();

  // ---- input the frame doesn't cover: card picks and the browser's own menu
  addEventListener('contextmenu', event => event.preventDefault());   // no browser menu mid-fight
  addEventListener('keydown', event => {
    if (!cardsOpen || event.repeat) return;
    const pick = /^(?:Digit|Numpad)([1-4])$/.exec(event.code);
    if (pick) chooseCard(Number(pick[1]) - 1);
  });

  // ---- the Esc menu: leave the round, or rebind a key
  renderBinds();
  $('pauseMenu').addEventListener('click', event => {
    const act = event.target.closest('[data-act]')?.dataset.act;
    if (act === 'resume') { _pressed.clear(); _clicks.clear(); show('playing'); }
    if (act === 'home') quitToTitle();
    const bind = event.target.closest('.bind')?.dataset.a;
    if (bind) { editingBind = bind; renderBinds(); }
  });
  addEventListener('keydown', event => {                      // capture: a bound key must not also act
    if (!editingBind) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.code === 'Escape') { editingBind = null; renderBinds(); return; }
    if (event.repeat) return;
    binds[editingBind] = [event.code];
    saved.set('binds', binds);
    applyBinds();
    editingBind = null;
    renderBinds();
  }, true);
}

function chooseBrawler(i) {
  brawlerIndex = (i + BRAWLERS.length) % BRAWLERS.length;
  brawler = BRAWLERS[brawlerIndex];
  document.querySelectorAll('#brawlers .card').forEach((el, j) => el.classList.toggle('sel', j === brawlerIndex));
  saved.set('brawler', brawler.id);
  paintBest();
  paintPlayer();
  sound(420 + brawlerIndex * 140, 0.07, 'triangle', 620 + brawlerIndex * 120, 0.05);
}

// Each garden keeps its own best score. The original keeps the old key so scores already saved still count.
function bestKey() {
  return map.id === 'garden' ? 'best' : `best:${map.id}`;
}

const pairKey = () => 'best:' + map.id + ':' + brawler.id;
function paintBest() {
  const value = saved.get(pairKey(), null);
  $('pairBest').textContent = brawler.name + ' · ' + map.name + ' · BEST ' + (value === null ? '—' : formatScore(value));
}

function paintMap() {
  paintBest();
  document.querySelectorAll('#mapRow .map-tab').forEach((el, j) => el.classList.toggle('sel', j === mapIndex));
  $('mapPickLine').textContent = map.blurb;
}

function chooseMap(i) {
  if (state !== 'title') return;
  mapIndex = (i + MAPS.length) % MAPS.length;
  saved.set('map', MAPS[mapIndex].id);
  sound(330 + mapIndex * 70, 0.08, 'triangle', 495 + mapIndex * 95, 0.07);
  reset();                    // rebuilds the garden, reframes the camera and loads that garden's best
  paintMap();
}

function paintPlayer() {
  if (!playerGroup) return;
  playerBodyMat.color.set(brawler.color);
  playerBodyMat.emissive.set(brawler.color);
  playerTrimMat.color.set(mix(brawler.trim, PALETTE.foreground, 0.45));
  playerTrimMat.emissive.set(brawler.trim);
  aimArrowMat.color.set(brawler.color);
  if (shotMatPlayer) { shotMatPlayer.color.set(brawler.trim); shotMatPlayer.emissive.set(brawler.trim); }
  playerGroup.getObjectByName('body').scale.set(brawler.radius * 1.3, 0.6, brawler.radius * 1.3);
  playerRing.scale.setScalar(brawler.radius * 1.58);
  playerMarker.scale.setScalar(brawler.radius * 2.6);
  playerMarkerMat.color.set(brawler.color);
}

// ---------------------------------------------------------------------------
// Chests and upgrade choices
// ---------------------------------------------------------------------------
function dropChest(x, z, n = 1) {
  for (let i = 0; i < n; i++) {
    const mesh = makeChestMesh();
    mesh.position.set(x + i * 0.9, 0, z);
    scene.add(mesh);
    chests.push({ x: x + i * 0.9, z, mesh, t: Math.random() * 6 });
  }
}

const availableCards = () => eligibleCards(run, brawler);
const drawCards = (pool = availableCards(), limit = run.cardCount) => sampleCards(pool, limit, wave, random);

function alternatives() {
  return availableCards().filter(u => !cardChoices.includes(u));
}

function openCards() {
  if (cardsOpen) return;
  cardChoices = drawCards();
  if (!cardChoices.length) return;
  if (cardChoices.length === 1) {
    takeCard(cardChoices[0]);
    return;
  }
  clearTouch();
  cardsOpen = true;
  $('stats').hidden = true;
  renderCards();
  $('cards').classList.add('show');
  sound(523, 0.15, 'triangle', 784, 0.08);
  sound(659, 0.2, 'triangle', 988, 0.06);
}

function renderCards(banish = false) {
  banishing = banish;
  paintCards({ banish, fresh: alternatives(), cardChoices, run, brawler, isTouch, chooseCard });
}

function rerollCards() {
  const fresh = alternatives();
  if (!cardsOpen || banishing || !run.rerolls || fresh.length < cardChoices.length) return;
  run.rerolls--;
  cardChoices = drawCards(fresh);
  renderCards();
}

function chooseCard(i) {
  if (!cardsOpen || !cardChoices[i]) return;
  const u = cardChoices[i];
  if (banishing) {
    const [replacement] = drawCards(alternatives(), 1);
    if (!replacement) return;
    run.banned.push(u.id);
    cardChoices[i] = replacement;
    renderCards();
    return;
  }
  cardsOpen = false;
  $('cards').classList.remove('show');
  grace = 0.8;
  takeCard(u);
}

function takeCard(u) {
  const first = !run.owned.includes(u.id);
  u.apply(run, hero, brawler, maxHp);
  run.owned.push(u.id);
  updatePerks();
  const unlocked = first && availableCards().find(other => other.need === u.id);
  banner(unlocked ? 'UNLOCKED · ' + unlocked.name : 'POWER UP · ' + u.name);
  const tone = { common: 520, rare: 660, epic: 880 }[u.rarity];
  sound(tone, 0.16, 'triangle', tone * 1.5, 0.08);
  burst(hero.x, hero.z, 10, 'heal');
}

function updatePerks() {
  const counts = {};
  for (const id of run.owned) counts[id] = (counts[id] || 0) + 1;
  const items = Object.entries(counts).map(([id, n]) => {
    const u = UPGRADES.find(u => u.id === id);
    return { name: u ? u.name : id, n, rarity: u?.rarity ?? 'common' };
  });
  const label = it => `${it.name}${it.n > 1 ? ` ×${it.n}` : ''}`;
  $('pausePerks').textContent = items.length ? items.map(label).join(' · ') : '';
}

// ---------------------------------------------------------------------------
// Effects and particles
// ---------------------------------------------------------------------------
function burst(x, z, n, kind) {
  const material = particleMats[kind] ?? particleMats.spark;
  let spawned = 0;
  for (const p of particlePool) {
    if (p.life > 0) continue;
    const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 4;
    p.mesh.visible = true;
    p.mesh.material = material;
    p.mesh.position.set(x, 0.35 + Math.random() * 0.3, z);
    p.vx = Math.cos(a) * sp;
    p.vz = Math.sin(a) * sp;
    p.maxLife = p.life = 0.3 + Math.random() * 0.35;
    p.mesh.scale.setScalar(1);
    if (++spawned >= n) break;
  }
}

function addEffect(mesh, life, grow = 0) {
  mesh.userData.life = life;
  mesh.userData.maxLife = life;
  mesh.userData.grow = grow;
  scene.add(mesh);
  effects.push(mesh);
}

function ringFx(x, z, color, life, grow = 2, y = 0.4) {
  const m = flat(new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide })));
  m.position.set(x, y, z);
  addEffect(m, life, grow);
}

function chainFx(x1, z1, x2, z2, color = PALETTE.yellow) {
  const dx = x2 - x1, dz = z2 - z1;
  const len = Math.hypot(dx, dz) || 0.1;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, len), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  m.position.set(x1 + dx / 2, 0.5, z1 + dz / 2);
  m.rotation.y = Math.atan2(dx, dz);
  addEffect(m, 0.18);
}

// A quick wash over the whole screen — the punch behind a super, a takedown or a hit taken.
function screenFlash(color, alpha = 0.3, ms = 250) {
  const el = $('flash');
  // Screen reads as a glow on a dark theme; on a light one it would vanish, so multiply instead.
  el.style.mixBlendMode = PALETTE.mode === 'light' ? 'multiply' : 'screen';
  el.style.transition = 'none';
  el.style.background = color;
  el.style.opacity = String(alpha);
  void el.offsetWidth;                                      // commit the start value...
  el.style.transition = `opacity ${ms}ms ease-out`;         // ...then fade it out
  el.style.opacity = '0';
}

// ---------------------------------------------------------------------------
// Shots
// ---------------------------------------------------------------------------
function spawnShot(o) {
  const playerShot = o.from === 'player';
  const muts = playerShot ? run.muts : new Set();
  const s = {
    source: o.source, x: o.x, z: o.z, dx: o.dx, dz: o.dz, speed: o.speed, damage: o.damage,
    left: o.range, range: o.range, maxLeft: Math.max(0.001, o.range), lob: o.lob ?? false, size: o.size, from: o.from,
    pierce: o.pierce ?? (muts.has('pierce') ? 1 : 0),
    ricochet: o.ricochet ?? (muts.has('ricochet') ? 1 + run.bounceBonus : 0),
    split: o.split ?? muts.has('split'),
    explosive: o.explosive ?? muts.has('explosive'),
    chain: o.chain ?? muts.has('chain'),
    homing: o.homing ?? muts.has('homing'),
    poison: o.poison ?? muts.has('poison'),
    boomerang: o.boomerang ?? muts.has('boomerang'),
    frost: o.frost ?? muts.has('frost'),
    vine: o.vine ?? false,
    child: o.child ?? false,
    trail: o.trail ?? false, trailT: 0.12,
    volley: o.volley ?? -1, refunded: false,
    ammoFrac: o.ammoFrac ?? ammoFrac(),                      // the magazine at the moment of firing, for ammo-scaled effects
    returning: false,
    hitSet: new Set(),
  };
  const mesh = new THREE.Mesh(geo.bullet, s.from === 'player' ? shotMatPlayer : shotMatEnemy);
  mesh.scale.set(s.size, s.size * 0.5, s.size);
  mesh.position.set(s.x, 0.45, s.z);
  scene.add(mesh);
  s.mesh = mesh;
  shots.push(s);
}

function fireBrawler() {
  const f = brawler.fire;
  const frac = ammoFrac();                                     // read before the shot is spent
  ammo--;
  volley++;                                                   // one refund at most per shot fired
  const pellets = f.pellets + run.pelletsBonus;
  const spread = f.spread * run.spreadMul;
  const boost = overdrive > 0 ? 1.6 : 1;
  const full = 1 + run.fullDamage * frac;                      // PRESSURE POINT: the fuller the mag, the harder it hits
  const weak = weakT > 0 ? 0.75 : 1;                           // the wrecker's sap
  for (let i = 0; i < pellets; i++) {
    const offset = pellets > 1 ? (i / (pellets - 1) - 0.5) * spread : (random() - 0.5) * spread;
    const a = aim + offset;
    spawnShot({
      x: hero.x + Math.sin(a) * 0.2, z: hero.z + Math.cos(a) * 0.2,
      dx: Math.sin(a), dz: Math.cos(a),
      speed: f.speed * run.speedMulShot, damage: f.damage * boost * run.damageMul * full * weak,
      range: f.range * run.rangeMul, size: f.size * run.sizeMul, from: 'player', volley, ammoFrac: frac,
      pierce: run.railPierce + (run.muts.has('pierce') ? 1 : 0),
      explosive: f.explosive, lob: f.lob,
    });
  }
  shake = Math.max(shake, 0.05);                            // the gun kicks the frame a little
  sound(brawler.id === 'pip' ? 720 : brawler.id === 'jolt' ? 520 : 300, 0.06, 'square', brawler.id === 'pip' ? 260 : 180, 0.05);
  burst(hero.x + Math.sin(aim) * 0.7, hero.z + Math.cos(aim) * 0.7, 3, 'spark');
}

function explodeAt(x, z, radius, damage, exclude = null) {
  for (const e of [...enemies]) {
    if (e === exclude) continue;
    if ((e.x - x) ** 2 + (e.z - z) ** 2 < (radius + e.radius) ** 2) hurtEnemy(e, damage);
  }
  ringFx(x, z, PALETTE.orange, 0.3, radius);
  noise(0.2, 0.18, 700);
}

function chainFrom(from, damage, jumps, seen = new Set([from])) {
  if (jumps <= 0) return;
  let best = null, bestD = 25;
  for (const o of enemies) {
    if (seen.has(o)) continue;
    const d = (o.x - from.x) ** 2 + (o.z - from.z) ** 2;
    if (d < bestD) { bestD = d; best = o; }
  }
  if (!best) return;
  seen.add(best);
  chainFx(from.x, from.z, best.x, best.z);
  hurtEnemy(best, damage);
  chainFrom(best, damage * 0.6, jumps - 1, seen);
}

function hitEnemy(e, s) {
  let dmg = s.damage;
  if (brawler.id === 'grizz' && run.pointBlank > 0 && Math.hypot(e.x - hero.x, e.z - hero.z) < 2.5) dmg *= 1 + run.pointBlank;
  if (run.lastStand && hero.hp < maxHp() * 0.35) dmg *= 1 + run.lastStandBonus;
  if (run.momentum > 0 && heroMoving) dmg *= 1 + run.momentum;
  if (run.firstBlood > 0 && e.hp >= e.maxHp) dmg *= 1 + run.firstBlood;   // HUNTER
  if (run.longShot > 0) dmg *= 1 + run.longShot * Math.min(1, Math.hypot(e.x - hero.x, e.z - hero.z) / 12);
  const crit = random() < run.crit;
  if (crit) dmg *= 2;
  hurtEnemy(e, dmg, crit);
  if (crit && run.critHeal > 0) healPlayer(dmg * run.critHeal);   // VAMPIRE CRIT
  if (run.quickRefund > 0 && ++run.hits % run.quickRefund === 0) addAmmo(1);
  if (run.gripChance > 0 && random() < run.gripChance) e.slowT = Math.max(e.slowT, 1.5);
  if (!s.refunded && s.volley !== refundedVolley) {          // landing a shot pays for part of the next pip
    s.refunded = true;
    refundedVolley = s.volley;
    addAmmo(refundPerShot(brawler, run));
  }
  if (run.overflow) chargeSuper(brawler.charge * 1.5 * s.ammoFrac);   // OVERFLOW: a little more charge with more ammo
  if (run.lifesteal > 0) healPlayer(dmg * run.lifesteal);
  if (s.poison || run.poisonShots) { e.poisonT = 3; e.poisonDps = Math.max(e.poisonDps, dmg * 0.16 * (1 + run.poisonBoost)); }
  if (s.frost) e.slowT = 1.5;
  if (s.explosive) explodeAt(s.x, s.z, 1.7 * run.explodeRadius, dmg * run.explodeDamage * (brawler.explodeMul ?? 1), e);
  if (s.chain) chainFrom(e, dmg * 0.5, run.chainJumps);
  if (s.split && !s.child) {
    const base = Math.atan2(s.dx, s.dz);
    for (const off of [-0.4, 0.4]) {
      spawnShot({
        x: s.x, z: s.z, dx: Math.sin(base + off), dz: Math.cos(base + off),
        speed: s.speed, damage: s.damage * 0.5, range: 4, size: s.size, from: 'player', volley: s.volley,
        split: false, boomerang: false, child: true, pierce: run.prism ? 1 : 0,
      });
    }
  }
}

function updateShots(dt) {
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];

    if (s.homing) {
      const target = nearestEnemyTo(s.x, s.z, 5.5);
      if (target) {
        const want = Math.atan2(target.x - s.x, target.z - s.z);
        const have = Math.atan2(s.dx, s.dz);
        let diff = want - have;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turn = clamp(diff, -1.6 * dt, 1.6 * dt);      // barely a nudge: it helps a near miss, nothing more
        s.dx = Math.sin(have + turn);
        s.dz = Math.cos(have + turn);
      }
    }
    if (s.returning) {
      const hx = hero.x - s.x, hz = hero.z - s.z;
      const hd = Math.hypot(hx, hz) || 1;
      s.dx = hx / hd;
      s.dz = hz / hd;
      if (hd < 0.7) { scene.remove(s.mesh); shots.splice(i, 1); continue; }
    }

    const step = s.speed * dt;
    s.x += s.dx * step;
    s.z += s.dz * step;
    s.left -= step;
    s.mesh.position.set(s.x, 0.45, s.z);
    if (s.trail) {                                           // the cannoneer's balls drag fire
      s.trailT -= dt;
      if (s.trailT <= 0) { s.trailT = 0.12; dropFlame(s.x, s.z, 1.5, true); }
    }
    if (s.lob) {                                             // a lobbed pod arcs, then drops
      const t = clamp(1 - Math.max(0, s.left) / s.maxLeft, 0, 1);
      s.mesh.position.y = 0.45 + Math.sin(t * Math.PI) * 1.15;
    }

    let dead = false;
    if (s.boomerang && !s.returning && s.left <= 0) {
      s.returning = true;
      s.left = 40;
      s.hitSet.clear();
    } else if (s.left <= 0) {
      dead = true;
      if (s.lob && s.explosive && s.from === 'player') {     // a pod that lands short still bursts
        explodeAt(s.x, s.z, 1.7 * run.explodeRadius, s.damage * run.explodeDamage * (brawler.explodeMul ?? 1));
        if (run.clusterPods) {                               // CLUSTER PODS: and throws shrapnel
          for (const off of [-0.7, 0.7]) {
            spawnShot({
              x: s.x, z: s.z, dx: Math.sin(aim + off), dz: Math.cos(aim + off),
              speed: 11, damage: s.damage * 0.4, range: 3, size: s.size * 0.7,
              from: 'player', explosive: true, child: true,
            });
          }
        }
      }
    }

    if (!dead && !s.returning && pointInWalls(s.x, s.z, s.size * 0.6)) {
      if (s.ricochet > 0) {
        s.ricochet--;
        let flipX = false, flipZ = false, bestPen = Infinity;
        for (const w of WALLS) {
          const px = w.w / 2 + s.size - Math.abs(s.x - w.x);
          const pz = w.d / 2 + s.size - Math.abs(s.z - w.z);
          if (px <= 0 || pz <= 0) continue;
          if (px < pz && px < bestPen) { bestPen = px; flipX = true; flipZ = false; }
          else if (pz < bestPen) { bestPen = pz; flipX = false; flipZ = true; }
        }
        if (flipX) s.dx = -s.dx;
        if (flipZ) s.dz = -s.dz;
        s.x += s.dx * 0.2;
        s.z += s.dz * 0.2;
        sound(500, 0.04, 'triangle', 700, 0.03);
      } else {
        dead = true;
        burst(s.x, s.z, 3, 'ghost');
      }
    }

    if (!dead && s.from === 'player') {
      for (const e of enemies) {
        if (s.hitSet.has(e)) continue;
        const rr = e.radius + s.size;
        if ((e.x - s.x) ** 2 + (e.z - s.z) ** 2 < rr * rr) {
          hitEnemy(e, s);
          if (s.pierce > 0) { s.pierce--; s.hitSet.add(e); }
          else dead = true;
          break;
        }
      }
    } else if (!dead) {
      const rr = hero.radius + s.size;
      if ((hero.x - s.x) ** 2 + (hero.z - s.z) ** 2 < rr * rr) {
        hurtPlayer(s.damage, s.source || 'Projectile');
        if (s.vine) {
          rootT = 1.2;
          rootRing.visible = true;
          burst(hero.x, hero.z, 8, 'heal');
        }
        dead = true;
      }
    }

    if (dead) {
      scene.remove(s.mesh);
      shots.splice(i, 1);
    }
    if (state !== 'playing') return;
  }
}

// ---------------------------------------------------------------------------
// Bombs
// ---------------------------------------------------------------------------
function throwBomb(x, z, tx, tz, damage, friendly = false, fire = false) {
  const mesh = new THREE.Mesh(geo.bullet, bombMat);
  mesh.scale.setScalar(0.2);
  mesh.position.set(x, 0.6, z);
  scene.add(mesh);
  const ring = flat(new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 24), new THREE.MeshBasicMaterial({ color: friendly ? PALETTE.orange : PALETTE.red, transparent: true, opacity: 0.3, side: THREE.DoubleSide })));
  ring.position.set(tx, 0.04, tz);
  ring.scale.setScalar(0.4);
  scene.add(ring);
  bombs.push({ x, z, tx, tz, t: 0.9, radius: 1.7, damage, mesh, ring, friendly, fire });
}

function updateBombs(dt) {
  for (let i = bombs.length - 1; i >= 0; i--) {
    const b = bombs[i];
    b.t -= dt;
    const k = 1 - Math.max(0, b.t) / 0.9;
    b.mesh.position.set(b.x + (b.tx - b.x) * k, 0.6 + Math.sin(k * Math.PI) * 1.2, b.z + (b.tz - b.z) * k);
    b.ring.scale.setScalar(0.4 + k * b.radius);
    b.ring.material.opacity = 0.25 + k * 0.5;
    if (b.t <= 0) {
      scene.remove(b.mesh);
      scene.remove(b.ring);
      b.ring.material.dispose();
      bombs.splice(i, 1);
      if (b.friendly) {                                       // your own ordnance lands on bots
        for (const e of [...enemies]) {
          if (Math.hypot(e.x - b.tx, e.z - b.tz) < b.radius + e.radius) hurtEnemy(e, b.damage);
        }
      } else if (Math.hypot(hero.x - b.tx, hero.z - b.tz) < b.radius + hero.radius) hurtPlayer(b.damage, b.fire ? 'Fire bomb' : 'Bomb');
      burst(b.tx, b.tz, 16, b.friendly ? 'kill' : 'hurt');
      ringFx(b.tx, b.tz, b.friendly ? PALETTE.orange : PALETTE.red, 0.3, b.radius);
      if (b.fire) { dropFlame(b.tx, b.tz, 3.5); dropFlame(b.tx + 0.6, b.tz - 0.4, 2.5, true); dropFlame(b.tx - 0.5, b.tz + 0.5, 2.5, true); }
      noise(0.35, 0.3, 400);
      shake = 0.4;
      if (state !== 'playing') return;
    }
  }
}

// ---------------------------------------------------------------------------
// Damage
// ---------------------------------------------------------------------------
// Supers charge slowly on purpose: they are the big payoff, not a filler.
const SUPER_GAIN = 0.75;                    // the overall throttle on every source of super charge
function chargeSuper(n) {
  superCharge = Math.min(1, superCharge + n * run.superRateMul * SUPER_GAIN);
}

function hurtEnemy(e, amount, crit = false) {
  if (e.hp <= 0) return;
  if (run.execute && e.hp < e.maxHp * run.executeAt) amount *= run.executeMul;
  const mul = e.bracing ? 0.2 : 1;
  e.hp -= amount * mul;
  if (damageNumbers) floatText(`${Math.round(amount * mul)}`, crit ? PALETTE.yellow : PALETTE.foreground, e.x, e.z, crit ? 'crit' : 'dmg');
  e.flash = 0.14;
  chargeSuper(brawler.charge);
  burst(e.x, e.z, crit ? 9 : 5, crit ? 'kill' : 'spark');
  if (crit) { ringFx(e.x, e.z, PALETTE.yellow, 0.22, 1.7); shake = Math.max(shake, 0.1); }
  noise(0.05, 0.07, 1500);
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  const at = enemies.indexOf(e);
  if (at < 0) return;
  enemies.splice(at, 1);
  scene.remove(e.mesh);
  e.hpTag?.remove();
  if (e.type === 'phantom') {                                // a hallucination just dissolves
    burst(e.x, e.z, 10, 'ghost');
    ringFx(e.x, e.z, PALETTE.magenta, 0.3, 2);
    return;
  }
  burst(e.x, e.z, e.type === 'boss' ? 40 : e.elite ? 20 : e.type === 'brute' ? 26 : 12, 'kill');
  const big = e.elite || e.type === 'brute' || e.type === 'boss';
  ringFx(e.x, e.z, ENEMY_TYPES[e.type].color, big ? 0.45 : 0.3, big ? 4 : 2.4);
  shake = Math.max(shake, e.type === 'boss' ? 0.75 : big ? 0.35 : 0.12);
  if (e.type === 'boss') screenFlash('var(--red)', 0.4, 380);
  sound(e.type === 'boss' ? 70 : e.type === 'brute' ? 90 : 200, 0.28, 'sawtooth', 50, 0.1);
  kills++;
  combo = comboT > 0 ? Math.min(combo + 1, 9) : 1;
  comboT = 2.6 + run.comboHold;
  score += Math.round(100 * combo * (1 + run.scoreMul));
  if (combo > 1) sound(420 + combo * 55, 0.07, 'triangle', 640 + combo * 70, 0.05);   // the tempo keeps rising
  chargeSuper(0.01);
  if (run.killHeal) healPlayer(run.killHeal);
  if (run.killHealPct > 0) healPlayer(maxHp() * run.killHealPct);
  if (run.killReset && dashCharges < DASH_CHARGES) {          // KILL CHAIN
    dashCharges++;
    ringFx(hero.x, hero.z, PALETTE.cyan, 0.25, 1.8);
  }
  gainAmmo(run.killAmmo);                                     // a takedown refills a pip on the spot
  if (run.frostNova) {                                       // FROST NOVA: the garden goes cold around a kill
    ringFx(e.x, e.z, PALETTE.cyan, 0.3, 3.4);
    for (const o of enemies) if (Math.hypot(o.x - e.x, o.z - e.z) < 4) o.slowT = Math.max(o.slowT, 1.5);
  }
  if (e.type === 'splitter') {
    for (const off of [-0.7, 0.7]) spawnEnemy('mite', e.x + off, e.z + off * 0.5);
  }
  if (e.type === 'boss' && !enemies.some(o => o.type === 'boss')) endBossArena();   // the spell breaks with the last Warden
  if (e.type === 'brute') { if (random() < 0.5) dropChest(e.x, e.z, 1); }
  else if (e.type === 'boss') dropChest(e.x, e.z, 1);
  else if (e.elite && random() < 0.28) dropChest(e.x, e.z, 1);
}

function healPlayer(amount) {
  amount *= run.healMul;                                      // SECOND NATURE
  const before = hero.hp;
  hero.hp = Math.min(maxHp(), hero.hp + amount);
  const got = hero.hp - before;
  if (got > 1) floatText(`+${Math.round(got)}`, PALETTE.green, hero.x, hero.z, 'heal');
}

function weakenPlayer(seconds) {
  weakT = Math.max(weakT, seconds);
  ringFx(hero.x, hero.z, PALETTE.muted, 0.4, 3);
  burst(hero.x, hero.z, 10, 'ghost');
  floatText('WEAKENED', PALETTE.muted, hero.x, hero.z);
  sound(180, 0.2, 'sawtooth', 90, 0.06);
}

function hurtPlayer(amount, source) {
  if (hero.hp <= 0 || grace > 0) return;
  if (dashT > 0) {                                           // a dash slips through attacks entirely
    burst(hero.x, hero.z, 3, 'ghost');
    if (run.dashCharge) {                                   // PERFECT PARRY: and feeds your super
      chargeSuper(0.04);
      ringFx(hero.x, hero.z, PALETTE.cyan, 0.2, 1.4);
    }
    return;
  }
  if (shieldT > 0) amount *= 0.45;                          // Bloom shrugs off the worst of it
  run.damageTaken += Math.min(amount, hero.hp);
  lastHit = source.toUpperCase() + ' · ' + Math.round(amount) + ' damage';
  hero.hp -= amount;
  if (shieldT > 0 && run.reflect > 0) {                     // THORNSKIN: the shell bites back
    ringFx(hero.x, hero.z, PALETTE.green, 0.25, 2.2);
    for (const o of [...enemies]) {
      if (Math.hypot(o.x - hero.x, o.z - hero.z) < 3) hurtEnemy(o, amount * run.reflect);
    }
  }
  if (run.retaliate > 0) {                                   // SPIKE ARMOR
    ringFx(hero.x, hero.z, PALETTE.red, 0.25, 2);
    for (const o of [...enemies]) {
      if (Math.hypot(o.x - hero.x, o.z - hero.z) < 2.6) hurtEnemy(o, amount * run.retaliate);
    }
  }
  sinceHit = 0;
  shake = Math.max(shake, 0.5);
  screenFlash('var(--red)', 0.3, 340);
  noise(0.2, 0.2, 350);
  sound(120, 0.15, 'sine', 60, 0.1);
  burst(hero.x, hero.z, 8, 'hurt');
  if (hero.hp <= 0 && run.secondChance) {                     // SECOND CHANCE: one rescue a run
    run.secondChance = false;
    hero.hp = maxHp() * 0.35;
    ringFx(hero.x, hero.z, PALETTE.yellow, 0.6, 5);
    burst(hero.x, hero.z, 24, 'heal');
    banner('SECOND CHANCE');
    sound(300, 0.4, 'triangle', 900, 0.12);
    return;
  }
  if (hero.hp <= 0) {
    hero.hp = 0;
    burst(hero.x, hero.z, 30, 'kill');
    noise(0.6, 0.35, 250);
    endRound(false, { title: 'KNOCKED OUT', detail: `Wave ${wave} · ${kills} takedown${kills === 1 ? '' : 's'} · ${formatScore(score)} pts` });
  }
}

// ---------------------------------------------------------------------------
// Supers
// ---------------------------------------------------------------------------
function castSuper() {
  superCharge = 0;
  superReadyPrev = false;
  if (run.superReset) {                                       // SUPER CONDUCTOR
    if (dashCharges < DASH_CHARGES) ringFx(hero.x, hero.z, PALETTE.cyan, 0.3, 2.4);
    dashCharges = DASH_CHARGES;
  }
  const S = (1 + rampForWave(wave) * 1.5) * (1 + run.superDamage);   // supers outrun the garden, and keep meaning
  shake = Math.max(shake, 0.9);
  fovPunch = 9;                                             // the camera leans in for the payoff
  screenFlash('var(--accent)', 0.32, 300);
  sound(160, 0.5, 'sawtooth', 950, 0.16);
  noise(0.3, 0.22, 900);
  if (run.superHeal) healPlayer(maxHp() * run.superHeal);       // SECOND BLOOM
  if (run.superShield) shieldT = Math.max(shieldT, run.superShield);   // SUPER ARMOR
  if (brawler.id === 'grizz') {
    ringFx(hero.x, hero.z, brawler.color, 0.5, 6.4);
    ringFx(hero.x, hero.z, PALETTE.foreground, 0.3, 4.2);
    for (const e of [...enemies]) {
      const d = Math.hypot(e.x - hero.x, e.z - hero.z);
      if (d < 6.5 && !lineHitsWall(hero.x, hero.z, e.x, e.z)) {
        hurtEnemy(e, 1500 * S * run.damageMul);
        const ux = (e.x - hero.x) / (d || 1), uz = (e.z - hero.z) / (d || 1);
        e.x += ux * 3.6;
        e.z += uz * 3.6;
        e.slowT = Math.max(e.slowT, 1.6);                    // nothing walks out of this at full speed
      }
    }
    noise(0.4, 0.3, 500);
  } else if (brawler.id === 'pip') {
    const len = 20;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, len), new THREE.MeshBasicMaterial({ color: brawler.color, transparent: true, opacity: 0.85 }));
    beam.position.set(hero.x + Math.sin(aim) * len / 2, 0.55, hero.z + Math.cos(aim) * len / 2);
    beam.rotation.y = aim;
    addEffect(beam, 0.3);
    for (const e of [...enemies]) {
      const px = e.x - hero.x, pz = e.z - hero.z;
      const t = px * Math.sin(aim) + pz * Math.cos(aim);
      if (t < 0 || t > len) continue;
      const perp = Math.abs(px * Math.cos(aim) - pz * Math.sin(aim));
      if (perp < 1.5 + e.radius && !lineHitsWall(hero.x, hero.z, e.x, e.z)) {
        hurtEnemy(e, 3200 * S * run.damageMul);
        const ux = Math.sin(aim), uz = Math.cos(aim);
        e.x += ux * 1.6; e.z += uz * 1.6;
      }
    }
    noise(0.3, 0.25, 2000);
    sound(800, 0.3, 'square', 120, 0.12);
  } else if (brawler.id === 'cinder') {
    // METEOR FALL: five pods, one per bot, all landing at once
    const rain = enemies.length ? shuffle([...enemies], random).slice(0, 5) : [];
    if (!rain.length) rain.push({ x: hero.x + Math.sin(aim) * 5, z: hero.z + Math.cos(aim) * 5 });
    ringFx(hero.x, hero.z, brawler.color, 0.5, 4);
    for (const e of rain) throwBomb(hero.x, hero.z, e.x, e.z, 1300 * S * run.damageMul, true);
    noise(0.45, 0.3, 500);
    sound(180, 0.35, 'sawtooth', 60, 0.12);
  } else if (brawler.id === 'thorn') {
    // BULL RUSH: tear through everything in a line and stop at the far hedge
    const ux = Math.sin(aim), uz = Math.cos(aim);
    let reach = 8;
    for (let d = 1; d <= 8; d += 0.4) {
      if (pointInWalls(hero.x + ux * d, hero.z + uz * d, hero.radius)) { reach = Math.max(1, d - 0.8); break; }
    }
    const ox = hero.x, oz = hero.z;
    hero.x += ux * reach;
    hero.z += uz * reach;
    clampArena(hero);
    for (const e of [...enemies]) {
      const px = e.x - ox, pz = e.z - oz;
      const t = px * ux + pz * uz;
      if (t < -1 || t > reach + 1.5) continue;
      if (Math.abs(px * uz - pz * ux) < 1.7 + e.radius) {
        hurtEnemy(e, 1700 * S * run.damageMul);
        if (run.rushHeal > 0) healPlayer(maxHp() * run.rushHeal);
        e.x += ux * 2.2;
        e.z += uz * 2.2;
        e.slowT = Math.max(e.slowT, 1);
      }
    }
    for (let i = 0; i <= 12; i++) burst(ox + ux * reach * i / 12, oz + uz * reach * i / 12, 3, 'spark');
    shake = Math.max(shake, 1.1);
    noise(0.35, 0.28, 450);
  } else if (brawler.id === 'moss') {
    // BLOOM: mend yourself, shrug off the next few hits, shove the garden back
    healPlayer(maxHp() * 0.45);
    shieldT = (3 + run.bloomBonus) * (1 + run.superDuration);
    ringFx(hero.x, hero.z, PALETTE.green, 0.6, 7);
    ringFx(hero.x, hero.z, PALETTE.cyan, 0.4, 4.4);
    for (const e of [...enemies]) {
      const d = Math.hypot(e.x - hero.x, e.z - hero.z);
      if (d < 7) {
        const ux = (e.x - hero.x) / (d || 1), uz = (e.z - hero.z) / (d || 1);
        e.x += ux * 2.6 * (1 + run.bloomPush);
        e.z += uz * 2.6 * (1 + run.bloomPush);
        e.slowT = Math.max(e.slowT, 2.5 + run.bloomPush);
      }
    }
    burst(hero.x, hero.z, 30, 'heal');
    sound(660, 0.45, 'triangle', 1320, 0.12);
    noise(0.3, 0.2, 700);
  } else if (brawler.id === 'jolt') {
    // OVERDRIVE: the storm comes on, and arcs through everything nearby
    overdrive = (6.5 + run.overdriveBonus) * (1 + run.superDuration);
    const targets = [...enemies].sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z)).slice(0, 4);
    for (const e of targets) {
      if (Math.hypot(e.x - hero.x, e.z - hero.z) > 6) continue;
      chainFx(hero.x, hero.z, e.x, e.z);
      hurtEnemy(e, 650 * S * run.damageMul);
    }
    ringFx(hero.x, hero.z, brawler.color, 0.5, 3.2);
    ringFx(hero.x, hero.z, PALETTE.foreground, 0.35, 1.8);
    sound(500, 0.4, 'square', 1000, 0.12);
  } else if (brawler.id === 'sable') {
    // CULL: a wide slash; anything already wounded is finished outright
    ringFx(hero.x, hero.z, brawler.color, 0.5, 5.4);
    for (const e of [...enemies]) {
      const d = Math.hypot(e.x - hero.x, e.z - hero.z);
      if (d > 5.4 || lineHitsWall(hero.x, hero.z, e.x, e.z)) continue;
      hurtEnemy(e, (e.hp < e.maxHp * 0.35 ? 4000 : 1400) * S * run.damageMul);
      const ux = (e.x - hero.x) / (d || 1), uz = (e.z - hero.z) / (d || 1);
      e.x += ux * 1.4;
      e.z += uz * 1.4;
    }
    burst(hero.x, hero.z, 26, 'kill');
    sound(300, 0.35, 'sawtooth', 90, 0.12);
  } else if (brawler.id === 'wren') {
    // HEDGE MAZE: a ring of thorns around where you aim, and the garden bites what is inside
    const ap = aimPoint();
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const x = clamp(ap.x + Math.sin(a) * 2.2, -ARENA_X + 1, ARENA_X - 1);
      const z = clamp(ap.z + Math.cos(a) * 2.2, -ARENA_Z + 1, ARENA_Z - 1);
      if (!pointInWalls(x, z, 0.7)) growBramble(x, z);
    }
    for (const e of [...enemies]) {
      if (Math.hypot(e.x - ap.x, e.z - ap.z) < 2.4) {
        hurtEnemy(e, 1200 * S * run.damageMul);
        e.slowT = Math.max(e.slowT, 2);
      }
    }
    ringFx(ap.x, ap.z, brawler.color, 0.6, 2.6);
    sound(330, 0.4, 'triangle', 660, 0.1);
  } else if (brawler.id === 'nix') {
    // SHADOW STEP: blink toward the cursor, cutting everything on the way through
    const ap = aimPoint();
    const ux = Math.sin(ap.angle), uz = Math.cos(ap.angle);
    let reach = Math.min(8, ap.dist + 1);
    for (let d = 0.6; d <= reach; d += 0.4) {
      if (pointInWalls(hero.x + ux * d, hero.z + uz * d, hero.radius)) { reach = Math.max(0.6, d - 0.6); break; }
    }
    const ox = hero.x, oz = hero.z;
    hero.x += ux * reach;
    hero.z += uz * reach;
    collideCircle(hero);
    clampArena(hero);
    for (const e of [...enemies]) {
      const px = e.x - ox, pz = e.z - oz;
      const t = px * ux + pz * uz;
      if (t < -1 || t > reach + 1.5) continue;
      if (Math.abs(px * uz - pz * ux) < 1.6 + e.radius) hurtEnemy(e, 1600 * S * run.damageMul);
    }
    for (let i = 0; i <= 10; i++) burst(ox + ux * reach * i / 10, oz + uz * reach * i / 10, 3, 'ghost');
    sound(880, 0.25, 'sine', 220, 0.09);
  } else if (brawler.id === 'quill') {
    // CROSSFIRE: three rails raked across the garden
    for (const off of [-0.28, 0, 0.28]) {
      const ux = Math.sin(aim + off), uz = Math.cos(aim + off);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.05, 22), new THREE.MeshBasicMaterial({ color: brawler.color, transparent: true, opacity: 0.75 }));
      beam.position.set(hero.x + ux * 11, 0.55, hero.z + uz * 11);
      beam.rotation.y = aim + off;
      addEffect(beam, 0.28);
      for (const e of [...enemies]) {
        const px = e.x - hero.x, pz = e.z - hero.z;
        const t = px * ux + pz * uz;
        if (t < 0 || t > 22) continue;
        if (Math.abs(px * uz - pz * ux) < 1.2 + e.radius) hurtEnemy(e, 2100 * S * run.damageMul);
      }
    }
    noise(0.3, 0.24, 1800);
    sound(1100, 0.3, 'square', 200, 0.1);
  } else if (brawler.id === 'bram') {
    // EARTHSPLIT: the ground cracks, everything close is thrown back and slowed
    const R = 6 * (1 + run.superRadius);
    shieldT = Math.max(shieldT, 2.5);
    ringFx(hero.x, hero.z, brawler.color, 0.6, R);
    ringFx(hero.x, hero.z, PALETTE.foreground, 0.4, R * 0.55);
    for (const e of [...enemies]) {
      const d = Math.hypot(e.x - hero.x, e.z - hero.z);
      if (d > R) continue;
      hurtEnemy(e, 1800 * S * run.damageMul);
      const ux = (e.x - hero.x) / (d || 1), uz = (e.z - hero.z) / (d || 1);
      e.kbX = ux * 12; e.kbZ = uz * 12; e.kbT = 0.3;
      e.slowT = Math.max(e.slowT, 1.8);
    }
    shake = Math.max(shake, 1);
    noise(0.5, 0.35, 300);
  } else if (brawler.id === 'fern') {
    // OVERGROWTH: the garden roots itself, and the roots bite
    const R = 5.5 * (1 + run.superRadius);
    ringFx(hero.x, hero.z, brawler.color, 0.7, R);
    ringFx(hero.x, hero.z, PALETTE.magenta, 0.5, R * 0.6);
    for (const e of [...enemies]) {
      if (Math.hypot(e.x - hero.x, e.z - hero.z) > R) continue;
      e.slowT = Math.max(e.slowT, 3 + run.superRoot);
      e.poisonT = Math.max(e.poisonT, 4);
      e.poisonDps = Math.max(e.poisonDps, 300 * S);
      hurtEnemy(e, 600 * S * run.damageMul);
    }
    burst(hero.x, hero.z, 30, 'heal');
    sound(520, 0.5, 'triangle', 260, 0.1);
  } else {
    overdrive = (6.5 + run.overdriveBonus) * (1 + run.superDuration);
    ringFx(hero.x, hero.z, brawler.color, 0.5, 3.2);
    ringFx(hero.x, hero.z, PALETTE.foreground, 0.35, 1.8);
    sound(500, 0.4, 'square', 1000, 0.12);
  }
}

// ---------------------------------------------------------------------------
// Spawning and waves
// ---------------------------------------------------------------------------
function spawnEnemy(type, atX, atZ) {
  const def = ENEMY_TYPES[type];
  // Every third wave the garden takes a step up: slow at first, then it compounds hard.
  // Past the midgame it keeps climbing every single wave, so wave-30 one-shots stop working.
  const ramp = rampForWave(wave);
  const hpScale = (1 + ramp) * (1 + Math.max(0, wave - 24) * 0.06);
  const dmgScale = 1 + ramp * 0.8;
  const speedScale = 1 + Math.min(0.55, Math.floor((wave - 1) / 3) * 0.035);
  const elite = type !== 'boss' && type !== 'mite' && type !== 'phantom' && wave >= 3 && random() < Math.min(0.32, 0.06 + wave * 0.008);
  // Bots come in sizes: a runt is quick and flimsy, a hulk is slow, fat and hits harder.
  const sizeRoll = random();
  const size = type === 'boss' || type === 'mite' || type === 'phantom' ? 1 : sizeRoll < 0.2 ? 0.78 : sizeRoll < 0.36 ? 1.32 : 1;

  let x = atX, z = atZ;
  if (x === undefined && (type === 'boss' || type === 'brute')) {
    // Big bots never start in a corner: they wedge there and never get out.
    const wide = [[0, -ARENA_Z + 1.9], [0, ARENA_Z - 1.9], [-ARENA_X + 1.9, 0], [ARENA_X - 1.9, 0], [0, 0],
      [-ARENA_X * 0.55, -ARENA_Z * 0.6], [ARENA_X * 0.55, ARENA_Z * 0.6], [-ARENA_X * 0.55, ARENA_Z * 0.6], [ARENA_X * 0.55, -ARENA_Z * 0.6]];
    const open = wide.filter(([px, pz]) => !pointInWalls(px, pz, def.radius + 0.4) && Math.hypot(px - hero.x, pz - hero.z) > 4);
    const pool = open.length ? open : wide;
    let bestSpot = pool[0];
    for (const p of pool) if (Math.hypot(p[0] - hero.x, p[1] - hero.z) > Math.hypot(bestSpot[0] - hero.x, bestSpot[1] - hero.z)) bestSpot = p;
    [x, z] = bestSpot;
  } else if (x === undefined) {
    let spawn = SPAWNS[Math.floor(random() * SPAWNS.length)];
    if (Math.hypot(spawn[0] - hero.x, spawn[1] - hero.z) < 7) {
      spawn = SPAWNS.reduce((best, p) => (Math.hypot(p[0] - hero.x, p[1] - hero.z) > Math.hypot(best[0] - hero.x, best[1] - hero.z) ? p : best), SPAWNS[0]);
    }
    [x, z] = spawn;
  }

  const hp = def.hp * hpScale * (elite ? 2.2 : 1) * (size > 1 ? 1.7 : size < 1 ? 0.65 : 1);
  const mesh = makeEnemyMesh(type, elite);
  mesh.position.set(x, 0, z);
  if (size !== 1) mesh.scale.setScalar(size);
  scene.add(mesh);
  ringFx(x, z, def.color, 0.35, 2.2, 0.1);                  // it arrives with a mark on the ground
  if (type === 'boss') {                                     // and the screen knows about it
    ringFx(x, z, PALETTE.red, 0.8, 7);
    screenFlash('var(--red)', 0.35, 420);
    shake = Math.max(shake, 0.9);
    noise(0.5, 0.35, 260);
  }

  const e = {
    type, elite, size, x, z, radius: def.radius * (elite ? 1.12 : 1) * size, mesh,
    hp, maxHp: hp,
    speed: def.speed * speedScale * (elite ? 1.15 : 1) * (size > 1 ? 0.85 : size < 1 ? 1.25 : 1) * 1.15,
    damage: (def.touch ?? 0) * dmgScale * (elite ? 1.3 : 1) * (size > 1 ? 1.3 : size < 1 ? 0.8 : 1),
    rangedDamage: (def.ranged?.damage ?? 0) * dmgScale,
    touchT: 0.6, shotT: 1 + random(), flash: 0, slowT: 0, poisonT: 0, poisonDps: 0,
    avoid: 0, avoidT: 0, braceT: 2, bracing: false, dashT: 0, dashCd: 1.5, windT: 0,
    stunT: 0, chargeT: 0, slamT: 0, slamCd: 3, summonT: 3 + random() * 2, burstLeft: 0, burstT: 0,
    auraT: 2, aimY: 0, wallT: 3 + random() * 2, volleyT: 8,
    stealthT: 1.4, hidden: false, lifeT: 6, kbX: 0, kbZ: 0, kbT: 0,
  };
  enemies.push(e);
  if (type !== 'phantom') {
    e.hpTag = document.createElement('div');
    e.hpTag.className = 'hpTag';
    $('labels').appendChild(e.hpTag);
  }
  burst(x, z, 8, 'ghost');
  sound(140, 0.18, 'sine', 70, 0.07);
}

function nextWave() {
  wave++;
  pressure = 0;                                             // each wave gets a fresh breath: the garden closes in only if you dawdle
  pressureWarned = false;
  clearShown = false;
  $('waveLabel').textContent = `WAVE ${wave}`;
  const boss = wave % 5 === 0;
  banner(boss ? `WAVE ${wave} · BOSS` : wave % 4 === 0 ? `WAVE ${wave} · SURGE` : `WAVE ${wave}`);
  // Spawns come in faster and faster: the first few give you a moment, then it pours.
  spawnQueue = waveComposition(wave, random).map((type, i) => ({ type, delay: Math.max(0.05, 0.24 * Math.pow(0.9, i)) }));
  saveWave();
  if (boss) {
    startBossArena();
    sound(147, 0.5, 'sawtooth', 147, 0.1);
    sound(196, 0.5, 'sawtooth', 196, 0.08);
  } else {
    sound(392, 0.25, 'triangle', 392, 0.07);
    sound(494, 0.25, 'triangle', 494, 0.06);
    sound(587, 0.3, 'triangle', 587, 0.05);
  }
}

function updateWaves(dt) {
  if (spawnQueue.length) {
    spawnQueue[0].delay -= dt;
    if (spawnQueue[0].delay <= 0) spawnEnemy(spawnQueue.shift().type);
  }
  const bossAlive = enemies.some(e => e.type === 'boss');
  // The next wave starts while the last few stragglers are still alive: no dead air.
  const windingDown = !spawnQueue.length && (enemies.length === 0 || (enemies.length <= 2 && !bossAlive));
  if (windingDown) {
    if (!clearShown) {                                        // the garden is thinning — say so
      clearShown = true;
      if ((wave + 1) % 5 === 0) waveBreak = 3;
      if (wave >= WIN_WAVE) {
        endRound(true, { title: 'GARDEN HELD', detail: `Wave ${wave} · ${kills} takedowns · ${formatScore(score)} pts` });
        return;
      }
      if (wave > 0) {
        banner(enemies.length ? `WAVE ${wave} · PRESS ON` : `WAVE ${wave} CLEAR`);
        sound(520, 0.18, 'triangle', 780, 0.08);
      }
    }
    // Waves can overlap with two stragglers. Sweep before changing the chest cost.
    if (wave > 0 && chests.length) {
      updateChests(0, true);
      if (cardsOpen) return;
    }
    waveBreak -= dt;
    if (waveBreak <= 0) { nextWave(); waveBreak = 0.4; }
  } else {
    clearShown = false;
    waveBreak = 0.4;
  }
}

// ---------------------------------------------------------------------------
// The garden fights back: boss arena changes, bramble walls, the hexer's gloom
// ---------------------------------------------------------------------------
function applyGloom(seconds) {
  gloomT = Math.max(gloomT, seconds);
  $('gloom').classList.add('on');
  renderer.domElement.style.filter = 'blur(1.2px) saturate(0.5) brightness(0.72)';
  ringFx(hero.x, hero.z, PALETTE.magenta, 0.4, 3);
  sound(300, 0.3, 'sawtooth', 90, 0.06);
  shake = Math.max(shake, 0.3);
}

function updateGloom(dt) {
  if (gloomT <= 0) return;
  gloomT -= dt;
  if (gloomT <= 0) {
    gloomT = 0;
    $('gloom').classList.remove('on');
    renderer.domElement.style.filter = '';
  }
}

function startBossArena() {
  if (bossArena) return;
  const savedBg = scene.background.getHex();
  const savedFog = scene.fog.color.getHex();
  scene.background.set(mix(PALETTE.background, PALETTE.red, 0.4));
  scene.fog.color.set(scene.background.getHex());
  const burned = shuffle([...BUSHES], random).slice(0, Math.ceil(BUSHES.length / 2));   // half the cover goes up in smoke
  for (const b of burned) { b.burned = true; for (const m of b.meshes) m.visible = false; }
  const hazards = map.hazards.map(([x, z]) => {
    const mesh = flat(new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 36), new THREE.MeshBasicMaterial({ color: PALETTE.red, transparent: true, opacity: 0.5, side: THREE.DoubleSide })));
    mesh.position.set(x, 0.05, z);
    mesh.scale.setScalar(2.4);
    scene.add(mesh);
    return { x, z, r: 2.4, mesh, tick: 0 };
  });
  bossArena = { savedBg, savedFog, burned, hazards };
  banner('THE GARDEN TURNS');
  screenFlash('var(--red)', 0.4, 500);
  shake = Math.max(shake, 1);
  noise(0.7, 0.4, 220);
}

function endBossArena(quiet = false) {
  if (!bossArena) return;
  scene.background.setHex(bossArena.savedBg);
  scene.fog.color.setHex(bossArena.savedFog);
  for (const b of bossArena.burned) { b.burned = false; for (const m of b.meshes) m.visible = true; }
  for (const h of bossArena.hazards) { scene.remove(h.mesh); h.mesh.geometry.dispose(); h.mesh.material.dispose(); }
  bossArena = null;
  if (!quiet) {
    banner('THE GARDEN BREATHES');
    sound(392, 0.3, 'triangle', 784, 0.08);
  }
}

function updateBossArena(dt) {
  if (!bossArena) return;
  for (const h of bossArena.hazards) {
    const t = performance.now();
    h.mesh.material.opacity = 0.36 + Math.sin(t / 170) * 0.18;
    h.mesh.scale.setScalar(2.3 + Math.sin(t / 230) * 0.18);
    h.tick -= dt;
    if (h.tick <= 0 && Math.hypot(hero.x - h.x, hero.z - h.z) < h.r + hero.radius) {
      h.tick = 0.5;
      hurtPlayer(140, 'Boss hazard');
      if (state !== 'playing') return;
    }
  }
}

function growBramble(x, z) {
  const wall = { x, z, w: 1.2, d: 1.2 };
  WALLS.push(wall);
  const mat = new THREE.MeshStandardMaterial({ color: mix(PALETTE.green, PALETTE.background, 0.5), roughness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 1.2), mat);
  mesh.position.set(x, 0.55, z);
  mesh.castShadow = true;
  scene.add(mesh);
  tempWalls.push({ wall, mesh, life: 8 });
  ringFx(x, z, PALETTE.green, 0.4, 1.6);
  shake = Math.max(shake, 0.15);
  noise(0.2, 0.18, 400);
}

function updateTempWalls(dt) {
  for (let i = tempWalls.length - 1; i >= 0; i--) {
    const t = tempWalls[i];
    t.life -= dt;
    t.mesh.scale.y = 0.5 + Math.min(1, (8 - t.life) * 2.5) * 0.5;
    if (t.life > 0) continue;
    const at = WALLS.indexOf(t.wall);
    if (at >= 0) WALLS.splice(at, 1);
    scene.remove(t.mesh);
    t.mesh.geometry.dispose();
    t.mesh.material.dispose();
    tempWalls.splice(i, 1);
    burst(t.wall.x, t.wall.z, 8, 'ghost');
  }
}

// ---------------------------------------------------------------------------
// The trapper's ruin, and the flames the pyro and cannoneer leave behind
// ---------------------------------------------------------------------------
function burnBush(b, seconds) {
  if (b.burned) return;
  b.burned = true;
  b.burnT = seconds;
  for (const m of b.meshes) m.visible = false;
  ringFx(b.x, b.z, PALETTE.orange, 0.4, b.r);
  burst(b.x, b.z, 10, 'spark');
  noise(0.22, 0.18, 700);
}

function breakWall(w, seconds) {
  if (!w.mesh || w.broken) return;
  w.broken = seconds;
  w.mesh.visible = false;
  if (w.top) w.top.visible = false;
  ringFx(w.x, w.z, PALETTE.muted, 0.35, 2.2);
  burst(w.x, w.z, 12, 'ghost');
  noise(0.3, 0.22, 320);
}

function updateGarden(dt) {
  for (const b of BUSHES) {
    if (!b.burnT) continue;
    b.burnT -= dt;
    if (b.burnT > 0) continue;
    b.burnT = 0;
    if (!bossArena?.burned.includes(b)) { b.burned = false; for (const m of b.meshes) m.visible = true; }
  }
  for (const w of WALLS) {
    if (!w.broken) continue;
    w.broken -= dt;
    if (w.broken > 0) continue;
    w.broken = 0;
    if (w.mesh) { w.mesh.visible = true; if (w.top) w.top.visible = true; }
  }
}

function dropFlame(x, z, life = 2.5, minor = false, color = PALETTE.orange) {
  if (fires.length > 36) {
    const old = fires.shift();
    scene.remove(old.mesh);
    old.mesh.geometry.dispose();
    old.mesh.material.dispose();
  }
  const mesh = flat(new THREE.Mesh(new THREE.CircleGeometry(minor ? 0.35 : 0.6, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false })));
  mesh.position.set(x, 0.045, z);
  scene.add(mesh);
  fires.push({ x, z, t: life, max: life, mesh, tick: 0, dmg: minor ? 60 : 110 });
}

function updateFires(dt) {
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i];
    f.t -= dt;
    f.mesh.material.opacity = 0.2 + Math.max(0, f.t / f.max) * 0.45;
    f.mesh.rotation.z += dt * 1.5;
    f.tick -= dt;
    if (f.tick <= 0 && Math.hypot(hero.x - f.x, hero.z - f.z) < 0.65 + hero.radius) {
      f.tick = 0.45;
      hurtPlayer(f.dmg, 'Fire');
      if (state !== 'playing') return;
    }
    if (f.t <= 0) {
      scene.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mesh.material.dispose();
      fires.splice(i, 1);
    }
  }
}

// Numbers over the garden: damage, healing, and each bot's health, all in the DOM.
function floatText(text, color, x, z, kind = '') {
  if (state !== 'playing') return;
  _proj.set(x, 1.5, z).project(camera);
  if (_proj.z > 1) return;
  const labels = $('labels');
  while (labels.querySelectorAll('.floater').length > 32) labels.querySelector('.floater').remove();
  const el = document.createElement('div');
  el.className = `floater ${kind}`;
  el.textContent = text;
  el.style.color = color;
  el.style.left = `${(_proj.x * 0.5 + 0.5) * innerWidth}px`;
  el.style.top = `${(-_proj.y * 0.5 + 0.5) * innerHeight}px`;
  labels.appendChild(el);
  setTimeout(() => el.remove(), 760);
}

// ---------------------------------------------------------------------------
// Enemy behavior and chest pickups
// ---------------------------------------------------------------------------
const updateEnemies = createEnemyUpdate({
  bushAt, killEnemy, lineHitsWall, throwBomb, spawnShot, ringFx, applyGloom, random,
  pointInWalls, growBramble, breakWall, spawnEnemy, chainFx, screenFlash, floatText,
  burnBush, dropFlame, banner, hurtPlayer, burst, collideCircle, clampArena, weakenPlayer,
  applyDoubt: seconds => { doubtT = Math.max(doubtT, seconds); },
  kick: amount => { shake = Math.max(shake, amount); },
  playing: () => state === 'playing'
});

function updateChests(dt, collectAll = false) {
  for (let i = chests.length - 1; i >= 0; i--) {
    const c = chests[i];
    c.t += dt;
    const dx = hero.x - c.x, dz = hero.z - c.z;
    const d = Math.hypot(dx, dz) || 0.001;
    if (d < 4.5 * run.pickupRange) {
      c.x += dx / d * 6.5 * dt;
      c.z += dz / d * 6.5 * dt;
    }
    c.mesh.position.set(c.x, 0.08 + Math.sin(c.t * 3) * 0.06, c.z);
    c.mesh.rotation.y += dt * 1.6;
    if (collectAll || d < 0.85) {
      scene.remove(c.mesh);
      chests.splice(i, 1);
      burst(hero.x, hero.z, 12, 'heal');
      if (run.chestHeal) healPlayer(maxHp() * run.chestHeal);   // SCAVENGER
      if (wave < 10) {                                      // early game: every chest is a pick
        sound(880, 0.12, 'triangle', 1320, 0.08);
        openCards();
      } else {
        chestCharge++;
        if (chestCharge >= 2) {                             // later: two chests, one pick
          chestCharge = 0;
          sound(880, 0.12, 'triangle', 1320, 0.08);
          openCards();
        } else {
          floatText('POWER UP 1/2', PALETTE.yellow, hero.x, hero.z);
          sound(660, 0.1, 'triangle', 880, 0.05);
        }
      }
      if (cardsOpen) return;
    }
  }
}

// ---------------------------------------------------------------------------
// Round lifecycle
// ---------------------------------------------------------------------------
function resized() {
  // Nearly top-down: a flat 2D arena, with just enough tilt to give walls and bots a little depth.
  fitCamera(ARENA_X * 2 + 3, ARENA_Z * 2 + 3, { tilt: 1.32, target: [0, 0, 0], margin: 0.97 });
  // The camera stands further back on the bigger plots and on tall windows, so push the fog out with it
  // or the far rim of the garden fades into the background.
  scene.fog.near = Math.max(60, camera.position.length() + ARENA_Z + 6);
  scene.fog.far = scene.fog.near + 80;
}

function reset() {
  brawler = BRAWLERS[brawlerIndex];
  if (fixedSeed !== null) _seed = Number(fixedSeed) >>> 0;
  run = newRun(brawler);
  grace = previousHp = 0;
  lastHit = '';

  for (const e of enemies) scene.remove(e.mesh);
  enemies = [];
  for (const s of shots) scene.remove(s.mesh);
  shots = [];
  for (const b of bombs) { scene.remove(b.mesh); scene.remove(b.ring); b.ring.material.dispose(); }
  bombs = [];
  for (const c of chests) scene.remove(c.mesh);
  chests = [];
  for (const m of effects) { scene.remove(m); m.material.dispose(); m.geometry.dispose(); }
  effects = [];
  for (const p of particlePool) { p.life = 0; p.mesh.visible = false; }
  spawnQueue = [];

  wave = 0;
  waveBreak = 0.4;
  clearShown = false;
  kills = 0;
  score = 0;
  combo = 0;
  comboT = 0;
  superCharge = 0;
  ammo = 3;
  ammoFill = 0;
  volley = 0;
  refundedVolley = -1;
  shotT = 0;
  sinceHit = 99;
  overdrive = 0;
  gloomT = 0;
  dashT = 0;
  dashCd = 0;
  dashCharges = DASH_CHARGES;
  doubtT = 0;
  weakT = 0;
  pressure = 0;
  pressureWarned = false;
  $('pressure').classList.remove('show', 'danger');
  for (const f of fires) { scene.remove(f.mesh); f.mesh.geometry.dispose(); f.mesh.material.dispose(); }
  fires = [];
  $('labels').innerHTML = '';
  for (const b of BUSHES) {
    if (!b.burnT) continue;
    b.burnT = 0;
    b.burned = false;
    for (const m of b.meshes) m.visible = true;
  }
  for (const w of WALLS) {
    if (!w.broken) continue;
    w.broken = 0;
    if (w.mesh) { w.mesh.visible = true; if (w.top) w.top.visible = true; }
  }
  $('gloom').classList.remove('on');
  renderer.domElement.style.filter = '';
  endBossArena(true);
  for (const t of tempWalls) {
    const at = WALLS.indexOf(t.wall);
    if (at >= 0) WALLS.splice(at, 1);
    scene.remove(t.mesh);
    t.mesh.geometry.dispose();
    t.mesh.material.dispose();
  }
  tempWalls = [];
  fovPunch = 0;
  superReadyPrev = false;
  rootT = 0;
  facing = Math.PI;
  aim = Math.PI;

  buildMap();                 // swap in the picked garden: border, floor, walls, bushes and spawns
  resized();                  // frame the new plot and make sure the fog reaches its far rim
  best = saved.get(bestKey(), null);
  $('best').textContent = best === null ? '—' : formatScore(best);
  hero = { x: map.start[0], z: map.start[1], hp: maxHp(), radius: brawler.radius };

  cardsOpen = false;
  cardChoices = [];
  chestCharge = 0;
  $('cards').classList.remove('show');
  $('pausePerks').textContent = '';

  paintPlayer();
  playerGroup.position.set(hero.x, 0, hero.z);
  playerGunPivot.rotation.y = aim;
  rootRing.visible = false;
  bloomRing.visible = false;
  shieldT = 0;
  $('brawlerName').textContent = `${brawler.name} · ${brawler.superName}`;
  $('waveLabel').textContent = 'WAVE 1';

  dropChest(map.chest[0], map.chest[1], 1);   // a starter chest, a short walk from the spawn
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
const AMMO_DRY = 2;             // seconds for one pip to creep back once you are completely dry
// How full the magazine is, 0..1: the "more ammo" bonuses scale with this instead of being all-or-nothing.
const ammoFrac = () => clamp((ammo + ammoFill) / 3, 0, 1);

function flashPip(i) {
  const el = ammoPips[i];
  if (!el) return;
  el.classList.remove('gain');
  void el.offsetWidth;                      // restart the pop
  el.classList.add('gain');
}

// A fraction of a pip, from landing shots.
function addAmmo(n) {
  if (ammo >= 3 || n <= 0) return;
  ammoFill += n;
  while (ammoFill >= 1 && ammo < 3) {
    ammoFill -= 1;
    ammo++;
    flashPip(ammo - 1);
  }
  if (ammo >= 3) ammoFill = 0;
}

// Whole pips, from takedowns.
function gainAmmo(n) {
  if (ammo >= 3) return;
  const before = ammo;
  ammo = Math.min(3, ammo + n);
  if (ammo >= 3) ammoFill = 0;
  for (let i = before; i < ammo; i++) flashPip(i);
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------
function update(dt) {
  if (cardsOpen) return;
  grace = Math.max(0, grace - dt);

  if (rootT > 0) rootT -= dt;

  // ---- move
  let mx = (isHeld('right') ? 1 : 0) - (isHeld('left') ? 1 : 0);
  let mz = (isHeld('down') ? 1 : 0) - (isHeld('up') ? 1 : 0);
  let analog = 0;
  if (touchMove.active) {                                   // the left thumb stick, analog
    const mag = Math.hypot(touchMove.x, touchMove.y);
    if (mag > 0.15) { mx = touchMove.x; mz = touchMove.y; analog = Math.min(1, mag); }
  }
  const len = Math.hypot(mx, mz);
  heroMoving = len > 0;
  if (len > 0) {
    facing = Math.atan2(mx, mz);
    if (!analog) { mx /= len; mz /= len; }
  }
  const speed = brawler.speed * 1.07 * run.speedMul * (1 + (run.fullSpeed - 1) * ammoFrac()) * (overdrive > 0 ? 1.45 : 1)
    * (rootT > 0 ? 0.3 : 1) * (weakT > 0 ? 0.85 : 1);

  // ---- dash: three short bursts, each with a breath of invulnerability
  if (dashT > 0) {
    dashT -= dt;
    hero.x += dashX * DASH_SPEED * dt;
    hero.z += dashZ * DASH_SPEED * dt;
    if (Math.random() < 0.4) burst(hero.x, hero.z, 1, 'ghost');
  } else if ((wasClicked(2) || wasPressed('dash') || touchDash) && dashCharges > 0) {
    dashCharges--;
    if (dashCd <= 0) dashCd = DASH_RECHARGE;
    dashT = DASH_TIME;
    if (len > 0) { dashX = mx; dashZ = mz; }
    else { dashX = Math.sin(facing); dashZ = Math.cos(facing); }
    ringFx(hero.x, hero.z, brawler.color, 0.2, 1.6);
    sound(600, 0.06, 'triangle', 1200, 0.04);
  } else {
    hero.x += mx * speed * dt;
    hero.z += mz * speed * dt;
  }
  if (dashCharges < DASH_CHARGES) {                          // charges come back one at a time
    dashCd -= dt * run.dashCdMul * (run.lastDitch && hero.hp < maxHp() * 0.25 ? 2 : 1);
    if (dashCd <= 0) { dashCharges++; dashCd = DASH_RECHARGE; }
  }
  touchDash = false;
  collideCircle(hero);
  clampArena(hero);

  // ---- aim at the cursor
  aim = aimPoint().angle;
  if (doubtT > 0) doubtT = Math.max(0, doubtT - dt);
  if (weakT > 0) weakT = Math.max(0, weakT - dt);

  // ---- shoot, reload by landing hits, super
  shotT -= dt;
  if ((wasClicked(0) || wasPressed('action') || isMouseHeld(0) || isHeld('action') || touchFire) && shotT <= 0 && ammo > 0) {
    fireBrawler();
    shotT = brawler.fire.cooldown * run.fireRateMul * (overdrive > 0 ? 0.45 : 1) * (doubtT > 0 ? 1.25 : 1);
  }
  if (ammo === 0) addAmmo(dt / (AMMO_DRY * run.dryMul));     // the empty pip creeps back, so you are never stuck
  if ((wasPressed('super') || touchSuper) && superCharge >= 1) castSuper();
  touchSuper = false;

  // ---- health regen after a quiet moment
  sinceHit += dt;
  if (comboT > 0) { comboT -= dt; if (comboT <= 0) combo = 0; }
  if (sinceHit > (brawler.regenDelay ?? 3) && hero.hp < maxHp()) {
    hero.hp = Math.min(maxHp(), hero.hp + maxHp() * 0.07 * (brawler.regenMul ?? 1) * run.regenBoost * dt);
  }
  overdrive = Math.max(0, overdrive - dt);
  if (shieldT > 0) shieldT = Math.max(0, shieldT - dt);
  updateTempWalls(dt);
  updateGarden(dt);
  updateBossArena(dt);
  if (state !== 'playing') return;
  updateGloom(dt);

  updateEnemies(dt, { hero, enemies, run, ARENA_X, ARENA_Z, WALLS, BUSHES, tempWalls });
  if (state !== 'playing') return;
  updateShots(dt);
  if (state !== 'playing') return;
  updateBombs(dt);
  if (state !== 'playing') return;
  updateChests(dt);
  if (cardsOpen) return;
  updateWaves(dt);
  if (cardsOpen) return;
  if (state !== 'playing') return;
  updateFires(dt);
  if (state !== 'playing') return;

  // ---- the garden closes in: linger among too many bots and it takes you
  const active = enemies.length + spawnQueue.length > 0;
  pressure = clamp(pressure + (active ? dt * (0.0015 + Math.min(24, enemies.length) * 0.0015) : -dt * 0.08), 0, 1);
  if (!pressureWarned && pressure > 0.65) {
    pressureWarned = true;
    banner('THE GARDEN CLOSES IN');
    sound(180, 0.3, 'sawtooth', 120, 0.08);
  } else if (pressure < 0.45) pressureWarned = false;
  if (pressure >= 1) {
    endRound(false, { title: 'OVERRUN', detail: `The garden closed in · Wave ${wave} · ${kills} takedowns · ${formatScore(score)} pts` });
  }
}

// ---------------------------------------------------------------------------
// Draw
// ---------------------------------------------------------------------------
function draw(dt) {
  const vdt = state === 'paused' || cardsOpen ? 0 : dt;
  const inRound = state === 'playing' || state === 'paused';
  $('labels').style.display = inRound ? '' : 'none';

  // ---- the brawler
  playerGroup.position.set(hero.x, 0, hero.z);
  playerGunPivot.rotation.y = THREE.MathUtils.damp(playerGunPivot.rotation.y, aim, 20, dt);
  const hidden = bushAt(hero.x, hero.z);
  playerBodyMat.opacity = hidden ? 0.45 : 1;
  playerTrimMat.opacity = hidden ? 0.55 : 1;
  playerMarkerMat.opacity = 0.5 + Math.sin(performance.now() / 350) * 0.12;

  // ---- cursor aim line and crosshair (the only pointer in a round)
  aimGuide.visible = inRound;
  if (inRound) {
    const ap = aimPoint();
    aimGuide.position.set(hero.x, 0.42, hero.z);
    aimGuide.rotation.y = ap.angle;
    // The crosshair tracks the mouse itself; the line shows how far your shots actually fly.
    const reach = Math.max(0.5, ap.dist - 0.35);
    aimLine.scale.z = reach;
    aimLine.position.z = reach / 2;
    crosshair.position.z = ap.cursor;
    splitGuide.position.z = reach;
    splitGuide.visible = run.muts.has('split');
    const beat = Math.sin(performance.now() / 190);
    aimArrowMat.opacity = 0.5 + beat * 0.08;                 // brighter than the old guide: it replaced the OS cursor
  }

  rootRing.visible = rootT > 0 && inRound;
  if (rootRing.visible) {
    rootRing.position.set(hero.x, 0.06, hero.z);
    rootRing.rotation.z += vdt * 2;
    rootRing.scale.setScalar(brawler.radius * 1.6 + Math.sin(performance.now() / 120) * 0.08);
  }

  bloomRing.visible = shieldT > 0 && inRound;
  if (bloomRing.visible) {
    bloomRing.position.set(hero.x, 0.07, hero.z);
    bloomRing.rotation.z -= vdt * 1.4;
    bloomRing.scale.setScalar(brawler.radius * 2.1 + Math.sin(performance.now() / 150) * 0.07);
    bloomRing.material.opacity = 0.4 + Math.min(0.5, shieldT) * 0.6;
  }

  // ---- bots and their health bars
  for (const e of enemies) {
    e.mesh.position.set(e.x, 0, e.z);
    e.flash = Math.max(0, e.flash - vdt);
    e.mesh.scale.setScalar((e.elite ? 1.12 : 1) * (1 + e.flash * 1.2));
    const ratio = Math.max(0, e.hp / e.maxHp);
    const fill = e.mesh.userData.fill, bw = e.mesh.userData.barWidth;
    fill.scale.x = Math.max(0.001, ratio * bw);
    fill.position.x = -(1 - ratio) * bw / 2;
    if ((e.type === 'turret' || e.type === 'cannoneer') && e.mesh.userData.barrel) e.mesh.userData.barrel.rotation.y = e.aimY;
    if (e.type === 'illusionist' && e.mesh.userData.halo) e.mesh.userData.halo.rotation.z += vdt * 2.2;
    if (e.type === 'phantom') {                              // hallucinations shimmer, half there
      e.mesh.scale.multiplyScalar(0.97 + Math.sin(performance.now() / 90 + e.x) * 0.04);
    }
    if (e.hpTag) {                                           // the number over the bar
      const showTag = !(e.type === 'spy' && e.hidden);
      if (!showTag) e.hpTag.style.display = 'none';
      else {
        _proj.set(e.x, 1.32 * (e.size || 1) + (e.type === 'boss' ? 0.5 : 0), e.z).project(camera);
        if (_proj.z > 1) e.hpTag.style.display = 'none';
        else {
          e.hpTag.style.display = 'block';
          e.hpTag.style.left = `${(_proj.x * 0.5 + 0.5) * innerWidth}px`;
          e.hpTag.style.top = `${(-_proj.y * 0.5 + 0.5) * innerHeight}px`;
          e.hpTag.textContent = Math.ceil(Math.max(0, e.hp));
        }
      }
    }
  }

  // ---- chests
  // (their meshes are moved in update; this keeps the glow pulsing even after a loss)
  chestGlowMat.opacity = 0.35 + Math.sin(performance.now() / 240) * 0.15;

  // ---- super effects
  for (let i = effects.length - 1; i >= 0; i--) {
    const m = effects[i], u = m.userData;
    u.life -= vdt;
    const t = 1 - Math.max(0, u.life) / u.maxLife;
    if (u.grow) m.scale.setScalar(0.4 + t * u.grow);
    m.material.opacity = Math.max(0, 1 - t) * 0.9;
    if (u.life <= 0) {
      scene.remove(m);
      m.material.dispose();
      m.geometry.dispose();
      effects.splice(i, 1);
    }
  }

  // ---- particles
  for (const p of particlePool) {
    if (p.life <= 0) continue;
    p.life -= vdt;
    p.mesh.position.x += p.vx * vdt;
    p.mesh.position.z += p.vz * vdt;
    p.vx *= Math.max(0, 1 - 2.5 * vdt);
    p.vz *= Math.max(0, 1 - 2.5 * vdt);
    const k = Math.max(0, p.life / p.maxLife);
    p.mesh.scale.setScalar(0.35 + k * 1.1);
    p.mesh.rotation.z += vdt * 6;
    if (p.life <= 0) p.mesh.visible = false;
  }

  // ---- wave banner
  if (bannerT > 0) {
    bannerT -= vdt;
    if (bannerT <= 0) $('banner').classList.remove('show');
  }

  // ---- HUD
  $('doubt').style.opacity = doubtT > 0 ? String(0.35 + Math.sin(performance.now() / 100) * 0.15) : '0';
  document.body.classList.toggle('ingame', state === 'playing' && !cardsOpen);   // no OS cursor mid-fight
  $('touch').classList.toggle('on', isTouch && state === 'playing' && !cardsOpen);
  if (isTouch) $('btnSuper').classList.toggle('ready', superCharge >= 1);
  $('playerHud').classList.toggle('show', inRound);
  $('ammoDeck').classList.toggle('show', inRound);
  drawPointers(state === 'playing' && !cardsOpen && !spawnQueue.length && enemies.length <= 3, enemies, camera);
  if (inRound) {
    const countdown = clearShown && (wave + 1) % 5 === 0;
    const progress = (wave >= 10 ? ' · CHEST ' + chestCharge + '/2' : '') +
      (countdown ? ' · BOSS IN ' + Math.ceil(waveBreak) : grace > 0 ? ' · SAFE' : '');
    if ($('progress').textContent !== progress) $('progress').textContent = progress;
    if (previousHp && hero.hp > previousHp && !healing) {
      $('hpTrack').animate([{ filter: 'brightness(2)' }, { filter: 'none' }], 280);
    }
    healing = hero.hp > previousHp;
    previousHp = hero.hp;
    const hpRatio = Math.max(0, hero.hp / maxHp());
    $('hpFill').style.width = `${hpRatio * 100}%`;
    $('hpFill').style.background = hpRatio > 0.5 ? 'var(--green)' : hpRatio > 0.25 ? 'var(--yellow)' : 'var(--red)';
    $('hpNum').textContent = `${Math.ceil(Math.max(0, hero.hp))} / ${Math.ceil(maxHp())}`;
    $('pressure').classList.add('show');
    $('pressureFill').style.width = `${pressure * 100}%`;
    $('pressure').classList.toggle('danger', pressure > 0.6);
    $('superFill').style.width = `${superCharge * 100}%`;
    const ready = superCharge >= 1;
    $('superTrack').classList.toggle('ready', ready);
    if (ready && !superReadyPrev && state === 'playing') {    // the moment it tops out
      ringFx(hero.x, hero.z, PALETTE.accent, 0.45, 3.4);
      sound(980, 0.14, 'triangle', 1470, 0.09);
    }
    superReadyPrev = ready;
    // ---- the ammo deck: three pips that fill up as your shots land
    for (let i = 0; i < ammoPips.length; i++) {
      ammoPips[i].classList.toggle('full', i < ammo);
      ammoFills[i].style.width = `${(i < ammo ? 1 : i === ammo ? ammoFill : 0) * 100}%`;
    }
    $('deckHint').classList.toggle('need', ammo === 0);
    for (let i = 0; i < dashPips.length; i++) dashPips[i].classList.toggle('full', i < dashCharges);
    // ---- the boss's bar, and the moment it stops holding back
    const bosses = enemies.filter(e => e.type === 'boss');
    $('bossBar').classList.toggle('show', bosses.length > 0);
    if (bosses.length) {
      const ratio = bosses.reduce((n, e) => n + Math.max(0, e.hp), 0) / bosses.reduce((n, e) => n + e.maxHp, 0);
      $('bossName').textContent = bosses.length === 1 ? 'THE WARDEN' : 'WARDENS × ' + bosses.length;
      $('bossFill').style.width = `${ratio * 100}%`;
      $('bossBar').classList.toggle('rage', ratio < 0.4);
    }
    // ---- danger: the edges of the screen close in as your health runs out
    const danger = state === 'playing' ? clamp((0.42 - hpRatio) / 0.42, 0, 1) : 0;
    $('vignette').classList.toggle('low', danger > 0.55);
    $('vignette').style.opacity = danger > 0 ? String((0.45 + Math.sin(performance.now() / 260) * 0.15) * danger) : '0';
  } else {
    $('vignette').style.opacity = '0';
    $('vignette').classList.remove('low');
    $('bossBar').classList.remove('show');
    $('pressure').classList.remove('show');
  }
}

// ---------------------------------------------------------------------------
// Title screen
// ---------------------------------------------------------------------------
function banner(text) {
  const el = $('banner');
  el.textContent = text;
  el.classList.add('show');
  bannerT = 1.3;
}

function screenInput(code) {
  if (state !== 'title') {
    if (code === 'KeyR') { startRound(); return true; }
    return false;
  }
  const move = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[code];
  if (move) { chooseBrawler(brawlerIndex + move); return true; }
  const turn = { ArrowUp: -1, KeyW: -1, ArrowDown: 1, KeyS: 1 }[code];
  if (turn && state === 'title') { chooseMap(mapIndex + turn); return true; }   // gardens are picked from the title only
  if (code.startsWith('Digit') && code.length === 6) { chooseBrawler(Number(code.slice(5)) - 1); return true; }
  return false;
}

$('best').textContent = best === null ? '—' : formatScore(best);

function setupRunControls() {
  $('againBtn').onclick = () => startRound();
  $('homeBtn').onclick = quitToTitle;
  $('reroll').onclick = rerollCards;
  $('banish').onclick = () => renderCards(!banishing);
  $('numbers').checked = damageNumbers;
  $('numbers').onchange = e => saved.set('numbers', damageNumbers = e.target.checked);
  $('shakeScale').value = shakeScale * 100;
  $('shakeScale').oninput = e => saved.set('shakeScale', shakeScale = e.target.valueAsNumber / 100);
  addEventListener('keydown', e => {
    if (state !== 'playing' || cardsOpen || e.code !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (e.repeat) return;
    $('stats').textContent = buildStats(brawler, run, maxHp(), kills);
    const perks = document.createElement('div');
    perks.textContent = $('pausePerks').textContent;
    $('stats').append(perks);
    $('stats').hidden = false;
  });
  addEventListener('keyup', e => {
    if (e.code === 'Tab') $('stats').hidden = true;
  });
  function pauseAway() {
    _held.clear();
    _heldButtons.clear();
    _pressed.clear();
    _clicks.clear();
    _stepPressed.clear();
    _stepClicks.clear();
    clearTouch();
    if (state === 'playing' && !cardsOpen) show('paused');
  }
  addEventListener('blur', pauseAway);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseAway(); });
  for (let i = 0; i < 3; i++) {
    const arrow = document.createElement('span');
    arrow.textContent = '➤';
    $('arrows').append(arrow);
  }
  const cp = saved.get('checkpoint-v1', null);
  const bi = BRAWLERS.findIndex(b => b.id === cp?.brawler);
  const mi = MAPS.findIndex(m => m.id === cp?.map);
  if (bi < 0 || mi < 0 || !Number.isInteger(cp.wave) || cp.wave < 1 ||
      !Array.isArray(cp.run?.muts) || !Array.isArray(cp.run.owned) || !Array.isArray(cp.run.banned) ||
      !Array.isArray(cp.queue) || !cp.queue.every(item => Object.hasOwn(ENEMY_TYPES, item?.type)) ||
      !Array.isArray(cp.chests) || !cp.chests.every(pair => Array.isArray(pair) && pair.length === 2)) return;
  $('continueRun').hidden = false;
  $('continueRun').textContent = 'RESUME WAVE ' + cp.wave + ' · ' + BRAWLERS[bi].name + ' · ' + MAPS[mi].name;
  $('continueRun').onclick = () => {
    chooseBrawler(bi);
    chooseMap(mi);
    startRound(cp);
  };
}

// A checkpoint replays the wave, not a frame of the renderer. Requeue stragglers
// and rebuild the arena rather than serializing meshes or in-flight projectiles.
function saveWave() {
  saved.set('checkpoint-v1', {
    brawler: brawler.id, map: map.id, wave, score, kills, hp: hero.hp,
    ammo, ammoFill, superCharge, dashCharges, dashCd, chestCharge, seed: _seed,
    run: { ...run, muts: [...run.muts] },
    queue: [...enemies.map(e => ({ type: e.type, delay: 0.1 })), ...spawnQueue],
    chests: chests.map(c => [c.x, c.z])
  });
}

function restoreWave(cp) {
  for (const c of chests) scene.remove(c.mesh);
  chests = [];
  for (const [x, z] of cp.chests) dropChest(x, z);
  run = { ...newRun(brawler), ...cp.run, muts: new Set(cp.run.muts) };
  hero.hp = cp.hp;
  ({ wave, score, kills, ammo, ammoFill, superCharge, dashCharges, dashCd, chestCharge } = cp);
  spawnQueue = cp.queue;
  _seed = cp.seed;
  if (wave % 5 === 0) startBossArena();
  $('waveLabel').textContent = 'WAVE ' + wave;
  updatePerks();
  banner('RESUMED · WAVE ' + wave);
}

function clearCheckpoint() {
  saved.remove('checkpoint-v1');
  $('continueRun').hidden = true;
}

function show(next) {
  $('stats').hidden = true;
  if (next === 'paused') $('pauseStats').textContent = buildStats(brawler, run, maxHp(), kills);
  state = next;
  if (next !== 'playing') { clearTouch(); editingBind = null; }
  for (const id of ['title', 'paused', 'over', 'help']) $(id).classList.toggle('show', id === next || (id === 'over' && next === 'won'));
}

function renderBinds() {
  $('bindList').innerHTML = KEYBINDABLE.map(a => `
    <button class="bind${editingBind === a ? ' editing' : ''}" data-a="${a}">${BIND_LABELS[a]} <b>${editingBind === a ? 'press a key…' : keyName(ACTIONS[a][0])}</b></button>`).join('');
}

function quitToTitle() {
  if (state === 'paused' && wave >= 5 && !confirm('End this run and discard the saved wave?')) return;
  clearCheckpoint();
  paintBest();
  cardsOpen = false;
  editingBind = null;
  $('cards').classList.remove('show');
  _pressed.clear();
  _clicks.clear();
  _stepPressed.clear();
  _stepClicks.clear();
  show('title');
}

function startRound(checkpoint = null) {
  if (!checkpoint && !$('continueRun').hidden) {
    if (!confirm('Start over and discard your saved wave?')) return;
    clearCheckpoint();
  }
  reset();
  if (checkpoint) {
    restoreWave(checkpoint);
    $('continueRun').hidden = true;
  }
  _stepPressed.clear();               // the key that started the round is not its first move
  _stepClicks.clear();
  show('playing');
  sound(440, 0.12, 'square', 880);
}

function endRound(won, { title, detail } = {}) {
  if (state !== 'playing') return;
  // A first round that scored nothing sets no best worth cheering.
  const isBest = score > (best ?? 0);
  if (isBest) { best = score; saved.set(bestKey(), best); $('best').textContent = formatScore(best); }
  $('over-title').textContent = title ?? (won ? 'YOU WIN' : 'GAME OVER');
  $('over-detail').textContent = detail ?? `Score ${formatScore(score)}`;
  $('over-best').textContent = isBest ? 'New best!' : '';
  clearCheckpoint();
  const personal = score > (saved.get(pairKey(), null) ?? 0);
  if (personal) saved.set(pairKey(), score);
  if (!isBest && personal) $('over-best').textContent = 'New best · ' + brawler.name + ' in ' + map.name;
  $('recap').textContent = (hero.hp <= 0 ? lastHit + ' · ' : '') + Math.round(run.damageTaken) + ' HP lost this run';
  recordRun(wave, score);
  show(won ? 'won' : 'over');
}

for (const line of document.querySelectorAll('.leave')) line.hidden = history.length <= 1;

// The loop: keys → fixed-step simulation → draw → render. Game rules never run in draw.
const STEP = 1 / 120, _clock = new THREE.Clock();
let _accumulator = 0;

function frame() {
  const dt = Math.min(_clock.getDelta(), 0.1);       // a hidden window must not leap ahead

  if (wasPressed('mute')) toggleMute();
  if (state === 'help') {
    if (_pressed.size) show(_helpFrom);
  } else if (wasPressed('help') && state !== 'playing') {
    _helpFrom = state;
    show('help');
  } else if ((state === 'title' || state === 'over' || state === 'won') && wasPressed('pause') && history.length > 1) {
    history.back();
  } else if (state === 'title' || state === 'over' || state === 'won') {
    const kept = [..._pressed].some(screenInput);
    if (!kept && (wasPressed('action') || wasClicked(0))) startRound();
  } else if (state === 'paused') {
    if (wasPressed('pause')) show('playing');
    else if (wasPressed('leave')) quitToTitle();              // Q: back to the title, mid-round
  } else if (cardsOpen) {
    if (banishing && wasPressed('pause')) renderCards();
    _stepPressed.clear();
    _stepClicks.clear();
  } else if (wasPressed('pause')) {
    show('paused');
  } else {
    _accumulator += dt;
    for (let steps = 0; _accumulator >= STEP && steps < 12 && state === 'playing'; steps++) {
      _inStep = true;
      update(STEP);
      _inStep = false;
      _stepPressed.clear();
      _stepClicks.clear();
      _accumulator -= STEP;
    }
  }
  if (state !== 'playing') { _accumulator = 0; _stepPressed.clear(); _stepClicks.clear(); }
  _pressed.clear();
  _clicks.clear();

  draw(dt);
  $('score').textContent = formatScore(score);
  const comboEl = $('combo');
  comboEl.textContent = combo > 1 ? `×${combo}` : '';
  comboEl.classList.toggle('on', combo > 1);
  shake = Math.max(0, shake - dt);
  const shaking = state === 'playing' && !cardsOpen;         // no shake behind a menu
  const shakeX = shaking ? (Math.random() - 0.5) * shake * shakeScale : 0, shakeY = shaking ? (Math.random() - 0.5) * shake * shakeScale : 0;
  camera.position.x += shakeX;
  camera.position.y += shakeY;
  fovPunch = Math.max(0, fovPunch - dt * 34);               // the camera leans back out of a super
  const wantFov = 50 - fovPunch * shakeScale;
  if (camera.fov !== wantFov) { camera.fov = wantFov; camera.updateProjectionMatrix(); }
  camera.rotation.z = shaking && doubtT > 0 ? Math.sin(performance.now() / 130) * 0.008 * shakeScale : 0;   // the illusionist's wobble, mild
  renderer.render(scene, camera);
  camera.position.x -= shakeX;
  camera.position.y -= shakeY;
}

build();
resized();
reset();
renderer.setAnimationLoop(frame);
