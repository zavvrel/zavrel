function buildStats(brawler, run, hp, kills) {
  const shot = brawler.fire;
  return [
    Math.round(shot.damage * run.damageMul) + ' dmg × ' + (shot.pellets + run.pelletsBonus),
    (1 / (shot.cooldown * run.fireRateMul)).toFixed(2) + ' shots/s',
    Math.round(run.crit * 100) + '% crit',
    Math.round(hp) + ' max HP',
    kills + ' takedowns'
  ].join(' · ');
}

const _proj = new THREE.Vector3();
function drawPointers(few, enemies, camera) {

  const arrows = document.getElementById('arrows');
  for (let i = 0; i < 3; i++) {
    const arrow = arrows.children[i];
    const e = few && enemies[i];
    arrow.hidden = true;
    if (!e || e.hidden) continue;
    _proj.set(e.x, 0.5, e.z).project(camera);
    if (Math.abs(_proj.x) <= 1 && Math.abs(_proj.y) <= 1) continue;
    const x = _proj.x * innerWidth / 2, y = -_proj.y * innerHeight / 2;
    const scale = Math.min((innerWidth / 2 - 22) / Math.abs(x), (innerHeight / 2 - 22) / Math.abs(y));
    arrow.style.left = innerWidth / 2 + x * scale + 'px';
    arrow.style.top = innerHeight / 2 + y * scale + 'px';
    arrow.style.transform = 'translate(-50%, -50%) rotate(' + Math.atan2(y, x) + 'rad)';
    arrow.hidden = false;
  }
}

export { buildStats, drawPointers };
