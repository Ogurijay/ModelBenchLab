// DOM 界面:标题、选角与比赛设置、操作说明、设置、局内 HUD、暂停、结算。
import { SPECIES } from './species.js';
import { MAPS } from './maps/index.js';
import { audio } from './audio.js';
import { TEAM_COLORS } from './game.js';
import { CONSC_MAX, GRIP_MAX, SUDDEN_DEATH_AT } from './rules.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

export class UI {
  constructor() {
    this.screen = null;
    this.history = [];
    this.sel = { species: 'cat', palette: 0, name: '我', mode: 'ffa', bots: 5, diff: 1, rounds: 3, map: 'random' };
    this.centerT = 0;
    this.feedItems = [];
    this.toastT = 0;
    this.hudVisible = false;
  }

  playerCfg() { return { species: this.sel.species, palette: this.sel.palette, name: this.sel.name }; }

  bind(game) {
    this.game = game;
    // 物种
    const grid = $('#animal-grid');
    for (const sp of SPECIES) {
      const b = el('button', 'animal' + (sp.id === this.sel.species ? ' on' : ''), `<span class="emo">${sp.emoji}</span><span>${sp.name}</span>`);
      b.dataset.id = sp.id;
      b.onclick = () => { this.sel.species = sp.id; grid.querySelectorAll('.animal').forEach((x) => x.classList.toggle('on', x.dataset.id === sp.id)); this.renderPalettes(); game.previewAnimal(this.playerCfg()); audio.play('click'); };
      grid.appendChild(b);
    }
    this.renderPalettes();
    $('#pname').oninput = (e) => { this.sel.name = e.target.value.trim() || '我'; };
    // 分段按钮
    for (const [id, key] of [['#opt-mode', 'mode'], ['#opt-bots', 'bots'], ['#opt-diff', 'diff'], ['#opt-rounds', 'rounds']]) {
      const seg = $(id);
      seg.querySelectorAll('button').forEach((b) => b.onclick = () => { seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); this.sel[key] = key === 'mode' ? b.dataset.v : Number(b.dataset.v); audio.play('click'); });
    }
    // 地图
    const maps = $('#opt-map');
    const mk = (id, name, color, desc) => { const b = el('button', 'map' + (id === this.sel.map ? ' on' : ''), `<i style="background:${color}"></i>${name}`); b.dataset.id = id; b.onclick = () => { this.sel.map = id; maps.querySelectorAll('.map').forEach((x) => x.classList.toggle('on', x.dataset.id === id)); $('#map-desc').textContent = desc; audio.play('click'); }; maps.appendChild(b); };
    mk('random', '随机', 'linear-gradient(90deg,#ff6fae,#4cc9f0,#ffd166)', '每回合随机换一张地图。');
    for (const m of MAPS) mk(m.id, m.name, m.color, m.desc + ' 突然死亡:' + m.sudden);
    $('#map-desc').textContent = '每回合随机换一张地图。';
    // 导航
    document.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => { audio.init(); audio.play('click'); const to = b.dataset.go; if (to === 'back') this.back(); else if (to === 'practice') this.startCfg({ mode: 'practice', map: 'factory', bots: 3, rounds: 1, difficulty: 1, player: this.playerCfg() }); else this.show(to); });
    $('#btn-start').onclick = () => { audio.init(); audio.play('go'); this.startCfg({ mode: this.sel.mode, map: this.sel.map, rounds: this.sel.rounds, bots: this.sel.bots, difficulty: this.sel.diff, player: this.playerCfg() }); };
    $('#btn-resume').onclick = () => { audio.play('click'); game.pause(false); };
    $('#btn-quit').onclick = () => { audio.play('click'); this.show('title'); game.quitToMenu(); };
    $('#btn-again').onclick = () => { audio.play('go'); this.show(null); game.start(game.cfg); };
    $('#btn-menu').onclick = () => { audio.play('click'); this.show('title'); game.quitToMenu(); };
    // 设置
    $('#set-sens').oninput = (e) => { game.input.sens = Number(e.target.value); };
    $('#set-master').oninput = (e) => audio.setVolumes({ master: Number(e.target.value) });
    $('#set-music').oninput = (e) => audio.setVolumes({ music: Number(e.target.value) });
    $('#set-sfx').oninput = (e) => audio.setVolumes({ sfx: Number(e.target.value) });
    $('#set-quality').querySelectorAll('button').forEach((b) => b.onclick = () => { $('#set-quality').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); const low = b.dataset.v === 'low'; game.quality.shells = low ? 4 : 8; game.quality.dpr = low ? 1 : Math.min(devicePixelRatio || 1, 1.5); game.renderer.setPixelRatio(game.quality.dpr); if (game.state === 'menu') game.previewAnimal(this.playerCfg()); });
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && this.game.state === 'paused' && this.screen === 'pause') { this.game.pause(false); } else if (e.code === 'Escape' && (this.screen === 'help' || this.screen === 'settings') && this.history.length) this.back(); });
    // 鼠标锁定提示
    document.addEventListener('pointerlockchange', () => this.updateLockHint());
  }

  renderPalettes() {
    const sp = SPECIES.find((s) => s.id === this.sel.species);
    const box = $('#palettes'); box.innerHTML = '';
    if (this.sel.palette >= sp.palettes.length) this.sel.palette = 0;
    sp.palettes.forEach((p, i) => {
      const b = el('button', 'sw' + (i === this.sel.palette ? ' on' : ''));
      b.style.background = `linear-gradient(135deg, ${p.fur} 55%, ${p.belly} 55%)`;
      b.onclick = () => { this.sel.palette = i; box.querySelectorAll('.sw').forEach((x, j) => x.classList.toggle('on', j === i)); this.game.previewAnimal(this.playerCfg()); audio.play('click'); };
      box.appendChild(b);
    });
  }

  show(id) {
    if (id && this.screen && this.screen !== id && id !== 'pause' && this.screen !== 'pause') this.history.push(this.screen);
    if (id === 'help' || id === 'settings') { if (this.screen && this.screen !== id) this.history.push(this.screen); }
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('show', s.id === id));
    this.screen = id;
    const inGame = !id;
    if (this.game) { this.game.input.enabled = inGame; this.game.input.wantLock = inGame; if (!inGame) this.game.input.unlock(); }
    document.body.classList.toggle('ingame', inGame);
    this.updateLockHint();
  }
  back() {
    const prev = this.history.pop();
    if (prev === 'pause' || (this.game?.state === 'paused' && !prev)) { this.show('pause'); return; }
    this.show(prev || 'title');
  }
  startCfg(cfg) { this.history.length = 0; this.show(null); this.game.start(cfg); }

  // ---- HUD ----
  hud(on) { this.hudVisible = on; $('#hud').classList.toggle('hidden', !on); if (on) { $('#feed').innerHTML = ''; this.feedItems = []; } }
  onRoundStart(game) { $('#round-info').textContent = game.practice ? '练习场' : `第 ${game.round} 回合 · ${game.mapDef.name}`; this.center(null); }
  countdown(v) { const c = $('#countdown'); if (v === null || v === undefined) { c.classList.remove('show'); return; } c.textContent = v; c.classList.add('show'); if (v !== this._lastCount) { this._lastCount = v; audio.play(typeof v === 'number' ? 'beep' : 'go'); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); } }
  center(t, s = '', dur = 3) { const c = $('#center-msg'); if (!t) { c.classList.remove('show'); return; } c.querySelector('.t').textContent = t; c.querySelector('.s').textContent = s; c.classList.add('show'); this.centerT = dur; }
  toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); this.toastT = 2.4; }
  feed(t) { const f = $('#feed'); const e = el('div', 'item', t); f.appendChild(e); this.feedItems.push({ e, t: 5 }); while (this.feedItems.length > 5) { const o = this.feedItems.shift(); o.e.remove(); } }
  hitmark(big) { const h = $('#hitmark'); h.classList.remove('show', 'big'); void h.offsetWidth; h.classList.add('show'); if (big) h.classList.add('big'); }
  scoreboard(on) { $('#roster').classList.toggle('big', !!on); }
  updateLockHint() { const h = $('#lockhint'); if (!h) return; h.classList.toggle('show', !!this.game && this.game.state !== 'menu' && !this.screen && !this.game.input.locked && this.hudVisible); }

  updateHud(game) {
    if (!this.hudVisible) return;
    const dt = 1 / 60;
    if (this.centerT > 0) { this.centerT -= dt; if (this.centerT <= 0) $('#center-msg').classList.remove('show'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('#toast').classList.remove('show'); }
    for (let i = this.feedItems.length - 1; i >= 0; i--) { const f = this.feedItems[i]; f.t -= dt; if (f.t < 0) { f.e.remove(); this.feedItems.splice(i, 1); } else if (f.t < 0.6) f.e.style.opacity = f.t / 0.6; }
    // 计时
    const timer = $('#timer');
    if (game.practice) timer.textContent = '';
    else {
      const t = game.roundT;
      const left = game.sudden ? null : Math.max(0, SUDDEN_DEATH_AT - t);
      timer.textContent = game.sudden ? `突然死亡 ${Math.floor(t)}s` : `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
      timer.classList.toggle('sudden', game.sudden);
    }
    // 比分
    const sc = $('#scores');
    if (game.teamMode) sc.innerHTML = `<b style="color:${TEAM_COLORS[0]}">红 ${game.scores[0] || 0}</b> : <b style="color:${TEAM_COLORS[1]}">${game.scores[1] || 0} 蓝</b> <small>先到 ${game.cfg.rounds}</small>`;
    else if (game.practice) sc.innerHTML = '';
    else sc.innerHTML = `<small>先到 ${game.cfg.rounds} 分</small>`;
    // 名单
    const roster = $('#roster');
    if (!this._rosterKey || this._rosterKey !== game.round + ':' + game.animals.length) { this._rosterKey = game.round + ':' + game.animals.length; roster.innerHTML = ''; this.plates = new Map(); for (const a of game.animals) { const p = el('div', 'plate', `<span class="dot"></span><span class="nm"></span><span class="st"></span><i class="bar"><b></b></i>`); roster.appendChild(p); this.plates.set(a.id, p); } }
    for (const a of game.animals) {
      const p = this.plates.get(a.id); if (!p) continue;
      p.querySelector('.nm').textContent = (a.isPlayer ? '★ ' : '') + a.name + (game.practice || game.teamMode ? '' : ` ${game.scores[a.team] || 0}`);
      p.querySelector('.dot').style.background = game.teamMode ? TEAM_COLORS[a.team] : a.palette?.fur || '#fff';
      p.querySelector('.st').textContent = !a.alive ? '出局' : a.ko ? '晕' : a.stunned > 0 ? '麻' : a.grabbedBy ? '被抓' : a.weapon ? a.weapon.def.name : '';
      p.querySelector('.bar b').style.width = `${Math.max(0, a.consc) / CONSC_MAX * 100}%`;
      p.classList.toggle('dead', !a.alive); p.classList.toggle('ko', a.alive && a.ko);
    }
    // 自己的状态
    const me = game.player;
    if (me) {
      $('#v-consc i b').style.width = `${Math.max(0, me.consc) / CONSC_MAX * 100}%`;
      $('#v-consc').classList.toggle('low', me.consc < 30);
      $('#v-grip i b').style.width = `${Math.max(0, me.grip) / GRIP_MAX * 100}%`;
      $('#v-grip').classList.toggle('active', !!(me.holding() || me.hanging));
      $('#v-weapon').textContent = me.weapon ? `${me.weapon.def.name}${me.weapon.def.uses ? ` ×${me.weapon.uses}` : ''}` : '';
      $('#vitals').classList.toggle('ko', me.ko || me.stunned > 0);
      $('#hint-struggle').classList.toggle('show', (me.ko || me.stunned > 0 || (me.grabbedBy?.awake && !me.ko)) && me.alive);
    }
    $('#perf').textContent = `${game.perf.fps} fps · 物理 ${game.perf.phys.toFixed(1)}ms · 渲染 ${game.perf.render.toFixed(1)}ms`;
  }

  results(res) {
    $('#res-title').textContent = res.title;
    const tbl = $('#res-table');
    tbl.innerHTML = `<tr><th></th><th>名字</th><th>动物</th><th>回合分</th><th>击晕</th><th>投掷</th><th>命中</th></tr>` + res.rows.map((r, i) => `<tr class="${r.winner ? 'win' : ''} ${r.isPlayer ? 'me' : ''}"><td>${i + 1}</td><td><span class="dot" style="background:${res.teamMode ? TEAM_COLORS[r.team] : 'transparent'}"></span>${r.name}${r.isPlayer ? ' (你)' : ''}</td><td>${r.species || ''}</td><td>${r.score}</td><td>${r.kos}</td><td>${r.throws}</td><td>${r.hits}</td></tr>`).join('');
    this.show('results');
  }
}
