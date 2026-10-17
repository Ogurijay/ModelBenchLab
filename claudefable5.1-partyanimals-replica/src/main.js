// 入口:初始化物理与渲染,主循环(rAF;标签页隐藏时 setInterval 兜底),评测钩子 window.__bench。
import * as THREE from 'three';
import { Game } from './game.js';
import { UI } from './ui.js';
import { audio } from './audio.js';
import { DT } from './physics.js';

const ui = new UI();
const game = new Game(document.getElementById('view'), ui);

let last = performance.now();
let lastTick = 0;
function tick(now) {
  const dt = (now - last) / 1000;
  last = now; lastTick = now;
  if (window.__bench?.hold) return;
  try { game.frame(dt); } catch (e) { console.error(e); window.__bench.lastError = String(e?.stack || e); }
}
function loop(now) { tick(now); requestAnimationFrame(loop); }
setInterval(() => { const now = performance.now(); if (now - lastTick > 250) tick(now); }, 50);

(async () => {
  try {
    await game.init();
    ui.bind(game);
    document.getElementById('loading').classList.remove('show');
    ui.show('title');
    audio.music('menu');
    const unlock = () => audio.init();
    addEventListener('pointerdown', unlock, { once: true });
    addEventListener('keydown', unlock, { once: true });
    requestAnimationFrame(loop);
    const q = new URLSearchParams(location.search);
    if (q.has('quick')) {
      ui.startCfg({ mode: q.get('mode') || 'ffa', map: q.get('map') || 'random', rounds: Number(q.get('rounds') || 3), bots: Number(q.get('bots') || 5), difficulty: Number(q.get('diff') || 1), player: ui.playerCfg() });
    }
    window.__bench.ready = true;
  } catch (e) {
    console.error(e);
    document.querySelector('#loading p').textContent = '初始化失败:' + (e?.message || e);
    window.__bench.lastError = String(e?.stack || e);
  }
})();

// ---- 评测 / 调试钩子 ----
window.__bench = {
  game, ui, THREE, ready: false, hold: false, lastError: null,
  // 无头推进 n 个物理步(不依赖 rAF)
  step(n = 60) { for (let i = 0; i < n; i++) game.frame(DT); return this.state(); },
  start(cfg = {}) { ui.startCfg({ mode: 'ffa', map: 'hotpot', rounds: 3, bots: 3, difficulty: 1, player: ui.playerCfg(), ...cfg }); return this.state(); },
  // 直接写入玩家意图并推进 n 步
  drive(intent, n = 30) {
    const p = game.player; if (!p) return null;
    for (let i = 0; i < n; i++) { game.benchDrive = true; Object.assign(p.intent, { punch: false, kick: false, jump: false, drop: false, struggle: 0, camYaw: game.cam.yaw + Math.PI, aimPitch: game.cam.pitch }, intent); game.frame(DT); }
    return this.state();
  },
  state() {
    return {
      state: game.state, round: game.round, t: +game.roundT.toFixed(2), map: game.mapDef?.id, sudden: game.sudden, scores: game.scores,
      creatures: game.animals.map((c) => ({ id: c.id, name: c.name, sp: c.species, team: c.team, alive: c.alive, ko: c.ko, consc: +c.consc.toFixed(1), stunned: c.stunned > 0, pos: c.bodies ? [c.pos.x, c.pos.y, c.pos.z].map((v) => +v.toFixed(2)) : null, grounded: c.grounded, weapon: c.weapon?.type || null, held: !!c.heldAnimal(), lifted: c.lifted, hanging: c.hanging, grabbedBy: c.grabbedBy?.name || null })),
      items: game.items.items.map((i) => ({ type: i.type, held: i.held?.name || null, pos: [i.pos.x, i.pos.y, i.pos.z].map((v) => +v.toFixed(2)) })),
      perf: game.perf,
    };
  },
  shot() { return game.renderer.domElement.toDataURL('image/png'); },
};
