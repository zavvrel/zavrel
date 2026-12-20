function segAabb(x1, z1, x2, z2, minX, minZ, maxX, maxZ) {
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dz = z2 - z1;
  for (const [p, d, min, max] of [[x1, dx, minX, maxX], [z1, dz, minZ, maxZ]]) {
    if (Math.abs(d) < 1e-9) {
      if (p < min || p > max) return false;
    } else {
      let ta = (min - p) / d, tb = (max - p) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
  }
  return true;
}

function rampForWave(wave) {
  const tier = Math.floor((wave - 1) / 3);
  return tier * 0.12 + tier * tier * 0.045;
}

const AMMO_EMPTY_TIME = 9;      // seconds of perfectly accurate fire before the magazine runs dry

function refundPerShot(brawler, run) {
  const base = clamp(1 - (3 * brawler.fire.cooldown) / AMMO_EMPTY_TIME, 0.2, 0.95);
  return 1 - (1 - base) * run.drainMul;
}

function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

export { clamp, segAabb, rampForWave, refundPerShot };
