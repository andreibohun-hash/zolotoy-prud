/* Барон Кряк: модель, риг, движения, лицо. API — PLAN.md, решения — tools/duck/README.md.
   Скелет пересобран при загрузке: у всех костей в покое нулевой поворот, оси мира (X — влево от барона, Y вверх, Z вперёд), поэтому позы пишутся в градусах
   и направлениях «наружу, вверх, вперёд». Порядок кадра: поза передвижения → клип поверх → сшивка перехода → пружины → кости. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CLIPS, idlePose, runPose, wadePose, swimPose, treadPose, airPose, gait } from './duck-clips.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, D = Math.PI / 180, sat = v => v < 0 ? 0 : v > 1 ? 1 : v, mix = (a, b, k) => a + (b - a) * k, damp = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
/* кость: родитель. Положение в покое приходит из duck.glb */
const TREE = { body: null, hips: 'body', spine: 'hips', belly: 'spine', chest: 'spine', neck: 'chest', head: 'neck', jaw: 'head', smL: 'head', smR: 'head', browL: 'head', browR: 'head', whL: 'head', whR: 'head', tail: 'hips', tail2: 'tail',
  armL: 'chest', foreL: 'armL', handL: 'foreL', finL: 'handL', armR: 'chest', foreR: 'armR', handR: 'foreR', finR: 'handR',
  thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };
const NAMES = Object.keys(TREE), IX = Object.fromEntries(NAMES.map((n, i) => [n, i])), NB = NAMES.length, PAR = NAMES.map(n => TREE[n] === null ? -1 : IX[TREE[n]]);
/* скаляры позы: смещения таза и тела, сжатие, рот, цилиндр, растяжение рук и ног */
const SC = ['hx', 'hy', 'hz', 'bx', 'by', 'bz', 'sq', 'px', 'jaw', 'hatx', 'haty', 'hatz', 'hatr', 'xL', 'xR', 'lL', 'lR', 'gutx'], SX = Object.fromEntries(SC.map((n, i) => [n, i])), NS = SC.length;
const COM = .56;   // вокруг этой высоты тело кувыркается

/* Лицо: открытие верхнего века, нижнее веко, брови (наклон °, подъём м), клюв */
const FACES = {
  calm:  { up: .84, low: .08, tilt: 0, raise: .004, jaw: 0, pupil: 1, smile: .45 },
  happy: { up: 1.06, low: .46, tilt: -20, raise: .034, jaw: .34, pupil: 1.05, smile: 1.25 },
  shock: { up: 1.12, low: -.05, tilt: -16, raise: .034, jaw: .85, pupil: .68, smile: 0 },
  angry: { up: .62, low: .16, tilt: 30, raise: -.012, jaw: .12, pupil: .9, smile: -.5 },
  bliss: { up: .02, low: .34, tilt: -14, raise: .016, jaw: .05, pupil: 1, smile: .8 },
};

export async function loadDuck({ base = 'assets/', renderer } = {}) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(base + 'duck.glb'), src = gltf.scene; src.updateMatrixWorld(true);
  const get = n => src.getObjectByName(n), wpos = n => get(n) ? get(n).getWorldPosition(new V3()) : null;

  /* ── скелет ── */
  const root = new THREE.Group(); root.name = 'duck';
  const rest = NAMES.map(n => n === 'body' ? new V3() : wpos('b_' + n) || new V3()), bones = NAMES.map(n => { const b = new THREE.Bone(); b.name = n; return b; });
  NAMES.forEach((n, i) => { const p = PAR[i]; if (p < 0) root.add(bones[i]); else { bones[p].add(bones[i]); bones[i].position.copy(rest[i]).sub(rest[p]); } });
  const off = bones.map(b => b.position.clone()), bone = Object.fromEntries(NAMES.map((n, i) => [n, bones[i]]));
  const skin = get('duck_body'), oldNames = skin.skeleton.bones.map(b => b.name.replace(/^b_/, '')), geo = skin.geometry, si = geo.attributes.skinIndex;
  geo.applyMatrix4(skin.matrixWorld);
  const idx = new Uint8Array(si.count * 4); for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) idx[i * 4 + k] = IX[oldNames[si.getComponent(i, k)]] ?? 0;
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
  const skel = new THREE.Skeleton(bones, rest.map(p => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)));

  /* ── материалы ── */
  const U = { rimC: { value: new THREE.Color('#f4f4ff') }, rimK: { value: 1.0 }, keyC: { value: new THREE.Color('#ffffff') } };
  const rim = (m, plumage) => { m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 rimC, keyC; uniform float rimK; varying vec3 vRest;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      ${plumage ? `{ vec3 c = diffuseColor.rgb; float beak = smoothstep(.12, .3, c.r - c.b) * smoothstep(.22, .4, c.r) * smoothstep(.1, .02, c.b), green = smoothstep(.01, .06, c.g - max(c.r, c.b));
        roughnessFactor = mix(mix(.88, .60, green), .50, beak); }` : ''}`)
      .replace('#include <opaque_fragment>', `{ float f = 1. - saturate(dot(normalize(vViewPosition), normal)); float up = .35 + .65 * saturate(dot(normal, normalize((viewMatrix * vec4(0., 1., -.55, 0.)).xyz)) * .5 + .5);
        outgoingLight = outgoingLight * keyC + rimC * (diffuseColor.rgb * .75 + .25) * pow(f, 2.6) * up * rimK; }
      #include <opaque_fragment>`); }; m.customProgramCacheKey = () => 'duck' + plumage; return m; };
  const bodyMap = skin.material.map; if (bodyMap) { bodyMap.anisotropy = 4; }
  const mBody = rim(new THREE.MeshStandardMaterial({ map: bodyMap, normalMap: skin.material.normalMap || null, roughness: .85, metalness: 0, envMapIntensity: .75 }), true);
  const mat = n => { let r = null; src.traverse(o => { if (o.isMesh && o.material.name === n) r = o.material; }); return r; };
  const mFelt = rim(new THREE.MeshStandardMaterial({ color: '#17141c', roughness: .72, envMapIntensity: .8 }), false), mGold = new THREE.MeshStandardMaterial({ color: '#f0b040', roughness: .34, metalness: .92, envMapIntensity: 1.35, emissive: '#4a2a06', emissiveIntensity: .35 });
  const mFeather = new THREE.MeshStandardMaterial({ map: mat('hat_feather')?.map || null, roughness: .5, alphaTest: .45, side: THREE.DoubleSide, envMapIntensity: .9 });
  const mGlass = new THREE.MeshStandardMaterial({ color: '#dff2ff', roughness: .04, metalness: 0, transparent: true, opacity: .16, envMapIntensity: 2.2, depthWrite: false });
  const mMouth = new THREE.MeshStandardMaterial({ color: '#3a070c', roughness: .75, envMapIntensity: .4 });

  const mesh = new THREE.SkinnedMesh(geo, mBody); mesh.name = 'duck_body'; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; root.add(mesh); mesh.bind(skel, new THREE.Matrix4());
  const mouth = get('duck_mouth'); if (mouth) { const g = mouth.geometry; g.applyMatrix4(mouth.matrixWorld); const nm = mouth.isSkinnedMesh ? mouth.skeleton.bones.map(b => b.name.replace(/^b_/, '')) : null;
    if (nm) { const s2 = g.attributes.skinIndex, a = new Uint8Array(s2.count * 4); for (let i = 0; i < s2.count; i++) for (let k = 0; k < 4; k++) a[i * 4 + k] = IX[nm[s2.getComponent(i, k)]] ?? 0; g.setAttribute('skinIndex', new THREE.BufferAttribute(a, 4)); }
    const mm = new THREE.SkinnedMesh(g, mMouth); mm.frustumCulled = false; root.add(mm); mm.bind(skel, new THREE.Matrix4()); }

  const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshStandardMaterial({ color: '#c9525a', roughness: .6 })); tongue.scale.set(.052, .012, .085); tongue.position.set(0, -.046, .115); tongue.rotation.x = .16; bone.jaw.add(tongue);

  /* ── цилиндр ── */
  const hat = new THREE.Group(); hat.name = 'hat'; const hatRest = wpos('s_hat').sub(rest[IX.head]);
  for (const n of ['hat', 'feather']) { const o = get(n); if (!o) continue; o.traverse(m => { if (!m.isMesh) return; const k = m.material.name, c = new THREE.Mesh(m.geometry, k === 'hat_gold' ? mGold : k === 'hat_feather' ? mFeather : mFelt); c.castShadow = k !== 'hat_feather'; hat.add(c); }); }
  bone.head.add(hat); hat.position.copy(hatRest);
  const crown = new THREE.Object3D(); crown.position.y = .332; hat.add(crown);
  const mount = new THREE.Object3D(); mount.name = 'mount'; root.add(mount);

  /* ── глаза, веки, монокль ── */
  const eyes = [], eyeR = get('s_eyeL').scale.x || .06, eyeTex = drawEye();
  const mEye = new THREE.MeshStandardMaterial({ map: eyeTex, roughness: .12, envMapIntensity: 1.1 }), mLid = rim(new THREE.MeshStandardMaterial({ color: '#1a7a48', roughness: .7 }), false);
  const gEye = new THREE.SphereGeometry(1, 14, 10).rotateY(-Math.PI / 2), gLid = new THREE.SphereGeometry(1.075, 14, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  for (const s of ['L', 'R']) {
    const g = new THREE.Group(), e = new THREE.Mesh(gEye, mEye), up = new THREE.Mesh(gLid, mLid), lo = new THREE.Mesh(gLid, mLid); g.position.copy(wpos('s_eye' + s)).sub(rest[IX.head]); g.scale.setScalar(eyeR); g.add(e, up, lo);
    g.rotation.y = (s === 'L' ? 1 : -1) * .16; bone.head.add(g); eyes.push({ g, e, up, lo, s: s === 'L' ? 1 : -1 });
  }
  const mono = new THREE.Group(), chain = new THREE.Group(); { const p = wpos('s_mono'); mono.position.copy(p).sub(rest[IX.head]); mono.rotation.set(-.06, -.12, 0);
    const add = (n, m, par) => { const o = get(n); if (!o) return null; const c = new THREE.Mesh(o.geometry, m); par.add(c); return c; }; add('monocle', mGold, mono); const lens = add('lens', mGlass, mono); if (lens) lens.renderOrder = 3; chain.position.set(-.084, -.02, 0); add('chain', mGold, chain); mono.add(chain); bone.head.add(mono); }
  const beak = new THREE.Object3D(); beak.name = 'beak'; beak.position.copy(wpos('s_beak')).sub(rest[IX.head]); bone.head.add(beak);

  /* ── поза: массив кватернионов + скаляры ── */
  const mk = () => ({ q: new Float32Array(NB * 4), s: new Float32Array(NS) }), reset = P => { P.q.fill(0); for (let i = 3; i < NB * 4; i += 4) P.q[i] = 1; P.s.fill(0); P.s[SX.sq] = 1; P.s[SX.xL] = P.s[SX.xR] = P.s[SX.lL] = P.s[SX.lR] = 1; };
  const setQ = (P, n, q) => { const o = IX[n] * 4; P.q[o] = q.x; P.q[o + 1] = q.y; P.q[o + 2] = q.z; P.q[o + 3] = q.w; }, getQ = (P, n, q) => q.fromArray(P.q, IX[n] * 4);
  const E = new THREE.Euler(0, 0, 0, 'YXZ'), q1 = new Q4(), q2 = new Q4(), q3 = new Q4(), q4 = new Q4(), q5 = new Q4(), qi = new Q4(), v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), v5 = new V3(), v6 = new V3(), up = new V3(0, 1, 0), X = new V3(1, 0, 0);
  const eul = (q, a) => q.setFromEuler(E.set((a[0] || 0) * D, (a[1] || 0) * D, (a[2] || 0) * D));
  const dirU = {}, dirF = {}, LT = {}; for (const s of ['L', 'R']) { dirU[s] = off[IX['fore' + s]].clone().normalize(); dirF[s] = off[IX['hand' + s]].clone().normalize(); LT[s] = { a: off[IX['shin' + s]].length(), b: off[IX['foot' + s]].length() }; }
  const footRest = { L: rest[IX.footL], R: rest[IX.footR] };

  /* Словарь каналов → поза. hips, spine, chest, neck, head, tail, belly, jaw: [x, y, z] °; A/F/W — плечо, предплечье (направления [наружу, вверх, вперёд]) и кисть;
     H — запястье в точке тела [.., вес], D — куда смотрят пальцы [.., вес]; G — стопа [наружу от места покоя, вверх, вперёд, наклон носка вниз °, разворот наружу °]; hl — голова держит уровень (0…1); as = 1 — руки в осях тела, не груди. */
  function compile(c, P) {
    reset(P); const S = P.s; for (const n of SC) if (c[n] !== undefined) S[SX[n]] = c[n];
    for (const n of ['body', 'hips', 'spine', 'chest', 'neck', 'tail', 'belly', 'tail2']) if (c[n]) setQ(P, n, eul(q1, c[n]));
    const qh = getQ(P, 'hips', new Q4()), qc = qh.clone().multiply(getQ(P, 'spine', q1)).multiply(getQ(P, 'chest', q2)), hl = c.hl === undefined ? 1 : c.hl;
    const qn = qc.clone().multiply(getQ(P, 'neck', q1)), hd = eul(q3, c.head || [0, 0, 0]);
    if (hl > 0) { q4.identity().slerp(hd, .5); q5.copy(qn).slerp(q4, .55 * hl); setQ(P, 'neck', q1.copy(qc).invert().multiply(q5)); qn.copy(q5); q4.copy(qn).multiply(hd).slerp(hd, hl); setQ(P, 'head', q1.copy(qn).invert().multiply(q4)); }
    else setQ(P, 'head', hd);
    for (const s of ['L', 'R']) {
      const m = s === 'L' ? 1 : -1, a = c['A' + s] || c.A || [.78, -.62, .04], f = c['F' + s] || c.F || a, w = c['W' + s] || c.W, fi = c['C' + s] ?? c.C ?? 12, as = c.as ? qi.copy(qc).invert() : null;
      v1.set(a[0] * m, a[1], a[2]).normalize(); v2.set(f[0] * m, f[1], f[2]).normalize(); if (as) { v1.applyQuaternion(as); v2.applyQuaternion(as); }
      q1.setFromUnitVectors(dirU[s], v1); if (a[3]) q1.premultiply(q2.setFromAxisAngle(v1, a[3] * D * m)); setQ(P, 'arm' + s, q1);
      v3.copy(dirF[s]).applyQuaternion(q1); q2.setFromUnitVectors(v3, v2); if (f[3]) q2.premultiply(q3.setFromAxisAngle(v2, f[3] * D * m)); q2.multiply(q1); setQ(P, 'fore' + s, q3.copy(q1).invert().multiply(q2));
      const ht = c['H' + s] || c.H; if (ht && ht[3] > .001) reach(P, s, m, ht, qc, c);
      const dh = c['D' + s] || c.D; if (dh && dh[3] > .001) { qf.copy(qc).multiply(getQ(P, 'arm' + s, q1)).multiply(getQ(P, 'fore' + s, q2)); v3.copy(off[IX['fin' + s]]).normalize().applyQuaternion(qf); q1.setFromUnitVectors(v3, v4.set(dh[0] * m, dh[1], dh[2]).normalize()); q2.identity().slerp(q1, dh[3]).multiply(qf); setQ(P, 'hand' + s, qf.invert().multiply(q2)); }
      else if (w) setQ(P, 'hand' + s, eul(q1, [w[0], (w[1] || 0) * m, (w[2] || 0) * m]));
      setQ(P, 'fin' + s, q1.setFromAxisAngle(v4.copy(dirF[s]).cross(v5.set(0, 0, 1)).normalize().multiplyScalar(1), 0)); curl(P, s, fi);
      leg(P, s, m, c['G' + s] || c.G || [0, 0, 0, 0, 0], qh, c);
    }
    const j = c.jaw || 0; S[SX.jaw] = j;
  }
  const curlAx = {}; for (const s of ['L', 'R']) { const d = off[IX['fin' + s]].clone().normalize(); curlAx[s] = new V3().crossVectors(d, new V3(0, 0, 1)).cross(d).normalize(); curlAx[s].crossVectors(d, new V3(0, -1, 0).addScaledVector(d, d.y).normalize()).normalize(); }
  function curl(P, s, deg) { setQ(P, 'fin' + s, q1.setFromAxisAngle(curlAx[s], deg * D)); }
  /* H — запястье в точке тела [наружу, вверх, вперёд, вес 0…1]; локоть остаётся на стороне, куда смотрит прямая поза; рука при нужде тянется */
  const hp = new V3(), ha = new V3(), hb = new V3(), hc = new V3(), he = new V3(), qu = new Q4(), qf = new Q4(), hs = new V3();
  function reach(P, s, m, g, qc, c) {
    const S = P.s, qhp = getQ(P, 'hips', new Q4()), qsp = qhp.clone().multiply(getQ(P, 'spine', q3)); hs.copy(off[IX['arm' + s]]).applyQuaternion(qc).add(hp.copy(off[IX.chest]).applyQuaternion(qsp)).add(hp.copy(off[IX.spine]).applyQuaternion(qhp)).add(off[IX.hips]); hs.x += S[SX.hx]; hs.y += S[SX.hy]; hs.z += S[SX.hz];
    qu.copy(qc).multiply(getQ(P, 'arm' + s, q3)); qf.copy(qu).multiply(getQ(P, 'fore' + s, q3)); const a0 = off[IX['fore' + s]].length(), b0 = off[IX['hand' + s]].length(), x0 = S[SX['x' + s]];
    he.copy(dirU[s]).applyQuaternion(qu); ha.copy(he).multiplyScalar(a0 * x0).add(hp.copy(dirF[s]).applyQuaternion(qf).multiplyScalar(b0 * x0));   // запястье прямой позы от плеча
    hb.set(g[0] * m, g[1], g[2]).sub(hs); ha.lerp(hb, Math.min(1, g[3])); let l = ha.length(); const k = Math.max(x0, Math.min(1.7, l / ((a0 + b0) * .985))), A = a0 * k, B = b0 * k; l = Math.min(l, (A + B) * .998); S[SX['x' + s]] = k; ha.normalize();
    hc.copy(he); hc.x += .35 * m; hc.lerp(hp.set(m, -.45, -.3), Math.min(1, g[3] * 1.6)); hc.addScaledVector(ha, -hc.dot(ha)).normalize(); const ca = Math.max(-1, Math.min(1, (A * A + l * l - B * B) / (2 * A * l))), sa = Math.sqrt(1 - ca * ca); hb.copy(ha).multiplyScalar(ca * A).addScaledVector(hc, sa * A);
    q4.setFromUnitVectors(he, hp.copy(hb).normalize()).multiply(qu); setQ(P, 'arm' + s, q3.copy(qc).invert().multiply(q4)); hp.copy(ha).multiplyScalar(l).sub(hb).normalize(); he.copy(dirF[s]).applyQuaternion(q4); q5.setFromUnitVectors(he, hp).multiply(q4); setQ(P, 'fore' + s, q3.copy(q4).invert().multiply(q5));
  }
  function leg(P, s, m, g, qh, c) {
    const S = P.s, i = IX['thigh' + s], h = v1.copy(off[i]).applyQuaternion(qh).add(off[IX.hips]); h.x += S[SX.hx]; h.y += S[SX.hy]; h.z += S[SX.hz];
    const r = footRest[s], t = v2.set(r.x + g[0] * m, r.y + g[1], r.z + g[2]), d = v3.copy(t).sub(h); let L = d.length(); if (L < .118) { L = .118; d.setLength(L); t.copy(h).add(d); } const a = LT[s].a, b = LT[s].b, max = (a + b) * .995; let k = 1; if (L > max) { k = Math.min(L / max, 1.45); }
    S[SX['l' + s]] = k; const A = a * k, B = b * k, l = Math.min(L, (A + B) * .998); d.normalize();
    // колено вперёд и чуть наружу; полюс поворачивается вместе с тазом
    const pole = v4.crossVectors(d, v5.set(1, 0, 0).applyQuaternion(qh)).normalize(); pole.addScaledVector(v5, .35 * m); pole.addScaledVector(d, -pole.dot(d)).normalize();   // d × бок таза: не вырождается, когда стопа идёт вперёд
    const ca = Math.max(-1, Math.min(1, (A * A + l * l - B * B) / (2 * A * l))), sa = Math.sqrt(1 - ca * ca), kn = v5.copy(d).multiplyScalar(ca * A).addScaledVector(pole, sa * A);
    const ta = v6.copy(off[IX['shin' + s]]).normalize(); q1.copy(qh); ta.applyQuaternion(q1); q2.setFromUnitVectors(ta, v3.copy(kn).normalize()).multiply(q1);   // мировой поворот бедра
    setQ(P, 'thigh' + s, q3.copy(qh).invert().multiply(q2));
    const an = v3.copy(t).sub(h); if (L > l) an.setLength(l); an.sub(kn).normalize(); ta.copy(off[IX['foot' + s]]).normalize().applyQuaternion(q2); q4.setFromUnitVectors(ta, an).multiply(q2); setQ(P, 'shin' + s, q3.copy(q2).invert().multiply(q4));
    eul(q5, [g[3] || 0, (g[4] || 0) * m, (g[5] || 0) * m]); setQ(P, 'foot' + s, q3.copy(q4).invert().multiply(q5));
  }
  const qa = new Q4(), qb = new Q4();
  function blend(A, B, k) { if (k <= 0) return; for (let i = 0; i < NB; i++) { qa.fromArray(A.q, i * 4).slerp(qb.fromArray(B.q, i * 4), k); qa.toArray(A.q, i * 4); } for (let i = 0; i < NS; i++) A.s[i] += (B.s[i] - A.s[i]) * k; }

  /* ── состояние ── */
  const want = { speed: 0, deep: 0, load: 0, air: false, turn: 0 }, L = { speed: 0, deep: 0, load: 0, air: 0, turn: 0, ph: 0, sw: 0, t: 0, still: 0 };
  const out = mk(), base1 = mk(), tmp = mk(), last = mk(), seam = { on: false, t: 0, d: .15, q: new Float32Array(NB * 4), s: new Float32Array(NS) }; reset(last);
  let act = null, first = true, baseFace = 'calm', clipFace = null, faceNow = { ...FACES.calm }, blinkT = 2, blink = 0, lookAt = null, lookK = 0; const lookQ = new Q4();

  function locoPose(P, dt) {
    for (const k of ['speed', 'deep', 'load', 'turn']) L[k] = damp(L[k], +want[k] || 0, k === 'speed' ? 14 : k === 'deep' ? 9 : 7, dt); L.air = damp(L.air, want.air ? 1 : 0, 18, dt); L.t += dt;
    const v = L.speed, g = gait(v, L.load, L.deep); L.ph = (L.ph + g.f * dt) % 1; L.sw = (L.sw + dt / mix(1.25, .8, sat(v / 4.5))) % 1; L.still = v < .15 ? L.still + dt : 0;
    const ctx = { t: L.t, ph: L.ph, sw: L.sw, v, load: L.load, turn: L.turn, g };
    const mv = sat((v - .12) / .9), dry = 1 - sat(L.deep / .35), wet = sat((L.deep - .45) / .4);
    compile(idlePose(ctx), P);
    if (mv > 0) { if (dry > 0) { compile(runPose(ctx), tmp); if (dry < 1) { compile(wadePose(ctx), base1); blend(tmp, base1, 1 - dry); } } else compile(wadePose(ctx), tmp); blend(P, tmp, mv * mv * (3 - 2 * mv)); }
    if (wet > 0) { compile(treadPose(ctx), tmp); const m2 = sat((v - .4) / 1.6); if (m2 > 0) { compile(swimPose(ctx), base1); blend(tmp, base1, m2 * m2 * (3 - 2 * m2)); } blend(P, tmp, wet * wet * (3 - 2 * wet)); }
    if (L.air > .01) { compile(airPose(ctx), tmp); blend(P, tmp, L.air); }
  }
  /* Сшивка: запоминаем разницу между показанной позой и новой и гасим её — движение клипа идёт с первого кадра, щелчка нет */
  function startSeam(target, d) { for (let i = 0; i < NB; i++) { qa.fromArray(last.q, i * 4); qb.fromArray(target.q, i * 4).invert(); qa.multiply(qb); if (qa.w < 0) qa.set(-qa.x, -qa.y, -qa.z, -qa.w); qa.toArray(seam.q, i * 4); } for (let i = 0; i < NS; i++) seam.s[i] = last.s[i] - target.s[i]; seam.on = true; seam.t = 0; seam.d = Math.max(d, .001); }
  function applySeam(P, dt) { if (!seam.on) return; seam.t += dt; const u = seam.t / seam.d; if (u >= 1) { seam.on = false; return; } const w = 1 - u * u * u * (u * (u * 6 - 15) + 10); for (let i = 0; i < NB; i++) { qa.identity().slerp(qb.fromArray(seam.q, i * 4), w).multiply(qb.fromArray(P.q, i * 4)); qa.toArray(P.q, i * 4); } for (let i = 0; i < NS; i++) P.s[i] += seam.s[i] * w; }

  /* ── пружины: хвост, пузо, бакенбарды, цилиндр, цепочка ── */
  const spr = (k, z) => ({ x: 0, v: 0, k, z }), step = (s, f, dt) => { const n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; for (let i = 0; i < n; i++) { s.v += (-s.k * s.x - 2 * s.z * Math.sqrt(s.k) * s.v + f) * h; s.x += s.v * h; } return s.x; };
  const J = { tx: spr(190, .16), ty: spr(170, .16), by: spr(260, .22), bz: spr(240, .24), bx: spr(240, .24), wx: spr(300, .2), wz: spr(300, .2), cx: spr(90, .08), cz: spr(90, .08), hx: spr(420, .3), hz: spr(420, .3) };
  const pv = { p: new V3(), v: new V3(), ok: false }, ph = { p: new V3(), v: new V3(), ok: false }, acc = new V3(), acH = new V3(), rootQ = new Q4();
  function accel(st, b, o, dt) { b.getWorldPosition(v1); if (!st.ok || v1.distanceTo(st.p) > 1.2) { st.p.copy(v1); st.v.set(0, 0, 0); st.ok = true; return o.set(0, 0, 0); } v2.copy(v1).sub(st.p).divideScalar(dt); o.copy(v2).sub(st.v).divideScalar(dt).clampLength(0, 90); st.v.lerp(v2, .7); st.p.copy(v1); return o; }

  function pose(P, dt) {
    const S = P.s, g = n => S[SX[n]];
    for (let i = 0; i < NB; i++) { bones[i].quaternion.fromArray(P.q, i * 4); bones[i].position.copy(off[i]); }
    bone.hips.position.x += g('hx'); bone.hips.position.y += g('hy'); bone.hips.position.z += g('hz');
    const s = Math.max(.4, g('sq')), w = 1 / Math.sqrt(s); bone.body.scale.set(w, s, w);
    v1.set(0, COM, 0).applyQuaternion(bone.body.quaternion); bone.body.position.set(g('bx') - v1.x, g('by') + COM - v1.y, g('bz') - v1.z);
    for (const d of ['L', 'R']) { bone['shin' + d].position.multiplyScalar(g('l' + d)); bone['foot' + d].position.multiplyScalar(g('l' + d)); bone['fore' + d].position.multiplyScalar(g('x' + d)); bone['hand' + d].position.multiplyScalar(g('x' + d)); }
    // взгляд: довернуть голову к точке, не больше 60°
    lookK = damp(lookK, lookAt ? 1 : 0, 7, dt); root.updateMatrixWorld(true);
    if (lookAt) { bone.head.getWorldPosition(v1); v2.copy(lookAt).sub(v1).normalize(); bone.neck.getWorldQuaternion(q1); v2.applyQuaternion(q1.invert()); v3.set(0, 0, 1).applyQuaternion(bone.head.quaternion); q2.setFromUnitVectors(v3, v2); const an = 2 * Math.acos(Math.min(1, Math.abs(q2.w))); if (an > 1.05) q2.slerp(q3.identity(), 1 - 1.05 / an); lookQ.slerp(q2, 1 - Math.exp(-9 * dt)); }
    // птичья голова: в передвижении тело прыгает под ней, а она плывёт ровно (на ней башня)
    calm = damp(calm, act ? 0 : .78, 10, dt); bone.head.getWorldPosition(v1); root.worldToLocal(v1); if (!hfOk) { hf.copy(v1); hfOk = true; } hf.lerp(v1, 1 - Math.exp(-4.5 * dt)); v2.copy(hf).sub(v1).multiplyScalar(calm).clampLength(0, .085); v2.applyQuaternion(q1.copy(bone.neck.getWorldQuaternion(q2)).invert().multiply(root.getWorldQuaternion(q3))); bone.head.position.add(v2);
    if (lookK > .002) bone.head.quaternion.premultiply(q1.identity().slerp(lookQ, lookK));
    // вторичное движение
    root.getWorldQuaternion(rootQ).invert(); accel(pv, bone.tail, acc, dt).applyQuaternion(rootQ); accel(ph, bone.head, acH, dt).applyQuaternion(rootQ);
    if (dt > 0) {
      bone.tail.quaternion.multiply(eul(q1, [step(J.tx, acc.y * 34 + acc.z * 16, dt), step(J.ty, acc.x * 40, dt), 0])); bone.tail2.quaternion.multiply(eul(q1, [J.tx.x * .8, J.ty.x * .9, 0]));
      const lim = (v, m) => m * Math.tanh(v / m); bone.belly.position.y += lim(step(J.by, -acc.y * .42, dt), .035); bone.belly.position.z += lim(step(J.bz, -acc.z * .34, dt), .03); bone.belly.position.x += lim(step(J.bx, -acc.x * .4, dt), .03);
      const wx = lim(step(J.wx, acH.y * 26 + acH.z * 14, dt), 22), wz = lim(step(J.wz, acH.x * 22, dt), 18); bone.whL.quaternion.multiply(eul(q1, [wx * .5, 0, wz - wx * .6])); bone.whR.quaternion.multiply(eul(q1, [wx * .5, 0, wz + wx * .6]));
      chain.rotation.set(lim(step(J.cx, -acH.z * 6, dt), 1), 0, lim(step(J.cz, -acH.x * 6, dt), 1));
      const hx = lim(step(J.hx, -acH.z * 5, dt), 5), hz = lim(step(J.hz, acH.x * 5, dt), 5); if (hat.parent === bone.head) { hat.rotation.set((g('hatr') + hx) * D, 0, hz * D); hat.position.set(hatRest.x + g('hatx'), hatRest.y + g('haty') + Math.max(0, J.wx.x * -.0006), hatRest.z + g('hatz')); }
    }
    face(dt, g('jaw'));
  }
  const near = new V3(0, 1, 6), hf = new V3(); let hfOk = false, calm = 0;
  function face(dt, jawClip) {
    const f = FACES[clipFace || baseFace] || FACES.calm; for (const k in faceNow) faceNow[k] = damp(faceNow[k], f[k], 16, dt);
    blinkT -= dt; if (blinkT <= 0) { blink = .0001; blinkT = 1.6 + Math.random() * 3.4; if (Math.random() < .18) blinkT = .22; } if (blink > 0) { blink += dt / .15; if (blink >= 1) blink = 0; } const bl = blink > 0 ? Math.sin(Math.PI * blink) : 0;
    const F = faceNow, u = Math.max(-.02, F.up * (1 - bl)), lo = Math.max(F.low, bl * .3);
    for (const e of eyes) { e.up.rotation.set(mix(30, -40, u) * D, 0, e.s * F.tilt * .45 * D, 'ZXY'); e.lo.rotation.set((180 + mix(52, -14, lo)) * D, 0, 0);
      v1.copy(lookAt || near); if (lookAt) { e.g.worldToLocal(v1); v1.normalize(); } else v1.set(-e.s * .12, .02, 1); e.e.rotation.y = damp(e.e.rotation.y, Math.max(-.45, Math.min(.45, Math.atan2(v1.x, Math.max(.2, v1.z)))), 14, dt); e.e.rotation.x = damp(e.e.rotation.x, Math.max(-.35, Math.min(.35, -v1.y)), 14, dt); }
    bone.browL.rotation.set(0, 0, F.tilt * D); bone.browR.rotation.set(0, 0, -F.tilt * D); bone.browL.position.y = off[IX.browL].y + F.raise - bl * .004; bone.browR.position.y = off[IX.browR].y + F.raise - bl * .004;
    for (const [b, m] of [['smL', 1], ['smR', -1]]) { const o = off[IX[b]]; bone[b].position.set(o.x + m * .010 * F.smile, o.y + .024 * F.smile, o.z - .006 * F.smile); }
    bone.jaw.rotation.x = Math.max(0, Math.max(F.jaw, jawClip)) * 34 * D;
  }
  const mp = new V3(), mq = new Q4(); let mountOk = false;
  function carry(dt) { root.updateMatrixWorld(true); crown.getWorldPosition(mp); root.worldToLocal(mp); crown.getWorldQuaternion(mq); root.getWorldQuaternion(q1).invert(); mq.premultiply(q1); if (!hat.parent || hat.parent !== bone.head) { bone.head.localToWorld(mp.copy(hatRest).setY(hatRest.y + .332)); root.worldToLocal(mp); } mount.position.copy(mp); if (!mountOk) { mount.quaternion.copy(mq); mountOk = true; } else mount.quaternion.slerp(mq, 1 - Math.exp(-dt * 16)); }

  function finish(a, v) { if (a.done) return; a.done = true; a.res(v); }
  const duck = { root, hat, mount, beak, clips: Object.keys(CLIPS), bones: bone, mesh,
    marks: Object.fromEntries(Object.entries(CLIPS).map(([k, c]) => [k, { dur: c.dur, loop: !!c.loop, ...(c.marks || {}) }])),
    update(dt) {
      dt = Math.min(Math.max(dt, 0), .1); locoPose(out, dt); let swapped = first;
      if (act) { act.t += dt * act.speed; const c = act.c; if (act.t >= c.dur) { if (act.loop) act.t %= c.dur; else if (act.hold) { act.t = c.dur; finish(act, true); } else { finish(act, true); act = null; clipFace = null; startAfter = .2; } } }
      if (act) { const c = act.c; clipFace = (typeof c.face === 'function' ? c.face(act.t) : c.face) || null; compile(c.at(act.t, L), tmp); out.q.set(tmp.q); out.s.set(tmp.s); }
      if (startAfter !== null) { if (!first) startSeam(out, startAfter); startAfter = null; } first = false; applySeam(out, dt); last.q.set(out.q); last.s.set(out.s); pose(out, dt || 1e-4); carry(dt || 1); },
    locomote(o) { Object.assign(want, o); },
    play(name, { fade = .15, speed = 1, loop = false, hold = false } = {}) { const c = CLIPS[name]; if (!c) return Promise.reject(new Error('duck: нет клипа ' + name)); if (act) finish(act, false); return new Promise(res => { act = { name, c, t: 0, speed, loop, hold, res, done: false }; startAfter = fade; }); },
    stop({ fade = .2 } = {}) { if (!act) return; finish(act, false); act = null; clipFace = null; startAfter = fade; },
    get playing() { return act ? act.name : null; }, get time() { return act ? act.t : 0; },
    look(p) { lookAt = p ? (lookAt || new V3()).copy(p) : null; }, face(n) { baseFace = FACES[n] ? n : 'calm'; },
    wearHat(b) { if (b) { bone.head.add(hat); hat.position.copy(hatRest); hat.rotation.set(0, 0, 0); hat.scale.setScalar(1); hat.visible = true; } else { const p = root.parent || root; p.attach(hat); } },
    setTint({ rim, key, k } = {}) { if (rim) U.rimC.value.set(rim); if (key) U.keyC.value.set(key); if (k !== undefined) U.rimK.value = k; },
  };
  let startAfter = null; reset(last); duck.update(0); return duck;
}

/* Глаз: белок, тёплая карая радужка, зрачок, блик — рисуется один раз */
function drawEye() {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#f6f1e6'; g.fillRect(0, 0, W, H); const x = W / 2, y = H / 2, el = (r, f) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, r, r, 0, 0, 7); g.fill(); };
  const s = g.createRadialGradient(x, y, 40, x, y, 120); s.addColorStop(0, 'rgba(120,80,60,0)'); s.addColorStop(1, 'rgba(120,80,60,.28)'); g.fillStyle = s; g.fillRect(0, 0, W, H);
  el(46, '#3a1708'); const i = g.createRadialGradient(x, y + 12, 6, x, y, 42); i.addColorStop(0, '#c8702a'); i.addColorStop(1, '#6b2d10'); el(42, i); el(25, '#0c0606'); g.fillStyle = '#fff'; g.beginPath(); g.arc(x - 15, y - 17, 9, 0, 7); g.fill(); g.globalAlpha = .6; g.beginPath(); g.arc(x + 14, y + 16, 5, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
