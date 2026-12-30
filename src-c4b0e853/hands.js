/* Руки барона и лоток перед глазами. Руки — из самой модели барона: берём только рукава сетки, кости ставим сами.
   Здесь же полёт монет с пола на лоток и с лотка в колбу и вещь, которую несут двумя руками. */
import * as THREE from 'three';
import { HALL as H, TYPES } from './cfg.js';
import { LIFT, thick } from './sort.js';
import { plain } from './carpet.js';
import { LOOK } from './coins.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, ease = k => k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const TS = .8, CS = .0335 / H.R * TS, PX = .077, PZ = .076;                              // монета на лотке: масштаб и шаг гнёзд
const ORDER = [[0, 2], [0, 3], [0, 1], [0, 4], [0, 0], [0, 5], [1, 2], [1, 3], [1, 1], [1, 4], [1, 0], [1, 5]], SLOT = ORDER.map(([r, c]) => new V3((c - 2.5) * PX, .011, (r - .5) * PZ));   // два ряда по шесть: лоток низкий, пола видно больше

export async function createHands(stage, kit, duck, env) {
  const { scene } = stage, rig = new THREE.Group(); rig.visible = false; scene.add(rig); const O = { rig };
  const tl = new THREE.TextureLoader(), tex = async f => { const t = await tl.loadAsync(f); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  const [velvetT, woodT] = await Promise.all([tex('assets/ui/velvet.webp'), tex('assets/vault/walnut.webp')]);

  /* ── лоток нумизмата: орех, латунный кант, бархат с гнёздами ── */
  const tray = new THREE.Group(), W = .499, D = .188; tray.scale.setScalar(TS); rig.add(tray);
  const rr = (w, h, r) => { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; };
  const flat = (g, y) => { g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g; }, std = o => new THREE.MeshStandardMaterial({ envMap: env, ...o });
  const wood = std({ map: woodT, color: '#d8a878', roughness: .42, metalness: 0, envMapIntensity: .7 }), brass = std({ color: '#d59a3a', roughness: .32, metalness: .95, envMapIntensity: 1.1 }), velvet = std({ map: velvetT, color: '#c98a90', roughness: .95, metalness: 0, envMapIntensity: .3 }), pit = std({ color: '#2a060e', roughness: 1, metalness: 0, envMapIntensity: .15 });
  { const outer = rr(W + .03, D + .03, .034); outer.holes.push(new THREE.Path(rr(W - .004, D - .004, .02).getPoints(10))); const g = new THREE.ExtrudeGeometry(outer, { depth: .018, bevelEnabled: true, bevelThickness: .004, bevelSize: .004, bevelSegments: 3, curveSegments: 10 }), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 3, u.getY(i) * 3); tray.add(new THREE.Mesh(flat(g, .002), wood)); }
  { const s = rr(W + .002, D + .002, .023); s.holes.push(new THREE.Path(rr(W - .010, D - .010, .018).getPoints(10))); tray.add(new THREE.Mesh(flat(new THREE.ExtrudeGeometry(s, { depth: .021, bevelEnabled: true, bevelThickness: .0015, bevelSize: .0015, bevelSegments: 2, curveSegments: 10 }), .003), brass)); }
  { const g = new THREE.ShapeGeometry(rr(W, D, .022), 8), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 4, u.getY(i) * 4); tray.add(new THREE.Mesh(flat(g, .008), velvet)); const b = new THREE.Mesh(new THREE.BoxGeometry(W, .012, D), wood); b.position.y = .0; tray.add(b); }
  const ringG = new THREE.TorusGeometry(.0365, .0017, 6, 40).rotateX(Math.PI / 2), rings = new THREE.InstancedMesh(ringG, brass, 12), pits = new THREE.InstancedMesh(new THREE.CircleGeometry(.0362, 36).rotateX(-Math.PI / 2), pit, 12), rk = new Float32Array(12), M = new THREE.Matrix4(), one = new V3(1, 1, 1), I4 = new Q4(); rings.frustumCulled = pits.frustumCulled = false; tray.add(rings, pits);
  const cc = new THREE.Color(), setRings = () => { for (let k = 0; k < 12; k++) { const s = Math.max(.0001, rk[k] * (1 + Math.sin(rk[k] * Math.PI) * .35)), p = .8 + .2 * rk[k]; one.set(p, p, p); tmp.copy(SLOT[k]); tmp.y = .0085; pits.setMatrixAt(k, M.compose(tmp, I4, one)); pits.setColorAt(k, cc.setScalar(1 + (1 - rk[k]) * 1.1)); one.set(s, s, s); tmp.y = .0095; rings.setMatrixAt(k, M.compose(tmp, I4, one)); } rings.instanceMatrix.needsUpdate = pits.instanceMatrix.needsUpdate = pits.instanceColor.needsUpdate = true; };

  /* ── руки ── */
  const src = duck.mesh, sk = src.skeleton, ARM = /^(arm|fore|hand|fin)[LR]$/, arms = {}, bones = [], tmp = new V3(), rest = {}; sk.bones.forEach((b, i) => { const e = sk.boneInverses[i].elements; rest[b.name] = new V3(-e[12], -e[13], -e[14]); });
  { const chest = new THREE.Bone(); chest.name = 'chest'; const body = new THREE.Group(); body.add(chest); rig.add(body); arms.chest = chest; arms.body = body; for (const b of sk.bones) if (ARM.test(b.name)) { const n = new THREE.Bone(); n.name = b.name; arms[b.name] = n; } const par = { arm: 'chest', fore: 'arm', hand: 'fore', fin: 'hand' };
    for (const n in arms) if (ARM.test(n)) { const s = n.slice(-1), p = par[n.slice(0, -1)], q = p === 'chest' ? p : p + s; arms[q].add(arms[n]); arms[n].position.copy(rest[n]).sub(rest[q]); }
    const inv = sk.bones.map((b, i) => ARM.test(b.name) ? sk.boneInverses[i].clone() : new THREE.Matrix4().makeTranslation(-rest.chest.x, -rest.chest.y, -rest.chest.z)); for (const b of sk.bones) bones.push(ARM.test(b.name) ? arms[b.name] : chest);
    const g0 = src.geometry, g = g0.clone(), si = g0.attributes.skinIndex, sw = g0.attributes.skinWeight, on = i => { let w = 0; for (let k = 0; k < 4; k++) if (ARM.test(sk.bones[si.getComponent(i, k)].name)) w += sw.getComponent(i, k); return w > .35; }, keep = [], ix = g0.index; for (let i = 0; i < ix.count; i += 3) if (on(ix.getX(i)) && on(ix.getX(i + 1)) && on(ix.getX(i + 2))) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); g.setIndex(keep);
    const am = src.material.clone(); am.onBeforeCompile = src.material.onBeforeCompile; am.customProgramCacheKey = src.material.customProgramCacheKey; am.color.setScalar(.74); am.envMapIntensity = .5;   // вблизи и под солнцем перо выгорает в белое
    const m = new THREE.SkinnedMesh(g, am); m.frustumCulled = false; body.add(m); m.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4()); arms.mesh = m; arms.body.scale.setScalar(1.12); }
  const side = { L: 1, R: -1 }, dU = {}, dF = {}, L1 = {}, L2 = {}; for (const s of ['L', 'R']) { dU[s] = arms['fore' + s].position.clone(); L1[s] = dU[s].length(); dU[s].normalize(); dF[s] = arms['hand' + s].position.clone(); L2[s] = dF[s].length(); dF[s].normalize(); }
  const basis = (f, p, m = new THREE.Matrix4()) => { const z = f.clone().normalize(), y = p.clone().addScaledVector(z, -p.dot(z)).normalize(), x = new V3().crossVectors(y, z); return new Q4().setFromRotationMatrix(m.makeBasis(x, y, z)); };
  const q1 = new Q4(), q2 = new Q4(), q3 = new Q4(), va = new V3(), vb = new V3(), vc = new V3(), restHand = {}; for (const s of ['L', 'R']) { const f = arms['fin' + s].position.clone(), p = new V3(-side[s] * .68, -.74, 0); restHand[s] = basis(f, p).invert(); }
  /* кисть: w — запястье, f — куда пальцы, p — куда ладонь; всё в осях rig (x вправо, −z вперёд). Левая рука модели — слева на экране */
  function reach(s, w, f, p, curl) {
    const sh = arms['arm' + s], fo = arms['fore' + s], ha = arms['hand' + s]; arms.body.updateMatrixWorld(true); va.copy(w); rig.localToWorld(va); arms.chest.worldToLocal(va); va.sub(sh.position); const d = va.length(), k = Math.max(1, d / ((L1[s] + L2[s]) * .985)), a = L1[s] * k, b = L2[s] * k, dir = va.clone().normalize(); vb.set(side[s] * .75, -.75, .35); vb.addScaledVector(dir, -vb.dot(dir)).normalize(); const c = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), h = Math.sqrt(1 - c * c); vc.copy(dir).multiplyScalar(a * c).addScaledVector(vb, a * h);
    q1.setFromUnitVectors(dU[s], tmp.copy(vc).normalize()); sh.quaternion.copy(q1); fo.position.copy(dU[s]).multiplyScalar(a); va.sub(vc).normalize(); q2.copy(q1).invert(); va.applyQuaternion(q2); fo.quaternion.setFromUnitVectors(dF[s], va); ha.position.copy(dF[s]).multiplyScalar(b);
    q3.copy(basis(f, p)).multiply(restHand[s]); arms.body.getWorldQuaternion(q2); q2.premultiply(rig.getWorldQuaternion(new Q4()).invert()); q3.premultiply(q2.invert()); q2.copy(sh.quaternion).multiply(fo.quaternion).invert(); ha.quaternion.copy(q2.multiply(q3)); arms['fin' + s].quaternion.setFromAxisAngle(va.set(0, 0, 1), side[s] * -curl);
  }

  /* ── монеты в воздухе и на лотке ── */
  const mats = LOOK.map((l, k) => { const m = kit.mats[k]; return new THREE.MeshStandardMaterial({ color: l.color, metalness: l.metalness, roughness: l.roughness + .04, envMapIntensity: l.env, map: m.map, normalMap: m.normalMap, emissive: k > 2 ? new THREE.Color(l.color).multiplyScalar(.16) : '#000' }); });
  const inst = TYPES.map((_, k) => { const m = new THREE.InstancedMesh(plain(kit.geo[k][0]), mats[k], 40); m.count = 0; m.frustumCulled = false; scene.add(m); return m; }), put = (k, p, q, s) => { const m = inst[k]; if (m.count >= 40) return; m.setMatrixAt(m.count++, M.compose(p, q, one.set(s, s, s))); };
  O.setEnv = e => { for (const m of mats) { m.envMap = e; m.needsUpdate = true; } };
  const from = new Map(), pour = [], bounce = new Float32Array(12), yawR = new Float32Array(4096).map((_, i) => (i * 2.399) % 6.283); let S = null, up = 0, carryK = 0, held = null, drop = null;
  O.attach = s => { S = s; from.clear(); pour.length = 0; held = drop = null; up = 0; carryK = 0; for (let k = 0; k < 12; k++) rk[k] = k < s.cap() ? 1 : 0; setRings(); };
  O.grab = (i, y) => { const nx = -S.gx[i], nz = -S.gz[i], n = new V3(nx, 1, nz).normalize(), q = new Q4().setFromUnitVectors(new V3(0, 1, 0), n).multiply(new Q4().setFromAxisAngle(new V3(0, 1, 0), S.a[i])); from.set(i, { p: new V3(S.x[i], y, S.z[i]), q }); };
  O.seat = i => { bounce[S.slot[i]] = 1; };
  O.toss = (i, s) => { const w = slotWorld(S.slot[i], new V3()), a = Math.random() * 6.283, r = Math.random() * .34; pour.push({ i, k: S.type[i], p: w, q: tray.getWorldQuaternion(new Q4()), e: new V3(s.x + Math.cos(a) * r, 2.86, s.z + Math.sin(a) * r), ax: new V3(Math.random() - .5, .2, Math.random() - .5).normalize(), w: 9 + Math.random() * 6 }); };
  O.lift = (n, root) => { held = { n, root, t: 0, p: root.position.clone(), q: root.quaternion.clone(), s: 1 }; };
  O.put = (n, x, y, z, yaw, done) => { if (!held) return done(); drop = { ...held, t: 0, p: held.root.position.clone(), q: held.root.quaternion.clone(), s0: held.root.scale.x, e: new V3(x, y, z), qe: new Q4().setFromAxisAngle(new V3(0, 1, 0), yaw), done }; held = null; };
  const slotWorld = (k, o) => tray.localToWorld(o.copy(SLOT[k])); O.trayPos = o => slotWorld(0, o);

  const GRIP = { x: .08, y: .06, z: .03 }; const tp = new V3(), tq = new Q4(), eu = new THREE.Euler(), lag = { x: 0, y: 0 }, py = { yaw: 0, pitch: 0 }, wrist = new V3(), fd = new V3(), pd = new V3();
  O.update = (dt, cam, st) => {   // st: { yaw, pitch, bob, v, show }
    for (const m of inst) m.count = 0; if (!S || !st.show) { rig.visible = false; for (const m of inst) m.visible = false; return; } rig.visible = true;
    let dy = st.yaw - py.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const dp = st.pitch - py.pitch; py.yaw = st.yaw; py.pitch = st.pitch; lag.x += (clamp(dy / Math.max(dt, .004) * .020, -.05, .05) - lag.x) * (1 - Math.exp(-dt * 9)); lag.y += (clamp(-dp / Math.max(dt, .004) * .012, -.03, .03) - lag.y) * (1 - Math.exp(-dt * 9));
    up += (1 - up) * (1 - Math.exp(-dt * 5)); const carry = S.carry >= 0 || drop ? 1 : 0; carryK += (carry - carryK) * (1 - Math.exp(-dt * 11)); const fit = Math.tan(cam.fov * Math.PI / 360) / .7265;
    rig.position.copy(cam.position); rig.quaternion.copy(cam.quaternion); const by = Math.sin(st.bob * 2) * .006 * Math.min(1, st.v / 2), bx = Math.cos(st.bob) * .006 * Math.min(1, st.v / 2), y0 = -.335 * fit - (1 - up) * .32;
    tray.position.set(bx + lag.x, y0 + by + lag.y - carryK * .34, -.62); tray.rotation.set(.60, -lag.x * 1.2, -lag.x * 1.5); let rd = false; const cap = S.cap(); for (let k = 0; k < 12; k++) { const g = k < cap ? 1 : 0; if (rk[k] !== g) { rk[k] = Math.min(1, rk[k] + dt * 3); rd = true; } } if (rd) setRings();
    rig.updateMatrixWorld(true);
    arms.body.position.set(0, -.36 - rest.chest.y * 1.12 - (1 - up) * .3, .10); arms.body.rotation.set(0, Math.PI, 0);
    /* хват: пальцы под лотком, большой палец сверху на канте; с вещью — ладони по бокам */
    for (const s of ['L', 'R']) { const X = side[s]; wrist.set(X * .309, -.016, .06); tray.localToWorld(wrist); rig.worldToLocal(wrist); wrist.x += X * GRIP.x; wrist.y += GRIP.y; wrist.z += GRIP.z; fd.set(-X * .62, -.05, -.78); pd.set(-X * .25, .95, .12).applyEuler(tray.rotation); if (carryK > .01) { vc.set(X * .27, y0 + .02 + by, -.62); wrist.lerp(vc, carryK); fd.lerp(va.set(-X * .25, .1, -.95), carryK); pd.lerp(vb.set(-X, .25, 0), carryK); }  reach(s, wrist, fd, pd, .15); }
    for (let k = 0; k < 12; k++) bounce[k] = Math.max(0, bounce[k] - dt * 4.5); tray.getWorldQuaternion(tq);
    for (const i of S.tray) { const k = S.slot[i], ty = S.type[i]; slotWorld(k, tp); q1.setFromAxisAngle(va.set(0, 1, 0), yawR[i & 4095]); q2.copy(tq).multiply(q1);
      if (S.st[i] === LIFT && from.has(i)) { const f = from.get(i), t = S.t[i], e = ease(clamp(t * 1.04)), s = 1 + (CS - 1) * Math.pow(clamp(t), .8); tmp.lerpVectors(f.p, tp, e); tmp.y += Math.sin(Math.PI * Math.min(1, t)) * .32 * (1 - t * .4); q3.setFromAxisAngle(va.set(Math.cos(i), 0, Math.sin(i)), Math.sin(t * Math.PI) * 2.6); q1.copy(f.q).slerp(q2, Math.min(1, e * 1.2)).premultiply(q3); put(ty, tmp, q1, s); }
      else { from.delete(i); const b = bounce[k], n = va.set(0, 1, 0).applyQuaternion(tq); tp.addScaledVector(n, (thick(ty) * CS - .0105) * .5 + Math.sin(b * Math.PI) * .012); put(ty, tp, q2, CS * (1 + Math.sin(b * Math.PI) * .12)); } }
    for (let j = pour.length - 1; j >= 0; j--) { const f = pour[j], t = clamp(S.t[f.i]); if (S.st[f.i] === 4) { pour.splice(j, 1); continue; } const e = t, s = CS + (.82 - CS) * Math.min(1, t * 2.2); tmp.lerpVectors(f.p, f.e, e); tmp.y += Math.sin(Math.PI * t) * .75 + t * (1 - t) * .7; q1.setFromAxisAngle(f.ax, f.w * t).multiply(f.q); put(f.k, tmp, q1, s); }
    for (const m of inst) { m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; }
    if (held) { held.t = Math.min(1, held.t + dt / .55); const f = S.finds[held.n], s = .165 / Math.max(f.r, f.h * .5), e = ease(held.t); tp.set(0, y0 - .06 + by, -.70); rig.localToWorld(tp); tq.copy(rig.quaternion).multiply(q1.setFromEuler(eu.set(.42, 0, 0))); held.root.position.lerpVectors(held.p, tp, e); held.root.position.y += Math.sin(Math.PI * held.t) * .35; held.root.quaternion.copy(held.q).slerp(tq, e); held.root.scale.setScalar(1 + (s - 1) * e); }
    if (drop) { drop.t = Math.min(1, drop.t + dt / .5); const e = ease(drop.t); drop.root.position.lerpVectors(drop.p, drop.e, e); drop.root.position.y += Math.sin(Math.PI * drop.t) * .4; drop.root.quaternion.copy(drop.q).slerp(drop.qe, e); drop.root.scale.setScalar(drop.s0 + (1 - drop.s0) * e); if (drop.t >= 1) { const d = drop; drop = null; d.done(); } }
  };
  O.dx = 0; O.tray = tray; O.arms = arms; O.hide = () => { rig.visible = false; for (const m of inst) m.visible = false; }; return O;
}
