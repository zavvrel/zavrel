import { UPGRADES } from '../data/upgrades.js';

function eligibleCards(run, brawler) {
  const counts = {};
  for (const id of run.owned) counts[id] = (counts[id] || 0) + 1;
  const SHOT_MUTS = ['pierce', 'ricochet', 'split', 'explosive', 'chain', 'homing', 'poison', 'boomerang', 'frost'];
  return UPGRADES.filter(u => !run.banned.includes(u.id) && (counts[u.id] ?? 0) < (u.max ?? 1) && (!u.need || (counts[u.need] ?? 0) > 0) && (!u.needAny || u.needAny.some(n => (counts[n] ?? 0) > 0)) && (!u.brawler || u.brawler === brawler.id)
    && !(brawler.fire?.thrower && SHOT_MUTS.includes(u.id)));   // bombs ignore shot mutations: never offer dead cards
}

function sampleCards(pool, limit, wave, random) {
  const choices = [];
  const lucky = wave < 10;                                  // early chests are a little kinder; wave 10 onward is normal
  while (choices.length < limit && pool.length) {
    const weights = pool.map(u => {
      const base = u.weight ?? { common: 5, rare: 3, epic: 1.2 }[u.rarity] ?? 1;
      return lucky ? base * ({ common: 0.6, rare: 2.2, epic: 3 }[u.rarity] ?? 1) : base;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = random() * total, idx = 0;
    while (idx < pool.length - 1 && roll > weights[idx]) { roll -= weights[idx]; idx++; }
    choices.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return choices;
}

function cardDetail(u, run, brawler) {
  const details = [];
  if (u.max > 1 && u.id !== 'rally') {
    const n = run.owned.filter(id => id === u.id).length;
    details.push('Stack ' + (n + 1) + '/' + u.max);
  }
  if (u.damageFactor) {
    const base = brawler.fire.damage * run.damageMul;
    details.push(Math.round(base) + ' → ' + Math.round(base * u.damageFactor) + ' per hit');
  }
  if (u.need) details.push('Synergy · ' + UPGRADES.find(p => p.id === u.need).name);
  return details.join(' · ');
}

export { eligibleCards, sampleCards, cardDetail };
