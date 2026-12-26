import { BRAWLERS } from '../data/brawlers.js';
import { MAPS } from '../data/maps.js';
import { cardDetail } from '../systems/chests.js';
import { ICONS, INFO } from '../data/brawlerInfo.js';

let viewing = 0, selectedIdx = 0;
function iconSvg(b, big = false) {
  return `<svg class="bicon${big ? ' big' : ''}" viewBox="0 0 24 24" style="--c:${b.color}">${ICONS[b.id] ?? ''}</svg>`;
}

// The read on a brawler: portrait, blurb, how the super works, a tip — and SELECT.
function paintBrawlerDetail(b, i, chooseBrawler, isSel = false) {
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
    <div class="detailStats">
      ${statRow('HP', b.stats.hp, b.color)}${statRow('SPD', b.stats.speed, b.color)}${statRow('RNG', b.stats.range, b.color)}
    </div>
    <button class="menuBtn detailSelect" id="detailSelect" ${selected ? 'disabled' : ''}>${selected ? 'SELECTED' : 'SELECT ' + b.name}</button>`;
  $('detailSelect').addEventListener('click', () => chooseBrawler(viewing));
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
  $('brawlers').querySelectorAll('.card').forEach(card => card.addEventListener('click', () => { const i = Number(card.dataset.i); (showDetail ?? paintBrawlerDetail)(BRAWLERS[i], i, chooseBrawler, i === selectedIdx); }));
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
