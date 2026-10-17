// 比赛主控:渲染器、固定步物理循环、回合与比分规则、镜头、事件回调(特效 / 音效 / 信息流)、菜单舞台。
import * as THREE from 'three';
import { Physics, initPhysics, DT, GROUPS, RAPIER } from './physics.js';
import { Animal } from './animal.js';
import { Brain } from './ai.js';
import { ItemManager, WEAPON_TYPES } from './items.js';
import { FX } from './fx.js';
import { Input } from './input.js';
import { audio } from './audio.js';
import { furShared } from './fur.js';
import { SPECIES, buildAnimalMeshes, DIM } from './species.js';
import { MAPS, mapById, randomMap } from './maps/index.js';
import { MapBase } from './maps/mapkit.js';
import * as R from './rules.js';

const TEAM_COLORS = ['#ff5a5f', '#4d9bff'];
const TEAM_NAMES = ['红队', '蓝队'];
const BOT_NAMES = ['团子', '麻薯', '布丁', '泡芙', '汤圆', '奶盖', '芋泥', '椰果', '果冻', '年糕', '雪球', '糯米'];
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export class Game {
  constructor(container, ui) {
    this.container = container; this.ui = ui; this.audio = audio;
    this.state = 'boot';
    this.time = 0; this.roundT = 0; this.acc = 0;
    this.animals = []; this.player = null;
    this.map = null; this.mapDef = null;
    this.cfg = null; this.scores = {}; this.round = 0;
    this.sudden = false; this.teamMode = false;
    this.hitStop = 0; this.shakeT = 0; this.shakeAmp = 0; this.fovKick = 0;
    this.cam = { yaw: Math.PI, pitch: 0.32, dist: 5.2, target: new THREE.Vector3(), pos: new THREE.Vector3() };
    this.spectate = null;
    this.quality = { shells: 8, shadow: 2048, dpr: Math.min(devicePixelRatio || 1, 1.5) };
    this.stateT = 0;
    this.dropT = 6;
    this.labels = new Map();
    this.perf = { phys: 0, render: 0, fps: 0, frames: 0, fpsT: 0 };
    this.benchDrive = false;
    this.lastResults = null;
  }

  async init() {
    await initPhysics();
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(this.quality.dpr);
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    this.container.appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 600);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(this.quality.shadow, this.quality.shadow);
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 80;
    this.sun.shadow.camera.left = -14; this.sun.shadow.camera.right = 14; this.sun.shadow.camera.top = 14; this.sun.shadow.camera.bottom = -14;
    this.sun.shadow.bias = -0.0008; this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd9ff, 0x6b5a4a, 0.9);
    this.scene.add(this.hemi);
    this.fx = new FX(this.scene);
    this.input = new Input(r.domElement);
    this.items = new ItemManager(this);
    addEventListener('resize', () => { r.setSize(innerWidth, innerHeight); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); });
    this.phys = new Physics();
    this.showcase = { group: null, animal: null, t: 0 };
    this.state = 'menu';
    this.buildShowcase();
  }

  // ---- 菜单舞台 ----
  buildShowcase() {
    this.clearShowcase();
    const g = this.showcase.group = new THREE.Group();
    this.scene.add(g);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffd6e0, roughness: 0.9 });
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 0.5, 32), mat); stage.position.y = -0.25; stage.receiveShadow = true; g.add(stage);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.08, 10, 48), new THREE.MeshStandardMaterial({ color: 0xffb703, roughness: 0.4 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; g.add(ring);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshStandardMaterial({ color: 0xf6c6d6, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.5; floor.receiveShadow = true; g.add(floor);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; const ball = new THREE.Mesh(new THREE.SphereGeometry(0.6 + (i % 3) * 0.4, 16, 12), new THREE.MeshStandardMaterial({ color: [0xff8fab, 0x8ecae6, 0xffd166, 0xb8f2a0][i % 4], roughness: 0.6 })); ball.position.set(Math.cos(a) * 9, -0.2 + (i % 3) * 0.5, Math.sin(a) * 9); ball.castShadow = true; g.add(ball); }
    this.sky = this.makeSky(0x9ad1ff, 0xffe3ef, 0xf6c6d6); g.add(this.sky);
    this.sun.position.set(6, 12, 6); this.sun.color.set(0xfff1d6); this.sun.intensity = 2.4;
    this.hemi.color.set(0xd7ecff); this.hemi.groundColor.set(0x8a6a7a);
    furShared.lightDir.copy(this.sun.position).normalize();
    this.previewAnimal(this.ui.playerCfg?.() || { species: 'cat', palette: 0 });
  }
  makeSky(top, mid, bottom) {
    const geo = new THREE.SphereGeometry(300, 24, 12);
    const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { top: { value: new THREE.Color(top) }, mid: { value: new THREE.Color(mid) }, bottom: { value: new THREE.Color(bottom) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top, mid, bottom; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.6)) : mix(mid, bottom, pow(-h, 0.5)); gl_FragColor = vec4(c, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
    return new THREE.Mesh(geo, mat);
  }
  previewAnimal(cfg) {
    const sc = this.showcase;
    if (sc.animal) { sc.group.remove(sc.animal.root); sc.animal.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); sc.animal = null; }
    const vis = buildAnimalMeshes(cfg.species, cfg.palette, this.quality, null);
    const root = new THREE.Group();
    const P = vis.parts;
    P.torso.position.set(0, 0.66, 0);
    P.head.position.set(0, 1.24, 0);
    P.armL.position.set(0.3, 0.5, 0.05); P.armL.rotation.z = -0.15;
    P.armR.position.set(-0.3, 0.5, 0.05); P.armR.rotation.z = 0.15;
    P.legL.position.set(0.12, 0.22, 0); P.legR.position.set(-0.12, 0.22, 0);
    for (const p of Object.values(P)) root.add(p);
    sc.group.add(root);
    sc.animal = { root, face: vis.face, parts: P };
  }
  clearShowcase() {
    const sc = this.showcase;
    if (!sc?.group) return;
    this.scene.remove(sc.group);
    sc.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } });
    sc.group = null; sc.animal = null;
  }

  // ---- 开局 ----
  start(cfg) {
    this.cfg = { mode: 'ffa', map: 'random', rounds: 3, bots: 5, difficulty: 1, player: { species: 'cat', palette: 0, name: '我' }, ...cfg };
    this.teamMode = this.cfg.mode === 'team';
    this.practice = this.cfg.mode === 'practice';
    this.scores = {}; this.round = 0;
    this.lastMapId = null;
    this.clearShowcase();
    this.startRound();
  }

  startRound() {
    this.cleanupRound();
    this.round++;
    this.phys = new Physics();
    this.items = new ItemManager(this);
    this.time = 0; this.roundT = 0; this.sudden = false; this.acc = 0; this.hitStop = 0;
    this.dropT = this.practice ? 4 : 8;
    // 地图
    const def = this.cfg.map === 'random' ? randomMap(this.lastMapId) : (mapById(this.cfg.map) || MAPS[0]);
    this.mapDef = def; this.lastMapId = def.id;
    this.map = def.create(this); this.map.build();
    this.phys.setGravity(this.map.gravity);
    this.sun.position.set(...this.map.sun.pos); this.sun.color.set(this.map.sun.color); this.sun.intensity = this.map.sun.intensity;
    this.hemi.color.set(this.map.hemi.sky); this.hemi.groundColor.set(this.map.hemi.ground); this.hemi.intensity = this.map.hemi.intensity;
    furShared.lightDir.copy(this.sun.position).normalize();
    furShared.sky.set(this.map.hemi.sky); furShared.ground.set(this.map.hemi.ground);
    // 动物
    const spawns = [...this.map.spawns];
    const pc = this.cfg.player;
    let teams;
    const bots = this.practice ? 3 : Math.max(1, Math.min(7, this.cfg.bots));
    if (this.teamMode) teams = R.teamAssignments(bots, 0);
    else teams = Array.from({ length: bots + 1 }, (_, i) => this.practice ? (i === 0 ? 0 : 1) : i);
    const total = teams.length;
    const usedNames = new Set();
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const seedOrder = spawns.map((s, i) => ({ s, k: Math.random() })).sort((a, b) => a.k - b.k).map((o) => o.s);
    for (let i = 0; i < total; i++) {
      const isPlayer = i === 0;
      let name, species, palette;
      if (isPlayer) { name = pc.name || '我'; species = pc.species; palette = pc.palette; }
      else { do name = pick(BOT_NAMES); while (usedNames.has(name) && usedNames.size < BOT_NAMES.length); species = pick(SPECIES).id; palette = Math.floor(Math.random() * 3); }
      usedNames.add(name);
      const a = new Animal(this, { name, species, palette, team: teams[i], isPlayer, dummy: this.practice && !isPlayer });
      const sp = seedOrder[i % seedOrder.length];
      a.spawn({ x: sp.x, y: sp.y + 0.1, z: sp.z }, sp.yaw ?? Math.atan2(-sp.x, -sp.z), this.teamMode ? TEAM_COLORS[teams[i]] : null);
      a.spawnPoint = sp;
      if (!isPlayer && !this.practice) a.brain = new Brain(a, this, this.cfg.difficulty);
      this.animals.push(a);
      if (isPlayer) this.player = a;
      // 名牌
      const color = this.teamMode ? TEAM_COLORS[teams[i]] : isPlayer ? '#ffe066' : '#ffffff';
      this.labels.set(a.id, this.fx.label(name, color));
    }
    for (const t of new Set(teams)) if (this.scores[t] === undefined) this.scores[t] = 0;
    // 道具
    for (const p of this.map.props) this.items.spawn(p.type, p.pos);
    if (this.practice) { for (const [i, t] of ['bat', 'taser', 'bomb', 'pan'].entries()) { const sp = this.map.weaponSpawns[i % this.map.weaponSpawns.length]; this.items.spawn(t, { x: sp.x * 0.6 + 1.5 * (i - 1.5), y: 1, z: sp.z * 0.6 }); } }
    // 镜头初始化:在玩家身后
    this.cam.yaw = this.player.yaw + Math.PI; this.cam.pitch = 0.3;
    this.updateCamera(1, true);
    this.spectate = null;
    this.state = this.practice ? 'fight' : 'countdown';
    this.stateT = 0;
    this.ui.hud(true);
    this.ui.onRoundStart?.(this);
    audio.music(this.practice ? 'menu' : 'battle');
    if (this.practice) this.ui.center('练习场', '对木桩练习出拳、抓举和投掷;掉下去会自动复活', 3);
  }

  cleanupRound() {
    for (const a of this.animals) a.destroy();
    this.animals.length = 0; this.player = null;
    this.items?.clear();
    this.map?.dispose(); this.map = null;
    this.fx.clear(); this.labels.clear();
    if (this.phys) { this.phys.world.free?.(); }
  }

  quitToMenu() {
    this.cleanupRound();
    this.phys = new Physics();
    this.state = 'menu';
    this.ui.hud(false);
    this.buildShowcase();
    audio.music('menu');
  }

  // ---- 主循环 ----
  frame(dt) {
    dt = Math.min(dt, 0.1);
    const t0 = performance.now();
    if (this.state === 'menu') { this.updateShowcase(dt); this.renderMenu(dt); return; }
    if (this.state === 'paused') { this.renderFrame(0, 1); return; }
    const intent = this.input.poll();
    this.handleMeta(intent);
    if (this.state !== 'paused') this.applyLook(intent);
    if (this.hitStop > 0) { this.hitStop -= dt; this.fx.update(dt * 0.2, this.time); this.updateCamera(dt); this.renderFrame(dt, 1); return; }
    this.acc += dt;
    let steps = 0;
    while (this.acc >= DT && steps < 5) { this.step(intent, steps === 0); this.acc -= DT; steps++; }
    if (steps === 5) this.acc = 0;
    this.perf.phys = performance.now() - t0;
    const alpha = this.acc / DT;
    this.renderFrame(dt, alpha);
  }

  handleMeta(intent) {
    if (intent.pause) { this.pause(true); return; }
    this.ui.scoreboard(intent.scoreboard);
    if (this.player && !this.player.alive && intent.spectateNext) this.nextSpectate();
  }
  pause(on) {
    if (on && (this.state === 'fight' || this.state === 'countdown')) { this.prevState = this.state; this.state = 'paused'; this.input.unlock(); this.ui.show('pause'); }
    else if (!on && this.state === 'paused') { this.state = this.prevState; this.ui.show(null); }
  }

  step(intent, first) {
    this.time += DT; this.stateT += DT;
    const fighting = this.state === 'fight';
    if (this.state === 'countdown') {
      const n = 3 - Math.floor(this.stateT);
      this.ui.countdown(n > 0 ? n : '开打!');
      if (this.stateT >= 3) { this.state = 'fight'; this.stateT = 0; this.ui.countdown(null); audio.play('go'); this.ui.center(this.mapDef.name, this.mapDef.desc, 3); }
    }
    if (fighting) {
      this.roundT += DT;
      if (!this.sudden && !this.practice && R.isSuddenDeath(this.roundT)) this.enterSudden();
    }
    // 玩家意图
    const p = this.player;
    if (p && p.alive && !this.benchDrive) {
      const I = p.intent;
      const locked = fighting || this.practice;
      I.moveX = locked ? intent.moveX : 0; I.moveZ = locked ? intent.moveZ : 0;
      I.sprint = intent.sprint; I.jump = locked && intent.jump; I.punch = locked && intent.punch; I.kick = locked && intent.kick;
      I.grab = locked && intent.grab; I.headbutt = locked && intent.headbutt; I.drop = intent.drop; I.struggle = intent.struggle;
      I.camYaw = this.cam.yaw + Math.PI; I.aimPitch = this.cam.pitch; I.faceYaw = null;
    }
    this.benchDrive = false;
    for (const a of this.animals) {
      if (a.brain && (fighting || this.state === 'roundEnd')) a.brain.update(DT);
      else if (!a.isPlayer && !a.brain) { const I = a.intent; I.moveX = I.moveZ = 0; I.punch = I.kick = I.jump = I.grab = I.headbutt = I.sprint = false; I.struggle = a.ko || a.grabbedBy ? (Math.random() < 0.05 ? 1 : 0) : 0; } // 木桩:不动,只会微弱挣扎
    }
    // 倒计时阶段锁住电脑
    if (this.state === 'countdown') for (const a of this.animals) if (a.brain) { a.intent.moveX = a.intent.moveZ = 0; a.intent.punch = a.intent.kick = a.intent.jump = false; a.intent.grab = false; }
    for (const a of this.animals) { a.snapshot(); a.update(DT); }
    this.items.update(DT, this.map.killY);
    // 回合结算阶段与 noHazards(评测钩子)时机关停转,只更新液面等表现
    if (this.cfg.noHazards || this.state === 'roundEnd') MapBase.prototype.update.call(this.map, DT); else this.map.update(DT, this);
    this.phys.step();
    this.collisionEvents();
    this.thrownAnimalHits();
    this.checkEliminations();
    this.weaponDrops();
    if (fighting && !this.practice) this.checkRoundEnd();
    if (this.state === 'roundEnd' && this.stateT > 3.6) this.afterRound();
    this.updateCamera(DT);
    this.fx.update(DT, this.time);
    for (const a of this.animals) this.fx.stars(a, a.alive && (a.ko || a.stunned > 0));
  }

  enterSudden() {
    this.sudden = true;
    this.map.onSudden?.();
    this.ui.center('突然死亡!', this.mapDef.sudden, 3);
    audio.play('bell'); audio.music('sudden');
    this.shake(0.4);
  }

  collisionEvents() {
    // 道具与动物的高速碰撞已在 items 中处理;这里处理落地音
    this.phys.drainEvents(() => {});
  }

  // 被扔出去的动物撞到别人
  thrownAnimalHits() {
    for (const a of this.animals) {
      if (!a.alive || !a.thrownBy || this.time - a.thrownT > 2.5) { if (a.thrownBy && this.time - a.thrownT > 2.5) a.thrownBy = null; continue; }
      const v = a.vel, sp = Math.hypot(v.x, v.y, v.z);
      if (sp < 5) continue;
      const p = a.pos;
      let hit = false;
      this.phys.overlapBall(p, 0.5, GROUPS.queryBody, (c) => {
        if (hit) return;
        const info = this.phys.info(c);
        if (!info || info.kind !== 'animal') return;
        const o = info.animal;
        if (o === a || o === a.thrownBy || !o.alive) return;
        if (this.teamMode && o.team === a.thrownBy.team) return;
        const dir = new THREE.Vector3(v.x, v.y + 3, v.z).normalize();
        o.receiveHit(info.part, dir, 22, 3.5, a.thrownBy, p);
        a.receiveHit('torso', dir.clone().multiplyScalar(-0.5), 8, 1.5, a.thrownBy, p);
        hit = true;
      });
      if (hit) a.thrownBy = null;
    }
  }

  checkEliminations() {
    for (const a of this.animals) {
      if (!a.alive) {
        // 尸体掉远后移走
        if (a.bodies && this.time - a.eliminatedAt > 2.5) { for (const b of Object.values(a.bodies)) b.setTranslation({ x: 0, y: -60 - a.id, z: 0 }, false); }
        continue;
      }
      const reason = this.map.check(a);
      if (reason) {
        if (this.practice) {
          const sp = a.spawnPoint;
          a.teleport({ x: sp.x, y: sp.y + 0.6, z: sp.z }, sp.yaw ?? 0);
          if (a.isPlayer) this.ui.toast('掉下去啦,已复活');
          this.fx.puff({ x: sp.x, y: sp.y + 0.5, z: sp.z }, 14);
          continue;
        }
        a.eliminate(reason);
      }
    }
  }

  weaponDrops() {
    if (this.state !== 'fight' && !this.practice) return;
    this.dropT -= DT;
    if (this.dropT <= 0) {
      this.dropT = this.sudden ? 7 : 11;
      if (this.items.weaponsFree().length < 3 && this.map.weaponSpawns.length) {
        const sp = this.map.weaponSpawns[Math.floor(Math.random() * this.map.weaponSpawns.length)];
        const type = WEAPON_TYPES[Math.floor(Math.random() * WEAPON_TYPES.length)];
        this.items.spawn(type, { x: sp.x + (Math.random() - 0.5), y: sp.y, z: sp.z + (Math.random() - 0.5) }, { parachute: true, groundY: 0 });
        this.ui.toast('空投来了:' + (this.items.items.at(-1)?.def.name || ''));
      }
    }
  }

  checkRoundEnd() {
    const out = R.roundOutcome(this.animals, this.roundT);
    if (!out.over) return;
    this.state = 'roundEnd'; this.stateT = 0;
    this.roundWinner = out.winner;
    if (out.draw) { this.ui.center('平局', '', 3); audio.play('lose'); }
    else {
      this.scores = R.applyScore(this.scores, out.winner);
      const winners = this.animals.filter((a) => a.team === out.winner);
      const label = this.teamMode ? TEAM_NAMES[out.winner] : winners[0]?.name;
      const mine = this.player.team === out.winner;
      this.ui.center((mine ? '你赢下了这一回合!' : `${label} 赢下回合`), `${this.scoreLine()}`, 3.4);
      audio.play(mine ? 'win' : 'lose');
      for (const w of winners) if (w.alive) { w.face.set('happy', 4); this.fx.confetti({ x: w.pos.x, y: w.pos.y + 1, z: w.pos.z }); }
      for (const w of winners) w.stats.roundsWon = (w.stats.roundsWon || 0) + 1;
    }
    this.input.unlock();
  }

  scoreLine() {
    if (this.teamMode) return `红队 ${this.scores[0] || 0} : ${this.scores[1] || 0} 蓝队`;
    return this.animals.map((a) => `${a.name} ${this.scores[a.team] || 0}`).join(' · ');
  }

  afterRound() {
    const winner = R.matchWinner(this.scores, this.cfg.rounds);
    if (winner !== null) { this.endMatch(winner); return; }
    this.startRound();
  }

  endMatch(winnerTeam) {
    this.state = 'matchEnd';
    this.ui.hud(false);
    const rows = this.animals.map((a) => ({ name: a.name, team: a.team, species: a.speciesDef?.name, isPlayer: a.isPlayer, score: this.scores[a.team] || 0, kos: a.stats.kos, throws: a.stats.throws, hits: a.stats.hits, winner: String(a.team) === String(winnerTeam) }));
    rows.sort((x, y) => y.score - x.score || y.kos - x.kos);
    const mine = String(this.player.team) === String(winnerTeam);
    this.lastResults = { winnerTeam, rows, teamMode: this.teamMode, mine, title: mine ? '🎉 你赢了!' : (this.teamMode ? `${TEAM_NAMES[winnerTeam]}获胜` : `${rows.find((r) => r.winner)?.name} 获胜`) };
    this.ui.results(this.lastResults);
    audio.music('results'); audio.play(mine ? 'win' : 'lose');
    this.input.unlock();
  }

  nextSpectate() {
    const alive = this.animals.filter((a) => a.alive);
    if (!alive.length) return;
    const i = alive.indexOf(this.spectate);
    this.spectate = alive[(i + 1) % alive.length];
    this.ui.toast('观战:' + this.spectate.name);
  }

  // ---- 镜头 ----
  updateCamera(dt, snap = false) {
    const cam = this.cam;
    let focus = this.player;
    if (this.player && !this.player.alive) { if (!this.spectate || !this.spectate.alive) this.spectate = this.animals.find((a) => a.alive) || this.player; focus = this.spectate; }
    if (!focus || !focus.bodies) return;
    const fp = focus.pos;
    _v.set(fp.x, fp.y + 0.55, fp.z);
    if (!focus.alive) _v.y = Math.max(_v.y, this.map.killY + 2);
    if (snap) cam.target.copy(_v); else cam.target.lerp(_v, 1 - Math.exp(-dt * 10));
    const dir = _v2.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
    let dist = cam.dist;
    // 镜头避障
    const hit = this.phys.castRay(cam.target, dir, dist, GROUPS.queryEnv, undefined);
    if (hit) dist = Math.max(1.2, hit.toi - 0.25);
    cam.pos.copy(cam.target).addScaledVector(dir, dist);
    if (this.shakeT > 0) { this.shakeT -= dt; cam.pos.x += (Math.random() - 0.5) * this.shakeAmp * this.shakeT; cam.pos.y += (Math.random() - 0.5) * this.shakeAmp * this.shakeT; }
    this.camera.position.copy(cam.pos);
    this.camera.lookAt(cam.target);
    this.fovKick = Math.max(0, this.fovKick - dt * 40);
    this.camera.fov = 55 + this.fovKick; this.camera.updateProjectionMatrix();
    // 阴影相机跟随
    this.sun.target.position.copy(cam.target);
    this.sun.position.copy(cam.target).add(_v.set(...this.map.sun.pos).normalize().multiplyScalar(30));
  }
  applyLook(intent) {
    const cam = this.cam;
    cam.yaw -= intent.lookX;
    cam.pitch = Math.max(-0.5, Math.min(1.1, cam.pitch + intent.lookY));
    cam.dist = Math.max(2.8, Math.min(9, cam.dist + intent.zoom * 0.6));
  }
  shake(amp) { this.shakeT = 0.5; this.shakeAmp = amp; }

  // ---- 渲染 ----
  renderFrame(dt, alpha) {
    const t0 = performance.now();
    for (const a of this.animals) a.render(alpha, dt);
    for (const a of this.animals) {
      const l = this.labels.get(a.id);
      if (!l) continue;
      if (!a.alive || !a.bodies) { l.visible = false; continue; }
      const h = a.bodies.head.translation();
      l.position.set(h.x, h.y + (a.ko ? 0.75 : 0.55), h.z);
      l.visible = a !== this.player || !this.player.alive;
    }
    furShared.time.value = this.time;
    this.renderer.render(this.scene, this.camera);
    this.perf.render = performance.now() - t0;
    this.perf.frames++; this.perf.fpsT += dt;
    if (this.perf.fpsT >= 0.5) { this.perf.fps = Math.round(this.perf.frames / this.perf.fpsT); this.perf.frames = 0; this.perf.fpsT = 0; }
    this.ui.updateHud(this);
  }
  updateShowcase(dt) {
    const sc = this.showcase;
    sc.t += dt;
    if (sc.animal) {
      sc.animal.root.rotation.y = Math.sin(sc.t * 0.5) * 0.6;
      sc.animal.parts.head.position.y = 1.24 + Math.sin(sc.t * 2.5) * 0.02;
      sc.animal.parts.torso.position.y = 0.66 + Math.sin(sc.t * 2.5) * 0.015;
      sc.animal.face.update(dt, 'idle');
    }
    furShared.time.value = sc.t;
    this.camera.position.set(2.4 + Math.sin(sc.t * 0.12) * 0.6, 1.5, 4.0);
    this.camera.lookAt(1.15, 0.8, 0);
    this.camera.fov = 45; this.camera.updateProjectionMatrix();
    this.sun.target.position.set(0, 0, 0);
  }
  renderMenu(dt) { this.fx.update(dt, this.showcase.t); this.renderer.render(this.scene, this.camera); }

  // ---- 事件回调(特效/音效/信息流) ----
  pan(p) { const d = (p?.x ?? 0) - this.camera.position.x; return Math.max(-0.8, Math.min(0.8, d * 0.08)); }
  onHit(victim, attacker, dmg, knock, point, part) {
    const big = dmg >= 18 || knock >= 4;
    this.fx.hit(point || victim.pos, knock, big);
    audio.play(big ? 'hit_big' : 'punch', { pan: this.pan(point), rate: 0.9 + Math.random() * 0.2 });
    audio.play(victim.ko ? 'grunt' : 'yelp', { pan: this.pan(point), rate: 0.8 + Math.random() * 0.5, vol: 0.6 });
    if (attacker === this.player || victim === this.player) { this.hitStop = Math.max(this.hitStop, big ? 0.07 : 0.035); this.fovKick = Math.max(this.fovKick, big ? 6 : 2); if (victim === this.player) this.shake(big ? 0.25 : 0.1); }
    if (attacker === this.player) this.ui.hitmark(big);
  }
  onKO(victim, attacker) {
    audio.play('ko', { pan: this.pan(victim.pos) });
    this.fx.puff({ x: victim.pos.x, y: victim.pos.y + 0.6, z: victim.pos.z }, 10, 0xffe066);
    if (attacker && attacker !== victim) this.ui.feed(`${attacker.name} 打晕了 ${victim.name}`);
    else this.ui.feed(`${victim.name} 晕倒了`);
  }
  onWake(a) { audio.play('wake', { pan: this.pan(a.pos), vol: 0.6 }); }
  onStun(victim, attacker) { audio.play('zap', { pan: this.pan(victim.pos) }); this.fx.sparks(victim.bodies.torso.translation()); if (attacker) this.ui.feed(`${attacker.name} 电晕了 ${victim.name}`); }
  onGrab(a, target, item) { audio.play('grab', { pan: this.pan(a.pos) }); }
  onLift(a, target) { audio.play('lift', { pan: this.pan(a.pos) }); if (a === this.player) this.ui.toast('举过头顶了!按 左键/右键 扔出去'); }
  onThrow(a, target) { audio.play('throw', { pan: this.pan(a.pos) }); if (target?.name && a === this.player) this.ui.toast(`扔出 ${target.name}!`); }
  onGripFail(a) { if (a === this.player) this.ui.toast('握力耗尽,松手了'); }
  onStruggle(a) { audio.play('struggle', { pan: this.pan(a.pos), vol: 0.5 }); }
  onJump(a) { audio.play('jump', { pan: this.pan(a.pos), vol: 0.5, rate: 0.9 + Math.random() * 0.2 }); }
  onLand(a, speed) { audio.play('land', { pan: this.pan(a.pos), vol: Math.min(1, speed / 8) }); if (speed > 6) this.fx.puff({ x: a.pos.x, y: a.pos.y - 0.6, z: a.pos.z }, 6); }
  onSwing(a, big) { audio.play(big ? 'whoosh_big' : 'whoosh', { pan: this.pan(a.pos), vol: 0.7 }); }
  onHeadbutt(a, power) { audio.play('whoosh_big', { pan: this.pan(a.pos), vol: 0.5 + power * 0.5 }); }
  onPickup(a, item) { audio.play('pickup', { pan: this.pan(a.pos) }); if (a === this.player) this.ui.toast(`拾取 ${item.def.name}:左键 ${item.def.type === 'taser' ? '射击' : item.def.type === 'bomb' ? '扔出' : '挥舞'},F 丢下`); }
  onDrop(a, item) { audio.play('drop', { pan: this.pan(a.pos), vol: 0.5 }); }
  onHang(a) { audio.play('grab', { pan: this.pan(a.pos) }); if (a === this.player) this.ui.toast('抓住边沿了!按 空格 攀爬'); }
  onClimb(a) { audio.play('jump', { pan: this.pan(a.pos), rate: 0.7 }); }
  onFuse(item) { audio.play('fuse'); if (item.held === this.player) this.ui.toast('炸弹点燃了!快按 左键 扔出去'); }
  onPropHit(a, item, point, thrown) { audio.play(item.def.weapon ? 'clang' : 'land', { pan: this.pan(point), vol: 0.6 }); if (thrown) this.fx.hit(point, 2, false); }
  onEliminated(a, reason) {
    const text = { fall: '掉下去了', soup: '下锅了', sink: '掉进洗碗池了', space: '飘进太空了', bomb: '被炸飞了' }[reason] || '出局了';
    this.ui.feed(`${a.name} ${text}`);
    audio.play(reason === 'soup' || reason === 'sink' ? 'splash' : 'fall', { pan: this.pan(a.pos) });
    audio.play('elim', { vol: 0.5 });
    if (reason === 'soup' || reason === 'sink') this.fx.splash({ x: a.pos.x, y: this.map.killY + 0.2, z: a.pos.z }, reason === 'soup' ? 0xd94b3a : 0x7fd3ff);
    if (a === this.player) { this.ui.center('你出局了', '左键 / 空格 切换观战', 2.5); this.input.unlock(); }
    // 归功于最后一个击打者
    const killer = a.lastAttacker;
    if (killer && killer !== a) killer.stats.elims++;
  }

  // 电击枪:短距离射线
  fireTaser(a, w) {
    const hp = a.bodies.head.translation();
    const dir = a.facing(new THREE.Vector3()); dir.y = -a.intent.aimPitch * 0.5; dir.normalize();
    const origin = { x: hp.x + dir.x * 0.4, y: hp.y - 0.1, z: hp.z + dir.z * 0.4 };
    const hit = this.phys.world.castShape(origin, { x: 0, y: 0, z: 0, w: 1 }, dir, this.phys.ball(0.25), 4.5, true, undefined, GROUPS.queryBody, undefined, undefined, (c) => { const b = c.parent(); return !(b && this.phys.owner.get(b.handle) === a.id); });
    audio.play('zap', { pan: this.pan(hp) });
    const end = hit ? { x: origin.x + dir.x * hit.toi, y: origin.y + dir.y * hit.toi, z: origin.z + dir.z * hit.toi } : { x: origin.x + dir.x * 4.5, y: origin.y + dir.y * 4.5, z: origin.z + dir.z * 4.5 };
    for (let i = 0; i <= 6; i++) this.fx.emit({ x: origin.x + (end.x - origin.x) * i / 6, y: origin.y + (end.y - origin.y) * i / 6, z: origin.z + (end.z - origin.z) * i / 6 }, { n: 2, color: 0x9bf6ff, speed: 0.6, size: 0.05, life: 0.25, gravity: 0 });
    if (hit) {
      const info = this.phys.info(hit.collider);
      if (info?.kind === 'animal' && info.animal.alive && !(this.teamMode && info.animal.team === a.team)) {
        const v = info.animal;
        v.lastAttacker = a;
        v.stun(2.6, a);
        v.bodies.torso.applyImpulse({ x: dir.x * 20, y: 10, z: dir.z * 20 }, true);
        this.fx.sparks(end);
      }
    }
  }

  explode(item) {
    const p = item.pos;
    const r = item.def.radius;
    this.fx.explosion(p, r);
    audio.play('boom', { pan: this.pan(p) });
    this.shake(0.8); this.hitStop = Math.max(this.hitStop, 0.06);
    for (const a of this.animals) {
      if (!a.alive) continue;
      const ap = a.pos;
      const d = Math.hypot(ap.x - p.x, ap.y - p.y, ap.z - p.z);
      if (d > r + 0.5) continue;
      const k = 1 - Math.min(1, d / (r + 0.5)) * 0.6;
      const dir = new THREE.Vector3(ap.x - p.x, (ap.y - p.y) + 1.2, ap.z - p.z).normalize();
      a.lastAttacker = item.thrownBy || item.held || a.lastAttacker;
      a.receiveHit('torso', dir, 48 * k, 7 * k, item.thrownBy || null, { x: ap.x, y: ap.y, z: ap.z });
    }
    for (const it of this.items.items) {
      if (it === item) continue;
      const ip = it.pos; const d = Math.hypot(ip.x - p.x, ip.y - p.y, ip.z - p.z);
      if (d < r) { const k = 1 - d / r; it.body.applyImpulse({ x: (ip.x - p.x) / (d + 0.1) * 8 * k * it.mass, y: 6 * k * it.mass, z: (ip.z - p.z) / (d + 0.1) * 8 * k * it.mass }, true); if (it.def.type === 'bomb' && !it.lit) { it.lit = true; it.fuse = 0.4; } }
    }
    this.items.remove(item);
  }
}

export { TEAM_COLORS, TEAM_NAMES, DIM };
