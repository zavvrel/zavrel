import assert from 'node:assert/strict';
import test from 'node:test';
import { newRun, UPGRADES } from '../game/data/upgrades.js';
import { eligibleCards, sampleCards, cardDetail } from '../game/systems/chests.js';
import { waveComposition } from '../game/systems/waves.js';
import { refundPerShot } from '../game/systems/combat.js';

const brawler = { id: 'grizz', hp: 5600, fire: { damage: 200, cooldown: 0.6 } };
const has = (run, id) => eligibleCards(run, brawler).some(u => u.id === id);

test('upgrade IDs, prerequisites and effects are valid', () => {
  const ids = new Set(UPGRADES.map(u => u.id));
  assert.equal(ids.size, UPGRADES.length);
  assert(!ids.has('aftershock'));
  for (const card of UPGRADES) {
    if (card.need) assert(ids.has(card.need));
    const run = newRun(brawler), hero = { hp: 100 };
    card.apply(run, hero, brawler, () => brawler.hp + run.maxHpBonus);
    assert(Number.isFinite(hero.hp), card.id);
    for (const value of Object.values(run)) {
      if (typeof value === 'number') assert(Number.isFinite(value), card.id);
    }
  }
});

test('draws respect unlocks, caps, bans and the fourth slot', () => {
  const run = newRun(brawler);
  assert(!has(run, 'prism'));
  run.owned.push('split');
  assert(has(run, 'prism'));
  run.banned.push('prism');
  assert(!has(run, 'prism'));
  run.owned.push(...Array(5).fill('damage'));
  assert(!has(run, 'damage'));
  for (const wave of [1, 10, 25]) {
    const draw = sampleCards(eligibleCards(run, brawler), 4, wave, () => 0.5);
    assert.equal(new Set(draw).size, 4);
    assert(draw.every(u => !u.brawler || u.brawler === brawler.id));
  }
  assert.deepEqual(sampleCards([], 3, 10, Math.random), []);
});

test('damage preview matches the applied upgrade', () => {
  const run = newRun(brawler);
  const card = UPGRADES.find(u => u.id === 'damage');
  assert.match(cardDetail(card, run, brawler), /1\/5.*200 → 230/);
  card.apply(run);
  assert.equal(Math.round(brawler.fire.damage * run.damageMul), 230);
  assert(refundPerShot(brawler, run) < 1);
});

test('boss waves scale every twenty waves', () => {
  for (const [wave, count] of [[4, 0], [5, 1], [20, 2], [40, 3]]) {
    assert.equal(waveComposition(wave, () => 0.25).filter(type => type === 'boss').length, count);
  }
});
