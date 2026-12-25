import { ENEMY_TYPES } from '../data/enemies.js';
import { PALETTE } from './theme.js';

function createMeshBuilders({ geo, flat, enemyMats, eyeMat, bombMat, shieldMat, beamMat, auraMat, barTrackMat, barFillMat, chestMat, chestLidMat, chestBandMat, chestGlowMat }) {
  function makeEnemyMesh(type, elite) {
    const def = ENEMY_TYPES[type];
    const mats = enemyMats[type];
    const group = new THREE.Group();

    const body = new THREE.Mesh(geo.disc, mats.body);
    body.scale.set(def.radius * 1.1, 0.42, def.radius * 1.1);
    body.position.y = 0.21;
    body.castShadow = type !== 'wisp';
    group.add(body);

    const ring = flat(new THREE.Mesh(geo.enemyRing, mats.trim));
    ring.position.y = 0.44;
    ring.scale.setScalar(def.radius * 1.25);
    group.add(ring);

    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(geo.eye, eyeMat);
      eye.position.set(sx * def.radius * 0.3, 0.46, def.radius * 0.52);
      group.add(eye);
    }

    if (type === 'sprinter') {
      for (const sx of [-1, 1]) {
        const fin = new THREE.Mesh(geo.cone, mats.trim);
        fin.scale.set(0.1, 0.5, 0.1);
        fin.rotation.x = Math.PI / 2;
        fin.position.set(sx * 0.2, 0.3, -def.radius);
        group.add(fin);
      }
    } else if (type === 'bomber') {
      const orb = new THREE.Mesh(geo.bullet, bombMat);
      orb.scale.setScalar(0.18);
      orb.position.y = 0.55;
      group.add(orb);
    } else if (type === 'shielder') {
      const shield = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 0.16), shieldMat);
      shield.position.set(0, 0.35, def.radius + 0.12);
      shield.visible = false;
      group.add(shield);
      group.userData.shield = shield;
    } else if (type === 'stinger') {
      const barrel = new THREE.Mesh(geo.box, mats.trim);
      barrel.scale.set(0.12, 0.1, 1.0);
      barrel.position.set(0, 0.4, def.radius + 0.3);
      group.add(barrel);
      const beam = new THREE.Mesh(geo.box, beamMat);
      beam.scale.set(0.06, 0.04, 16);
      beam.position.set(0, 0.5, 8);
      beam.visible = false;
      group.add(beam);
      group.userData.beam = beam;
    } else if (type === 'pollener') {
      for (let i = 0; i < 6; i++) {
        const petal = new THREE.Mesh(geo.eye, mats.glow);
        const a = i / 6 * Math.PI * 2;
        petal.position.set(Math.sin(a) * def.radius * 1.15, 0.4, Math.cos(a) * def.radius * 1.15);
        group.add(petal);
      }
      const aura = flat(new THREE.Mesh(geo.bush, auraMat));
      aura.scale.setScalar(4);
      aura.position.y = 0.05;
      group.add(aura);
    } else if (type === 'splitter') {
      const lump = new THREE.Mesh(geo.disc, mats.trim);
      lump.scale.set(def.radius * 0.7, 0.35, def.radius * 0.7);
      lump.position.set(def.radius * 0.4, 0.45, -def.radius * 0.3);
      group.add(lump);
    } else if (type === 'ram') {
      for (const sx of [-1, 1]) {
        const horn = new THREE.Mesh(geo.cone, mats.trim);
        horn.scale.set(0.14, 0.6, 0.14);
        horn.rotation.x = Math.PI / 2;
        horn.position.set(sx * 0.3, 0.45, def.radius + 0.15);
        group.add(horn);
      }
    } else if (type === 'hexer') {
      const orb = new THREE.Mesh(geo.bullet, mats.glow);
      orb.scale.setScalar(0.16);
      orb.position.y = 0.62;
      group.add(orb);
      const beam = new THREE.Mesh(geo.box, beamMat);
      beam.scale.set(0.05, 0.03, 10);
      beam.position.set(0, 0.5, 5);
      beam.visible = false;
      group.add(beam);
      group.userData.beam = beam;
    } else if (type === 'mason') {
      const block = new THREE.Mesh(geo.box, mats.trim);
      block.scale.set(0.5, 0.34, 0.34);
      block.position.set(0, 0.62, 0.1);
      group.add(block);
    } else if (type === 'vinelash') {
      const vine = new THREE.Mesh(geo.box, mats.trim);
      vine.scale.set(0.1, 0.08, 1.4);
      vine.rotation.y = 0.6;
      vine.position.set(0.25, 0.4, 0.3);
      group.add(vine);
    } else if (type === 'turret') {
      const base = flat(new THREE.Mesh(geo.hex, mats.trim));
      base.position.y = 0.46;
      base.scale.setScalar(def.radius * 1.5);
      group.add(base);
      const barrel = new THREE.Mesh(geo.box, mats.trim);
      barrel.scale.set(0.14, 0.12, 0.9);
      barrel.position.set(0, 0.5, def.radius * 0.8);
      group.add(barrel);
      group.userData.barrel = barrel;
    } else if (type === 'wrecker') {
      const head = new THREE.Mesh(geo.box, mats.trim);       // a heavy hammer head
      head.scale.set(0.5, 0.3, 0.3);
      head.position.set(0.3, 0.55, 0.15);
      group.add(head);
      const haft = new THREE.Mesh(geo.box, mats.body);
      haft.scale.set(0.08, 0.08, 0.6);
      haft.position.set(0.18, 0.42, -0.05);
      haft.rotation.y = -0.5;
      group.add(haft);
    } else if (type === 'hopper') {
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(geo.cone, mats.trim);
        leg.scale.set(0.1, 0.4, 0.1);
        leg.position.set(sx * def.radius * 0.7, 0.35, -def.radius * 0.4);
        group.add(leg);
      }
    } else if (type === 'spore') {
      const bulb = new THREE.Mesh(geo.bullet, mats.glow);
      bulb.scale.setScalar(0.24);
      bulb.position.y = 0.6;
      group.add(bulb);
      for (let i = 0; i < 3; i++) {
        const bit = new THREE.Mesh(geo.eye, mats.trim);
        const a = i / 3 * Math.PI * 2;
        bit.position.set(Math.sin(a) * def.radius * 1.1, 0.4, Math.cos(a) * def.radius * 1.1);
        group.add(bit);
      }
    } else if (type === 'sentinel') {
      const ring = flat(new THREE.Mesh(geo.hex, mats.trim));
      ring.position.y = 0.48;
      ring.scale.setScalar(def.radius * 1.6);
      group.add(ring);
      const eye = new THREE.Mesh(geo.bullet, mats.glow);
      eye.scale.setScalar(0.2);
      eye.position.y = 0.6;
      group.add(eye);
    } else if (type === 'illusionist') {    const orb = new THREE.Mesh(geo.bullet, mats.glow);
      orb.scale.setScalar(0.22);
      orb.position.y = 0.62;
      group.add(orb);
      const halo = flat(new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 16), mats.trim));
      halo.position.y = 0.45;
      group.add(halo);
      group.userData.halo = halo;
      const halo2 = flat(new THREE.Mesh(new THREE.RingGeometry(0.78, 0.86, 20), mats.body));
      halo2.position.y = 0.3;
      group.add(halo2);
      const shards = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const sh = new THREE.Mesh(geo.cone, mats.glow);
        const a = i / 4 * Math.PI * 2;
        sh.position.set(Math.sin(a) * 0.72, 0.72, Math.cos(a) * 0.72);
        sh.scale.set(0.09, 0.3, 0.09);
        sh.rotation.x = Math.PI;
        shards.add(sh);
      }
      group.add(shards);
      group.userData.halo2 = halo2;
      group.userData.shards = shards;
      group.userData.orb = orb;
    } else if (type === 'trapper') {
      const snare = flat(new THREE.Mesh(new THREE.RingGeometry(0.7, 0.9, 12), mats.trim));
      snare.position.y = 0.08;
      group.add(snare);
      const spike = new THREE.Mesh(geo.cone, mats.trim);
      spike.scale.set(0.12, 0.5, 0.12);
      spike.position.y = 0.7;
      group.add(spike);
    } else if (type === 'pyro') {
      const flame = new THREE.Mesh(geo.cone, mats.glow);
      flame.scale.set(0.2, 0.5, 0.2);
      flame.position.y = 0.7;
      group.add(flame);
    } else if (type === 'spy') {
      const hood = new THREE.Mesh(geo.cone, mats.trim);
      hood.scale.set(0.28, 0.42, 0.28);
      hood.position.y = 0.55;
      group.add(hood);
    } else if (type === 'cannoneer') {
      const barrel = new THREE.Mesh(geo.box, mats.trim);
      barrel.scale.set(0.3, 0.24, 1.2);
      barrel.position.set(0, 0.5, def.radius + 0.4);
      group.add(barrel);
      group.userData.barrel = barrel;
    } else if (type === 'summoner') {
      const core = new THREE.Mesh(geo.bullet, mats.glow);
      core.scale.setScalar(0.24);
      core.position.y = 0.64;
      group.add(core);
      for (let i = 0; i < 4; i++) {
        const rune = new THREE.Mesh(geo.eye, mats.trim);
        const a = i / 4 * Math.PI * 2;
        rune.position.set(Math.sin(a) * 0.55, 0.45, Math.cos(a) * 0.55);
        group.add(rune);
      }
    } else if (type === 'brute' || type === 'boss') {
      for (const sx of [-1, 1]) {
        const pad = new THREE.Mesh(geo.box, mats.trim);
        pad.scale.set(0.34, 0.3, 0.5);
        pad.position.set(sx * def.radius * 0.85, 0.42, 0);
        group.add(pad);
      }
      if (type === 'boss') for (let i = 0; i < 8; i++) {
        const spike = new THREE.Mesh(geo.cone, mats.trim);
        const a = i / 8 * Math.PI * 2;
        spike.scale.set(0.12, 0.5, 0.12);
        spike.position.set(Math.sin(a) * def.radius * 1.25, 0.6, Math.cos(a) * def.radius * 1.25);
        group.add(spike);
      }
    }

    const barWidth = def.radius * 2.6;
    const track = flat(new THREE.Mesh(geo.bar, barTrackMat));
    track.scale.x = barWidth;
    track.position.set(0, 1.05, -def.radius - 0.36);
    track.renderOrder = 8;                                    // health bars read over walls and hedges
    group.add(track);
    const fill = flat(new THREE.Mesh(geo.bar, barFillMat));
    fill.position.set(0, 1.06, -def.radius - 0.36);
    fill.renderOrder = 9;
    group.add(fill);
    group.userData.fill = fill;
    group.userData.track = track;
    group.userData.barWidth = barWidth;

    if (elite) {
      const crown = flat(new THREE.Mesh(new THREE.RingGeometry(1.25, 1.45, 24), new THREE.MeshBasicMaterial({ color: PALETTE.yellow, transparent: true, opacity: 0.8 })));
      crown.position.y = 0.5;
      crown.scale.setScalar(def.radius);
      group.add(crown);
      group.scale.setScalar(1.12);
    }
    return group;
  }

  // ---------------------------------------------------------------------------
  // Chests and cards
  // ---------------------------------------------------------------------------
  function makeChestMesh() {
    const g = new THREE.Group();
    const base = new THREE.Mesh(geo.box, chestMat);
    base.scale.set(0.55, 0.32, 0.4);
    base.position.y = 0.16;
    base.castShadow = true;
    g.add(base);
    const lid = new THREE.Mesh(geo.box, chestLidMat);
    lid.scale.set(0.58, 0.16, 0.43);
    lid.position.y = 0.38;
    g.add(lid);
    const band = new THREE.Mesh(geo.box, chestBandMat);
    band.scale.set(0.12, 0.5, 0.44);
    band.position.y = 0.18;
    g.add(band);
    const glow = flat(new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 24), chestGlowMat));
    glow.position.y = 0.02;
    glow.scale.setScalar(0.85);
    g.add(glow);
    return g;
  }
  return { makeEnemyMesh, makeChestMesh };
}

export { createMeshBuilders };
