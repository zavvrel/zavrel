// the wave each bot type joins the garden
const WAVE_UNLOCKS = { spitter: 2, sprinter: 3, bomber: 4, wrecker: 5, shielder: 6, hopper: 6, hexer: 7, stinger: 7, pyro: 8, splitter: 8, pollener: 9, trapper: 9, mason: 10, spore: 10, ram: 11, illusionist: 6, wisp: 12, spy: 12, vinelash: 13, sentinel: 13, turret: 14, cannoneer: 15, summoner: 16 };

function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function waveComposition(w, random) {
  const list = [];
  const grunts = Math.min(16, 4 + Math.floor(w * 1.1));
  for (let i = 0; i < grunts; i++) list.push('grunt');
  for (const [type, at] of Object.entries(WAVE_UNLOCKS)) {
    if (w < at) continue;
    const count = Math.min(type === 'illusionist' ? 7 : 4, 1 + Math.floor((w - at) / (type === 'wrecker' || type === 'illusionist' ? 2 : 4)));   // wreckers & illusionists come round twice as fast
    for (let i = 0; i < count; i++) list.push(type);
  }
  const surge = w % 4 === 0 && w % 5 !== 0;                  // every fourth wave the garden boils over
  const cap = Math.min(32, 10 + Math.ceil(w * 1.3)) + (surge ? 6 : 0);
  while (list.length > cap) {
    const pool = list.some(t => t !== 'illusionist') ? list.map((t, i) => t === 'illusionist' ? -1 : i).filter(i => i >= 0) : list.map((_, i) => i);
    list.splice(pool[Math.floor(random() * pool.length)], 1);
  }
  if (w % 5 === 0) {
    for (let i = 0; i <= Math.floor(w / 20); i++) list.push('boss');   // 1 Warden, 2 at wave 20, 3 at 40...
    for (let i = 0; i < Math.min(4, Math.floor(w / 10)); i++) list.push('brute');
  }
  return shuffle(list, random);
}

export { shuffle, waveComposition };
