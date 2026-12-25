import { ENEMY_TYPES } from '../data/enemies.js';
import { PALETTE } from '../core/theme.js';
import { sound, noise } from '../core/audio.js';
import { clamp } from './combat.js';

function createEnemyUpdate({
  bushAt, killEnemy, lineHitsWall, throwBomb, spawnShot, ringFx, applyGloom, random,
  pointInWalls, growBramble, breakWall, spawnEnemy, applyDoubt, chainFx, screenFlash,
  floatText, burnBush, kick, dropFlame, banner, hurtPlayer, healPlayer, burst, collideCircle,
  clampArena, weakenPlayer, playing
}) {
  function updateEnemies(dt, { hero, enemies, run, ARENA_X, ARENA_Z, WALLS, BUSHES, tempWalls, poisonRate = 1, shoveMul = 1 }) {
    const heroHidden = bushAt(hero.x, hero.z);

    for (const e of [...enemies]) {
      if (!enemies.includes(e)) continue;
      if (e.type === 'phantom') {                              // hallucinations fade on their own
        e.lifeT -= dt;
        if (e.lifeT <= 0) { killEnemy(e); continue; }
      }
      const def = ENEMY_TYPES[e.type];
      const dx = hero.x - e.x, dz = hero.z - e.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const ux = dx / dist, uz = dz / dist;
      if (e.slowT > 0) e.slowT -= dt;
      const speed = e.speed * (e.slowT > 0 ? 0.55 : 1) * (run.slowField > 0 && dist < 3.5 ? 1 - run.slowField : 1)
        * (e.bleedT > 0 && run.bleedSlow ? 0.75 : 1);          // TENDON CUT: a bleeding bot moves slower
      let mvx = ux, mvz = uz, moveAmt = 1;

      switch (e.type) {
        case 'spitter': {
          const canSee = !heroHidden && dist < def.ranged.range && !lineHitsWall(e.x, e.z, hero.x, hero.z);
          e.shotT -= dt;
          if (canSee && e.shotT <= 0) {
            e.shotT = def.ranged.cooldown;
            enemyShot(e, ux, uz, { damage: e.rangedDamage, speed: def.ranged.speed, size: def.ranged.size });
          }
          moveAmt = dist < 3.4 ? -0.7 : canSee && dist < 6.2 ? 0 : 1;
          break;
        }
        case 'bomber': {
          const canSee = !heroHidden && dist < 9 && !lineHitsWall(e.x, e.z, hero.x, hero.z);
          e.shotT -= dt;
          if (canSee && e.shotT <= 0) {
            e.shotT = 2.9;
            throwBomb(e.x, e.z, hero.x, hero.z, e.damage * 1.6);
          }
          moveAmt = dist < 4 ? -0.8 : canSee && dist < 7 ? 0 : 1;
          break;
        }
        case 'stinger': {
          if (e.chargeT > 0) {
            e.chargeT -= dt;
            moveAmt = 0;
            if (e.chargeT <= 0) {
              e.mesh.userData.beam.visible = false;
              spawnShot({ x: e.x + e.lockX * 0.6, z: e.z + e.lockZ * 0.6, dx: e.lockX, dz: e.lockZ, speed: 30, damage: e.rangedDamage * 1.4, range: 16, size: 0.14, from: 'enemy' });
              sound(900, 0.12, 'square', 300, 0.06);
              e.shotT = 2.6;
            }
          } else {
            e.shotT -= dt;
            const canSee = !heroHidden && dist < 11 && !lineHitsWall(e.x, e.z, hero.x, hero.z);
            if (canSee && e.shotT <= 0) {
              e.chargeT = 0.7;
              e.lockX = ux;
              e.lockZ = uz;
              const beam = e.mesh.userData.beam;
              beam.visible = true;
              beam.rotation.y = Math.atan2(ux, uz);
              beam.position.set(ux * 8, 0.5, uz * 8);
              sound(1200, 0.5, 'sine', 1600, 0.03);
            }
            moveAmt = dist < 5 ? -0.6 : dist > 9 ? 1 : 0;
          }
          break;
        }
        case 'shielder': {
          if (run.ghostShots) {                                // GHOST SHOT / SILENT / QUIET: it never braces
            e.bracing = false;
            e.braceT = 1.8;
            e.mesh.userData.shield.visible = false;
            break;
          }
          e.braceT -= dt;
          if (e.braceT <= 0) {
            e.bracing = !e.bracing;
            e.braceT = e.bracing ? 1.8 : 2.2;
            e.mesh.userData.shield.visible = e.bracing;
          }
          moveAmt = e.bracing ? 0.15 : 1;
          break;
        }
        case 'pollener': {
          e.auraT -= dt;
          if (e.auraT <= 0) {
            e.auraT = 2.6;
            for (const o of enemies) {
              if (o === e) continue;
              if ((o.x - e.x) ** 2 + (o.z - e.z) ** 2 < 16) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.12);
            }
            ringFx(e.x, e.z, PALETTE.green, 0.4, 4, 0.1);
          }
          moveAmt = dist < 5 ? -0.6 : dist > 8 ? 1 : 0;
          break;
        }
        case 'sprinter': {
          if (e.stunT > 0) { e.stunT -= dt; moveAmt = 0; }
          else if (e.dashT > 0) {
            e.dashT -= dt;
            mvx = e.dashX; mvz = e.dashZ; moveAmt = 3.2;
            if (e.dashT <= 0) e.stunT = 0.7;
          } else if (e.windT > 0) {
            e.windT -= dt;
            moveAmt = 0;
            if (e.windT <= 0) { e.dashT = 0.32; e.dashX = ux; e.dashZ = uz; sound(300, 0.2, 'sawtooth', 700, 0.05); }
          } else {
            e.dashCd -= dt;
            if (dist < 8 && e.dashCd <= 0) { e.windT = 0.4; e.dashCd = 2.6; }
          }
          break;
        }
        case 'ram': {
          if (e.stunT > 0) { e.stunT -= dt; moveAmt = 0; }
          else if (e.dashT > 0) {
            e.dashT -= dt;
            mvx = e.dashX; mvz = e.dashZ; moveAmt = 4.5;
          } else if (e.windT > 0) {
            e.windT -= dt;
            moveAmt = 0;
            if (e.windT <= 0) { e.dashT = 0.7; e.dashX = ux; e.dashZ = uz; noise(0.3, 0.2, 500); }
          } else {
            e.dashCd -= dt;
            if (dist < 7 && e.dashCd <= 0) { e.windT = 0.6; e.dashCd = 3.4; }
          }
          break;
        }
        case 'turret': {
          const canSee = !heroHidden && dist < 10 && !lineHitsWall(e.x, e.z, hero.x, hero.z);
          moveAmt = dist < 6 ? -0.6 : dist > 9 ? 0.9 : 0.35;   // it drifts for a firing angle, never parked
          e.aimY = Math.atan2(ux, uz);
          if (e.burstLeft > 0) {
            e.burstT -= dt;
            if (e.burstT <= 0) { e.burstT = 0.16; e.burstLeft--; enemyShot(e, ux, uz, { damage: 160, speed: 9, size: 0.13 }); }
          } else {
            e.shotT -= dt;
            if (canSee && e.shotT <= 0) { e.shotT = 2.4; e.burstLeft = 3; e.burstT = 0; }
          }
          break;
        }
        case 'vinelash': {
          const canSee = !heroHidden && dist < 8 && !lineHitsWall(e.x, e.z, hero.x, hero.z);
          e.shotT -= dt;
          if (canSee && e.shotT <= 0) {
            e.shotT = 3;
            spawnShot({ x: e.x, z: e.z, dx: ux, dz: uz, speed: 6, damage: e.rangedDamage, range: 10, size: 0.2, from: 'enemy', vine: true });
            sound(220, 0.2, 'sine', 110, 0.05);
          }
          moveAmt = dist < 5 ? -0.5 : dist > 7 ? 1 : 0;
          break;
        }
        case 'hexer': {
          const canSee = !heroHidden && dist < 9 && !lineHitsWall(e.x, e.z, hero.x, hero.z);
          e.shotT -= dt;
          if (e.chargeT > 0) {                                 // a visible wind-up, then the lights go out
            e.chargeT -= dt;
            moveAmt = 0;
            if (e.chargeT <= 0) {
              e.mesh.userData.beam.visible = false;
              applyGloom(2.6);
              e.shotT = 5;
            }
          } else if (canSee && e.shotT <= 0) {
            e.chargeT = 0.5;
            const beam = e.mesh.userData.beam;
            beam.visible = true;
            beam.rotation.y = Math.atan2(ux, uz);
            beam.position.set(ux * 5, 0.5, uz * 5);
            sound(880, 0.35, 'sine', 440, 0.04);
          }
          moveAmt = dist < 4 ? -0.7 : dist > 7 ? 1 : 0;
          break;
        }
        case 'mason': {
          e.wallT -= dt;
          if (e.wallT <= 0) {                                  // it plants new cover, cutting your lines
            e.wallT = 6;
            const at = Math.max(2, Math.min(5, dist - 1));
            const bx = clamp(e.x + ux * at + (random() - 0.5) * 2, -ARENA_X + 1, ARENA_X - 1);
            const bz = clamp(e.z + uz * at + (random() - 0.5) * 2, -ARENA_Z + 1, ARENA_Z - 1);
            if (!pointInWalls(bx, bz, 1.2) && Math.hypot(hero.x - bx, hero.z - bz) > 1.6) growBramble(bx, bz);
          }
          moveAmt = dist < 3 ? -0.5 : dist > 6 ? 1 : 0;
          break;
        }
        case 'wrecker': {
          e.wallT -= dt;
          if (e.wallT <= 0) {                                  // it smashes cover, opening the garden up
            e.wallT = 6;
            const near = WALLS.filter(w => w.mesh && !w.broken && Math.abs(w.x) < ARENA_X && Math.abs(w.z) < ARENA_Z && Math.hypot(w.x - e.x, w.z - e.z) < 8);
            if (near.length) breakWall(near[Math.floor(random() * near.length)], 7);
            ringFx(e.x, e.z, PALETTE.muted, 0.35, 2.4);
            noise(0.25, 0.2, 400);
          }
          moveAmt = dist < 3 ? 0.4 : 1;
          break;
        }
        case 'illusionist': {
          e.summonT -= dt;
          e.shotT -= dt;
          const canSee = !heroHidden && dist < 11 && !lineHitsWall(e.x, e.z, hero.x, hero.z);
          if (canSee && e.shotT <= 0) {                        // a wide, fast fan of mirror shards
            e.shotT = 1.4;
            const base = Math.atan2(ux, uz);
            for (const off of [-0.52, -0.26, 0, 0.26, 0.52]) {
              enemyShot(e, Math.sin(base + off), Math.cos(base + off), { damage: e.rangedDamage, speed: 9, size: 0.2 });
            }
            sound(760, 0.2, 'sine', 380, 0.04);
          }
          if (dist < 4.5 && (e.blinkT ?? 0) <= 0) {             // it will not be cornered: it blinks away when you close in
            e.blinkT = 2.2;
            const a = Math.atan2(e.x - hero.x, e.z - hero.z) + (random() - 0.5) * 1.6;
            const nx = clamp(e.x + Math.sin(a) * 5, -ARENA_X + 1, ARENA_X - 1);
            const nz = clamp(e.z + Math.cos(a) * 5, -ARENA_Z + 1, ARENA_Z - 1);
            if (!pointInWalls(nx, nz, e.radius)) {
              chainFx(e.x, e.z, nx, nz, PALETTE.magenta);
              burst(e.x, e.z, 10, 'ghost');
              ringFx(e.x, e.z, PALETTE.magenta, 0.35, 1.6);
              burst(nx, nz, 10, 'ghost');
              ringFx(nx, nz, PALETTE.magenta, 0.4, 2.4);
              e.x = nx; e.z = nz;
              e.mesh.position.set(nx, 0, nz);
              sound(980, 0.15, 'sine', 2400, 0.06);
            }
          }
          e.blinkT = Math.max(0, (e.blinkT ?? 0) - dt);
          if (e.summonT <= 0) {
            e.summonT = 2.8;
            for (let i = 0; i < 3; i++) {
              const a = random() * Math.PI * 2;
              spawnEnemy('phantom', clamp(hero.x + Math.sin(a) * 4, -ARENA_X + 1, ARENA_X - 1), clamp(hero.z + Math.cos(a) * 4, -ARENA_Z + 1, ARENA_Z - 1));
            }
            applyDoubt(2.5);                    // the world wobbles, and it costs you tempo
            chainFx(e.x, e.z, hero.x, hero.z, PALETTE.magenta); // you can see where it comes from
            ringFx(e.x, e.z, PALETTE.magenta, 0.45, 2.6);
            ringFx(hero.x, hero.z, PALETTE.magenta, 0.4, 3);
            screenFlash('var(--magenta)', 0.16, 380);
            for (let i = 0; i < 3; i++) floatText('?', PALETTE.magenta, hero.x + (random() - 0.5) * 2.4, hero.z + (random() - 0.5) * 2.4);
            sound(620, 0.3, 'sine', 310, 0.05);
          }
          e.trailT = (e.trailT ?? 0) - dt;                     // a ghostly sparkle trail wherever it drifts
          if (e.trailT <= 0) { e.trailT = 0.28; burst(e.x, e.z, 2, 'ghost'); }
          moveAmt = dist < 7 ? -0.85 : dist > 10 ? 1 : 0;   // keeps its distance, and makes you chase
          break;
        }
        case 'trapper': {
          e.wallT -= dt;
          if (e.wallT <= 0) {                                  // it ruins the garden: hedges burn, walls fall
            e.wallT = 5;
            const bush = BUSHES.filter(b => !b.burned).sort((a, b) =>
              ((a.x - e.x) ** 2 + (a.z - e.z) ** 2) - ((b.x - e.x) ** 2 + (b.z - e.z) ** 2))[0];
            if (bush && Math.hypot(bush.x - e.x, bush.z - e.z) < 14) burnBush(bush, 10);
            else {
              const near = WALLS.filter(w => w.mesh && !w.broken && Math.abs(w.x) < ARENA_X && Math.abs(w.z) < ARENA_Z && Math.hypot(w.x - e.x, w.z - e.z) < 10);
              if (near.length) breakWall(near[Math.floor(random() * near.length)], 8);
            }
            for (const t of [...tempWalls]) if (Math.hypot(t.wall.x - e.x, t.wall.z - e.z) < 6) t.life = 0;
            ringFx(e.x, e.z, PALETTE.orange, 0.35, 2.6);
          }
          moveAmt = dist < 6 ? 0.6 : 1;
          break;
        }
        case 'pyro': {
          const canSee = !heroHidden && dist < 10 && !lineHitsWall(e.x, e.z, hero.x, hero.z);
          e.shotT -= dt;
          if (canSee && e.shotT <= 0) {
            e.shotT = 2.6;
            throwBomb(e.x, e.z, hero.x, hero.z, e.rangedDamage, false, true);
            sound(200, 0.25, 'sawtooth', 90, 0.06);
          }
          moveAmt = dist < 5 ? -0.5 : 1;
          break;
        }
        case 'spy': {
          e.stealthT -= dt;
          if (e.stealthT <= 0) {
            e.hidden = !e.hidden;
            e.stealthT = e.hidden ? 2.2 : 1.4;
            e.mesh.visible = !e.hidden;
            if (e.mesh.userData.track) e.mesh.userData.track.visible = !e.hidden;
            if (e.mesh.userData.fill) e.mesh.userData.fill.visible = !e.hidden;
            if (!e.hidden) { ringFx(e.x, e.z, PALETTE.muted, 0.25, 1.6); sound(700, 0.1, 'sine', 300, 0.03); }
          }
          if (e.hidden) moveAmt = 1.5;                          // it slips in unseen, then strikes
          break;
        }
        case 'cannoneer': {
          const canSee = !heroHidden && dist < 15 && !lineHitsWall(e.x, e.z, hero.x, hero.z);
          e.aimY = Math.atan2(ux, uz);
          e.shotT -= dt;
          if (canSee && e.shotT <= 0) {                         // slow balls, and every one drags a fire trail
            e.shotT = 3.2;
            spawnShot({ x: e.x + ux * (e.radius + 0.4), z: e.z + uz * (e.radius + 0.4), dx: ux, dz: uz, speed: 6, damage: e.rangedDamage, range: 16, size: 0.3, from: 'enemy', trail: true });
            sound(120, 0.25, 'sawtooth', 50, 0.09);
            kick(0.12);
          }
          moveAmt = dist < 8 ? -0.3 : 0.4;
          break;
        }
        case 'summoner': {
          e.summonT -= dt;
          if (e.summonT <= 0) {                                // it calls the garden in, from everywhere at once
            e.summonT = 4.5;
            const kinds = ['grunt', 'mite', 'spitter', 'sprinter'];
            for (let i = 0; i < 2; i++) {
              const k = kinds[Math.floor(random() * kinds.length)];
              spawnEnemy(k, (random() * 2 - 1) * (ARENA_X - 1.5), (random() * 2 - 1) * (ARENA_Z - 1.5));
            }
            ringFx(e.x, e.z, PALETTE.magenta, 0.5, 3);
            sound(520, 0.25, 'triangle', 260, 0.05);
          }
          moveAmt = dist < 6 ? -1 : dist > 9 ? 0.6 : 0;
          break;
        }
        case 'hopper': {                                     // it leaps at you in little arcs
          if (e.dashT > 0) { e.dashT -= dt; mvx = e.dashX; mvz = e.dashZ; moveAmt = 2.8; }
          else if (e.windT > 0) { e.windT -= dt; moveAmt = 0; }
          else {
            e.dashCd -= dt;
            if (dist < 9 && e.dashCd <= 0) { e.windT = 0.22; e.dashCd = 1.5; e.dashX = ux; e.dashZ = uz; }
          }
          break;
        }
        case 'spore': {                                      // it leaves a trail that hurts to stand in
          e.auraT -= dt;
          if (e.auraT <= 0) { e.auraT = 2.4; dropFlame(e.x, e.z, 4, false, PALETTE.green); }
          moveAmt = 1;
          break;
        }
        case 'sentinel': {                                   // a slow, spinning ring of orbs
          e.aimY += dt * 1.2;
          e.shotT -= dt;
          if (!heroHidden && dist < 11 && e.shotT <= 0) {
            e.shotT = 3;
            for (let i = 0; i < 4; i++) {
              const a = e.aimY + i / 4 * Math.PI * 2;
              enemyShot(e, Math.sin(a), Math.cos(a), { damage: e.rangedDamage, speed: 4.5, size: 0.2 });
            }
            ringFx(e.x, e.z, PALETTE.cyan, 0.3, 1.8);
          }
          moveAmt = dist < 5 ? -0.4 : dist > 9 ? 0.8 : 0;
          break;
        }
        case 'boss': {
          const rage = e.hp / e.maxHp < 0.4;                   // below 40% the Warden stops holding back
          if (rage && !e.raged) {
            e.raged = true;
            e.speed *= 1.45;
            ringFx(e.x, e.z, PALETTE.yellow, 0.6, 6);
            banner('THE WARDEN ENRAGES');
            noise(0.6, 0.4, 300);
            sound(90, 0.6, 'sawtooth', 60, 0.14);
            kick(0.8);
          }
          e.slamCd -= dt;
          e.summonT -= dt;
          if (e.slamT > 0) {
            e.slamT -= dt;
            moveAmt = 0;
            if (e.slamT <= 0) {
              if (dist < 4.2) hurtPlayer(e.damage * 1.2, e.type);
              burst(e.x, e.z, 30, 'hurt');
              noise(0.5, 0.35, 300);
              kick(0.6);
            }
          } else if (e.slamCd <= 0 && dist < (rage ? 5.5 : 4.5)) {
            e.slamT = 0.85;
            e.slamCd = rage ? 2.3 : 4;
            ringFx(e.x, e.z, PALETTE.red, 0.85, 3.6);
            sound(200, 0.4, 'sawtooth', 80, 0.1);
          }
          if (e.summonT <= 0) {
            e.summonT = rage ? 4.5 : 7;
            spawnEnemy('mite', e.x + 1.4, e.z + 1.4);
            spawnEnemy('mite', e.x - 1.4, e.z - 1.4);
          }
          if (rage) {                                          // and it spits a ring of thorns
            e.volleyT -= dt;
            if (e.volleyT <= 0) {
              e.volleyT = 5;
              for (let i = 0; i < 8; i++) {
                const a = i / 8 * Math.PI * 2;
                enemyShot(e, Math.sin(a), Math.cos(a), { damage: e.rangedDamage * 0.8, speed: 7.5, size: 0.18 });
              }
              ringFx(e.x, e.z, PALETTE.orange, 0.4, 4);
            }
          }
          break;
        }
        default:
          break;
      }

      // Nothing in the garden just stands there: hold-distance bots circle-strafe instead.
      if (moveAmt === 0 && e.stunT <= 0 && e.dashT <= 0 && e.windT <= 0 && e.chargeT <= 0 && e.slamT <= 0) {
        const side = Math.sin(performance.now() / 1400 + e.x * 3) >= 0 ? 1 : -1;
        mvx = -uz * side;
        mvz = ux * side;
        moveAmt = 0.4;
      }

      // ---- steer around the garden: when the straight line to you is walled, slide along the wall
      if (moveAmt > 0 && e.dashT <= 0 && e.windT <= 0 && lineHitsWall(e.x, e.z, hero.x, hero.z)) {
        const base = Math.atan2(mvx, mvz);
        for (const off of [0.55, -0.55, 1.1, -1.1, 1.65, -1.65]) {
          const a = base + off;
          const px = Math.sin(a), pz = Math.cos(a);
          if (!pointInWalls(e.x + px * 1.1, e.z + pz * 1.1, e.radius) && !pointInWalls(e.x + px * 0.5, e.z + pz * 0.5, e.radius)) {
            mvx = px;
            mvz = pz;
            break;
          }
        }
      }

      const ox = e.x, oz = e.z;
      if (e.kbT > 0) {                                         // shoved: slides, then settles
        e.kbT -= dt;
        e.x += e.kbX * dt;
        e.z += e.kbZ * dt;
        e.kbX *= Math.max(0, 1 - 7 * dt);
        e.kbZ *= Math.max(0, 1 - 7 * dt);
        if (e.type !== 'wisp') collideCircle(e);
        clampArena(e);
      }
      e.x += mvx * speed * moveAmt * dt;
      e.z += mvz * speed * moveAmt * dt;
      if (e.type !== 'wisp') collideCircle(e);
      clampArena(e);

      if (e.type === 'ram' && e.dashT > 0) {
        const wanted = speed * moveAmt * dt;
        if (Math.hypot(e.x - ox, e.z - oz) < wanted * 0.4) { e.dashT = 0; e.stunT = 0.9; kick(0.25); noise(0.25, 0.2, 400); }
      }
      if (moveAmt === 1 && e.dashT <= 0 && e.avoidT <= 0 && Math.hypot(e.x - ox, e.z - oz) < speed * dt * 0.2) {
        e.avoid = e.avoid ? -e.avoid : (random() < 0.5 ? 1 : -1);
        e.avoidT = 0.5;
      }
      if (e.avoidT > 0) {
        e.avoidT -= dt;
        if (e.dashT <= 0 && moveAmt > 0) {
          e.x += -uz * e.avoid * speed * 0.8 * dt;
          e.z += ux * e.avoid * speed * 0.8 * dt;
          if (e.type !== 'wisp') collideCircle(e);
          clampArena(e);
        }
      }

      e.touchT -= dt;
      if (dist < e.radius + hero.radius + 0.12 && e.touchT <= 0 && e.damage > 0) {
        e.touchT = 0.9;
        hurtPlayer(e.dashT > 0 ? e.damage * 1.6 : e.damage, e.type);
        if (e.type === 'wrecker') weakenPlayer(3);             // its blow leaves you soft for a moment
        if (e.dashT > 0 && shoveMul > 0) {                     // a charging bot shoves you back
          const hx = hero.x - e.x, hz = hero.z - e.z, hd = Math.hypot(hx, hz) || 1;
          hero.x += (hx / hd) * 0.9 * shoveMul;
          hero.z += (hz / hd) * 0.9 * shoveMul;
          collideCircle(hero);
          clampArena(hero);
        }
        if (!playing()) return;
      }
    }

    // keep bots apart from each other...
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i];
      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j];
        let dx = b.x - a.x, dz = b.z - a.z;
        const min = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 > 0.0001 && d2 < min * min) {
          const d = Math.sqrt(d2), push = (min - d) / 2;
          dx /= d; dz /= d;
          a.x -= dx * push; a.z -= dz * push;
          b.x += dx * push; b.z += dz * push;
        }
      }
    }
    // ...and out of the brawler
    for (const e of enemies) {
      const dx = e.x - hero.x, dz = e.z - hero.z;
      const d = Math.hypot(dx, dz), min = e.radius + hero.radius;
      if (d > 0.0001 && d < min) { e.x = hero.x + dx / d * min; e.z = hero.z + dz / d * min; }
      if (e.type !== 'wisp') collideCircle(e);
      clampArena(e);
    }

    // poison ticks last, so a death can't skip the next bot in the list
    for (const e of [...enemies]) {
      if (e.poisonT <= 0) continue;
      e.poisonT -= dt;
      const dealt = e.poisonDps * poisonRate * dt;             // SUNLIGHT: standing still, the poison bites faster
      e.hp -= dealt;
      if (run.poisonHeal > 0 && dealt > 0) healPlayer(dealt * run.poisonHeal);   // DEEP TAP
      if (run.poisonSlow) e.slowT = Math.max(e.slowT, 0.4);    // THORN VINES: a poisoned bot crawls
      if (e.hp <= 0) killEnemy(e);
    }
  }

  function enemyShot(e, ux, uz, spec) {
    spawnShot({
      x: e.x + ux * e.radius, z: e.z + uz * e.radius, dx: ux, dz: uz,
      speed: spec.speed, damage: spec.damage ?? e.rangedDamage, range: 12,
      size: spec.size ?? 0.15, from: 'enemy', source: e.type,
    });
    sound(160, 0.14, 'sawtooth', 80, 0.05);
  }

  return updateEnemies;
}

export { createEnemyUpdate };
