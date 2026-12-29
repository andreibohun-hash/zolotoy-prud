/* Один палец: веди — джойстик под пальцем, тап — бомбочка, тап по медальону — сорт. Мышь ведёт так же, клавиши — WASD, пробел, 1–5. */
export function createInput(el, app, on) {   // on: { bomb(), pick(i), medal(x, y) → сорт | null, any() }
  const I = { x: 0, z: 0, down: false, sx: 0, sy: 0, px: 0, py: 0, on: true, moved: false }, keys = {}, R = 52, DEAD = 7; let id = null, t0 = 0, med = null, moved = false;
  const at = e => { const r = app.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  el.addEventListener('pointerdown', e => { on.any(); if (!I.on) return; const [x, y] = at(e);
    if (id !== null) { if (e.pointerId !== id) on.bomb(); return; }            // второй палец — бомбочка, не отпуская первого
    if (e.button === 2) { on.bomb(); return; }
    id = e.pointerId; try { el.setPointerCapture(id); } catch {} t0 = performance.now(); med = on.medal(x, y); moved = false; I.down = true; I.moved = false; I.sx = I.px = x; I.sy = I.py = y; });
  el.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const [x, y] = at(e); I.px = x; I.py = y; let dx = x - I.sx, dy = y - I.sy, d = Math.hypot(dx, dy);
    if (!moved && d > DEAD) { moved = I.moved = true; } if (!moved) return;
    if (d > R) { const k = (d - R) / d; I.sx += dx * k; I.sy += dy * k; dx -= dx * k; dy -= dy * k; d = R; }   // палец ушёл дальше — основание едет следом: разворот сразу
    const f = Math.min(1, Math.max(0, d - 4) / (R * .62)); I.x = d ? dx / d * f : 0; I.z = d ? dy / d * f : 0; });
  const up = e => { if (e.pointerId !== id) return; id = null; I.down = false; I.x = I.z = 0; const dt = performance.now() - t0; if (e.type === 'pointerup' && !moved && I.on) { if (med !== null) on.pick(med); else if (dt < 320) on.bomb(); } med = null; };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
  el.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => { if (e.repeat) return; keys[e.code] = 1; if (!I.on) return; if (e.code === 'Space') { e.preventDefault(); on.any(); on.bomb(); } if (/^Digit[1-5]$/.test(e.code)) on.pick(-(+e.code[5])); });
  addEventListener('keyup', e => { keys[e.code] = 0; }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; });
  I.read = out => { let x = I.x, z = I.z; const kx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), kz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0); if (kx || kz) { const l = Math.hypot(kx, kz); x = kx / l; z = kz / l; } if (!I.on) x = z = 0; out.x = x; out.z = z; };
  I.release = () => { id = null; I.down = false; I.x = I.z = 0; };
  return I;
}
