// 纯规则函数:不依赖 three / Rapier / DOM,供游戏与单元测试共用。
// 意识值、晕倒时长、伤害倍率、回合胜负、比分与突然死亡时间都在这里定义。

export const CONSC_MAX = 100;        // 意识值上限
export const SUDDEN_DEATH_AT = 90;   // 回合进行到 90 s 进入突然死亡
export const ROUND_LIMIT = 240;      // 240 s 仍未分胜负记为平局
export const REGEN_DELAY = 1.6;      // 多久没挨打开始回复意识
export const REGEN_RATE = 22;        // 意识回复速度 / s
export const GRIP_MAX = 100;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
// 帧率无关的指数逼近
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

// 部位伤害倍率:打头最疼,打四肢最轻
export function partMultiplier(part) {
  if (part === 'head') return 1.3;
  if (part === 'torso') return 1.0;
  return 0.7;
}

// 命中伤害:基础值 + 相对速度加成,再乘部位倍率
export function hitDamage(base, relSpeed, part, weaponMul = 1) {
  const speedBonus = clamp((relSpeed - 2) * 1.6, 0, 18);
  return Math.round((base + speedBonus) * partMultiplier(part) * weaponMul * 10) / 10;
}

// 晕倒时长:基础 4.5 s,每多晕一次多 1.3 s,封顶 9 s
export function koDuration(koCount) {
  return Math.min(9, 4.5 + 1.3 * Math.max(0, koCount));
}

// 挣扎:每次按键减少晕倒剩余时间
export const STRUGGLE_KO_REDUCE = 0.22;
// 被清醒对手抓住时,对方每秒掉的握力;被抓者挣扎每次再扣
export const GRIP_DRAIN_AWAKE = 9;
export const GRIP_DRAIN_HANG = 6;
export const STRUGGLE_GRIP_REDUCE = 7;

// 投掷速度:举过头顶最大,否则只有一半;清醒的目标会抵抗,只能被推搡一下
export function throwSpeed(lifted, targetAwake) {
  if (targetAwake) return 2.5;
  return lifted ? 11 : 5.5;
}

// 存活阵营集合。creatures: [{alive, team}]
export function aliveTeams(creatures) {
  const s = new Set();
  for (const c of creatures) if (c.alive) s.add(c.team);
  return s;
}

// 回合是否结束及胜者。返回 {over, winner(team id|null), draw}
export function roundOutcome(creatures, t, { limit = ROUND_LIMIT } = {}) {
  const teams = aliveTeams(creatures);
  if (teams.size === 0) return { over: true, winner: null, draw: true };
  if (teams.size === 1) {
    const only = [...teams][0];
    // 只剩一方,但开局就只有一方(练习场)不算结束
    const totalTeams = new Set(creatures.map((c) => c.team)).size;
    if (totalTeams <= 1) return { over: false, winner: null, draw: false };
    return { over: true, winner: only, draw: false };
  }
  if (t >= limit) return { over: true, winner: null, draw: true };
  return { over: false, winner: null, draw: false };
}

export function applyScore(scores, winner) {
  const next = { ...scores };
  if (winner !== null && winner !== undefined) next[winner] = (next[winner] || 0) + 1;
  return next;
}

// 比赛胜者:先拿到 target 分的一方
export function matchWinner(scores, target) {
  for (const [team, s] of Object.entries(scores)) if (s >= target) return team;
  return null;
}

export const isSuddenDeath = (t) => t >= SUDDEN_DEATH_AT;

// 把 n 名电脑分到两队(团队模式),玩家固定 0 号队;总数不足偶数时补一名电脑
export function teamAssignments(bots, playerTeam = 0) {
  let total = bots + 1;
  if (total % 2 === 1) total += 1;
  const out = [playerTeam];
  let a = 1, b = 0; // 已分配的 0 队 / 1 队数量(玩家算 0 队一个)
  for (let i = 1; i < total; i++) {
    if (a <= b) { out.push(0); a++; } else { out.push(1); b++; }
  }
  return out;
}

// 传送带推力:站在带上时期望速度要加上带速
export function conveyorVelocity(desired, belt) {
  return { x: desired.x + belt.x, z: desired.z + belt.z };
}
