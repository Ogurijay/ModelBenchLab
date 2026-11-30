import {
  ELEV,
  WALL_TOWERS,
  WALL_SEGMENTS,
  WALL_STAIRS,
  HERO_BRIDGE,
  HERO_STATUES,
} from './coords.js';

export function buildWalls(batcher, collision, lightRegistry) {
  // 1. Curtain Wall Segments with Walkable Ramparts at y = 11.2m
  for (const seg of WALL_SEGMENTS) {
    const dx = seg.x2 - seg.x1;
    const dz = seg.z2 - seg.z1;
    const len = Math.hypot(dx, dz);
    const cx = (seg.x1 + seg.x2) * 0.5;
    const cz = (seg.z1 + seg.z2) * 0.5;
    const isAlongX = Math.abs(dx) >= Math.abs(dz);
    const w = isAlongX ? len : seg.thickness;
    const d = isAlongX ? seg.thickness : len;

    // Main wall body from y = 0 up to walkY = 11.2m (collide at street level, walkable on top!)
    batcher.addBox('stoneWall', cx, 0, cz, w, seg.walkY, d, {
      collide: true,
      walkable: true,
      tag: seg.id,
    });

    // Paved rampart walkway trim on top
    batcher.addBox('plazaStone', cx, seg.walkY - 0.15, cz, w, 0.2, d, {
      walkable: true,
    });

    // Crenellations / Merlons along outer edge
    const steps = Math.max(2, Math.floor(len / 4.0));
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const mx = seg.x1 + dx * t;
      const mz = seg.z1 + dz * t;
      const outOffset = seg.thickness * 0.5 - 0.35;
      const ox = isAlongX ? mx : mx + (cx > 0 ? outOffset : -outOffset);
      const oz = isAlongX ? mz + (cz > 0 ? outOffset : -outOffset) : mz;

      batcher.addBox(
        'ivoryStone',
        ox,
        seg.walkY,
        oz,
        isAlongX ? 1.8 : 0.65,
        1.35,
        isAlongX ? 0.65 : 1.8,
        { collide: true }
      );

      // Buttress pilasters along wall face every other merlon
      if (i % 2 === 0) {
        batcher.addBox(
          'darkStone',
          mx,
          0,
          mz,
          isAlongX ? 1.4 : seg.thickness + 1.0,
          seg.walkY - 0.6,
          isAlongX ? seg.thickness + 1.0 : 1.4,
          { collide: false }
        );
      }
    }
  }

  // 2. Stormwind Main Gatehouse Overbridge (x in [-11, 11], z = 114)
  // Leaves a clear 14m wide x 8.6m high vaulted gateway underneath while connecting West & East ramparts at y = 11.2m!
  batcher.addBox('stoneWall', 0, 8.6, 114, 18, ELEV.WALL_WALK - 8.6, 5.4, {
    collide: true,
    walkable: true,
    tag: 'main_gate_overbridge',
  });
  // Gatehouse upper battlements
  for (let gx = -7.5; gx <= 7.5; gx += 3.0) {
    batcher.addBox('ivoryStone', gx, ELEV.WALL_WALK, 116.3, 1.6, 1.4, 0.65, { collide: true });
    batcher.addBox('ivoryStone', gx, ELEV.WALL_WALK, 111.7, 1.6, 1.4, 0.65, { collide: true });
  }
  // Raised Iron Portcullis in the Gate Archway (bottom at y = 6.2m so tall player/camera walks cleanly under)
  batcher.addBox('ironDark', 0, 6.2, 114.8, 12.5, 2.6, 0.35);
  for (let px = -5.5; px <= 5.5; px += 1.1) {
    batcher.addBox('ironDark', px, 5.6, 114.8, 0.16, 3.2, 0.22);
  }
  // Golden Alliance Lion Crest & Banners on the Main Gate facade
  batcher.addCylinder('goldTrim', 0, 10.2, 116.8, 2.1, 2.1, 0.45, 16, { rx: Math.PI / 2 });
  batcher.addBox('bannerAlliance', -6.8, 4.2, 116.9, 1.8, 4.8, 0.08);
  batcher.addBox('bannerAlliance', 6.8, 4.2, 116.9, 1.8, 4.8, 0.08);

  // 3. West Wall Harbor Archway Overbridge (x = -136, z in [-82, -48])
  // Connects West Wall Ramparts across the Harbor Avenue while leaving z in [-76, -54] clear below y = 8.4m
  batcher.addBox('stoneWall', -136, 8.4, -65, 4.6, ELEV.WALL_WALK - 8.4, 34, {
    collide: true,
    walkable: true,
    tag: 'harbor_gate_overbridge',
  });

  // 4. Bastion Watchtowers (Walkable platform at y = 11.2m, Open pillared pavilion from 11.2m to 15.6m, Conical Roof above 15.6m!)
  for (const tw of WALL_TOWERS) {
    const baseH = ELEV.WALL_WALK;
    // Lower solid tower drum from y = 0 to y = 11.2m (walkable on top!)
    batcher.addCylinder('stoneWall', tw.x, 0, tw.z, tw.r, tw.r * 1.06, baseH, 12, {
      collide: true,
      walkable: true,
      tag: tw.id,
    });

    // Four pavilion corner pillars from y = 11.2m to y = 15.8m so player can walk right through the tower on the rampart!
    const pavilionH = 4.6;
    const pr = tw.r * 0.72;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      batcher.addBox('ivoryStone', tw.x + sx * pr, baseH, tw.z + sz * pr, 0.85, pavilionH, 0.85, {
        collide: true,
      });
    }

    // Upper tower belfry drum & conical cobalt roof above y = 15.8m (well above player head height on rampart!)
    const upperY = baseH + pavilionH;
    const upperDrumH = Math.max(3.5, tw.h - upperY - 6.5);
    batcher.addCylinder('ivoryStone', tw.x, upperY, tw.z, tw.r * 0.95, tw.r, upperDrumH, 12);
    batcher.addCone(
      tw.isGate ? 'roof_royal' : 'roof_cobalt',
      tw.x,
      upperY + upperDrumH,
      tw.z,
      tw.r * 1.25,
      tw.isGate ? 11.5 : 8.5,
      12,
      { isRoof: true }
    );
    batcher.addCylinder('goldTrim', tw.x, upperY + upperDrumH + (tw.isGate ? 11.5 : 8.5), tw.z, 0.12, 0.25, 2.4, 8, {
      isRoof: true,
    });

    // Warm watchtower brazier light on the rampart platform
    batcher.addCylinder('ironDark', tw.x, baseH, tw.z, 0.55, 0.4, 0.85, 8);
    batcher.addBox('hearthFire', tw.x, baseH + 0.85, tw.z, 0.55, 0.35, 0.55);
    if (lightRegistry) {
      lightRegistry.push({
        x: tw.x,
        y: baseH + 1.8,
        z: tw.z,
        color: 0xff9933,
        intensity: 10,
        distance: 22,
        type: 'brazier',
      });
    }
  }

  // 5. Four Walkable Stone Staircases from Street Level (y=0) up to the Wall Ramparts (y=11.2m)
  for (const st of WALL_STAIRS) {
    const numSteps = 22;
    if (st.axis === 'z') {
      const len = st.zEnd - st.zStart;
      const cz = (st.zStart + st.zEnd) * 0.5;
      for (let i = 0; i < numSteps; i++) {
        const t0 = i / numSteps;
        const t1 = (i + 1) / numSteps;
        const sz = st.zStart + (t0 + t1) * 0.5 * len;
        const sh = t1 * st.yEnd;
        batcher.addBox('stoneWall', st.x, 0, sz, st.width, sh, Math.abs(len) / numSteps + 0.12, {
          walkable: true,
          collide: false,
        });
      }
      collision.addRamp({
        x: st.x,
        z: cz,
        w: st.width + 0.4,
        d: Math.abs(len) + 1.0,
        yStart: st.yStart,
        yEnd: st.yEnd,
        ry: 0,
        tag: st.id,
      });
    } else {
      const len = st.xEnd - st.xStart;
      const cx = (st.xStart + st.xEnd) * 0.5;
      for (let i = 0; i < numSteps; i++) {
        const t0 = i / numSteps;
        const t1 = (i + 1) / numSteps;
        const sx = st.xStart + (t0 + t1) * 0.5 * len;
        const sh = t1 * st.yEnd;
        batcher.addBox('stoneWall', sx, 0, st.z, Math.abs(len) / numSteps + 0.12, sh, st.width, {
          walkable: true,
          collide: false,
        });
      }
      const isPosX = len > 0;
      collision.addRamp({
        x: cx,
        z: st.z,
        w: st.width + 0.4,
        d: Math.abs(len) + 1.0,
        yStart: isPosX ? st.yStart : st.yEnd,
        yEnd: isPosX ? st.yEnd : st.yStart,
        ry: Math.PI / 2,
        tag: st.id,
      });
    }
  }

  // 6. Eight Legendary Hero Statues along the Valley of Heroes Bridge
  for (const hero of HERO_STATUES) {
    const baseX = hero.x;
    const baseZ = hero.z;
    const cos = Math.cos(hero.ry);
    const sin = Math.sin(hero.ry);
    const toW = (lx, lz) => [
      baseX + lx * cos + lz * sin,
      baseZ - lx * sin + lz * cos,
    ];

    // Stepped granite pedestal from moat/ground up to y = 4.2m
    batcher.addBox('darkStone', baseX, -3.2, baseZ, 4.4, 3.8, 4.4, { collide: true });
    batcher.addBox('ivoryStone', baseX, 0.6, baseZ, 3.6, 2.4, 3.6, { collide: true });
    batcher.addBox('goldTrim', baseX, 3.0, baseZ, 3.8, 0.28, 3.8);
    batcher.addBox('ivoryStone', baseX, 3.28, baseZ, 3.1, 1.1, 3.1, { collide: true });

    // Chinese Hero Nameplate on the front of the pedestal
    const [px, pz] = toW(0, 1.62);
    const signMatName = `sign_${hero.id}`;
    if (batcher.materials?.getSignMaterial) {
      batcher.materials[signMatName] = batcher.materials.getSignMaterial(hero.name, 'royal');
    }
    batcher.addBox(signMatName, px, 1.6, pz, 2.4, 0.72, 0.12, { ry: hero.ry });

    // Heroic Bronze/Stone Statue Figure (standing from y = 4.38m up to ~9.8m)
    const sy = 4.38;
    // Armored Greaves / Legs
    const [llx, llz] = toW(-0.42, 0);
    const [rlx, rlz] = toW(0.42, 0);
    batcher.addBox('statueBronze', llx, sy, llz, 0.55, 1.85, 0.6, { ry: hero.ry });
    batcher.addBox('statueBronze', rlx, sy, rlz, 0.55, 1.85, 0.6, { ry: hero.ry });

    // Armored Torso & Waist Tabard
    batcher.addBox('statueBronze', baseX, sy + 1.8, baseZ, 1.55, 1.9, 0.95, { ry: hero.ry });
    batcher.addBox('goldTrim', baseX, sy + 1.5, baseZ, 0.7, 1.4, 1.02, { ry: hero.ry });

    // Oversized WoW-Style Pauldrons (Shoulder Armor)
    const [lpx, lpz] = toW(-1.05, 0);
    const [rpx, rpz] = toW(1.05, 0);
    batcher.addBox('goldTrim', lpx, sy + 3.1, lpz, 0.85, 0.75, 1.05, { ry: hero.ry });
    batcher.addBox('goldTrim', rpx, sy + 3.1, rpz, 0.85, 0.75, 1.05, { ry: hero.ry });

    // Heroic Flowing Cape at the back
    const [cx, cz] = toW(0, -0.58);
    batcher.addBox('statueBronze', cx, sy + 0.4, cz, 1.65, 3.1, 0.22, { ry: hero.ry });

    // Head / Helmet / Hood
    batcher.addCylinder('statueBronze', baseX, sy + 3.7, baseZ, 0.44, 0.48, 0.95, 10);
    batcher.addBox('goldTrim', baseX, sy + 4.45, baseZ, 0.3, 0.45, 0.75, { ry: hero.ry });

    // Iconic Raised Right Arm & Weapon
    const [wax, waz] = toW(1.15, 0.55);
    batcher.addBox('statueBronze', wax, sy + 2.8, waz, 0.45, 1.35, 0.45, { ry: hero.ry });

    if (hero.weapon === 'staff_orb') {
      batcher.addCylinder('goldTrim', wax, sy + 0.5, waz, 0.1, 0.12, 5.2, 8);
      batcher.addCylinder('arcaneCrystal', wax, sy + 5.7, waz, 0.35, 0.35, 0.5, 10);
    } else if (hero.weapon === 'warhammer' || hero.weapon === 'paladin_hammer_tome') {
      batcher.addCylinder('woodBeam', wax, sy + 1.8, waz, 0.1, 0.12, 3.4, 8);
      batcher.addBox('goldTrim', wax, sy + 4.9, waz, 0.7, 0.65, 1.25, { ry: hero.ry });
    } else if (hero.weapon === 'longbow') {
      batcher.addBox('goldTrim', wax, sy + 2.2, waz + 0.2, 0.16, 2.8, 0.45, { ry: hero.ry });
    } else {
      // Greatsword raised skyward
      batcher.addBox('goldTrim', wax, sy + 3.9, waz, 0.95, 0.2, 0.28, { ry: hero.ry });
      batcher.addBox('ivoryStone', wax, sy + 4.1, waz, 0.26, 2.6, 0.12, { ry: hero.ry });
    }

    // Brazier at the foot of each Hero Statue
    const [bx, bz] = toW(0, 2.2);
    batcher.addCylinder('ironDark', bx, HERO_BRIDGE.deckY, bz, 0.48, 0.35, 0.95, 8, { collide: true });
    batcher.addBox('hearthFire', bx, HERO_BRIDGE.deckY + 0.95, bz, 0.5, 0.35, 0.5);
    if (lightRegistry) {
      lightRegistry.push({
        x: bx,
        y: HERO_BRIDGE.deckY + 1.8,
        z: bz,
        color: 0xff9933,
        intensity: 9,
        distance: 20,
        type: 'brazier',
      });
    }
  }
}
