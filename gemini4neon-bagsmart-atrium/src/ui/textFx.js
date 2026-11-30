const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/·#—';

/**
 * Bricelab-style terminal scramble decode reveal
 */
export function decodeText(el, targetText, duration = 420) {
  if (!el) return;
  const finalStr = targetText ?? el.textContent ?? '';
  if (el._decodeRaf) cancelAnimationFrame(el._decodeRaf);

  const start = performance.now();
  const len = finalStr.length;

  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const revealed = Math.floor(progress * len);
    let out = '';
    for (let i = 0; i < len; i++) {
      const ch = finalStr[i];
      if (ch === ' ' || ch === '\n') {
        out += ch;
      } else if (i < revealed) {
        out += ch;
      } else {
        out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      }
    }
    el.textContent = out;
    if (progress < 1) {
      el._decodeRaf = requestAnimationFrame(step);
    } else {
      el.textContent = finalStr;
      el._decodeRaf = null;
    }
  };

  el._decodeRaf = requestAnimationFrame(step);
}
