/* Два больших пальца. Левая часть экрана — джойстик под пальцем: вперёд, назад, вбок. Правая — взгляд, и только взгляд: монеты под пальцем
   движение не перехватывают. Кнопка справа берёт монету перед глазами, удержание — одну за другой; не отпуская кнопку, можно поворачиваться.
   Короткий тап где угодно — «иди туда» или «возьми это». Мышь: по монетам — вести, по остальному — смотреть. Клавиши: WASD, стрелки, E или пробел — взять. */
export function createInput(el, stage, btn, on) {   // on: { any, down(x, y) → 'rake' | null, rake(x, y), grab(сначала), tap(x, y), look(dx, dy), hover(x, y) }
  const I = { on: true, f: 0, s: 0, turn: 0, raking: false, stick: false, hold: false }, keys = {}, P = new Map(), R = 48, TAP = 9, ZONE = .42, app = stage.app;
  const base = document.createElement('div'), knob = document.createElement('i'); base.className = 'stick'; base.append(knob); app.append(base); if (matchMedia('(pointer:coarse)').matches) base.classList.add('touch');
  const at = stage.at, rest = () => { const s = I.safe || { l: 0, b: 0 }; return [s.l + 96, stage.H - s.b - 92]; };
  const drawStick = p => { base.classList.toggle('on', !!p); const [x, y] = p ? [p.x0, p.y0] : rest(); base.style.transform = `translate(${x}px,${y}px)`; knob.style.transform = p ? `translate(${p.x - x}px,${p.y - y}px)` : ''; };
  /* быстрый взмах поворачивает дальше медленного: и прицелиться можно, и развернуться одним движением */
  const turnBy = (p, dx, dy, ts) => { const v = Math.hypot(dx, dy) / Math.max(4, ts - p.ts), g = 1 + Math.min(1, Math.max(0, (v - .35) / 1.1)) * .9; p.ts = ts; on.look(dx * g, dy * g); };
  el.addEventListener('pointerdown', e => { on.any(); if (!I.on) return; e.preventDefault(); const [x, y] = at(e), mouse = e.pointerType === 'mouse', p = { x0: x, y0: y, x, y, t: performance.now(), ts: e.timeStamp, far: 0, role: 'look' }; try { el.setPointerCapture(e.pointerId); } catch {}
    if (!mouse) { base.classList.add('touch'); if (x < stage.W * ZONE && ![...P.values()].some(q => q.role === 'stick')) p.role = 'stick'; } else if (e.button === 0 && on.down(x, y) === 'rake') p.role = 'rake'; P.set(e.pointerId, p); if (p.role === 'stick') drawStick(p); });
  el.addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse' && I.on) on.hover(...at(e)); return; } const [x, y] = at(e), dx = x - p.x, dy = y - p.y; p.x = x; p.y = y; p.far = Math.max(p.far, Math.hypot(x - p.x0, y - p.y0));
    if (p.role === 'stick') { const ex = x - p.x0, ey = y - p.y0, d = Math.hypot(ex, ey); if (d > R) { p.x0 += ex * (1 - R / d); p.y0 += ey * (1 - R / d); } drawStick(p); } else if (p.role === 'look' && (p.far > TAP || p.moved)) { p.moved = true; turnBy(p, dx, dy, e.timeStamp); } });
  const up = e => { const p = P.get(e.pointerId); if (!p) return; P.delete(e.pointerId); if (p.role === 'stick') drawStick(null); if (e.type === 'pointerup' && I.on && p.far <= TAP && performance.now() - p.t < 420 && p.role !== 'rake') on.tap(p.x, p.y, p.role); };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up); el.addEventListener('contextmenu', e => e.preventDefault());
  /* кнопка «взять»: держишь — берёт, ведёшь этим же пальцем — смотришь */
  let b = null; const drop = () => { b = null; I.hold = false; btn.classList.remove('down'); };
  btn.addEventListener('pointerdown', e => { on.any(); if (!I.on) return; e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch {} const [x, y] = at(e); b = { x, y, x0: x, y0: y, ts: e.timeStamp, id: e.pointerId, moved: false }; I.hold = true; btn.classList.add('down'); on.grab(true); });
  btn.addEventListener('pointermove', e => { if (!b || b.id !== e.pointerId) return; const [x, y] = at(e); if (!b.moved && Math.hypot(x - b.x0, y - b.y0) < 10) return; if (b.moved) turnBy(b, x - b.x, y - b.y, e.timeStamp); else b.ts = e.timeStamp; b.moved = true; b.x = x; b.y = y; });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(t, e => { if (b && b.id === e.pointerId) drop(); });
  addEventListener('keydown', e => { if (e.repeat) return; keys[e.code] = 1; if (I.on && (e.code === 'KeyE' || e.code === 'Space')) { e.preventDefault(); on.any(); } }); addEventListener('keyup', e => { keys[e.code] = 0; }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
  const curve = v => Math.sign(v) * Math.min(1, Math.max(0, Math.abs(v) - .14) / .72);
  /* раз в кадр */
  I.read = (out) => {
    let f = 0, s = 0, turn = 0; I.raking = I.stick = false;
    for (const p of P.values()) if (p.role === 'stick') { I.stick = true; f -= curve((p.y - p.y0) / R); s += curve((p.x - p.x0) / R); } else if (p.role === 'rake') { I.raking = true; on.rake(p.x, p.y); const w = stage.W, m = w * .1, k = p.x < m ? (m - p.x) / m : p.x > w - m ? -(p.x - w + m) / m : 0; if (p.far > TAP) turn += k * .55; }
    f += (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0); s += (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0); turn += (keys.ArrowLeft ? .8 : 0) - (keys.ArrowRight ? .8 : 0);
    const e = !!(keys.KeyE || keys.Space); if (e || I.hold) { I.raking = true; on.grab(e && !I.key && !I.hold); } I.key = e;
    if (!I.on) f = s = turn = 0; out.f = f; out.s = s; out.turn = Math.max(-1, Math.min(1, turn));
  };
  I.release = () => { base.classList.toggle('off', !I.on); P.clear(); drop(); drawStick(null); I.raking = I.stick = false; }; I.place = safe => { I.safe = safe; drawStick(null); }; return I;
}
