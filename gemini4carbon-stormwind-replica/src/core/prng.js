// 确定性伪随机数生成器（Mulberry32），保证同一种子重建出完全一致的暴风城建筑与室内陈设

export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function normalizeSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (Math.floor(Math.abs(input)) || 20261111) >>> 0;
  }
  const trimmed = String(input ?? '').trim();
  if (!trimmed) return 20261111;
  if (/^\d+$/.test(trimmed)) return (Number(trimmed) >>> 0) || 20261111;
  return hashString(trimmed) || 20261111;
}

export function createRng(seedInput = 20261111) {
  let state = normalizeSeed(seedInput);

  function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    seed: state >>> 0,
    next,
    range(min, max) {
      return min + (max - min) * next();
    },
    int(min, maxInclusive) {
      return Math.floor(min + (maxInclusive - min + 1) * next());
    },
    pick(arr) {
      return arr[Math.floor(next() * arr.length)];
    },
    chance(prob = 0.5) {
      return next() < prob;
    },
    jitter(amount) {
      return (next() * 2 - 1) * amount;
    },
    fork(label) {
      const mixed = (state ^ hashString(label)) >>> 0;
      return createRng(mixed || 1);
    },
  };
}
