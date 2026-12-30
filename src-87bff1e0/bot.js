/* Игрок-робот для симулятора и проверок: ходит, берёт, раскладывает теми же вызовами, что и палец.
   style: 'mix' — берёт что ближе и обходит колбы; 'sort' — набирает лоток одним сортом. hand — секунд на одну монету. */
import { FLOOR } from './sort.js';
import { HALL as H, TYPES } from './cfg.js';
export function createBot(S, { style = 'sort', hand = .24, think = .45, ad = false } = {}) {
  if (ad) S.addSlots();
  let wait = 0, plan = null, want = -1; const B = { style };
  const nearest = (k, r = 99) => { let b = -1, bd = r; for (let i = 0; i < S.N; i++) if (S.st[i] === FLOOR && (k < 0 || S.type[i] === k)) { const d = S.dist(S.x[i], S.z[i]); if (d < bd) { bd = d; b = i; } } return b; };
  const pickType = () => { let best = -1, bv = -1; for (let k = 0; k < TYPES.length; k++) { let n = 0, d = 0; S.near(S.p.x, S.p.z, 3.4, i => { if (S.type[i] === k) n++; }); if (!n) { const i = nearest(k); if (i < 0) continue; d = S.dist(S.x[i], S.z[i]); } const v = Math.min(n, S.cap()) + .5 - d * .3; if (v > bv) { bv = v; best = k; } } return best; };
  B.step = dt => {
    if (S.done) return; if ((wait -= dt) > 0 || S.goal) return; const seated = S.tray.every(i => S.st[i] === 2);
    if (S.carry >= 0) { S.go({ kind: 'shelf', n: S.carry }); wait = .2; return; }
    if (!S.tray.length) { plan = null; for (const f of S.finds) if (!f.st && S.around(f) === 0 && S.dist(f.x, f.z) < 5) { if (S.dist(f.x, f.z) < H.REACH + f.r) S.takeFind(f.n); else S.go({ kind: 'find', n: f.n }); wait = think; return; } }
    if (plan === 'pour' && S.tray.length) { const s = S.silos.filter(q => S.onTray(q.type)).sort((a, b) => S.dist(a.x, a.z) - S.dist(b.x, b.z))[0]; if (S.dist(s.x, s.z) < H.POUR_R && S.facing(s.x, s.z, H.POUR_A)) { wait = .1; return; } S.go({ kind: 'silo', n: S.silos.indexOf(s) }); wait = think * .5; return; } if (plan === 'pour') { plan = null; wait = think; return; }
    if (S.full()) { if (seated) plan = 'pour'; return; }
    if (style === 'sort' && !S.tray.length) want = pickType(); const k = style === 'sort' ? want : -1; let i = nearest(k, H.REACH - .05); if (i >= 0) { S.take(i); wait = hand; return; }
    i = nearest(k); if (i < 0) { if (S.tray.length) plan = 'pour'; else { const f = S.finds.find(q => !q.st); if (f) { S.go({ kind: 'find', n: f.n }); wait = think; } else if (S.giant && S.giant.open) S.finish(); } return; }
    if (S.tray.length >= S.cap() - 1 && S.dist(S.x[i], S.z[i]) > 5) { plan = 'pour'; return; } S.go({ kind: 'coin', i }); wait = think * .4;
  };
  return B;
}
