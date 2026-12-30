/* Ковёр монет на экране: каждая монета ядра sort.js — один инстанс. Оседает, подпрыгивает под ногами, темнеет под соседками. */
import * as THREE from 'three';
import { HALL as H, TYPES, GOLD } from './cfg.js';
import { FLOOR } from './sort.js';

export function createCarpet(stage, kit) {
  const { mats, geo } = kit, group = new THREE.Group(); group.visible = false; stage.scene.add(group); const CAPN = 1100;
  const layers = TYPES.map((_, k) => geo[k].map(g => { const b = new THREE.InstancedInterleavedBuffer(new Float32Array(CAPN * 8), 8, 1); b.setUsage(THREE.DynamicDrawUsage); const q = g.clone(); q.instanceCount = 0; q.setAttribute('iPos', new THREE.InterleavedBufferAttribute(b, 4, 0)); q.setAttribute('iRot', new THREE.InterleavedBufferAttribute(b, 4, 4)); const m = new THREE.Mesh(q, mats[k]); m.frustumCulled = false; m.receiveShadow = true; group.add(m); return { m, b, a: b.array, n: 0, g: q }; }));

  /* мягкая тень под монетами на полу: без неё они парят */
  const bg = new THREE.InstancedBufferGeometry(), bp = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); bg.setAttribute('position', bp.attributes.position); bg.setIndex(bp.index); const bb = new THREE.InstancedBufferAttribute(new Float32Array(3000 * 4), 4); bb.setUsage(THREE.DynamicDrawUsage); bg.setAttribute('iB', bb); bg.instanceCount = 0;
  const blob = new THREE.Mesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 iB; varying vec2 u; varying float a; void main(){ u = position.xz; a = iB.w; vec4 p = modelViewMatrix * vec4(iB.x + position.x * iB.z, .006, iB.y + position.z * iB.z, 1.); gl_Position = projectionMatrix * p; }', fragmentShader: 'varying vec2 u; varying float a; void main(){ float r = length(u); gl_FragColor = vec4(.02, .012, .004, a * smoothstep(1., .52, r)); }' })); blob.frustumCulled = false; blob.renderOrder = -1; group.add(blob);

  /* монета-великан под ковром */
  const gm = mats[GOLD].clone(); gm.onBeforeCompile = () => {}; gm.customProgramCacheKey = () => 'giant'; gm.normalScale.set(1.25, 1.25); gm.roughness = .3; const gg = plain(geo[GOLD][0]), giant = new THREE.Mesh(gg, gm); giant.castShadow = giant.receiveShadow = true; group.add(giant); const gsh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ float r = length(u); gl_FragColor = vec4(.02, .012, .004, .8 * smoothstep(1., .84, r)); }' })); gsh.renderOrder = -2; gsh.position.y = .004; group.add(gsh);

  let S = null, N = 0, cy, cx2, cz2, sh, hop, hv, glow, moving; const O = { group, giant, near: 1 };
  O.attach = s => { S = s; N = s.N; cy = Float32Array.from(s.y); cx2 = Float32Array.from(s.gx); cz2 = Float32Array.from(s.gz); sh = new Float32Array(N).fill(-1); hop = new Float32Array(N); hv = new Float32Array(N); glow = new Float32Array(N); moving = new Uint8Array(N).fill(1); const g = s.giant; giant.visible = gsh.visible = !!g; if (g) { giant.scale.set(g.r / H.R, g.h / H.T, g.r / H.R); giant.position.set(g.x, g.h / 2, g.z); giant.rotation.set(0, .4, 0); gsh.position.set(g.x, .004, g.z); gsh.scale.setScalar(g.r * 1.13); } };
  O.setEnv = e => { gm.envMap = e; gm.needsUpdate = true; };
  /* толкнуть монеты у точки: шаг, соседки взятой, приземление вещи */
  O.kick = (x, z, r, k) => { S.near(x, z, r, i => { const d = Math.hypot(S.x[i] - x, S.z[i] - z) / r; hv[i] = Math.max(hv[i], k * (1 - d * .7) * (.5 + Math.random() * .7)); moving[i] = 1; }); };
  O.glow = (i, k = 1) => { glow[i] = Math.max(glow[i], k); };

  /* светлый ободок вокруг монеты, которую возьмёт кнопка */
  const mark = new THREE.Mesh(new THREE.RingGeometry(H.R * 1.06, H.R * 1.3, 44).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3cf', transparent: true, opacity: .95, depthWrite: false })), up = new THREE.Vector3(0, 1, 0), mn = new THREE.Vector3(); mark.visible = false; mark.renderOrder = 3; group.add(mark); let mi = -1, mk = 0;
  O.mark = i => { if (i !== mi) { mi = i; mk = 0; } mark.visible = i >= 0 && !!S; };
  O.update = (dt, cam, yaw) => {
    if (!group.visible || !S) return; const e = cam.matrixWorld.elements, px = cam.position.x, py = cam.position.y, pz = cam.position.z, fx = -e[8], fy = -e[9], fz = -e[10], kp = 1 - Math.exp(-dt * 16), kg = Math.exp(-dt * 3.2), th = Math.tan(cam.fov * Math.PI / 360) * Math.hypot(1, cam.aspect) + .12; let nb = 0;
    for (const p of layers) for (const l of p) l.n = 0;
    for (let i = 0; i < N; i++) {
      if (S.st[i] !== FLOOR) continue; const dx = S.x[i] - px, dy = cy[i] - py, dz = S.z[i] - pz, w = dx * fx + dy * fy + dz * fz, d2 = dx * dx + dy * dy + dz * dz;
      if (S.fresh[i]) { S.fresh[i] = 0; moving[i] = 1; if (sh[i] < 0) { cy[i] = S.y[i]; cx2[i] = S.gx[i]; cz2[i] = S.gz[i]; sh[i] = tone(i); } }
      if (moving[i]) { const a = S.y[i] - cy[i], b = S.gx[i] - cx2[i], c = S.gz[i] - cz2[i], q = tone(i) - sh[i]; cy[i] += a * kp; cx2[i] += b * kp; cz2[i] += c * kp; sh[i] += q * kp * .7; if (hv[i] || hop[i]) { hv[i] -= 9.5 * dt; hop[i] += hv[i] * dt; if (hop[i] <= 0) { hop[i] = 0; hv[i] = hv[i] < -.35 ? -hv[i] * .32 : 0; } } if (!hop[i] && !hv[i] && Math.abs(a) + Math.abs(b) + Math.abs(c) + Math.abs(q) < .002) moving[i] = 0; }
      if (S.y[i] < .1) { const o = nb++ * 4; bb.array[o] = S.x[i]; bb.array[o + 1] = S.z[i]; bb.array[o + 2] = .225; bb.array[o + 3] = .78; }
      if (w < .05 || d2 - w * w > (w * th + .2) ** 2) continue;
      const L = layers[S.type[i]][d2 < 10 * O.near ? 0 : d2 < 42 * O.near ? 2 : 1]; if (L.n >= CAPN) continue; const wob = hop[i] ? Math.sin(hop[i] * 70 + i) * Math.min(.22, hop[i] * 3) : 0, nx = -cx2[i] + wob, nz = -cz2[i] + wob * .6, l = 1 / Math.hypot(nx, 1, nz), qw = Math.sqrt((1 + l) / 2), k = .5 / qw * l, ax = nz * k, az = -nx * k, c = Math.cos(S.a[i] / 2), s = Math.sin(S.a[i] / 2), A = L.a, o = L.n++ * 8;
      if (glow[i] > .004) { glow[i] *= kg; if (glow[i] < .004) glow[i] = 0; } A[o] = S.x[i]; A[o + 1] = cy[i] + hop[i]; A[o + 2] = S.z[i]; A[o + 3] = glow[i] ? 2 + glow[i] : sh[i]; A[o + 4] = ax * c - az * s; A[o + 5] = qw * s; A[o + 6] = az * c + ax * s; A[o + 7] = qw * c;
    }
    if (mark.visible) { mk = Math.min(1, mk + dt * 9); mn.set(-cx2[mi], 1, -cz2[mi]).normalize(); mark.quaternion.setFromUnitVectors(up, mn); mark.position.set(S.x[mi], cy[mi] + hop[mi], S.z[mi]).addScaledVector(mn, .05); mark.scale.setScalar(1.35 - .35 * mk); }
    for (const p of layers) for (const l of p) { l.g.instanceCount = l.n; l.m.visible = l.n > 0; if (l.n) { l.b.clearUpdateRanges(); l.b.addUpdateRange(0, l.n * 8); l.b.needsUpdate = true; } }
    bg.instanceCount = nb; bb.clearUpdateRanges(); bb.addUpdateRange(0, nb * 4); bb.needsUpdate = true; for (const m of mats) m.envMapRotation.y = yaw; gm.envMapRotation.y = yaw;   // отражения едут за взглядом: монеты блестят с любой стороны зала
  };
  const tone = i => 1 - S.cover[i] * .62;
  O.count = () => layers.reduce((s, p) => s + p[0].n + p[1].n + p[2].n, 0); O.release = () => { for (const m of mats) m.envMapRotation.y = 0; };
  return O;
}
/* обычная геометрия из инстансной: для лотка, полёта и великана */
export function plain(g) { const q = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv']) q.setAttribute(n, g.attributes[n]); q.setIndex(g.index); return q; }
