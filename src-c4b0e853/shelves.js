/* Постаменты для находок у южной стены: мрамор с латунью. Пустой ждёт свою вещь, полный её показывает. */
import * as THREE from 'three';
import { HALL as H } from './cfg.js';
export async function createShelves(scene, env, vault) {
  const tl = new THREE.TextureLoader(), t = await tl.loadAsync('assets/vault/green.webp'); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, .6); t.anisotropy = 4;
  const root = new THREE.Group(); scene.add(root); const TOP = .82, std = o => new THREE.MeshStandardMaterial({ envMap: env, ...o });
  const stone = std({ map: t, color: '#b8d8c4', roughness: .28, metalness: 0, envMapIntensity: .8 }), brass = std({ color: '#d59a3a', roughness: .3, metalness: .95, envMapIntensity: 1.1 }), velvet = std({ color: '#7c1226', roughness: .95, envMapIntensity: .3 });
  const lathe = p => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 40), n = H.SHELVES.length;
  const parts = [[lathe([[.5, .06], [.5, .12], [.46, .15], [.40, .19], [.38, .25], [.375, .62], [.40, .68], [.46, .71]]), stone], [lathe([[0, 0], [.53, 0], [.535, .012], [.535, .05], [.52, .064], [.5, .064]]), brass], [lathe([[.385, .2], [.40, .205], [.40, .225], [.385, .23]]), brass], [lathe([[.44, .7], [.5, .705], [.515, .72], [.515, .79], [.5, .81], [.47, .81]]), brass], [lathe([[.475, .8], [.46, .82], [0, .82]]), velvet]];
  const M = new THREE.Matrix4(); for (const [g, m] of parts) { const o = new THREE.InstancedMesh(g, m, n); H.SHELVES.forEach(([x, z], i) => o.setMatrixAt(i, M.makeTranslation(x, 0, z))); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; root.add(o); }
  const sg = new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2), sh = new THREE.InstancedMesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ gl_FragColor = vec4(0., 0., 0., .7 * smoothstep(1., .58, length(u))); }' }), n); H.SHELVES.forEach(([x, z], i) => sh.setMatrixAt(i, M.makeTranslation(x, .008, z))); sh.frustumCulled = false; sh.renderOrder = -1; root.add(sh);
  /* изнутри на южной стене — та же круглая дверь, что на титуле */
  let inner = null; const door = vault && vault.exterior && vault.exterior.door; if (door) { const o = new THREE.Group(), c = new THREE.Matrix4().makeTranslation(0, -3.35, -60.35); vault.exterior.root.updateMatrixWorld(true); door.traverse(q => { if (!q.isMesh) return; const m = q.isInstancedMesh ? q : new THREE.Mesh(q.geometry, q.material); if (m === q) return; m.matrixAutoUpdate = false; m.matrix.multiplyMatrices(c, q.matrixWorld); o.add(m); }); o.scale.setScalar(.95); o.rotation.y = Math.PI; o.position.set(0, 2.72, 9.72); root.add(o); inner = o; }
  return { root, top: TOP, door: inner };
}
