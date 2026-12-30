/* Пальцы. По монетам — веди, и они прыгают на лоток одна за другой. Внизу экрана — джойстик под пальцем: вперёд и поворот.
   По стенам — осмотр. Короткий тап — «иди туда»: к монете, к колбе, к постаменту. Пальцев может быть несколько сразу.
   Мышь — то же самое, клавиши: WASD, стрелки, E — взять то, что перед глазами. */
export function createInput(el, app, on) {   // on: { any, down(x, y) → 'rake' | null, rake(x, y, сначала), tap(x, y), look(dx, dy), hover(x, y) }
  const I = { on: true, f: 0, s: 0, turn: 0, raking: false, stick: false }, keys = {}, P = new Map(), R = 50, TAP = 9, ZONE = .7;
  const base = document.createElement('div'), knob = document.createElement('i'); base.className = 'stick'; base.append(knob); app.append(base);
  const at = e => { const r = app.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const drawStick = p => { base.classList.toggle('on', !!p); if (p) { base.style.transform = `translate(${p.x0}px,${p.y0}px)`; knob.style.transform = `translate(${p.x - p.x0}px,${p.y - p.y0}px)`; } };
  el.addEventListener('pointerdown', e => { on.any(); if (!I.on) return; e.preventDefault(); const [x, y] = at(e), mouse = e.pointerType === 'mouse', p = { x0: x, y0: y, x, y, t: performance.now(), far: 0, role: 'look' }; try { el.setPointerCapture(e.pointerId); } catch {}
    if (!mouse && y > app.clientHeight * ZONE && ![...P.values()].some(q => q.role === 'stick')) p.role = 'stick'; else if (on.down(x, y) === 'rake') p.role = 'rake'; P.set(e.pointerId, p); if (p.role === 'stick') drawStick(p); });
  el.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse' && I.on) on.hover(...at(e)); return; } const [x, y] = at(e), dx = x - p.x, dy = y - p.y; p.x = x; p.y = y; p.far = Math.max(p.far, Math.hypot(x - p.x0, y - p.y0));
    if (p.role === 'stick') { let ex = x - p.x0, ey = y - p.y0; const d = Math.hypot(ex, ey); if (d > R) { p.x0 += ex * (1 - R / d); p.y0 += ey * (1 - R / d); } drawStick(p); } else if (p.role === 'look' && (p.far > TAP || p.moved)) { p.moved = true; on.look(dx, dy); } });
  const up = e => { const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId); if (p.role === 'stick') drawStick(null); if (e.type === 'pointerup' && I.on && p.far <= TAP && performance.now() - p.t < 420 && p.role !== 'rake') on.tap(p.x, p.y, p.role); };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up); el.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => { if (e.repeat) return; keys[e.code] = 1; if (I.on && (e.code === 'KeyE' || e.code === 'Space')) { e.preventDefault(); on.any(); } }); addEventListener('keyup', e => { keys[e.code] = 0; }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
  const curve = v => Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - .12) / .78);
  /* раз в кадр */
  I.read = (out, dt) => {
    let f = 0, s = 0, turn = 0; I.raking = I.stick = false;
    for (const p of P.values()) if (p.role === 'stick') { I.stick = true; const x = (p.x - p.x0) / R, y = (p.y - p.y0) / R; f += -curve(y); turn += -curve(x) * Math.abs(curve(x)) ** .5; } else if (p.role === 'rake') { I.raking = true; on.rake(p.x, p.y); const w = app.clientWidth, m = w * .13, k = p.x < m ? (m - p.x) / m : p.x > w - m ? -(p.x - w + m) / m : 0; if (p.far > TAP) turn += k * .55; }
    f += (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0); s += (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0); turn += (keys.ArrowLeft ? .8 : 0) - (keys.ArrowRight ? .8 : 0); const e = keys.KeyE || keys.Space; if (e) { I.raking = true; on.rake(app.clientWidth / 2, app.clientHeight * .46, !I.key); } I.key = e;
    if (!I.on) f = s = turn = 0; out.f = f; out.s = s; out.turn = Math.max(-1, Math.min(1, turn));
  };
  I.release = () => { P.clear(); drawStick(null); I.raking = I.stick = false; }; return I;
}
