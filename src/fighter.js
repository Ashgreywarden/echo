// Dark-armoured fighters: a CC0 animated mannequin (Quaternius Universal Animation Library)
// dressed with armour, capes and weapons that are built in code and attached to its bones.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export class Anim {
  constructor(model, clips) { this.mixer = new THREE.AnimationMixer(model); this.actions = {}; for (const c of clips) this.actions[c.name] = this.mixer.clipAction(c); this.cur = null; this.name = ''; }
  play(name, { fade = 0.12, loop = true, scale = 1, restart = false } = {}) {
    const a = this.actions[name]; if (!a) return null;
    if (this.cur === a && !restart) { a.timeScale = scale; a.paused = false; return a; }
    const prev = this.cur;
    a.reset(); a.enabled = true; a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = true; a.timeScale = scale; a.setEffectiveWeight(1); a.play();
    if (prev && prev !== a) { if (fade > 0) a.crossFadeFrom(prev, fade, false); else prev.stop(); }
    this.cur = a; this.name = name; return a;
  }
  scrub(t) { if (this.cur) { this.cur.paused = true; this.cur.time = t; } }
  release(scale = 1) { if (this.cur) { this.cur.paused = false; this.cur.timeScale = scale; } }
  get time() { return this.cur ? this.cur.time : 0; }
  update(dt) { this.mixer.update(dt); }
}

export const LOOKS = {
  player: { scale: 1.0, cloth: 0x16171d, mail: 0x0b0b0f, steel: 0x6f7888, trim: 0x8a6c38, cape: 0x5a0c10, capeLen: 0.95, glow: 0x7fd4ff, helm: 'great', sword: { len: 1.05, w: 0.055, glow: 0.9 }, shield: true, pauldron: 0.105 },
  echo: { scale: 1.06, cloth: 0x0c0714, mail: 0x06030c, steel: 0x2a2140, trim: 0x8a5cff, cape: 0x2a0f55, capeLen: 0.95, glow: 0xb48cff, helm: 'great', sword: { len: 1.05, w: 0.055, glow: 2.0 }, shield: true, pauldron: 0.105, ghost: true },
  warden: { scale: 2.05, cloth: 0x101216, mail: 0x08090c, steel: 0x3d4654, trim: 0x5d7fb0, cape: 0x10203a, capeLen: 1.15, glow: 0x4fa0ff, helm: 'horned', sword: { len: 1.5, w: 0.13, glow: 1.2, axe: true }, pauldron: 0.16, bulk: 1.18 },
  mimic: { scale: 2.2, cloth: 0x120a1e, mail: 0x07040d, steel: 0x33264f, trim: 0x9a6bff, cape: 0x1c0b38, capeLen: 1.25, glow: 0xb48cff, helm: 'hood', sword: { len: 1.75, w: 0.07, glow: 1.6, curved: true }, pauldron: 0.1, ghost: true },
  remember: { scale: 2.55, cloth: 0x0d0706, mail: 0x050303, steel: 0x2a1a16, trim: 0xff8a3a, cape: 0x2a0705, capeLen: 1.35, glow: 0xff5a1e, helm: 'crown', sword: { len: 2.0, w: 0.15, glow: 2.2, flame: true }, pauldron: 0.17, bulk: 1.12, core: true },
};

export function makeFighter(gltf, look, scene) {
  const o = LOOKS[look], model = cloneSkinned(gltf.scene), root = new THREE.Group();
  model.scale.setScalar(o.scale); root.add(model); scene.add(root);
  const mats = [];
  const M = (color, metal, rough, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, ...extra }); m.userData.base = (m.emissive || new THREE.Color(0)).clone(); mats.push(m); return m; };
  const cloth = M(o.cloth, 0.1, 0.9), mail = M(o.mail, 0.7, 0.45), steel = M(o.steel, 0.9, 0.34), trim = M(o.trim, 0.9, 0.3), dark = M(0x08080a, 0.5, 0.6);
  const glowMat = new THREE.MeshBasicMaterial({ color: o.glow });
  if (o.ghost) for (const m of [cloth, mail, steel]) { m.emissive = new THREE.Color(o.glow).multiplyScalar(0.03); m.userData.base = m.emissive.clone(); }
  model.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.frustumCulled = false; c.material = /_2$/.test(c.name) ? mail : cloth; } });
  const bone = (n) => model.getObjectByName(n);
  const put = (b, geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); m.scale.set(...s); m.castShadow = true; bone(b).add(m); return m; };
  const k = o.bulk || 1;

  // ---- helm
  const H = 'DEF-head';
  if (o.helm === 'hood') {
    put(H, new THREE.ConeGeometry(0.17, 0.42, 10, 1, true), M(o.cape, 0, 1, { side: THREE.DoubleSide }), [0, 0.2, -0.03], [-0.25, 0, 0]);
    put(H, new THREE.SphereGeometry(0.105, 10, 8), dark, [0, 0.1, 0.01]);
  } else {
    put(H, new THREE.CylinderGeometry(0.118, 0.128, 0.19, 10), steel, [0, 0.1, 0.01]);
    put(H, new THREE.SphereGeometry(0.118, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), steel, [0, 0.195, 0.01]);
    put(H, new THREE.CylinderGeometry(0.132, 0.132, 0.025, 10), trim, [0, 0.19, 0.01]);
    put(H, new THREE.BoxGeometry(0.02, 0.17, 0.03), trim, [0, 0.11, 0.128]);                     // nasal ridge
  }
  put(H, new THREE.BoxGeometry(0.15, 0.022, 0.03), glowMat, [0, 0.125, 0.115]);                   // glowing visor slit
  if (o.helm === 'great') put(H, new THREE.BoxGeometry(0.02, 0.1, 0.24), trim, [0, 0.3, -0.02]);
  if (o.helm === 'horned') for (const s of [-1, 1]) put(H, new THREE.ConeGeometry(0.04, 0.3, 6), trim, [s * 0.15, 0.27, 0], [0, 0, -s * 0.75]);
  if (o.helm === 'crown') for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; put(H, new THREE.ConeGeometry(0.022, 0.2 + (i % 2) * 0.1, 5), trim, [Math.sin(a) * 0.115, 0.33, Math.cos(a) * 0.115 + 0.01], [Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25]); }

  // ---- torso
  const chest = put('DEF-spine003', new THREE.CylinderGeometry(0.2 * k, 0.155 * k, 0.3, 10), steel, [0, 0.1, 0.01], [0, 0, 0], [1, 1, 0.78]);
  put('DEF-spine003', new THREE.CylinderGeometry(0.15 * k, 0.19 * k, 0.05, 10), steel, [0, 0.27, 0.01], [0, 0, 0], [1, 1, 0.8]);
  put('DEF-spine003', new THREE.CylinderGeometry(0.203 * k, 0.203 * k, 0.014, 10), trim, [0, 0.245, 0.01], [0, 0, 0], [1, 1, 0.78]);
  put('DEF-spine001', new THREE.CylinderGeometry(0.15 * k, 0.165 * k, 0.16, 10), mail, [0, 0.06, 0], [0, 0, 0], [1, 1, 0.8]);
  put('DEF-hips', new THREE.CylinderGeometry(0.16 * k, 0.24 * k, 0.26, 10, 1, true), M(o.cape, 0, 1, { side: THREE.DoubleSide }), [0, -0.02, 0], [Math.PI, 0, 0], [1, 1, 0.8]);   // tasset skirt
  put('DEF-hips', new THREE.CylinderGeometry(0.17 * k, 0.17 * k, 0.045, 10), trim, [0, 0.1, 0], [0, 0, 0], [1, 1, 0.8]);                        // belt
  if (o.core) { put('DEF-spine003', new THREE.SphereGeometry(0.075, 10, 8), glowMat, [0, 0.1, 0.15]); }

  // ---- limbs
  for (const S of ['L', 'R']) {
    const s = S === 'L' ? 1 : -1;
    put('DEF-upper_arm' + S, new THREE.SphereGeometry(o.pauldron, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), steel, [0, 0.0, 0], [0, 0, s * -0.5], [1.15, 1.1, 1.15]);
    put('DEF-upper_arm' + S, new THREE.TorusGeometry(o.pauldron * 1.02, 0.012, 5, 12), trim, [0, 0.02, 0], [Math.PI / 2, 0, 0]);
    put('DEF-forearm' + S, new THREE.CylinderGeometry(0.052 * k, 0.043 * k, 0.2, 8), steel, [0, 0.12, 0]);
    put('DEF-hand' + S, new THREE.BoxGeometry(0.075, 0.09, 0.05), steel, [0, 0.04, 0]);
    put('DEF-thigh' + S, new THREE.CylinderGeometry(0.085 * k, 0.07 * k, 0.26, 8), mail, [0, 0.17, 0]);
    put('DEF-shin' + S, new THREE.SphereGeometry(0.068 * k, 8, 6), steel, [0, 0.0, 0.02]);                                                       // knee
    put('DEF-shin' + S, new THREE.CylinderGeometry(0.066 * k, 0.05 * k, 0.32, 8), steel, [0, 0.2, 0]);
    put('DEF-foot' + S, new THREE.BoxGeometry(0.09, 0.2, 0.07), steel, [0, 0.08, 0.01]);
  }

  // ---- cape (rippled every frame)
  const capeGeo = new THREE.PlaneGeometry(0.46 * k, o.capeLen, 5, 10); capeGeo.translate(0, -o.capeLen / 2, 0);
  const cape = new THREE.Mesh(capeGeo, new THREE.MeshStandardMaterial({ color: o.cape, side: THREE.DoubleSide, roughness: 1 }));
  cape.position.set(0, 0.25, -0.14); cape.castShadow = true; bone('DEF-spine003').add(cape);
  const capeRest = capeGeo.attributes.position.array.slice();
  { const a = capeGeo.attributes.position.array; for (let i = 0; i < a.length; i += 3) if (capeRest[i + 1] < -o.capeLen * 0.85) { capeRest[i + 1] += Math.abs(Math.sin(capeRest[i] * 40)) * 0.12; } }   // tattered hem

  // ---- weapon: grip in the right hand, blade along the weapon group's +Y
  const weapon = new THREE.Group(); bone('DEF-handR').add(weapon);
  weapon.position.set(0, 0.07, 0.0); weapon.rotation.set(Math.PI / 2, 0, 0);
  const W = o.sword, bladeMat = new THREE.MeshStandardMaterial({ color: W.axe ? 0x6a7386 : 0xaeb6c8, metalness: 1, roughness: 0.3, emissive: o.glow, emissiveIntensity: W.glow * (W.axe ? 0.12 : 0.28) });
  const wp = (geo, mat, p, r = [0, 0, 0], s = [1, 1, 1]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); m.scale.set(...s); m.castShadow = true; weapon.add(m); return m; };
  wp(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 6), dark, [0, 0, 0]);
  wp(new THREE.SphereGeometry(0.028, 6, 5), trim, [0, -0.13, 0]);
  wp(new THREE.BoxGeometry(0.22 + W.w, 0.03, 0.045), trim, [0, 0.12, 0]);
  if (W.axe) {
    wp(new THREE.CylinderGeometry(0.02, 0.02, W.len, 6), dark, [0, 0.12 + W.len / 2, 0]);
    const sh = new THREE.Shape(); sh.moveTo(0.02, -0.07); sh.lineTo(0.2, -0.2); sh.quadraticCurveTo(0.31, 0, 0.2, 0.2); sh.lineTo(0.02, 0.07); sh.lineTo(0.02, -0.07);
    const ag = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false }); ag.translate(0, 0, -0.011);
    for (const s of [-1, 1]) wp(ag, bladeMat, [0, 0.12 + W.len * 0.8, 0], [0, s > 0 ? 0 : Math.PI, 0], [1.25, 1.25, 1]);
    wp(new THREE.ConeGeometry(0.03, 0.22, 5), bladeMat, [0, 0.12 + W.len + 0.1, 0]);
  } else {
    const blade = wp(new THREE.BoxGeometry(W.w, W.len, 0.016), bladeMat, [0, 0.13 + W.len / 2, 0]);
    const tipc = wp(new THREE.ConeGeometry(W.w * 0.71, W.w * 2.4, 4), bladeMat, [0, 0.13 + W.len + W.w * 1.2, 0], [0, Math.PI / 4, 0], [1, 1, 0.23]);
    wp(new THREE.BoxGeometry(W.w * 0.25, W.len * 0.9, 0.022), dark, [0, 0.13 + W.len * 0.45, 0]);                                                 // fuller
    if (W.curved) { blade.rotation.z = -0.06; tipc.position.x = 0.07; tipc.rotation.z = -0.3; }
  }
  const tip = new THREE.Object3D(); tip.position.set(0, 0.16 + W.len * 1.05, 0); weapon.add(tip);
  const base = new THREE.Object3D(); base.position.set(0, 0.2, 0); weapon.add(base);
  if (o.shield) {
    const sh = put('DEF-forearmL', new THREE.CylinderGeometry(0.2, 0.2, 0.03, 14), steel, [0, 0.13, -0.07], [Math.PI / 2, 0, 0], [0.85, 1, 1.15]);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), trim); boss.position.y = -0.02; sh.add(boss);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.014, 5, 16), trim); rim.rotation.x = Math.PI / 2; sh.add(rim);
  }
  return { root, model, mats, bladeMat, glowMat, tip, base, weapon, cape, capeRest, look: o, anim: new Anim(model, gltf.animations), flash: 0, flashTint: 1, scale: o.scale };
}

export function updateFighter(f, dt, time, speed = 0) {
  f.anim.update(dt);
  const a = f.cape.geometry.attributes.position.array, r = f.capeRest;
  for (let i = 0; i < a.length; i += 3) { const d = -r[i + 1]; a[i + 2] = r[i + 2] - d * (0.16 + speed * 0.4) - Math.sin(time * 3.4 + d * 4 + r[i] * 3) * 0.05 * d * (1 + speed); }
  f.cape.geometry.attributes.position.needsUpdate = true;
  if (f.flash > 0 || f.flashDirty) {
    f.flash = Math.max(0, f.flash - dt * 5); f.flashDirty = f.flash > 0;
    for (const m of f.mats) { m.emissive.copy(m.userData.base); m.emissive.r += f.flash; m.emissive.g += f.flash * f.flashTint; m.emissive.b += f.flash * f.flashTint; }
  }
}
