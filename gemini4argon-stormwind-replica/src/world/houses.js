import * as THREE from 'three';
import { BUILDING_LOTS } from './coords.js';

export function buildHouses(batcher, collision, scene, roofGroup, lightRegistry) {
  const interiorGroups = [];

  for (const lot of BUILDING_LOTS) {
    const {
      x,
      y,
      z,
      w,
      d,
      h1,
      h2,
      totalWallH,
      roofH,
      stories,
      ry,
      doorWidth,
      doorHeight,
      roof,
      type,
      name,
    } = lot;

    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    const toWorld = (lx, lz) => [
      x + lx * cos + lz * sin,
      z - lx * sin + lz * cos,
    ];

    const wt = 0.34; // Wall thickness
    const wallMat = lot.district === 'dwarven' ? 'dwarfStone' : 'plasterWall';
    const roofMat = `roof_${roof}`;

    // 1. Ground Floor Slab (walkable) & Front Stone Threshold Step
    batcher.addBox('woodFloor', x, y, z, w - 0.1, 0.16, d - 0.1, {
      ry,
      walkable: true,
      collide: false,
      tag: `${lot.id}_floor1`,
    });
    const [stepX, stepZ] = toWorld(0, d * 0.5 + 0.32);
    batcher.addBox('ivoryStone', stepX, y, stepZ, doorWidth + 0.6, 0.14, 0.68, {
      ry,
      walkable: true,
      collide: false,
    });

    // Stone Plinth Foundation trim along exterior walls
    const [pLeftX, pLeftZ] = toWorld(-w * 0.5 + 0.18, 0);
    const [pRightX, pRightZ] = toWorld(w * 0.5 - 0.18, 0);
    const [pBackX, pBackZ] = toWorld(0, -d * 0.5 + 0.18);
    batcher.addBox('stoneWall', pLeftX, y, pLeftZ, 0.42, 0.95, d + 0.08, { ry });
    batcher.addBox('stoneWall', pRightX, y, pRightZ, 0.42, 0.95, d + 0.08, { ry });
    batcher.addBox('stoneWall', pBackX, y, pBackZ, w + 0.08, 0.95, 0.42, { ry });

    // 2. Front Wall (at lz = +d/2 - wt/2) with Real Geometric Door & Window Cutouts
    const winX = w * 0.31;
    const frontOpenings = [
      { u: 0, vBottom: 0, w: doorWidth, h: doorHeight, type: 'door' },
      { u: -winX, vBottom: 1.15, w: 1.45, h: 1.45, type: 'window' },
      { u: winX, vBottom: 1.15, w: 1.45, h: 1.45, type: 'window' },
    ];
    if (stories === 2) {
      frontOpenings.push(
        { u: -winX, vBottom: h1 + 1.0, w: 1.45, h: 1.45, type: 'window' },
        { u: 0, vBottom: h1 + 1.0, w: 1.45, h: 1.45, type: 'window' },
        { u: winX, vBottom: h1 + 1.0, w: 1.45, h: 1.45, type: 'window' }
      );
    }
    const [fwX, fwZ] = toWorld(0, d * 0.5 - wt * 0.5);
    batcher.addWallWithOpenings(
      wallMat,
      fwX,
      y,
      fwZ,
      w + 0.04,
      totalWallH,
      wt,
      ry,
      frontOpenings,
      { collide: true, tag: `${lot.id}_front_wall` }
    );

    // 3. Back Wall (at lz = -d/2 + wt/2) with Window Cutouts
    const backOpenings = [
      { u: -w * 0.27, vBottom: 1.2, w: 1.4, h: 1.4, type: 'window' },
      { u: w * 0.27, vBottom: 1.2, w: 1.4, h: 1.4, type: 'window' },
    ];
    if (stories === 2) {
      backOpenings.push(
        { u: -w * 0.27, vBottom: h1 + 1.05, w: 1.4, h: 1.4, type: 'window' },
        { u: w * 0.27, vBottom: h1 + 1.05, w: 1.4, h: 1.4, type: 'window' }
      );
    }
    const [bwX, bwZ] = toWorld(0, -d * 0.5 + wt * 0.5);
    batcher.addWallWithOpenings(
      wallMat,
      bwX,
      y,
      bwZ,
      w + 0.04,
      totalWallH,
      wt,
      ry,
      backOpenings,
      { collide: true, tag: `${lot.id}_back_wall` }
    );

    // 4. Left & Right Side Walls (at lx = ∓(w/2 - wt/2)) with Window Cutouts
    const sideOpenings = [
      { u: 0, vBottom: 1.2, w: 1.45, h: 1.45, type: 'window' },
    ];
    if (stories === 2) {
      sideOpenings.push({ u: 0, vBottom: h1 + 1.05, w: 1.45, h: 1.45, type: 'window' });
    }
    for (const side of [-1, 1]) {
      const [swX, swZ] = toWorld(side * (w * 0.5 - wt * 0.5), 0);
      batcher.addWallWithOpenings(
        wallMat,
        swX,
        y,
        swZ,
        d - wt * 1.5,
        totalWallH,
        wt,
        ry + Math.PI * 0.5,
        sideOpenings,
        { collide: true, tag: `${lot.id}_side_wall_${side}` }
      );
    }

    // 5. Exterior Half-Timbered Oak Beams, Window Sills, Mullions & Swung-Open Door
    // Horizontal timber belt beams
    for (const beamY of stories === 2 ? [h1, totalWallH - 0.18] : [totalWallH - 0.18]) {
      batcher.addBox('woodBeam', fwX, y + beamY - 0.12, fwZ, w + 0.24, 0.24, wt + 0.12, { ry });
      batcher.addBox('woodBeam', bwX, y + beamY - 0.12, bwZ, w + 0.24, 0.24, wt + 0.12, { ry });
    }
    // Corner vertical timber posts
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [cx, cz] = toWorld(sx * (w * 0.5 - 0.14), sz * (d * 0.5 - 0.14));
        batcher.addBox('woodBeam', cx, y, cz, 0.36, totalWallH + 0.1, 0.36, { ry });
      }
    }
    // Door frame jambs & lintel + Swung-Open Wooden Door Leaf (collide: false so doorway is 100% clear)
    for (const dSide of [-1, 1]) {
      const [djx, djz] = toWorld(dSide * (doorWidth * 0.5 + 0.08), d * 0.5 - 0.16);
      batcher.addBox('woodBeam', djx, y, djz, 0.18, doorHeight + 0.15, 0.42, { ry });
    }
    const [dlx, dlz] = toWorld(0, d * 0.5 - 0.16);
    batcher.addBox('woodBeam', dlx, y + doorHeight, dlz, doorWidth + 0.45, 0.22, 0.44, { ry });
    // Open door leaf swung inward on left jamb
    const [openDoorX, openDoorZ] = toWorld(-doorWidth * 0.5 + 0.15, d * 0.5 - 0.95);
    batcher.addBox('woodFurniture', openDoorX, y + 0.16, openDoorZ, 0.12, doorHeight - 0.18, 1.45, {
      ry: ry - 0.18,
      collide: false,
    });

    // Window sills & thin center mullions on front windows (leaving window cutout transparent!)
    for (const op of frontOpenings) {
      if (op.type !== 'window') continue;
      const [wx, wz] = toWorld(op.u, d * 0.5 - 0.16);
      // Sill & Lintel
      batcher.addBox('woodBeam', wx, y + op.vBottom - 0.1, wz, op.w + 0.26, 0.12, 0.44, { ry });
      batcher.addBox('woodBeam', wx, y + op.vBottom + op.h, wz, op.w + 0.26, 0.12, 0.44, { ry });
      // Thin crossbars so you can look right through into the house
      batcher.addBox('woodBeam', wx, y + op.vBottom, wz, 0.07, op.h, 0.1, { ry });
      batcher.addBox('woodBeam', wx, y + op.vBottom + op.h * 0.5, wz, op.w, 0.07, 0.1, { ry });
    }

    // 6. Chinese Signboard plaque hanging above / beside the Front Door
    if (name) {
      const signKey = `sign_${lot.id}`;
      if (batcher.materials?.getSignMaterial) {
        batcher.materials[signKey] = batcher.materials.getSignMaterial(name, roof);
      }
      const [sx, sz] = toWorld(0, d * 0.5 + 0.12);
      batcher.addBox(signKey, sx, y + doorHeight + 0.26, sz, 2.5, 0.72, 0.1, { ry });
    }

    // 7. Second Floor Slab (with Stairwell Opening) & Walkable Staircase (when stories === 2)
    if (stories === 2) {
      const stairW = 1.85;
      const innerW = w - wt * 2;
      const innerD = d - wt * 2;
      const mainSlabW = innerW - stairW;
      // Main 2nd floor deck covering Left & Center of the building (lx from -innerW/2 to +innerW/2 - stairW)
      const mainSlabLocalX = -stairW * 0.5;
      const [f2x, f2z] = toWorld(mainSlabLocalX, 0);
      batcher.addBox('woodFloor', f2x, y + h1 - 0.22, f2z, mainSlabW, 0.22, innerD, {
        ry,
        walkable: true,
        collide: true,
        tag: `${lot.id}_floor2_main`,
      });

      // Top Stair Landing at Back-Right (lx in [innerW/2 - stairW, innerW/2], lz in [-innerD/2, -2.2])
      const stairLocalX = innerW * 0.5 - stairW * 0.5;
      const landingD = Math.max(1.4, innerD * 0.5 - 2.2);
      const landingLocalZ = -innerD * 0.5 + landingD * 0.5;
      const [ldx, ldz] = toWorld(stairLocalX, landingLocalZ);
      batcher.addBox('woodFloor', ldx, y + h1 - 0.22, ldz, stairW + 0.1, 0.22, landingD, {
        ry,
        walkable: true,
        collide: true,
        tag: `${lot.id}_floor2_landing`,
      });

      // Straight Walkable Wooden Staircase rising from lz = +1.8 (y + 0.16) to lz = -2.2 (y + h1 = 4.2)
      const stairZBottom = 1.8;
      const stairZTop = -2.2;
      const stairSpan = stairZBottom - stairZTop; // 4.0m
      const stairCenterZ = (stairZBottom + stairZTop) * 0.5; // -0.2m
      const numSteps = 11;
      for (let s = 0; s < numSteps; s++) {
        const t0 = s / numSteps;
        const t1 = (s + 1) / numSteps;
        const stepLz = stairZBottom - (t0 + t1) * 0.5 * stairSpan;
        const stepY = y + 0.16 + t1 * (h1 - 0.16) - 0.25;
        const [stx, stz] = toWorld(stairLocalX, stepLz);
        batcher.addBox(
          'woodFurniture',
          stx,
          Math.max(y + 0.16, stepY),
          stz,
          stairW - 0.08,
          0.25,
          stairSpan / numSteps + 0.06,
          { ry, walkable: true, collide: false }
        );
      }

      // Smooth Walkable Ramp in CollisionWorld for effortless stair climbing
      const [rampWx, rampWz] = toWorld(stairLocalX, stairCenterZ);
      collision.addRamp({
        x: rampWx,
        z: rampWz,
        w: stairW,
        d: stairSpan + 0.5,
        yStart: y + h1,
        yEnd: y + 0.16,
        ry,
        tag: `${lot.id}_stairs`,
      });
    }

    // 8. Pitched Gable Roof + Chimney (tagged isRoof: true so Roof Cutaway 'X' lifts/hides it cleanly!)
    batcher.addPitchedRoof(
      roofMat,
      wallMat,
      'woodBeam',
      x,
      y + totalWallH,
      z,
      w,
      roofH,
      d,
      ry
    );
    const [chimX, chimZ] = toWorld(-w * 0.34, -d * 0.25);
    batcher.addBox('stoneWall', chimX, y + totalWallH + roofH * 0.25, chimZ, 1.1, roofH * 0.85, 1.1, {
      ry,
      isRoof: true,
    });

    // 9. Register Warm Interior Light in the Dynamic Light Pool (active day & night!)
    if (lightRegistry) {
      const [lx, lz] = toWorld(-0.8, -0.5);
      lightRegistry.push({
        x: lx,
        y: y + 3.2,
        z: lz,
        color: type === 'magic' ? 0xc084fc : 0xffaa44,
        intensity: 14,
        distance: 15,
        type: 'interior',
        lotId: lot.id,
      });
    }

    // 10. Interior Furniture Group (Distance-LOD managed)
    if (scene && batcher.visual) {
      const fg = buildHouseInteriorGroup(lot, batcher.materials);
      scene.add(fg);
      interiorGroups.push({ group: fg, x, y, z, lotId: lot.id });
    }
  }

  return interiorGroups;
}

function addLocalMesh(group, geo, mat, lx, lyBottom, lz, w, h, d, ry = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(w, h, d);
  m.position.set(lx, lyBottom + h * 0.5, lz);
  m.rotation.y = ry;
  m.castShadow = false;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

const _unitBox = new THREE.BoxGeometry(1, 1, 1);
const _unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);

function buildHouseInteriorGroup(lot, mats) {
  const group = new THREE.Group();
  group.position.set(lot.x, lot.y + 0.16, lot.z);
  group.rotation.y = lot.ry;

  const { w, d, h1, stories, type } = lot;
  const leftWallX = -w * 0.5 + 0.75;
  const backWallZ = -d * 0.5 + 0.85;

  // Center Woven Carpet on 1st Floor
  const carpetMat = type === 'magic' || type === 'bank' ? mats.carpetBlue : mats.carpetRed;
  addLocalMesh(group, _unitBox, carpetMat, -0.6, 0.0, 0.2, w * 0.42, 0.04, d * 0.46);

  // Stone Hearth Fireplace against Left Wall (lx = leftWallX, lz = -0.8)
  addLocalMesh(group, _unitBox, mats.stoneWall, leftWallX, 0, -0.8, 1.1, 2.4, 1.8);
  addLocalMesh(group, _unitBox, mats.hearthFire, leftWallX + 0.28, 0.15, -0.8, 0.55, 0.65, 1.0);

  // Ceiling Chandelier / Lantern on 1st Floor
  addLocalMesh(group, _unitCyl, mats.ironDark, -0.6, h1 - 1.1, -0.2, 0.08, 0.9, 0.08);
  addLocalMesh(group, _unitCyl, mats.lanternGlow, -0.6, h1 - 1.25, -0.2, 0.65, 0.25, 0.65);

  // Business-specific 1st-floor furnishings (keeping doorway lx in [-1.2, 1.2], lz > 0 and right-side stairs clear!)
  if (type === 'tavern' || type === 'inn') {
    // Bar counter & Ale Kegs at Back-Left
    addLocalMesh(group, _unitBox, mats.woodFurniture, -w * 0.22, 0, backWallZ + 0.9, 3.2, 1.05, 0.75);
    addLocalMesh(group, _unitCyl, mats.woodBeam, -w * 0.34, 0, backWallZ + 0.1, 0.7, 0.95, 0.7);
    addLocalMesh(group, _unitCyl, mats.woodBeam, -w * 0.18, 0, backWallZ + 0.1, 0.7, 0.95, 0.7);
    // Dining table & benches
    addLocalMesh(group, _unitBox, mats.woodFurniture, -w * 0.22, 0, 1.3, 2.2, 0.78, 1.1);
    addLocalMesh(group, _unitBox, mats.woodBeam, -w * 0.22, 0, 2.1, 2.0, 0.46, 0.4);
  } else if (type === 'blacksmith') {
    // Iron Anvil, Weapon Rack & Workbench
    addLocalMesh(group, _unitBox, mats.ironDark, -w * 0.2, 0, -0.8, 0.9, 0.78, 0.55);
    addLocalMesh(group, _unitBox, mats.woodFurniture, -w * 0.22, 0, backWallZ + 0.4, 3.0, 0.9, 0.8);
    addLocalMesh(group, _unitBox, mats.goldTrim, -w * 0.22, 0.9, backWallZ + 0.3, 2.2, 0.8, 0.2);
  } else if (type === 'magic') {
    // Tall Bookshelves & Glowing Arcane Pedestal
    addLocalMesh(group, _unitBox, mats.woodBeam, -w * 0.24, 0, backWallZ + 0.15, 3.2, 2.9, 0.55);
    addLocalMesh(group, _unitBox, mats.carpetBlue, -w * 0.24, 1.1, backWallZ + 0.2, 2.8, 1.5, 0.58);
    addLocalMesh(group, _unitCyl, mats.ivoryStone, -w * 0.2, 0, 1.1, 0.7, 0.95, 0.7);
    addLocalMesh(group, _unitCyl, mats.arcaneCrystal, -w * 0.2, 1.05, 1.1, 0.45, 0.65, 0.45);
  } else if (type === 'bank' || type === 'auction') {
    // Teller Counter with Gold Bars / Coins
    addLocalMesh(group, _unitBox, mats.woodFurniture, -w * 0.2, 0, backWallZ + 1.1, 3.4, 1.1, 0.8);
    addLocalMesh(group, _unitBox, mats.goldTrim, -w * 0.2, 1.1, backWallZ + 1.1, 1.6, 0.22, 0.45);
    addLocalMesh(group, _unitBox, mats.ironDark, -w * 0.2, 1.1, backWallZ + 1.4, 3.2, 1.2, 0.08);
  } else {
    // Residence / General Shop: Bookshelf, Dining Table & Storage Chest
    addLocalMesh(group, _unitBox, mats.woodBeam, -w * 0.24, 0, backWallZ + 0.15, 2.8, 2.6, 0.55);
    addLocalMesh(group, _unitBox, mats.woodFurniture, -w * 0.22, 0, 1.2, 1.9, 0.78, 1.1);
    addLocalMesh(group, _unitBox, mats.goldTrim, leftWallX + 0.2, 0, 2.2, 0.75, 0.6, 1.1);
  }

  // Second-Floor Bedroom & Study Furniture (when stories === 2)
  if (stories === 2) {
    const y2 = h1 - 0.16;
    // Bed at 2nd-floor Back-Left
    addLocalMesh(group, _unitBox, mats.woodFurniture, -w * 0.26, y2, backWallZ + 0.9, 2.1, 0.55, 1.5);
    addLocalMesh(group, _unitBox, mats.carpetRed, -w * 0.26, y2 + 0.55, backWallZ + 0.9, 1.95, 0.14, 1.38);
    addLocalMesh(group, _unitBox, mats.ivoryStone, -w * 0.34, y2 + 0.68, backWallZ + 0.9, 0.45, 0.16, 1.1);
    // Upstairs Writing Desk & Lantern near Front-Left Window
    addLocalMesh(group, _unitBox, mats.woodFurniture, -w * 0.26, y2, d * 0.5 - 1.2, 1.6, 0.78, 0.85);
    addLocalMesh(group, _unitCyl, mats.lanternGlow, -w * 0.26, y2 + 0.78, d * 0.5 - 1.2, 0.24, 0.38, 0.24);
    // Upstairs Carpet
    addLocalMesh(group, _unitBox, carpetMat, -w * 0.18, y2, 0, 2.6, 0.04, 3.2);
  }

  return group;
}
