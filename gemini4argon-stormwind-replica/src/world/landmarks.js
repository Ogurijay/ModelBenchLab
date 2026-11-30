import * as THREE from 'three';
import { ELEV, LANDMARKS } from './coords.js';

export function buildLandmarks(batcher, collision, scene, roofGroup, lightRegistry) {
  const animatedObjects = {
    ships: [],
    arcaneRings: [],
    floatingCrystals: [],
    fountainJets: [],
  };

  // ============================================================================
  // 1. CATHEDRAL OF LIGHT (圣光大教堂 — Fully Enterable Grand Nave & Sanctuary)
  // ============================================================================
  const cath = LANDMARKS.cathedral;
  const cx = cath.x; // -24
  const cz = cath.z; // -76
  const ny = cath.naveY; // 2.2m
  const nw = cath.naveWidth; // 26m
  const nd = cath.naveDepth; // 46m (z from -99 to -53)
  const nh = cath.naveHeight; // 17m
  const zFront = cz + nd * 0.5; // -53
  const zBack = cz - nd * 0.5; // -99

  // Entrance steps from Cathedral Plaza (y=1.6, z=-48) up to Nave Floor (y=2.2, z=-53)
  for (let i = 0; i < 4; i++) {
    const t1 = (i + 1) / 4;
    const sz = -48.5 - i * 1.1;
    batcher.addBox('ivoryStone', cx, ELEV.CATHEDRAL_PLAZA, sz, 16, t1 * (ny - ELEV.CATHEDRAL_PLAZA), 1.2, {
      walkable: true,
    });
  }
  collision.addRamp({
    x: cx,
    z: -50.5,
    w: 16,
    d: 5.5,
    yStart: ny,
    yEnd: ELEV.CATHEDRAL_PLAZA,
    ry: 0,
    tag: 'cathedral_entrance_ramp',
  });

  // Nave Marble Floor Slab (y = 2.2m, walkable)
  batcher.addBox('plazaStone', cx, ELEV.CATHEDRAL_PLAZA, cz, nw + 2, ny - ELEV.CATHEDRAL_PLAZA, nd + 2, {
    walkable: true,
    collide: false,
    tag: 'cathedral_nave_floor',
  });

  // South Facade Wall (at z = zFront = -53) with 5.2m x 6.8m Open Portal + Stained Glass Windows
  batcher.addWallWithOpenings(
    'ivoryStone',
    cx,
    ny,
    zFront,
    nw,
    nh,
    1.1,
    0,
    [
      { u: 0, vBottom: 0, w: cath.doorWidth, h: cath.doorHeight, type: 'door' },
      { u: -7.5, vBottom: 3.2, w: 2.2, h: 6.5, type: 'window' },
      { u: 7.5, vBottom: 3.2, w: 2.2, h: 6.5, type: 'window' },
    ],
    { collide: true, tag: 'cathedral_south_wall' }
  );
  // Glowing Golden Rose Window above the South Portal
  batcher.addCylinder('stainedGlass', cx, ny + 11.2, zFront + 0.45, 3.8, 3.8, 0.35, 16, {
    rx: Math.PI * 0.5,
  });
  batcher.addCylinder('goldTrim', cx, ny + 11.2, zFront + 0.52, 4.1, 4.1, 0.22, 16, {
    rx: Math.PI * 0.5,
  });

  // North Apse Back Wall (at z = zBack = -99)
  batcher.addBox('ivoryStone', cx, ny, zBack, nw, nh, 1.1, {
    collide: true,
    tag: 'cathedral_north_wall',
  });
  // Apse Tall Stained Glass Triptych behind the High Altar
  for (const ox of [-5.5, 0, 5.5]) {
    batcher.addBox('stainedGlass', cx + ox, ny + 3.0, zBack + 0.62, 2.4, 10.5, 0.16);
  }

  // West & East Side Nave Walls with Lancet Windows & Exterior Flying Buttresses
  const sideLancets = [
    { u: -15, vBottom: 2.8, w: 2.4, h: 7.5, type: 'window' },
    { u: -7.5, vBottom: 2.8, w: 2.4, h: 7.5, type: 'window' },
    { u: 0, vBottom: 2.8, w: 2.4, h: 7.5, type: 'window' },
    { u: 7.5, vBottom: 2.8, w: 2.4, h: 7.5, type: 'window' },
    { u: 15, vBottom: 2.8, w: 2.4, h: 7.5, type: 'window' },
  ];
  for (const side of [-1, 1]) {
    const wx = cx + side * (nw * 0.5);
    batcher.addWallWithOpenings(
      'ivoryStone',
      wx,
      ny,
      cz,
      nd,
      nh,
      1.0,
      Math.PI * 0.5,
      sideLancets,
      { collide: true, tag: `cathedral_side_wall_${side}` }
    );
    // Translucent stained-glass panes recessed in the lancet windows
    for (const op of sideLancets) {
      batcher.addBox('stainedGlass', wx, ny + op.vBottom, cz + op.u, 0.14, op.h, op.w * 0.92);
    }
    // Exterior Flying Buttresses (6 piers along each side)
    for (let bz = zBack + 4; bz <= zFront - 4; bz += 7.5) {
      const pierX = wx + side * 3.6;
      batcher.addBox('ivoryStone', pierX, ELEV.CATHEDRAL_PLAZA, bz, 1.4, nh - 2.0, 1.4, {
        collide: true,
      });
      batcher.addCone('roof_gold', pierX, ny + nh - 2.6, bz, 0.95, 2.8, 8);
      // Flyer arch bridge connecting pier to nave upper wall
      batcher.addBox('ivoryStone', wx + side * 1.8, ny + nh - 4.2, bz, 3.6, 0.85, 1.1);
    }
  }

  // Twin Front Bell Towers (at x = cx ± 13.5, z = zFront + 1.5, soaring 44m high!)
  for (const side of [-1, 1]) {
    const tx = cx + side * 13.5;
    const tz = zFront + 1.0;
    batcher.addBox('ivoryStone', tx, ELEV.CATHEDRAL_PLAZA, tz, 7.6, 34, 7.6, {
      collide: true,
      tag: `cathedral_bell_tower_${side}`,
    });
    batcher.addBox('goldTrim', tx, ELEV.CATHEDRAL_PLAZA + 34, tz, 8.2, 0.8, 8.2);
    batcher.addCone('roof_gold', tx, ELEV.CATHEDRAL_PLAZA + 34.8, tz, 5.2, 13.5, 8, {
      isRoof: true,
    });
  }

  // Central Crossing Octagonal Lantern & 62m Grand Spire (tagged isRoof: true)
  batcher.addCylinder('ivoryStone', cx, ny + nh, cz - 4, 6.8, 7.4, 16, 8, { isRoof: true });
  batcher.addCone('roof_gold', cx, ny + nh + 16, cz - 4, 7.2, 24, 8, { isRoof: true });
  batcher.addCylinder('goldTrim', cx, ny + nh + 40, cz - 4, 0.2, 0.4, 4.5, 8, { isRoof: true });

  // Cathedral Pitched Roof over Nave (tagged isRoof: true so 'X' cutaway reveals the entire Nave!)
  batcher.addPitchedRoof('roof_cobalt', 'ivoryStone', 'goldTrim', cx, ny + nh, cz, nw + 1.5, 9.5, nd, 0);

  // Cathedral Interior: Royal Carpet Runner, 10 Clustered Marble Columns, Pews, High Altar & God Rays
  batcher.addBox('carpetRed', cx, ny, cz, 4.2, 0.06, nd - 4);
  batcher.addBox('goldTrim', cx - 2.15, ny, cz, 0.18, 0.07, nd - 4);
  batcher.addBox('goldTrim', cx + 2.15, ny, cz, 0.18, 0.07, nd - 4);

  for (let i = 0; i < 5; i++) {
    const colZ = zFront - 7.5 - i * 7.2;
    for (const side of [-1, 1]) {
      const colX = cx + side * 7.2;
      batcher.addCylinder('ivoryStone', colX, ny, colZ, 0.72, 0.85, nh - 0.5, 12, {
        collide: true,
      });
      batcher.addBox('goldTrim', colX, ny + nh - 1.2, colZ, 1.8, 0.6, 1.8);
    }
    // Vaulted transverse ceiling rib
    batcher.addBox('ivoryStone', cx, ny + nh - 0.6, colZ, nw - 1.5, 0.55, 0.65, { isRoof: true });

    // Oak Pews on Left & Right of the center carpet (leaving 4.4m wide center aisle open!)
    if (i < 4) {
      for (const side of [-1, 1]) {
        const pewX = cx + side * 4.4;
        batcher.addBox('woodFurniture', pewX, ny, colZ, 3.6, 0.95, 1.1, { collide: true });
      }
    }
  }

  // Sanctuary Raised Dais & High Altar of the Holy Light (at z = -91)
  batcher.addBox('ivoryStone', cx, ny, -91, 14, 0.55, 10, {
    walkable: true,
    collide: false,
    tag: 'cathedral_sanctuary_dais',
  });
  batcher.addBox('goldTrim', cx, ny + 0.55, -92.5, 4.6, 1.35, 1.8, { collide: true });
  batcher.addBox('holyLight', cx, ny + 2.2, -92.5, 0.9, 0.9, 0.9);
  for (const side of [-1, 1]) {
    batcher.addCylinder('goldTrim', cx + side * 3.6, ny + 0.55, -91.5, 0.25, 0.45, 2.4, 8);
    batcher.addBox('holyLight', cx + side * 3.6, ny + 2.95, -91.5, 0.45, 0.55, 0.45);
  }

  // Volumetric Golden God-Ray Shafts inside the Cathedral Nave
  if (scene && batcher.visual) {
    for (let i = 0; i < 4; i++) {
      const rz = zFront - 9 - i * 8.5;
      const rayGeo = new THREE.CylinderGeometry(0.9, 2.4, 14, 12, 1, true);
      const rayMesh = new THREE.Mesh(rayGeo, batcher.materials.godRay);
      rayMesh.position.set(cx - 3.5, ny + 7.2, rz);
      rayMesh.rotation.z = -0.32;
      scene.add(rayMesh);
    }
  }

  if (lightRegistry) {
    lightRegistry.push(
      { x: cx, y: ny + 5.5, z: cz + 8, color: 0xffe599, intensity: 22, distance: 28, type: 'interior' },
      { x: cx, y: ny + 5.0, z: -91, color: 0xffdd66, intensity: 26, distance: 30, type: 'interior' }
    );
  }

  // ============================================================================
  // 2. STORMWIND KEEP (暴风要塞 — Courtyard & Enterable Royal Throne Room)
  // ============================================================================
  const keep = LANDMARKS.keep;
  const kx = keep.x; // 96
  const kz = keep.z; // -164
  const ty = keep.throneY; // 10.2m
  const hw = keep.hallWidth; // 24m
  const hd = keep.hallDepth; // 34m (z from -181 to -147)
  const hh = keep.hallHeight; // 15m
  const kzFront = kz + hd * 0.5; // -147
  const kzBack = kz - hd * 0.5; // -181

  // Keep Forecourt Twin Lion Fountains at (84, 9.6, -134) & (108, 9.6, -134), leaving center royal axis clear
  for (const fxSide of [-12, 12]) {
    batcher.addCylinder('ivoryStone', kx + fxSide, ELEV.KEEP_TERRACE, -134, 3.6, 3.9, 0.9, 12, { collide: true });
    batcher.addCylinder('goldTrim', kx + fxSide, ELEV.KEEP_TERRACE + 0.9, -134, 0.95, 1.2, 2.6, 10, { collide: true });
  }

  // Keep Entrance Steps from Courtyard (y=9.6, z=-143) to Throne Room Floor (y=10.2, z=-147)
  batcher.addBox('ivoryStone', kx, ELEV.KEEP_TERRACE, -145, 12, 0.35, 4.2, { walkable: true });
  collision.addRamp({
    x: kx,
    z: -145,
    w: 12,
    d: 4.5,
    yStart: ty,
    yEnd: ELEV.KEEP_TERRACE,
    ry: 0,
    tag: 'keep_throne_entrance_ramp',
  });

  // Throne Room Marble Floor Slab (y = 10.2m, walkable)
  batcher.addBox('plazaStone', kx, ELEV.KEEP_TERRACE, kz, hw + 2, ty - ELEV.KEEP_TERRACE, hd + 2, {
    walkable: true,
    collide: false,
    tag: 'keep_throne_floor',
  });

  // Keep South Facade Wall (at z = kzFront = -147) with 4.8m x 6.2m Open Royal Portal
  batcher.addWallWithOpenings(
    'ivoryStone',
    kx,
    ty,
    kzFront,
    hw,
    hh,
    1.2,
    0,
    [
      { u: 0, vBottom: 0, w: keep.doorWidth, h: keep.doorHeight, type: 'door' },
      { u: -7.0, vBottom: 3.0, w: 2.0, h: 5.5, type: 'window' },
      { u: 7.0, vBottom: 3.0, w: 2.0, h: 5.5, type: 'window' },
    ],
    { collide: true, tag: 'keep_south_wall' }
  );
  // Alliance Banners flanking Keep Entrance
  batcher.addBox('bannerAlliance', kx - 4.2, ty + 2.5, kzFront + 0.7, 1.8, 5.2, 0.08);
  batcher.addBox('bannerAlliance', kx + 4.2, ty + 2.5, kzFront + 0.7, 1.8, 5.2, 0.08);

  // Keep North Back Wall & West/East Side Walls
  batcher.addBox('ivoryStone', kx, ty, kzBack, hw, hh, 1.2, {
    collide: true,
    tag: 'keep_north_wall',
  });
  const keepWindows = [
    { u: -10, vBottom: 3.0, w: 2.2, h: 6.0, type: 'window' },
    { u: 0, vBottom: 3.0, w: 2.2, h: 6.0, type: 'window' },
    { u: 10, vBottom: 3.0, w: 2.2, h: 6.0, type: 'window' },
  ];
  for (const side of [-1, 1]) {
    batcher.addWallWithOpenings(
      'ivoryStone',
      kx + side * (hw * 0.5),
      ty,
      kz,
      hd,
      hh,
      1.1,
      Math.PI * 0.5,
      keepWindows,
      { collide: true, tag: `keep_side_wall_${side}` }
    );
  }

  // Four Keep Corner Bastion Towers + Central 52m Royal Donjon Spire
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const tx = kx + sx * (hw * 0.5 + 2.2);
    const tz = kz + sz * (hd * 0.5 - 1.0);
    batcher.addCylinder('ivoryStone', tx, ELEV.KEEP_TERRACE, tz, 4.2, 4.6, 26, 12, {
      collide: true,
    });
    batcher.addCone('roof_royal', tx, ELEV.KEEP_TERRACE + 26, tz, 5.0, 11, 12, {
      isRoof: true,
    });
  }
  // Soaring Central Keep Donjon & Roof (tagged isRoof: true so 'X' cutaway reveals the Throne Room!)
  batcher.addPitchedRoof('roof_royal', 'ivoryStone', 'goldTrim', kx, ty + hh, kz, hw + 1.5, 8.0, hd, 0);
  batcher.addCylinder('ivoryStone', kx, ty + hh + 2, kz - 4, 6.2, 6.8, 16, 12, { isRoof: true });
  batcher.addCone('roof_royal', kx, ty + hh + 18, kz - 4, 7.2, 16, 12, { isRoof: true });

  // Throne Room Interior: Azure Royal Carpet, 8 Lion Pillars, War Table & The Golden Lion Throne!
  batcher.addBox('carpetBlue', kx, ty, kz, 4.4, 0.06, hd - 4);
  batcher.addBox('goldTrim', kx - 2.25, ty, kz, 0.2, 0.07, hd - 4);
  batcher.addBox('goldTrim', kx + 2.25, ty, kz, 0.2, 0.07, hd - 4);

  for (let i = 0; i < 4; i++) {
    const pz = kzFront - 6.5 - i * 6.8;
    for (const side of [-1, 1]) {
      const px = kx + side * 6.8;
      batcher.addCylinder('ivoryStone', px, ty, pz, 0.68, 0.8, hh - 0.5, 12, { collide: true });
      batcher.addBox('goldTrim', px, ty + 3.2, pz, 1.3, 0.4, 1.3);
      batcher.addBox('bannerAlliance', px - side * 0.85, ty + 4.5, pz, 0.08, 4.2, 1.4);
    }
  }

  // Strategic War Map Table in the East wing of the Throne Room
  batcher.addBox('woodFurniture', kx + 4.2, ty, kz + 3, 2.6, 0.95, 4.2, { collide: true });
  batcher.addBox('goldTrim', kx + 4.2, ty + 0.95, kz + 3, 2.3, 0.12, 3.9);

  // Raised Royal Throne Dais & The Lion Throne of Stormwind at (96, 10.2, -176)
  batcher.addBox('ivoryStone', kx, ty, -175.5, 10, 0.65, 6.5, {
    walkable: true,
    collide: false,
    tag: 'keep_throne_dais',
  });
  // Lion Throne Seat, Armrests & Tall Golden Crest Backrest
  batcher.addBox('goldTrim', kx, ty + 0.65, -176.8, 2.4, 1.1, 1.8, { collide: true });
  batcher.addBox('carpetBlue', kx, ty + 1.2, -176.7, 1.8, 0.25, 1.5);
  batcher.addBox('goldTrim', kx, ty + 1.75, -177.5, 2.6, 3.6, 0.45, { collide: true });
  batcher.addCylinder('goldTrim', kx, ty + 5.1, -177.5, 1.1, 1.1, 0.4, 12, { rx: Math.PI * 0.5 });

  if (lightRegistry) {
    lightRegistry.push(
      { x: kx, y: ty + 5.0, z: kz + 5, color: 0xffd27d, intensity: 22, distance: 28, type: 'interior' },
      { x: kx, y: ty + 5.0, z: -175, color: 0xffcc55, intensity: 25, distance: 28, type: 'interior' }
    );
  }

  // ============================================================================
  // 3. WIZARD'S SANCTUM (巫师圣所 — Enterable Arcane Rotunda & Floating Rings)
  // ============================================================================
  const sanc = LANDMARKS.sanctum;
  const sx = sanc.x; // -94
  const sz = sanc.z; // 65
  const sr = sanc.radius; // 10.5m
  const sh = sanc.hallHeight; // 11m

  // Octagonal Floor Slab (y = 0.22m, walkable)
  batcher.addCylinder('plazaStone', sx, 0, sz, sr + 1.2, sr + 1.6, 0.22, 8, {
    walkable: true,
    tag: 'sanctum_floor',
  });

  // 8 Perimeter Wall Panels around the Rotunda — Panel 0 (East, facing +X toward Mage Quarter Bridge) is OPEN!
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    // i === 0 is East (+X): leave open portal below y = 4.5m!
    const px = sx + Math.cos(angle) * (sr - 0.5);
    const pz = sz - Math.sin(angle) * (sr - 0.5);
    const panelW = sr * 0.82;
    const panelRy = angle + Math.PI * 0.5;

    if (i === 0) {
      // Open portal entrance on East side (top lintel from y = 4.6m to 11m)
      batcher.addBox('ivoryStone', px, 4.6, pz, panelW, sh - 4.6, 0.75, {
        ry: panelRy,
        collide: true,
      });
      // Portal pillars
      batcher.addBox('goldTrim', px, 0.22, pz - 2.1, 0.65, 4.6, 0.9);
      batcher.addBox('goldTrim', px, 0.22, pz + 2.1, 0.65, 4.6, 0.9);
    } else {
      batcher.addWallWithOpenings(
        'ivoryStone',
        px,
        0.22,
        pz,
        panelW,
        sh,
        0.75,
        panelRy,
        [{ u: 0, vBottom: 2.2, w: 1.8, h: 4.2, type: 'window' }],
        { collide: true, tag: `sanctum_wall_${i}` }
      );
    }
  }

  // Upper Canted Violet Spire (tagged isRoof: true so 'X' cutaway opens the Rotunda top)
  batcher.addCone('roof_amethyst', sx, sh, sz, sr + 1.8, 14, 8, { isRoof: true });
  batcher.addCylinder('ivoryStone', sx, sh + 11, sz, 4.5, 5.2, 12, 8, { isRoof: true });
  batcher.addCone('roof_amethyst', sx, sh + 23, sz, 6.2, 16, 8, { isRoof: true });

  // Sanctum Interior: Glowing Arcane Rune Circle, Spellbook Cases & Levitating Crystal
  batcher.addCylinder('carpetBlue', sx, 0.22, sz, 5.2, 5.2, 0.06, 16);
  batcher.addCylinder('arcaneCrystal', sx, 0.28, sz, 2.2, 2.4, 0.12, 12);

  if (scene && batcher.visual) {
    const crysGeo = new THREE.OctahedronGeometry(1.15, 0);
    const crysMesh = new THREE.Mesh(crysGeo, batcher.materials.arcaneCrystal);
    crysMesh.position.set(sx, 3.2, sz);
    scene.add(crysMesh);
    animatedObjects.floatingCrystals.push(crysMesh);

    // Two Giant Rotating Golden Arcane Rings orbiting the Sanctum Spire
    for (let r = 0; r < 2; r++) {
      const ringGeo = new THREE.TorusGeometry(sr + 2.5 + r * 1.8, 0.22, 8, 32);
      const ringMesh = new THREE.Mesh(ringGeo, batcher.materials.goldTrim);
      ringMesh.position.set(sx, 16 + r * 7, sz);
      ringMesh.rotation.x = Math.PI * 0.5 + (r === 0 ? 0.28 : -0.32);
      scene.add(ringMesh);
      animatedObjects.arcaneRings.push(ringMesh);
    }
  }

  if (lightRegistry) {
    lightRegistry.push({
      x: sx,
      y: 4.5,
      z: sz,
      color: 0xc084fc,
      intensity: 22,
      distance: 26,
      type: 'interior',
    });
  }

  // ============================================================================
  // 4. THE GREAT FORGE & DEEPRUN TRAM (矮人大熔炉与矿道地铁入口)
  // ============================================================================
  const fg = LANDMARKS.forge;
  const fx = fg.x; // 102
  const fz = fg.z; // -45
  const fr = fg.radius; // 12.5m

  // Walkable Stone & Iron Rotunda Platform
  batcher.addCylinder('dwarfStone', fx, 0, fz, fr, fr + 0.8, 0.35, 12, {
    walkable: true,
    tag: 'great_forge_platform',
  });
  // Central Molten Lava Crucible (collide: true around the rim so player doesn't step into lava!)
  batcher.addCylinder('ironDark', fx, 0.35, fz, 4.4, 4.8, 1.25, 12, { collide: true });
  batcher.addCylinder('hearthFire', fx, 1.62, fz, 3.8, 3.8, 0.15, 12);

  // 6 Massive Dwarven Iron Pillars supporting the Great Forge Chimney Dome
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const px = fx + Math.cos(a) * (fr - 1.6);
    const pz = fz + Math.sin(a) * (fr - 1.6);
    batcher.addBox('dwarfStone', px, 0.35, pz, 1.8, 9.5, 1.8, { collide: true });
    // Giant Anvils between pillars
    if (i % 2 === 0) {
      const ax = fx + Math.cos(a + 0.5) * 7.2;
      const az = fz + Math.sin(a + 0.5) * 7.2;
      batcher.addBox('ironDark', ax, 0.35, az, 1.5, 1.05, 0.85, { collide: true });
    }
  }
  // Great Forge Conical Copper Hood & Smokestack (isRoof: true)
  batcher.addCone('roof_copper', fx, 9.8, fz, fr + 1.0, 9.5, 12, { isRoof: true });
  batcher.addCylinder('ironDark', fx, 18.5, fz, 2.8, 3.4, 7.5, 12, { isRoof: true });

  // Deeprun Tram Entrance Portal at (x = 132, z = -45)
  batcher.addBox('dwarfStone', 133, 0, -45, 7.5, 9.5, 12, { collide: true });
  batcher.addCylinder('goldTrim', 129.1, 4.2, -45, 3.8, 3.8, 0.5, 16, { rz: Math.PI * 0.5 });
  batcher.addCylinder('arcaneCrystal', 129.3, 4.2, -45, 3.1, 3.1, 0.35, 16, { rz: Math.PI * 0.5 });

  if (lightRegistry) {
    lightRegistry.push(
      { x: fx, y: 3.8, z: fz, color: 0xff6611, intensity: 28, distance: 32, type: 'forge' },
      { x: 128, y: 3.5, z: -45, color: 0x38bdf8, intensity: 16, distance: 20, type: 'street' }
    );
  }

  // ============================================================================
  // 5. TRADE PLAZA FOUNTAIN, LION'S REST CENOTAPH, OLD TOWN YARD & HARBOR SHIPS
  // ============================================================================
  // Trade District Central Three-Tier Lion Fountain at (0, 0, 65)
  batcher.addCylinder('ivoryStone', 0, 0, 65, 5.6, 6.0, 0.95, 16, { collide: true });
  batcher.addCylinder('goldTrim', 0, 0.95, 65, 3.2, 3.5, 0.35, 12, { collide: true });
  batcher.addCylinder('ivoryStone', 0, 1.3, 65, 1.2, 1.5, 2.4, 12, { collide: true });
  batcher.addCylinder('ivoryStone', 0, 3.7, 65, 2.6, 1.2, 0.55, 12);
  batcher.addCylinder('statueBronze', 0, 4.25, 65, 0.65, 0.8, 2.2, 10);
  batcher.addBox('goldTrim', 0, 6.45, 65, 0.95, 1.1, 1.45);

  // Market Stalls around Trade District Plaza
  const stalls = [
    { x: -13, z: 56, ry: 0.4, roof: 'roof_cobalt' },
    { x: 13, z: 56, ry: -0.4, roof: 'roof_gold' },
    { x: -13, z: 74, ry: 2.7, roof: 'roof_ochre' },
    { x: 13, z: 74, ry: -2.7, roof: 'roof_copper' },
  ];
  for (const st of stalls) {
    batcher.addBox('woodFurniture', st.x, 0, st.z, 3.4, 0.9, 1.6, { ry: st.ry, collide: true });
    batcher.addBox(st.roof, st.x, 2.5, st.z, 3.8, 0.35, 2.2, { ry: st.ry });
    for (const sx of [-1.5, 1.5]) {
      batcher.addBox('woodBeam', st.x + sx * Math.cos(st.ry), 0, st.z - sx * Math.sin(st.ry), 0.16, 2.5, 0.16);
    }
  }

  // Lion's Rest Cenotaph Monument at (-110, 2.4, -53)
  batcher.addBox('ivoryStone', -110, ELEV.LIONS_REST, -53, 8.5, 0.8, 5.5, { walkable: true });
  batcher.addBox('ivoryStone', -110, ELEV.LIONS_REST + 0.8, -53, 4.8, 1.6, 2.6, { collide: true });
  batcher.addBox('goldTrim', -110, ELEV.LIONS_REST + 2.4, -53, 4.2, 0.35, 2.1, { collide: true });
  // Twin Obelisks flanking the Cenotaph
  for (const oz of [-64, -42]) {
    batcher.addBox('ivoryStone', -110, ELEV.LIONS_REST, oz, 2.2, 6.5, 2.2, { collide: true });
    batcher.addCone('goldTrim', -110, ELEV.LIONS_REST + 6.5, oz, 1.5, 2.4, 4);
  }

  // Old Town Training Courtyard at (98, 0, 65)
  batcher.addCylinder('plazaStone', 98, 0, 65, 8.5, 8.5, 0.12, 12, { walkable: true });
  for (const dx of [-4, 0, 4]) {
    batcher.addCylinder('woodBeam', 98 + dx, 0.12, 62, 0.18, 0.18, 1.9, 8, { collide: true });
    batcher.addCylinder('woodFurniture', 98 + dx, 0.85, 62, 0.48, 0.48, 0.95, 8);
    batcher.addBox('woodBeam', 98 + dx, 1.35, 62, 1.4, 0.18, 0.18);
  }

  // Stormwind Harbor Lighthouse (at x = -222, z = -12) & Two Alliance Three-Masted Galleons
  batcher.addCylinder('ivoryStone', -220, ELEV.WATER, -14, 4.5, 5.5, 6.0, 12, { collide: true });
  batcher.addCylinder('ivoryStone', -220, 4.6, -14, 3.2, 4.2, 18.0, 12, { collide: true });
  batcher.addCylinder('lanternGlow', -220, 22.6, -14, 2.6, 2.6, 3.2, 12);
  batcher.addCone('roof_royal', -220, 25.8, -14, 3.6, 5.5, 12);

  if (scene && batcher.visual) {
    for (const [idx, shipZ] of [-96, -34].entries()) {
      const ship = buildAllianceGalleon(batcher.materials);
      ship.position.set(-206, ELEV.WATER + 0.4, shipZ + 11.5);
      ship.userData.phase = idx * 1.7;
      scene.add(ship);
      animatedObjects.ships.push(ship);
    }
  }

  return animatedObjects;
}

function buildAllianceGalleon(mats) {
  const ship = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);

  const addPart = (geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    ship.add(m);
  };

  // Hull, Forecastle & Stern Castle (32m long along X, 8.5m wide along Z)
  addPart(box, mats.woodBeam, 0, 1.2, 0, 28, 3.6, 8.2);
  addPart(box, mats.woodFloor, 0, 3.1, 0, 26, 0.3, 7.8);
  addPart(box, mats.woodBeam, -11, 4.2, 0, 7.5, 2.6, 7.6);
  addPart(box, mats.roof_royal, -11, 5.6, 0, 8.0, 0.4, 8.0);
  addPart(box, mats.woodBeam, 11.5, 3.8, 0, 6.0, 1.8, 6.8);
  addPart(box, mats.goldTrim, 15.5, 3.8, 0, 3.2, 0.9, 0.9);
  // Bowsprit
  addPart(cyl, mats.woodBeam, 18.5, 4.8, 0, 0.45, 8.5, 0.45, 0, 0, -1.15);

  // Three Tall Masts & Billowing Alliance Sails
  const mastXs = [-7, 1, 9];
  const mastHs = [18, 22, 17];
  for (let i = 0; i < 3; i++) {
    const mx = mastXs[i];
    const mh = mastHs[i];
    addPart(cyl, mats.woodBeam, mx, mh * 0.5 + 3.0, 0, 0.55, mh, 0.55);
    // Lower & Upper Yardarms + Sails
    addPart(cyl, mats.woodBeam, mx, 9.5, 0, 0.3, 11.0, 0.3, Math.PI * 0.5, 0, 0);
    addPart(box, mats.sailCloth, mx + 0.35, 9.2, 0, 0.35, 6.5, 10.2);
    addPart(cyl, mats.woodBeam, mx, 16.0, 0, 0.25, 8.5, 0.25, Math.PI * 0.5, 0, 0);
    addPart(box, mats.sailCloth, mx + 0.3, 15.6, 0, 0.3, 4.8, 7.8);
    // Masthead pennant
    addPart(box, mats.bannerAlliance, mx - 1.2, mh + 2.5, 0, 2.4, 0.8, 0.08);
  }

  return ship;
}
