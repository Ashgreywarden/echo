import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { createMusic } from './music.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { makeFighter, updateFighter } from './fighter.js';
import { FILES } from './assets.js';
import { MUTATIONS, chooseMutation, CURSES, chooseCurse, playerTitle, localVerdict, ATTACKS, LEVELS, PlayerProfile, BossBrain, localCoach, localTaunt } from './brain.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const TAU = Math.PI * 2;
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const params = new URLSearchParams(location.search);
const AUTOPLAY = params.get('autoplay');
const SPEED = Number(params.get('speed')) || 1;
const R = 17;                       // arena radius
const RP = 15.4;                    // how far fighters can walk from the centre
const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;

// ---------------------------------------------------------------- renderer
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2);
renderer.setPixelRatio(pixelRatio);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x07070e, 0.026);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);

scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.28;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.65, 0.86);
composer.addPass(bloom);
composer.addPass(new OutputPass());
let useBloom = true;

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w < h ? 74 : 55;
  camera.updateProjectionMatrix();
  $('rot').textContent = (isTouch && w < h) ? 'Tip: rotate your phone to landscape' : '';
}
addEventListener('resize', resize);

// ---------------------------------------------------------------- textures
function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function rand(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

const floorTex = canvasTex(1024, (g, S) => {
  const rnd = rand(7);
  g.fillStyle = '#17171c'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) {                       // stone grain
    const v = 24 + rnd() * 34 | 0; g.fillStyle = `rgba(${v},${v},${v + 8},${0.25 + rnd() * 0.3})`;
    g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 5, 1 + rnd() * 5);
  }
  const c = S / 2;
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 3;
  for (let r = 60; r < c; r += 62) {                     // flagstone rings
    g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke();
    const n = Math.round(r / 14);
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r; g.beginPath(); g.moveTo(c + Math.cos(a) * r, c + Math.sin(a) * r); g.lineTo(c + Math.cos(a) * (r + 62), c + Math.sin(a) * (r + 62)); g.stroke(); }
  }
  g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 2;      // cracks
  for (let i = 0; i < 26; i++) { let x = rnd() * S, y = rnd() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { x += (rnd() - .5) * 70; y += (rnd() - .5) * 70; g.lineTo(x, y); } g.stroke(); }
  const grd = g.createRadialGradient(c, c, 40, c, c, c); grd.addColorStop(0, 'rgba(90,80,110,.22)'); grd.addColorStop(1, 'rgba(0,0,0,.6)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
});
const runeTex = canvasTex(1024, (g, S) => {
  const c = S / 2, rnd = rand(11);
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#fff'; g.lineCap = 'round';
  for (const [r, w] of [[c * 0.965, 5], [c * 0.90, 2], [c * 0.46, 3], [c * 0.42, 1.5]]) { g.lineWidth = w; g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke(); }
  g.lineWidth = 3;
  for (let i = 0; i < 40; i++) {                         // rune glyphs between the outer rings
    const a = (i / 40) * TAU, r = c * 0.932; g.save(); g.translate(c + Math.cos(a) * r, c + Math.sin(a) * r); g.rotate(a + Math.PI / 2);
    g.beginPath(); for (let k = 0; k < 4; k++) { g.moveTo((rnd() - .5) * 18, (rnd() - .5) * 20); g.lineTo((rnd() - .5) * 18, (rnd() - .5) * 20); } g.stroke(); g.restore();
  }
  g.lineWidth = 2;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.46, c + Math.sin(a) * c * 0.46); g.lineTo(c + Math.cos(a) * c * 0.9, c + Math.sin(a) * c * 0.9); g.stroke(); }
  g.beginPath(); for (let i = 0; i <= 6; i++) { const a = (i * 2 / 6) * TAU + .3; const m = i === 0 ? 'moveTo' : 'lineTo'; g[m](c + Math.cos(a) * c * 0.42, c + Math.sin(a) * c * 0.42); } g.stroke();
});
const skyTex = canvasTex(512, (g, S) => {
  const grd = g.createLinearGradient(0, 0, 0, S);
  grd.addColorStop(0, '#020205'); grd.addColorStop(0.45, '#080a16'); grd.addColorStop(0.62, '#141426'); grd.addColorStop(0.72, '#0a0910'); grd.addColorStop(1, '#030305');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
});
const glowTex = canvasTex(128, (g, S) => {
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
});

// ---------------------------------------------------------------- world
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
scene.add(sky);
const moon = new THREE.Mesh(new THREE.CircleGeometry(15, 48), new THREE.MeshBasicMaterial({ color: 0xb9c4de, fog: false }));
moon.position.set(-70, 64, -200); moon.lookAt(0, 0, 0); scene.add(moon);
const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff8855, transparent: true, opacity: 0.32, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
moonHalo.scale.setScalar(120); moonHalo.position.copy(moon.position); scene.add(moonHalo);
{
  const n = 700, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = Math.random() * 1.2 + 0.08, r = 280; pos[i * 3] = Math.cos(a) * Math.cos(e) * r; pos[i * 3 + 1] = Math.sin(e) * r; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfd6ff, size: 1.3, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })));
}
const hemi = new THREE.HemisphereLight(0x6f7fc8, 0x140b0c, 0.55); scene.add(hemi);
const moonLight = new THREE.DirectionalLight(0xaebfff, 1.5);
moonLight.position.set(-14, 26, -22); moonLight.castShadow = true;
moonLight.shadow.mapSize.set(1024, 1024);
Object.assign(moonLight.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 80 });
moonLight.shadow.bias = -0.002; scene.add(moonLight);
const rim = new THREE.DirectionalLight(0x5566ff, 0.7); rim.position.set(16, 10, 20); scene.add(rim);
const bossLight = new THREE.PointLight(0xff5533, 40, 26, 1.8); scene.add(bossLight);
const frontLight = new THREE.PointLight(0xcfd8ff, 16, 16, 1.5); scene.add(frontLight);
const heroLight = new THREE.PointLight(0xffc9a0, 8, 11, 1.6); scene.add(heroLight);

const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.82, metalness: 0.12, emissive: 0xff5533, emissiveMap: runeTex, emissiveIntensity: 1.2 });
const floor = new THREE.Mesh(new THREE.CylinderGeometry(R, R - 1.5, 2.4, 64), [new THREE.MeshStandardMaterial({ color: 0x15141b, roughness: 1 }), floorMat, new THREE.MeshStandardMaterial({ color: 0x0a0a0d })]);
floor.position.y = -1.2; floor.receiveShadow = true; scene.add(floor);
const abyss = new THREE.Mesh(new THREE.CircleGeometry(260, 32), new THREE.MeshStandardMaterial({ color: 0x17151d, roughness: 1 }));
abyss.rotation.x = -Math.PI / 2; abyss.position.y = -0.06; scene.add(abyss);

{
  const rnd = rand(3);
  for (let i = 0; i < 26; i++) {                         // far silhouettes
    const a = rnd() * TAU, rr = 75 + rnd() * 90, h = 14 + rnd() * 46;
    const p = new THREE.Mesh(new THREE.BoxGeometry(4 + rnd() * 7, h, 4 + rnd() * 7), new THREE.MeshBasicMaterial({ color: 0x0b0914 }));
    p.position.set(Math.cos(a) * rr, h / 2 - 2, Math.sin(a) * rr); p.rotation.y = rnd() * 3; scene.add(p);
  }
}
// drifting embers
const EMB = 260, embPos = new Float32Array(EMB * 3), embVel = new Float32Array(EMB);
for (let i = 0; i < EMB; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * (R + 8); embPos[i * 3] = Math.cos(a) * r; embPos[i * 3 + 1] = Math.random() * 14; embPos[i * 3 + 2] = Math.sin(a) * r; embVel[i] = 0.4 + Math.random() * 1.2; }
const embGeo = new THREE.BufferGeometry(); embGeo.setAttribute('position', new THREE.BufferAttribute(embPos, 3));
const embMat = new THREE.PointsMaterial({ map: glowTex, color: 0xff8a4a, size: 0.34, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
scene.add(new THREE.Points(embGeo, embMat));

// spark particle pool
const PN = 500, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pVel = new Float32Array(PN * 3), pLife = new Float32Array(PN), pMax = new Float32Array(PN), pBase = new Float32Array(PN * 3);
let pNext = 0;
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const sparks = new THREE.Points(pGeo, new THREE.PointsMaterial({ map: glowTex, size: 0.42, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
sparks.frustumCulled = false; scene.add(sparks);
const tmpC = new THREE.Color();
function burst(pos, color, n = 20, speed = 7, up = 3, life = 0.6) {
  tmpC.set(color);
  for (let k = 0; k < n; k++) {
    const i = pNext; pNext = (pNext + 1) % PN;
    const a = Math.random() * TAU, e = Math.random() * 1.3 - 0.2, s = speed * (0.3 + Math.random() * 0.8);
    pPos[i * 3] = pos.x; pPos[i * 3 + 1] = pos.y; pPos[i * 3 + 2] = pos.z;
    pVel[i * 3] = Math.cos(a) * Math.cos(e) * s; pVel[i * 3 + 1] = Math.sin(e) * s + up; pVel[i * 3 + 2] = Math.sin(a) * Math.cos(e) * s;
    pBase[i * 3] = tmpC.r; pBase[i * 3 + 1] = tmpC.g; pBase[i * 3 + 2] = tmpC.b;
    pLife[i] = pMax[i] = life * (0.5 + Math.random() * 0.8);
  }
}
function updateParticles(dt, time) {
  for (let i = 0; i < PN; i++) {
    if (pLife[i] <= 0) { pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
    pLife[i] -= dt; const f = Math.max(0, pLife[i] / pMax[i]);
    pVel[i * 3 + 1] -= 14 * dt;
    pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    if (pPos[i * 3 + 1] < 0.05) { pPos[i * 3 + 1] = 0.05; pVel[i * 3 + 1] *= -0.4; }
    pCol[i * 3] = pBase[i * 3] * f; pCol[i * 3 + 1] = pBase[i * 3 + 1] * f; pCol[i * 3 + 2] = pBase[i * 3 + 2] * f;
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  for (let i = 0; i < EMB; i++) {
    embPos[i * 3 + 1] += embVel[i] * dt; embPos[i * 3] += Math.sin(time * 0.7 + i) * dt * 0.4;
    if (embPos[i * 3 + 1] > 15) embPos[i * 3 + 1] = 0;
  }
  embGeo.attributes.position.needsUpdate = true;
}

// weapon trail ribbon
class Trail {
  constructor(color, n = 16, gain = 0.5, inset = 0.55) {
    this.gain = gain; this.inset = inset; this.n = n; this.pos = new Float32Array(n * 2 * 3); this.col = new Float32Array(n * 2 * 3); this.color = new THREE.Color(color); this.count = 0; this.on = false;
    const idx = []; for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo = new THREE.BufferGeometry(); this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  update(base, tip, active) {
    const n = this.n, p = this.pos;
    p.copyWithin(6, 0, (n - 1) * 6);
    const q = this.inset; p[0] = base.x + (tip.x - base.x) * q; p[1] = base.y + (tip.y - base.y) * q; p[2] = base.z + (tip.z - base.z) * q; p[3] = tip.x; p[4] = tip.y; p[5] = tip.z;
    this.heat = active ? 1 : Math.max(0, (this.heat || 0) - 0.12);
    this.hist = this.hist || new Float32Array(n); this.hist.copyWithin(1, 0, n - 1); this.hist[0] = this.heat;
    for (let i = 0; i < n; i++) {
      const f = this.hist[i] * (1 - i / n) * (1 - i / n) * this.gain;
      for (let k = 0; k < 2; k++) { const o = (i * 2 + k) * 3; this.col[o] = this.color.r * f; this.col[o + 1] = this.color.g * f; this.col[o + 2] = this.color.b * f; }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- models (CC0 KayKit packs, see assets.js)
const GL = {};
async function loadAssets() {
  const L = new GLTFLoader();
  await Promise.all(Object.entries(FILES).map(async ([k, u8]) => { GL[k] = await L.parseAsync(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength), ''); }));
}
const arena = new THREE.Group(); scene.add(arena);
const flames = [], torchLights = [], runeMats = [];
const grimCache = new Map();
function grim(m) {                                      // darken and desaturate the stonework so it reads as a grim ruin
  if (!grimCache.has(m)) { const d = m.clone(); d.color.multiply(new THREE.Color(0.42, 0.44, 0.55)); d.roughness = 1; d.metalness = 0; grimCache.set(m, d); }
  return grimCache.get(m);
}
function clothBanner(x, z, ry, s) {
  const g = new THREE.PlaneGeometry(1.5, 4.6, 4, 8), a = g.attributes.position.array;
  for (let i = 0; i < a.length; i += 3) { if (a[i + 1] < -1.9) a[i + 1] += Math.abs(Math.sin(a[i] * 9)) * 0.9; a[i + 2] = Math.sin(a[i + 1] * 2.2 + a[i]) * 0.07; }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3a0a0e, roughness: 1, side: THREE.DoubleSide })); m.castShadow = true;
  const h = new THREE.Group(); h.position.set(x, 3.4 * s, z); h.rotation.y = ry; m.position.z = 0.62 * s; h.add(m);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x2a2018 })); bar.position.set(0, 2.3, 0.62 * s); h.add(bar); arena.add(h);
}
function prop(name, x, z, ry = 0, s = 1, y = 0, parent = arena) {
  const o = GL[name].scene.clone(true); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s);
  o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; c.material = grim(c.material); } });
  parent.add(o); return o;
}
function flame(x, y, z, size = 1.7, color = 0xff8a3a) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sp.position.set(x, y, z); sp.scale.setScalar(size); sp.userData = { size, seed: Math.random() * 10 }; arena.add(sp); flames.push(sp); return sp;
}
function buildArena() {
  const rnd = rand(5), RW = R + 1.25, N = 19, S = 1.5;
  const kinds = ['d_wall', 'd_wall_arched', 'd_wall_broken', 'd_wall', 'd_wall_archedwindow_gated', 'd_wall_cracked', 'd_wall_pillar'];
  const gateI = Math.round(N * 0.75);                       // the gate sits at -Z, behind the boss
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, cx = Math.cos(a), cz = Math.sin(a), ry = Math.atan2(-cx, -cz);
    const a2 = ((i + 0.5) / N) * TAU, px = Math.cos(a2) * (RW - 0.1), pz = Math.sin(a2) * (RW - 0.1), pry = Math.atan2(-Math.cos(a2), -Math.sin(a2));
    prop('d_pillar', px, pz, pry, S * 1.05);                                                  // pillar between wall sections
    if (i % 2 === 0 || Math.abs(i - gateI) <= 1) {
      prop('d_torch_mounted', Math.cos(a2) * (RW - 1.3), Math.sin(a2) * (RW - 1.3), pry, 1.8, 3.6);
      flame(Math.cos(a2) * (RW - 1.75), 4.75, Math.sin(a2) * (RW - 1.75), 2.2);
    }
    if (rnd() < 0.55) prop('d_pillar', px, pz, pry + rnd(), S * 0.9, 6.2);                    // broken upper tier
    if (i === gateI) continue;
    const gap = i === 3 || i === 11;                                                          // collapsed sections
    if (gap) { prop('d_rubble_large', cx * (RW + 0.6), cz * (RW + 0.6), ry + 0.2, 0.75); prop('d_rubble_half', cx * (RW - 1.1), cz * (RW - 1.1), ry + 1.3, 0.7); continue; }
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    prop(kind, cx * RW, cz * RW, ry, S);
    if (kind === 'd_wall' || kind === 'd_wall_cracked') clothBanner(cx * RW, cz * RW, ry, S);
    if (rnd() < 0.6) prop(rnd() < 0.5 ? 'd_wall_broken' : 'd_wall_arched', cx * RW, cz * RW, ry, S, 6);   // second storey
  }
  // the Ashen Gate: a great arch with a crypt behind it
  const ga = (gateI / N) * TAU, gx = Math.cos(ga), gz = Math.sin(ga), gry = Math.atan2(-gx, -gz);
  prop('h_arch', gx * (RW + 0.3), gz * (RW + 0.3), gry, 2.75);
  prop('h_crypt', gx * (RW + 10), gz * (RW + 10), gry, 1.7);
  const gateGlow = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 9.5), new THREE.MeshBasicMaterial({ color: 0xff5533, transparent: true, opacity: 0.5, map: glowTex, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  gateGlow.position.set(gx * (RW + 1.2), 5, gz * (RW + 1.2)); gateGlow.rotation.y = gry; arena.add(gateGlow); runeMats.push(gateGlow.material);
  // clutter around the rim of the arena
  for (let i = 0; i < 34; i++) {
    const a = rnd() * TAU, rr = R - 0.9 + rnd() * 1.2, x = Math.cos(a) * rr, z = Math.sin(a) * rr, k = rnd();
    if (Math.abs(angDiff(a, ga)) < 0.35) continue;
    if (k < 0.3) prop('h_skull', x, z, rnd() * 6, 0.55 + rnd() * 0.3);
    else if (k < 0.6) prop('h_bone_A', x, z, rnd() * 6, 1.2, 0.12);
    else if (k < 0.7) prop('h_ribcage', x, z, rnd() * 6, 1.1, 0.4);
    else if (k < 0.8) { prop('h_shrine_candles', x, z, Math.atan2(-x, -z), 1.1); flame(x, 2.0, z, 1.1, 0xffc070); }
    else if (k < 0.9) prop('d_column', x, z, rnd() * 6, 1.3);
    else prop('d_sword_shield_broken', x, z, rnd() * 6, 1.2, 0.9).rotation.x = 0.5;
  }
  // graveyard beyond the walls
  for (let i = 0; i < 70; i++) {
    const a = rnd() * TAU, rr = RW + 5 + rnd() * 34, x = Math.cos(a) * rr, z = Math.sin(a) * rr, k = rnd();
    if (Math.abs(angDiff(a, ga)) < 0.3 && rr < RW + 20) continue;
    if (k < 0.3) prop(rnd() < 0.5 ? 'h_tree_dead_large' : 'h_tree_dead_medium', x, z, rnd() * 6, 2.2 + rnd() * 2.4);
    else if (k < 0.62) prop(['h_gravestone', 'h_grave_A', 'h_gravemarker_A'][Math.floor(rnd() * 3)], x, z, Math.atan2(-x, -z) + (rnd() - .5), 1.5 + rnd());
    else if (k < 0.72) prop('h_fence_broken', x, z, rnd() * 6, 1.6);
    else if (k < 0.8) prop('h_post_skull', x, z, rnd() * 6, 1.6);
    else if (k < 0.92) { prop('h_lantern_standing', x, z, 0, 1.6); flame(x, 0.9, z, 1.6, 0xffb060); }
    else prop('h_crypt', x, z, Math.atan2(-x, -z), 1.1 + rnd() * 0.5);
  }
  for (let i = 0; i < 5; i++) {                              // a few real torch lights (the rest are glow sprites)
    const a = ((i * 4 + 0.5) / N) * TAU, l = new THREE.PointLight(0xff7a2a, 40, 22, 1.7);
    l.position.set(Math.cos(a) * (RW - 2), 4.9, Math.sin(a) * (RW - 2)); arena.add(l); torchLights.push(l);
  }
  for (let i = 0; i < 16; i++) {                             // low drifting mist
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x8fa0d0, transparent: true, opacity: 0.05, depthWrite: false }));
    const a = rnd() * TAU, rr = rnd() * (R + 6); sp.position.set(Math.cos(a) * rr, 0.9 + rnd() * 0.8, Math.sin(a) * rr); sp.scale.set(16, 5, 1); sp.userData = { a, rr, mist: true, sp: 0.02 + rnd() * 0.03 }; arena.add(sp); flames.push(sp);
  }
}
function updateArena(dt, time) {
  for (const f of flames) {
    const u = f.userData;
    if (u.mist) { u.a += u.sp * dt; f.position.x = Math.cos(u.a) * u.rr; f.position.z = Math.sin(u.a) * u.rr; continue; }
    const k = 0.85 + Math.sin(time * 11 + u.seed) * 0.1 + Math.sin(time * 23 + u.seed * 2) * 0.07; f.scale.setScalar(u.size * k);
  }
  for (let i = 0; i < torchLights.length; i++) torchLights[i].intensity = 36 + Math.sin(time * 9 + i * 2) * 8 + Math.sin(time * 17 + i) * 4;
}

// ---------------------------------------------------------------- fighters (see fighter.js)
let playerModel = null, playerTrail = null, bossModel = null, bossTrail = null;
function buildPlayer() {
  playerModel = makeFighter(GL.mannequin, 'player', scene); playerTrail = new Trail(0x7fd4ff, 10, 0.55, 0.45);
  playerModel.anim.play('Sword_Idle');
}
const BOSS_LOOK = { 1: 'warden', 2: 'mimic', 3: 'remember' };
function buildBoss(lv) {
  if (bossModel) { scene.remove(bossModel.root); scene.remove(bossTrail.mesh); }
  bossModel = makeFighter(GL.mannequin, BOSS_LOOK[lv.id], scene);
  bossTrail = new Trail(bossModel.look.glow, 6, 0.22, 0.72);
  bossModel.anim.play('Sword_Idle');
  const c = new THREE.Color(lv.color);
  floorMat.emissive.copy(c); bossLight.color.copy(c); for (const m of runeMats) m.color.copy(c);
  embMat.color.copy(c).lerp(new THREE.Color(0xffa060), 0.5);
  moonHalo.material.color.copy(c).lerp(new THREE.Color(0x8090c0), 0.6);
}

// ---------------------------------------------------------------- audio (tiny synth, no files)
let actx = null, soundOn = true, master = null;
function audioInit() { if (actx) return; try { actx = new (window.AudioContext || window.webkitAudioContext)(); master = actx.createGain(); master.gain.value = 0.55; const comp = actx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; master.connect(comp); comp.connect(actx.destination); music = createMusic(actx, master); music.setLevel(G.level); music.setOn(soundOn && !AUTOPLAY); music.setMode(musicMode); if (actx.state === 'suspended') actx.resume(); } catch (e) { actx = null; } }
function tone(freq, dur, type = 'sine', vol = 0.3, slide = 0) {
  if (!actx || !soundOn) return; const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.3, freq = 1200) {
  if (!actx || !soundOn) return; const t = actx.currentTime, n = actx.sampleRate * dur | 0, b = actx.createBuffer(1, n, actx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = actx.createBufferSource(); s.buffer = b; const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; const g = actx.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
let music = null, musicMode = 'menu';
function setMusic(m) { musicMode = m; if (music) music.setMode(m); }
const sfx = {
  swing: () => noise(0.16, 0.22, 1800), hit: () => { noise(0.12, 0.4, 600); tone(140, 0.14, 'square', 0.2, -80); },
  hurt: () => { noise(0.2, 0.45, 300); tone(90, 0.25, 'sawtooth', 0.3, -50); }, roll: () => noise(0.22, 0.14, 500),
  parry: () => { tone(1400, 0.3, 'triangle', 0.35); tone(2100, 0.4, 'sine', 0.25); noise(0.08, 0.3, 4000); },
  heal: () => { tone(520, 0.3, 'sine', 0.2, 300); }, windup: (hi) => tone(hi ? 180 : 110, 0.5, 'sawtooth', 0.12, 60),
  slam: () => { noise(0.5, 0.6, 120); tone(60, 0.5, 'sine', 0.5, -30); }, bossDie: () => { tone(200, 1.6, 'sawtooth', 0.3, -170); noise(1.2, 0.3, 400); },
  echo: () => { tone(220, 0.9, 'sine', 0.3, 660); tone(1760, 0.5, 'triangle', 0.12, -900); noise(0.5, 0.18, 2600); }, ult: () => { tone(110, 1.0, 'sawtooth', 0.3, 330); noise(0.7, 0.35, 900); tone(880, 0.6, 'triangle', 0.2, 880); },
  erupt: () => { noise(0.35, 0.45, 220); tone(80, 0.35, 'sine', 0.4, -40); }, bolt: () => { tone(700, 0.25, 'sawtooth', 0.12, -400); noise(0.15, 0.12, 3000); },
  ui: () => tone(660, 0.08, 'triangle', 0.15), adapt: () => { tone(880, 0.12, 'sine', 0.12); tone(1320, 0.2, 'sine', 0.1); },
};

// ---------------------------------------------------------------- state
const G = {
  state: 'menu', fovKick: 0, level: 0, lives: 3, score: 0, time: 0, fightTime: 0, hitstop: 0, shake: 0, slow: 1,
  profile: new PlayerProfile(), brain: null, boons: { dmg: 1, stam: 1, flask: 0 }, attempts: 0, deaths: 0, aiSource: 'built-in lines', noHit: true, echoT: 0, echoCD: 0, combo: 0, comboT: 0, maxCombo: 0, ult: 0, muts: [], curse: null, curseDir: 'left', ringR: 15.4, rolls: 0, idleT: 0, lastHurt: 0, dark: 0, flashT: 4,
};
const P = { combo: 0, sinceAtk: 9, heavy: false, dur: 0.5, pos: new THREE.Vector3(0, 0, 8), hp: 100, st: 100, flasks: 3, state: 'idle', t: 0, face: Math.PI, rollDir: new THREE.Vector3(), invuln: false, hurtCD: 0, stDelay: 0, queued: null, hitDone: false, healed: false, parryOK: false, killedBy: null, moving: 0 };
const B = { poise: 0, spin: 0, lift: 0, pos: new THREE.Vector3(0, 0, -4), hp: 1, maxHp: 1, state: 'idle', t: 0, dur: 0, face: 0, cool: 1.5, atk: null, enraged: false, chain: 0, openNoted: false, hazT: 3, boltCD: 2, openHits: 0 };
const D = { t: 20, req: false, pending: null, ash: 0 };            // AI Director clock
window.__game = { G, P, B, ATTACKS, createMusic }; window.__echo = () => (E.on ? E.state : ''); window.__hz = () => hazards.map((h) => h.kind + (h.done ? 'X' : '')).join('+');

const input = { x: 0, y: 0, keys: {}, sx: 0, sy: 0 };
function press(action) { if (G.state !== 'fight') return; P.queued = { a: action, t: 0.28 }; }

// keyboard + mouse
addEventListener('keydown', (e) => {
  if (e.repeat) return; const k = e.key.toLowerCase(); input.keys[k] = true; audioInit();
  if (k === 'j') press('attack');
  else if (k === ' ' || k === 'shift') { press('roll'); e.preventDefault(); }
  else if (k === 'k' || k === 'e') press('parry');
  else if (k === 'l' || k === 'r') press('ult');
  else if (k === 'f' || k === 'q') press('heal');
  else if (k === 'p' || k === 'escape') togglePause();
  else if (k === 'enter') { const b = document.querySelector('.screen.on button.big'); if (b) b.click(); }
});
addEventListener('keyup', (e) => { input.keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('mousedown', (e) => { audioInit(); if (isTouch) return; press(e.button === 2 ? 'parry' : 'attack'); });
addEventListener('contextmenu', (e) => e.preventDefault());

// touch: floating joystick + buttons
{
  const zone = $('stickZone'), base = $('stickBase'), knob = $('stickKnob'); let id = null, ox = 0, oy = 0;
  const set = (x, y) => { knob.style.transform = `translate(${x}px,${y}px)`; };
  zone.addEventListener('pointerdown', (e) => { audioInit(); id = e.pointerId; zone.setPointerCapture(id); const r = zone.getBoundingClientRect(); ox = e.clientX; oy = e.clientY; base.style.left = (ox - r.left - 58) + 'px'; base.style.bottom = 'auto'; base.style.top = (oy - r.top - 58) + 'px'; });
  zone.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; let dx = e.clientX - ox, dy = e.clientY - oy; const d = Math.hypot(dx, dy), m = 46; if (d > m) { dx *= m / d; dy *= m / d; } set(dx, dy); input.sx = dx / m; input.sy = -dy / m; });
  const end = (e) => { if (e.pointerId !== id) return; id = null; input.sx = input.sy = 0; set(0, 0); };
  zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  for (const [bid, act] of [['bAtk', 'attack'], ['bRoll', 'roll'], ['bParry', 'parry'], ['bHeal', 'heal'], ['bUlt', 'ult']]) {
    const b = $(bid);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); audioInit(); b.classList.add('down'); press(act); if (navigator.vibrate) navigator.vibrate(8); });
    const up = () => b.classList.remove('down'); b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
  }
}

// gamepad: any controller the browser reports with the standard (Xbox) layout
const pad = { on: false, gp: null, prev: [], x: 0, y: 0 };
function rumble(ms, strong = 0.6, weak = 0.4) { try { const a = pad.gp && pad.gp.vibrationActuator; if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); } catch (e) { /* no rumble motor */ } if (navigator.vibrate && isTouch) navigator.vibrate(Math.min(60, ms)); }
function padFocus(step) {
  const list = [...document.querySelectorAll('.screen.on button')]; if (!list.length) return null;
  let i = list.findIndex((b) => b.classList.contains('padfocus')); if (i < 0) { i = Math.max(0, list.findIndex((b) => b.classList.contains('big'))); step = 0; }
  i = (i + step + list.length) % list.length; list.forEach((b, k) => b.classList.toggle('padfocus', k === i)); return list[i];
}
function pollPad() {
  const gps = navigator.getGamepads ? navigator.getGamepads() : []; let g = null;
  for (const q of gps) if (q && q.connected && q.buttons.length >= 10) { g = q; break; }
  pad.gp = g;
  if (!g) { if (pad.on) { pad.on = false; pad.x = pad.y = 0; document.body.classList.remove('pad'); } return; }
  if (!pad.on) { pad.on = true; document.body.classList.add('pad'); $('keysHelp').innerHTML = 'Controller: <kbd>Left stick</kbd> move · <kbd>X</kbd> / <kbd>RB</kbd> strike · <kbd>A</kbd> / <kbd>B</kbd> dodge · <kbd>LB</kbd> / <kbd>LT</kbd> parry · <kbd>RT</kbd> Echo Storm · <kbd>Y</kbd> flask · <kbd>Start</kbd> pause<br>Menus: D-pad to choose, <kbd>A</kbd> to confirm. Click the page once with the mouse if you hear no sound.'; $('padTag').textContent = '🎮 Controller connected'; }
  const b = (i) => !!(g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.5)), just = (i) => b(i) && !pad.prev[i];
  let x = g.axes[0] || 0, y = -(g.axes[1] || 0); const m = Math.hypot(x, y), dz = 0.24;
  if (m < dz) { x = y = 0; } else { const k = Math.min(1, (m - dz) / (1 - dz)) / m; x *= k; y *= k; }
  const fighting = G.state === 'fight' && !paused;
  if (fighting) { if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = 1; if (b(13)) y = -1; }
  pad.x = x; pad.y = y;
  let any = false; for (let i = 0; i < 16; i++) if (just(i)) any = true; if (any) audioInit();
  if (fighting) {
    if (just(2) || just(5)) press('attack'); if (just(0) || just(1)) press('roll'); if (just(4) || just(6)) press('parry');
    if (just(3)) press('heal'); if (just(7)) press('ult'); if (just(9)) togglePause();
  } else {
    const ax = g.axes[0] || 0, ay = g.axes[1] || 0, nav = (ax > 0.6 || ay > 0.6) ? 1 : (ax < -0.6 || ay < -0.6) ? -1 : 0;
    if (just(15) || just(13) || (nav === 1 && pad.nav !== 1)) padFocus(1); else if (just(14) || just(12) || (nav === -1 && pad.nav !== -1)) padFocus(-1);
    pad.nav = nav;
    if (just(0) || just(9)) { const t = padFocus(0); if (t && !t.disabled) t.click(); }
    else if (just(1) && paused) togglePause();
  }
  pad.prev = g.buttons.map((_, i) => b(i));
}

// ---------------------------------------------------------------- UI helpers
const screens = ['sWelcome', 'sIntro', 'sDeath', 'sBoon', 'sOver', 'sPause'];
function show(id) { if (id !== 'sPause') setMusic(id === 'sIntro' ? 'intro' : id ? 'menu' : 'fight'); for (const s of screens) $(s).classList.toggle('on', s === id); $('hud').classList.toggle('on', !id || id === 'sPause'); $('touch').classList.toggle('on', !id && isTouch); }
function setBar(id, f) { $(id).firstElementChild.style.transform = `scaleX(${clamp(f, 0, 1)})`; }
let tauntTimer = 0, insightTimer = 0;
function taunt(text, secs = 4.5) { if (!text) return; const el = $('taunt'); el.textContent = '“' + text + '”'; el.classList.add('on'); tauntTimer = secs; }
function insight(text) { const el = $('insight'); el.textContent = '👁 It adapts: ' + text; el.classList.add('on'); insightTimer = 3.2; sfx.adapt(); }
let popTimer = 0;
function pop(text, color) { const el = $('pop'); el.textContent = text; el.style.color = color || '#ffe08a'; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); popTimer = 0.9; }
function best() { return Number(localStorage.getItem('echofall_best') || 0); }
function statsHTML() {
  const s = G.profile.summary();
  const row = (label, v, max = 100, suffix = '%') => `<div class="stat"><span><span>${label}</span><b>${v}${suffix}</b></span><div class="bar"><i style="transform:scaleX(${clamp(v / max, 0, 1)})"></i></div></div>`;
  return row('Rolls left', s.dodgeLeft) + row('Rolls right', s.dodgeRight) + row('Rolls back', s.dodgeBack) + row('Rolls forward', s.dodgeForward)
    + row('Panic (early) rolls', s.panicRolls) + row('Parry success', s.parrySuccess) + row('Strikes per opening', s.greed, 4, '') + row('Heals at long range', s.healsFar);
}
function memoryLine() {
  const p = G.profile, lv = LEVELS[G.level];
  if (p.dodgeTotal < 2) return lv.learn ? 'Memory: studying you…' : 'Memory: watching (it does not adapt yet)';
  const f = p.favouriteDodge(), arrow = { left: '←', right: '→', back: '↓', forward: '↑' }[f.dir];
  return `${lv.learn ? 'Knows' : 'Noting'}: rolls ${arrow} ${Math.round(f.p * 100)}% · panic ${Math.round(p.earlyRate * 100)}% · greed ${p.greed.toFixed(1)} · parry ${Math.round(p.parryRate * 100)}%`;
}

// language-model strategist / voice. Falls back to built-in lines when offline.
async function askAI(kind, extra = {}) {
  if (location.protocol === 'file:' || AUTOPLAY) return null;
  try {
    const lv = LEVELS[G.level];
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal,
      body: JSON.stringify({ kind, level: lv.id, boss: lv.name, attacks: lv.attacks, profile: G.profile.summary(), attempts: G.attempts, lives: G.lives, ...extra }) });
    clearTimeout(to);
    if (!r.ok) return null; const j = await r.json(); if (!j || j.error) return null;
    G.aiSource = j.model || 'language model'; $('aiTag').textContent = 'Boss voice + strategy: ' + G.aiSource;
    return j;
  } catch (e) { return null; }
}

// ---------------------------------------------------------------- flow
function newRun() {
  G.level = Math.min(2, Math.max(0, (Number(params.get('level')) || 1) - 1)); G.lives = 3; G.score = 0; G.profile = new PlayerProfile(); G.boons = { dmg: 1, stam: 1, flask: 0 }; G.deaths = 0; G.attempts = 0; G.ult = 0; G.maxCombo = 0; G.curse = null;
  $('aiTag').textContent = 'Boss voice: built-in lines';
  introLevel();
}
function introLevel() {
  const lv = LEVELS[G.level]; G.state = 'intro'; G.attempts = 0;
  buildBoss(lv); resetFight(lv, true);
  $('introLevel').textContent = `Guardian ${['I', 'II', 'III'][G.level]} of III`;
  $('introName').textContent = lv.name; $('introTitle').textContent = lv.title;
  $('introQuote').textContent = '“' + localTaunt(lv, G.profile, 'intro') + '”';
  const known = G.profile.dodgeTotal >= 2 && lv.learn > 0;
  $('introMem').style.display = known ? 'block' : 'none';
  $('introCurse').style.display = G.curse ? 'block' : 'none'; if (G.curse) $('introCurseText').textContent = CURSES[G.curse].name + ': ' + curseText();
  if (known) { const f = G.profile.favouriteDodge(); $('introMemText').textContent = `You roll ${f.dir} ${Math.round(f.p * 100)}% of the time, roll early ${Math.round(G.profile.earlyRate * 100)}% of the time, and take ${G.profile.greed.toFixed(1)} strikes per opening. It will open with attacks that punish this.`; }
  show('sIntro');
  askAI('intro').then((j) => { if (!j || G.state !== 'intro') return; if (j.line) $('introQuote').textContent = '“' + j.line + '”'; if (j.plan && G.brain) G.brain.setPlan(j.plan); });
}
function resetFight(lv, fresh) {
  G.brain = new BossBrain(lv, G.profile); G.profile.fights++;
  B.maxHp = lv.hp; B.hp = lv.hp; B.pos.set(0, 0, -5); B.state = 'idle'; B.t = 0; B.cool = 1.6; B.atk && clearTele(); B.atk = null; B.enraged = false; B.chain = 0; B.face = 0;
  P.pos.set(0, 0, 7); P.hp = 100; P.st = 100; P.flasks = 3 + G.boons.flask; P.state = 'idle'; P.t = 0; P.queued = null; P.hurtCD = 0; P.invuln = false; P.killedBy = null;
  G.fightTime = 0; G.noHit = true; G.slow = 1; G.echoT = 0; G.echoCD = 0; G.combo = 0; G.comboT = 0; B.hazT = 3; B.boltCD = 2.5; clearHazards(); setEcho(false); if (fresh) G.ult = Math.min(G.ult, 50); killEcho(true); B.echoAt = lv.id === 2 ? [0.5] : lv.id === 3 ? [0.55, 0.25] : []; G.muts = []; G.rolls = 0; G.idleT = 0; G.lastHurt = 0; D.t = lv.id === 1 ? 3 : lv.id === 2 ? 12 : 8; D.req = false; D.pending = null; B.openHits = 0; showMuts(); if (G.curse === 'dryFlask') P.flasks = Math.max(1, P.flasks - 1);
  playerModel.anim.play('Sword_Idle', { fade: 0 }); bossModel.anim.play('Sword_Idle', { fade: 0 }); bossModel.root.position.y = 0; B.poise = 0; P.combo = 0;
  $('bossName').textContent = lv.name; updateHUD(true);
}
function startFight() {
  G.state = 'fight'; G.attempts++; show(null); B.state = 'spawn'; B.t = 0; B.dur = 2.0; burst(v1.set(B.pos.x, 0.3, B.pos.z), LEVELS[G.level].color, 60, 6, 5, 1.2);
  if (music) { music.setLevel(G.level); music.setIntensity(1); music.muffle(false); }
  taunt($('introQuote').textContent.replace(/[“”]/g, ''), 3.5);
  { const lv = LEVELS[G.level], el = $('bossTitle'); $('btName').textContent = lv.name; $('btSub').textContent = lv.title; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
}
function playerDied() {
  G.state = 'dead'; clearHazards(); G.echoT = 0; setEcho(false); if (music) music.muffle(true); G.lives--; G.deaths++; G.score = Math.max(0, G.score - 150);
  const lv = LEVELS[G.level];
  setTimeout(() => {
    if (G.lives <= 0) return gameOver(false);
    const lc = localCoach(G.profile, P.killedBy);
    $('deathLives').textContent = '♥'.repeat(G.lives) + '♡'.repeat(3 - G.lives);
    $('deathQuote').textContent = '“' + localTaunt(lv, G.profile, 'death') + '”';
    $('coachTag').textContent = "Coach's note"; $('coachText').textContent = lc.coach; $('deathStats').innerHTML = statsHTML();
    show('sDeath');
    askAI('death', { killedBy: P.killedBy, bossHpLeft: Math.round(B.hp / B.maxHp * 100) }).then((j) => {
      if (!j) return; if (j.line) $('deathQuote').textContent = '“' + j.line + '”';
      if (j.coach) { $('coachText').textContent = j.coach; $('coachTag').textContent = "Coach's note · written by " + G.aiSource; }
      if (j.plan) G.pendingPlan = j.plan;
    });
  }, 1500);
}
function retry() { const lv = LEVELS[G.level]; resetFight(lv, false); if (G.pendingPlan) { G.brain.setPlan(G.pendingPlan); G.pendingPlan = null; } $('introQuote').textContent = localTaunt(lv, G.profile, 'intro'); startFight(); }
function bossDied() {
  const lv = LEVELS[G.level]; G.state = 'bossdead'; G.slow = 0.25; sfx.bossDie(); killEcho(true); clearHazards(); G.echoT = 0; setEcho(false); if (music) music.stinger('win');
  const timeBonus = Math.max(0, Math.round((150 - G.fightTime) * 4)), nohit = G.noHit ? 400 : 0;
  G.score += 500 * lv.id + timeBonus + nohit + Math.round(P.hp) * 2;
  burst(new THREE.Vector3(B.pos.x, 2, B.pos.z), lv.color, 120, 11, 6, 1.6);
  taunt(localTaunt(lv, G.profile, 'win'), 4);
  setTimeout(() => {
    G.slow = 1;
    if (G.level >= LEVELS.length - 1) return gameOver(true);
    $('boonQuote').textContent = '“' + localTaunt(lv, G.profile, 'win') + '”';
    $('boonScore').textContent = `${G.score} pts` + (timeBonus ? ` · speed bonus +${timeBonus}` : '') + (nohit ? ' · untouched +400' : '');
    showVerdict();
    const opts = [['Ember Edge', '+25% strike damage', () => G.boons.dmg *= 1.25], ['Deep Flask', '+1 healing flask every fight', () => G.boons.flask += 1], ['Light Feet', '+30% stamina recovery', () => G.boons.stam *= 1.3]];
    const box = $('boons'); box.innerHTML = '';
    for (const [n, d, fn] of opts) { const b = document.createElement('button'); b.className = 'boon'; b.innerHTML = `<b>${n}</b>${d}`; b.onclick = () => { sfx.ui(); fn(); G.curse = G.nextCurse; G.curseDir = G.profile.favouriteDodge().dir; G.level++; introLevel(); }; box.appendChild(b); }
    show('sBoon');
  }, 2600);
}
function curseText() { const c = CURSES[G.curse]; return G.curse === 'heavyRoll' ? `Rolling ${G.curseDir} costs double stamina.` : c.text(G.profile); }
function showVerdict() {                                 // AI between fights: it judges how you played and curses the habit it found
  G.nextCurse = chooseCurse(G.profile); G.title = playerTitle(G.profile);
  const paint = (by) => { $('verdictTitle').textContent = G.title; $('verdictTag').textContent = "The Echo's verdict" + (by ? ' · written by ' + by : ''); $('curseName').textContent = CURSES[G.nextCurse].name; $('curseText').textContent = CURSES[G.nextCurse].text(G.profile); };
  $('verdictText').textContent = localVerdict(G.profile); paint('');
  askAI('verdict', { curses: Object.keys(CURSES) }).then((j) => {
    if (!j || G.state !== 'bossdead') return; if (j.verdict) $('verdictText').textContent = j.verdict; if (j.title) G.title = j.title; if (j.curse && CURSES[j.curse]) G.nextCurse = j.curse; paint(G.aiSource);
  });
}
// ---- AI Director: every so often the boss rewrites one rule of the fight to counter what it measured
function hasMut(k) { return G.muts.includes(k); }
function showMuts() { const el = $('muts'); const parts = G.muts.map((k) => MUTATIONS[k].name); if (G.curse) parts.push('Curse: ' + CURSES[G.curse].name); el.textContent = parts.length ? '☠ ' + parts.join(' · ') : ''; }
function applyMutation(key, line, by) {
  const lv = LEVELS[G.level], M = MUTATIONS[key]; if (!M) return;
  G.muts = G.muts.filter((k) => k !== key); G.muts.push(key); while (G.muts.length > (lv.id === 3 ? 2 : 1)) G.muts.shift();
  $('mutName').textContent = M.name; $('mutRule').textContent = M.rule; $('mutWhy').textContent = 'Because ' + M.why + '.' + (by ? '  (chosen by ' + by + ')' : '');
  const el = $('mutBanner'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 4200);
  if (line) setTimeout(() => { if (G.state === 'fight') taunt(line, 4); }, 4300); sfx.adapt(); sfx.slam(); if (music) music.stinger('phase'); G.shake = 0.7; rumble(300, 0.8, 0.8);
  burst(v1.set(B.pos.x, 2.5, B.pos.z), 0xc9a2ff, 90, 10, 6, 1.1); spawnRing(B.pos.x, B.pos.z, 13, 0xc9a2ff); showMuts();
}
function updateDirector(dt) {
  const lv = LEVELS[G.level];
  G.idleT += P.moving < 0.1 && P.state === 'idle' ? dt : 0; G.lastHurt += dt;
  if (B.state === 'dead' || B.state === 'spawn' || (lv.id === 1 && !B.enraged)) return;
  D.t -= dt;
  const avail = Object.keys(MUTATIONS).filter((k) => !G.muts.includes(k));
  if (D.t < 4 && !D.req) { D.req = true; D.pending = null; askAI('director', { mutations: avail, active: G.muts }).then((j) => { if (j && j.mutation && avail.includes(j.mutation)) D.pending = j; }); }
  if (D.t <= 0) {
    const ctx = { rollsPerMin: G.rolls / Math.max(10, G.fightTime) * 60, idleFrac: G.idleT / Math.max(5, G.fightTime), noHitStreak: G.lastHurt / 10 };
    const j = D.pending; applyMutation(j ? j.mutation : chooseMutation(G.profile, ctx, G.muts), j && j.line, j ? G.aiSource : '');
    D.t = lv.id === 1 ? 1e9 : lv.id === 2 ? 30 : 22; D.req = false; D.pending = null;
  }
  if (hasMut('ashfall')) { D.ash -= dt; if (D.ash <= 0) { D.ash = 1.5; spawnSigil(P.pos.x, P.pos.z, 2.0, 1.0, Math.round(10 * lv.dmg)); const a = Math.random() * TAU; spawnSigil(P.pos.x + Math.cos(a) * 4, P.pos.z + Math.sin(a) * 4, 1.8, 1.2, Math.round(10 * lv.dmg)); } }
}
function gameOver(won) {
  G.state = 'over'; G.won = won;
  if (won) G.score += G.lives * 300;
  const prev = best(); if (G.score > prev) localStorage.setItem('echofall_best', String(G.score));
  $('overTitle').textContent = won ? 'The Echo Is Silent' : 'The Echo Remains';
  $('overTitle').style.color = won ? '#ffd9a8' : '#d8473a';
  $('overSub').textContent = won ? `All three guardians fell. Deaths: ${G.deaths}. Longest combo: ${G.maxCombo}.` : `You fell to ${LEVELS[G.level].name}. It learned you faster than you learned it.`;
  $('overScore').textContent = `${G.score} pts`;
  $('overBest').textContent = G.score > prev ? 'New best score!' : `Best: ${Math.max(prev, G.score)} pts`;
  $('overStats').innerHTML = statsHTML(); $('overEpithet').textContent = 'The Echo named you: ' + (G.title || playerTitle(G.profile));
  if (music) { music.muffle(false); music.stinger(won ? 'win' : 'lose'); }
  show('sOver');
}
let paused = false;
function togglePause() { if (G.state !== 'fight') return; paused = !paused; show(paused ? 'sPause' : null); }
$('btnStart').onclick = () => { audioInit(); sfx.ui(); newRun(); };
$('btnFight').onclick = () => { audioInit(); sfx.ui(); startFight(); };
$('btnRetry').onclick = () => { sfx.ui(); retry(); };
$('btnAgain').onclick = () => { sfx.ui(); newRun(); };
$('btnResume').onclick = () => togglePause();
$('btnQuit').onclick = () => { paused = false; newRun(); };
$('bPause').onclick = () => togglePause();
$('bSound').onclick = () => { soundOn = !soundOn; $('bSound').textContent = soundOn ? '🔊' : '🔇'; if (music) music.setOn(soundOn); };
document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'fight' && !paused) togglePause(); });
$('bestLine').textContent = best() ? `Best score: ${best()} pts` : '';
if (isTouch) $('keysHelp').innerHTML = 'Joystick on the left moves you. Buttons on the right: STRIKE, DODGE, PARRY, FLASK.<br>Landscape plays best.';

// ---------------------------------------------------------------- telegraph zones
const teleGroup = new THREE.Group(); scene.add(teleGroup);
function clearTele() { while (teleGroup.children.length) { const m = teleGroup.children.pop(); m.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } }
function flat(geo, color, opacity) { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; return m; }
function makeTele(a) {
  clearTele();
  const col = a.def.parry ? 0xff2a1a : 0xff8a00, g = new THREE.Group(); g.position.y = 0.06; teleGroup.add(g); a.tele = g;
  if (a.shape === 'sector') {
    const th = a.half * 2;
    g.add(flat(new THREE.CircleGeometry(a.r, 40, -a.half, th), col, 0.16));
    a.fill = flat(new THREE.CircleGeometry(a.r, 40, -a.half, th), col, 0.5); a.fill.position.y = 0.02; g.add(a.fill);
    g.add(flat(new THREE.RingGeometry(a.r - 0.1, a.r, 40, 1, -a.half, th), col, 0.9));
  } else if (a.shape === 'rect') {
    const mk = (o) => { const geo = new THREE.PlaneGeometry(a.len, 2.3); geo.translate(a.len / 2, 0, 0); return flat(geo, col, o); };
    g.add(mk(0.16)); a.fill = mk(0.5); a.fill.position.y = 0.02; g.add(a.fill);
  } else if (a.shape === 'beam') {
    const mk = (o) => { const geo = new THREE.PlaneGeometry(a.len, 1.3); geo.translate(a.len / 2, 0, 0); return flat(geo, col, o); };
    g.add(mk(0.14)); a.fill = mk(0.45); a.fill.position.y = 0.02; g.add(a.fill);
    const bm = (w, c, o) => { const geo = new THREE.BoxGeometry(a.len, w, w); geo.translate(a.len / 2, 1.25, 0); const q = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); q.visible = false; g.add(q); return q; };
    a.beamA = bm(1.7, LEVELS[G.level].color, 0.3); a.beamC = bm(0.9, LEVELS[G.level].color, 0.55); a.beamB = bm(0.3, 0xfff2e0, 0.95);
  } else if (a.shape === 'wave') {
    g.add(flat(new THREE.CircleGeometry(2.2, 32), col, 0.3));
    a.fill = flat(new THREE.RingGeometry(0.9, 1.0, 64), col, 0.95); g.add(a.fill);
  }
}
function placeTele(a) {
  if (!a.tele) return; a.tele.position.x = a.ox; a.tele.position.z = a.oz; a.tele.rotation.y = -a.ang;
}
function inZone(a, x, z) {
  const dx = x - a.ox, dz = z - a.oz, d = Math.hypot(dx, dz);
  if (a.shape === 'sector') return d <= a.r + 0.3 && (a.half >= Math.PI - 0.01 || Math.abs(angDiff(Math.atan2(dz, dx), a.ang)) <= a.half);
  if (a.shape === 'rect') return Math.hypot(x - B.pos.x, z - B.pos.z) < 1.9;
  if (a.shape === 'beam') { const da = Math.abs(angDiff(Math.atan2(dz, dx), a.ang)); return d < a.len && da < 1.2 && Math.sin(da) * d < 0.85; }
  if (a.shape === 'wave') return Math.abs(d - a.waveR) < 0.9;
  return false;
}

// ---------------------------------------------------------------- player
const COST = { attack: 13, roll: 17, parry: 10, heal: 0, ult: 0 };
const DUR = { attack: 0.4, roll: 0.5, parry: 0.42, heal: 0.9, hurt: 0.32, ult: 1.55 };
const RANKS = [[0, ''], [3, 'D'], [6, 'C'], [10, 'B'], [15, 'A'], [22, 'S'], [32, 'SS']];
function addUlt(n) { const was = G.ult; G.ult = Math.min(100, G.ult + n); if (was < 100 && G.ult >= 100) { pop(isTouch ? 'ECHO STORM READY' : 'ECHO STORM READY  [L]', '#c9a2ff'); sfx.adapt(); } }
function setEcho(on) { document.body.classList.toggle('echo', on); if (music) music.muffle(on); }
function comboMult() { return 1 + Math.min(G.combo, 30) * 0.1; }
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
function startAction(a, fx, fz, rx, rz, mvx, mvz) {
  if (a === 'heal' && (P.flasks <= 0 || P.hp >= 100)) return false;
  if (a === 'ult') { if (G.ult < 100 || B.state === 'dead' || B.state === 'spawn') return false; G.ult = 0; P.ultN = 0; G.echoT = 1.7; setEcho(true); sfx.ult(); pop('ECHO STORM', '#c9a2ff'); G.fovKick = 1; }
  if (COST[a] && P.st < COST[a] * 0.4) return false;
  P.heavy = false; P.dash = false; P.dur = DUR[a]; P.noIframes = false;
  if (a === 'attack') { P.combo = P.sinceAtk < 0.55 ? (P.combo + 1) % 3 : 0; if (P.combo === 2) { P.heavy = true; P.dur = 0.68; P.st = Math.max(0, P.st - 8); }
    if (P.sinceRoll < 0.22) { P.dash = true; P.heavy = true; P.dur = 0.55; P.combo = 0; pop('DASH STRIKE', '#bfe6ff'); } }
  P.st = Math.max(0, P.st - COST[a]); P.stDelay = 0.45; P.state = a; P.t = 0; P.hitDone = false; P.healed = false; P.parryOK = false;
  const dist = Math.hypot(B.pos.x - P.pos.x, B.pos.z - P.pos.z);
  if (a === 'attack') { sfx.swing(); if (B.state === 'recover' || B.state === 'stagger') G.profile.noteStrikeInOpening(); echoReact(); }
  if (a === 'roll') {
    sfx.roll();
    let dx = mvx, dz = mvz; if (Math.hypot(dx, dz) < 0.2) { dx = -fx; dz = -fz; }          // no stick input = roll back
    const l = Math.hypot(dx, dz); dx /= l; dz /= l; P.rollDir.set(dx, 0, dz);
    const df = dx * fx + dz * fz, dr = dx * rx + dz * rz;
    const dir = Math.abs(df) > Math.abs(dr) ? (df > 0 ? 'forward' : 'back') : (dr > 0 ? 'right' : 'left');
    const wf = B.state === 'windup' ? B.t / B.dur : (B.state === 'active' ? 1 : null);
    G.profile.noteDodge(dir, wf); G.rolls++;
    let extra = 0; if (hasMut('leaden')) extra += COST.roll * 0.8; if (G.curse === 'heavyRoll' && dir === G.curseDir) extra += COST.roll; P.st = Math.max(0, P.st - extra); if (extra) dmgNumber(P.pos.x, 1.6, P.pos.z, 'heavy', '#8fd66b', false);
    if (G.curse === 'panicTax' && wf !== null && wf < 0.45) { P.noIframes = true; dmgNumber(P.pos.x, 2.3, P.pos.z, 'too early', '#ff9a6a', false); }
    burst(v1.set(P.pos.x, 0.2, P.pos.z), 0x888899, 6, 2, 1, 0.4);
  }
  if (a === 'heal') { G.profile.noteHeal(dist); if (LEVELS[G.level].learn > 0 && B.state === 'idle') B.cool = Math.min(B.cool, 0.15); }
  return true;
}
function damagePlayer(dmg, attackName) {
  if (P.state === 'ult') return;
  G.combo = 0; G.lastHurt = 0; P.hp -= dmg; P.hurtCD = 0.6; P.state = 'hurt'; P.t = 0; P.dur = DUR.hurt; P.queued = null; G.noHit = false; G.fovKick = 1; dmgNumber(P.pos.x, 2.2, P.pos.z, String(dmg), '#ff5a4a', false);
  playerModel.flash = 1; playerModel.flashTint = 0.2; G.shake = 0.8; G.hitstop = 0.1; sfx.hurt();
  $('vignette').style.opacity = 0.9; setTimeout(() => $('vignette').style.opacity = P.hp < 30 && P.hp > 0 ? 0.35 : 0, 220);
  burst(v1.set(P.pos.x, 1.2, P.pos.z), 0xff3020, 22, 6, 3, 0.5);
  rumble(180, 1, 0.7);
  if (P.hp <= 0) { P.hp = 0; P.state = 'dead'; P.killedBy = attackName; playerDied(); }
}
function updatePlayer(dt, time) {
  const fx0 = B.pos.x - P.pos.x, fz0 = B.pos.z - P.pos.z, dist = Math.hypot(fx0, fz0) || 0.001;
  const fx = fx0 / dist, fz = fz0 / dist, rx = -fz, rz = fx;                 // forward = toward boss, right = screen right
  let ix = input.sx, iy = input.sy; const k = input.keys;
  if (k['a'] || k['arrowleft']) ix -= 1; if (k['d'] || k['arrowright']) ix += 1; if (k['w'] || k['arrowup']) iy += 1; if (k['s'] || k['arrowdown']) iy -= 1;
  ix += pad.x; iy += pad.y;
  if (AUTOPLAY) { const b = botInput(dist); ix = b.x; iy = b.y; }
  const il = Math.hypot(ix, iy); if (il > 1) { ix /= il; iy /= il; }
  const mvx = rx * ix + fx * iy, mvz = rz * ix + fz * iy;
  P.hurtCD = Math.max(0, P.hurtCD - dt); P.sinceAtk += dt; P.sinceRoll = (P.sinceRoll || 0) + dt;
  if (P.queued) { P.queued.t -= dt; if (P.queued.t <= 0) P.queued = null; }
  G.profile.noteDistance(dist);
  P.moving = 0; P.invuln = false;
  const lock = Math.atan2(fx, fz), A = playerModel.anim;
  const ex = E.pos.x - P.pos.x, ez = E.pos.z - P.pos.z, dE = Math.hypot(ex, ez) || 0.001;     // aim at whichever enemy is closer
  if (P.state !== 'attack') P.target = E.on && E.state !== 'spawn' && dE < dist - 0.3 && dE < 5.5 ? 'echo' : 'boss';
  const onE = P.target === 'echo' && E.on, tfx = onE ? ex / dE : fx, tfz = onE ? ez / dE : fz, tdist = onE ? dE : dist, tlock = Math.atan2(tfx, tfz);

  if (P.state === 'dead') { A.play('Death01', { loop: false, fade: 0.08 }); updateFighter(playerModel, dt, time, 0); playerTrail.update(v3, v3, false); return; }
  if (P.state === 'idle') {
    if (P.queued && startAction(P.queued.a, fx, fz, rx, rz, mvx, mvz)) {
      P.queued = null;
      if (P.state === 'attack') { const a = A.play('Sword_Attack', { loop: false, restart: true, fade: 0.06, scale: P.heavy ? 1.5 : 2.3 }); a.time = P.heavy ? 0.06 : 0.13; }
      else if (P.state === 'roll') A.play('Roll', { loop: false, restart: true, fade: 0.05, scale: 1.9 });
      else if (P.state === 'parry') A.play('Punch_Jab', { loop: false, restart: true, fade: 0.04, scale: 1.25 });
      else if (P.state === 'heal') A.play('Interact', { loop: false, restart: true, fade: 0.1, scale: 2.0 });
    } else {
      const sp = 7.4; P.pos.x += mvx * sp * dt; P.pos.z += mvz * sp * dt; P.moving = Math.min(1, Math.hypot(mvx, mvz));
      if (P.moving < 0.12) { P.face = lock; A.play('Sword_Idle', { fade: 0.2 }); }
      else { P.face = Math.atan2(mvx, mvz); A.play('Jog_Fwd_Loop', { fade: 0.15, scale: 0.75 + P.moving * 0.6 }); }
    }
  }
  if (P.state !== 'idle') {
    P.t += dt; const t = P.t, D = P.dur;
    if (P.state === 'attack') {
      P.face = tlock; const hitAt = P.heavy ? 0.26 : 0.14;
      if (t < hitAt + 0.05) { const st = P.dash ? Math.min(16, Math.max(0, tdist - 2) / hitAt) : P.heavy ? 3.4 : 2.4; P.pos.x += tfx * st * dt; P.pos.z += tfz * st * dt; }
      if (!P.hitDone && t >= hitAt) {
        P.hitDone = true; spawnSlash(P.pos.x + tfx * 0.9, P.pos.z + tfz * 0.9, tlock, P.heavy ? 2.5 : 1.9, P.dash ? 0xffffff : P.heavy ? 0xffe6b0 : 0xbfe6ff, 1.25);
        const reach = 2.6 + LEVELS[G.level].scale * 0.45 + (P.heavy ? 0.4 : 0);
        if (P.target === 'echo' && E.on) { if (tdist < 3.1) hitEcho(P.heavy); }
        else if (dist < reach && B.state !== 'dead') hitBoss(P.heavy);
      }
      if (t >= D) P.sinceAtk = 0;
    } else if (P.state === 'roll') {
      const u = t / D, sp = 5.6 / D * (u < 0.75 ? 1.2 : 0.4); P.pos.x += P.rollDir.x * sp * dt; P.pos.z += P.rollDir.z * sp * dt;
      P.face = Math.atan2(P.rollDir.x, P.rollDir.z); P.invuln = t > 0.02 && t < 0.36 && !P.noIframes; if (t >= D - 0.02) P.sinceRoll = 0;
    } else if (P.state === 'parry') {
      P.face = lock;
      if (t >= D && !P.parryOK && (B.state === 'windup' || B.state === 'active')) G.profile.noteParry(false);
    } else if (P.state === 'heal') {
      P.pos.x += mvx * 1.6 * dt; P.pos.z += mvz * 1.6 * dt; P.face = lock;
      if (!P.healed && t > 0.62) { P.healed = true; P.flasks--; P.hp = Math.min(100, P.hp + 45); sfx.heal(); burst(v1.set(P.pos.x, 1.2, P.pos.z), 0x66ff99, 26, 3, 4, 0.9); $('vignette').style.opacity = 0; }
    } else if (P.state === 'ult') {                                       // Echo Storm: five strikes from five sides, untouchable throughout
      P.invuln = true; const n = Math.min(5, Math.floor(t / 0.26) + 1);
      if (n > P.ultN && t < 1.4) {
        P.ultN = n; const last = n === 5, ang = Math.atan2(P.pos.z - B.pos.z, P.pos.x - B.pos.x) + 2.5, rr = 1.6 + LEVELS[G.level].scale * 0.5;
        burst(v1.set(P.pos.x, 1.2, P.pos.z), 0xb48cff, 26, 5, 2, 0.5);
        P.pos.set(B.pos.x + Math.cos(ang) * rr, 0, B.pos.z + Math.sin(ang) * rr);
        const lk = Math.atan2(B.pos.x - P.pos.x, B.pos.z - P.pos.z); P.face = lk; playerModel.root.rotation.y = lk;
        const a2 = A.play('Sword_Attack', { loop: false, restart: true, fade: 0.02, scale: last ? 1.6 : 2.6 }); a2.time = 0.13;
        spawnSlash(lerp(P.pos.x, B.pos.x, 0.5), lerp(P.pos.z, B.pos.z, 0.5), lk, last ? 3.4 : 2.6, 0xc9a2ff, 1.3 + Math.random() * 0.8);
        sfx.swing(); if (B.state !== 'dead') hitBoss(last, true);
        if (last) { spawnRing(B.pos.x, B.pos.z, 7, 0xb48cff); G.shake = 1; }
      }
    } else if (P.state === 'hurt') {
      if (A.name !== 'Hit_Chest') A.play('Hit_Chest', { loop: false, restart: true, fade: 0.03, scale: 0.9 });
      const kb = 5 * Math.max(0, 1 - t / 0.25); P.pos.x -= fx * kb * dt; P.pos.z -= fz * kb * dt;
    }
    if (P.state !== 'dead' && P.t >= P.dur) P.state = 'idle';
  }
  // stamina
  P.stDelay -= dt; if (P.stDelay <= 0 && P.state !== 'roll' && P.state !== 'attack') P.st = Math.min(100, P.st + 46 * G.boons.stam * dt);
  // stay in arena, don't overlap boss
  G.ringR = damp(G.ringR, hasMut('closing') && G.state === 'fight' ? 8.6 : RP, 1.2, dt);
  const pr = Math.hypot(P.pos.x, P.pos.z); if (pr > G.ringR) { P.pos.x *= G.ringR / pr; P.pos.z *= G.ringR / pr; }
  const minD = 0.75 + LEVELS[G.level].scale * 0.42, dd = Math.hypot(P.pos.x - B.pos.x, P.pos.z - B.pos.z);
  if (E.on && dE < 0.95) { P.pos.x -= ex / dE * (0.95 - dE); P.pos.z -= ez / dE * (0.95 - dE); }
  if (dd < minD && B.state !== 'dead') { const nx = (P.pos.x - B.pos.x) / (dd || 1), nz = (P.pos.z - B.pos.z) / (dd || 1); P.pos.x = B.pos.x + nx * minD; P.pos.z = B.pos.z + nz * minD; }
  playerModel.root.position.copy(P.pos); heroLight.position.set(P.pos.x, 3, P.pos.z); frontLight.position.set(lerp(P.pos.x, B.pos.x, 0.62), 4.6, lerp(P.pos.z, B.pos.z, 0.62));
  playerModel.root.rotation.y += angDiff(P.face, playerModel.root.rotation.y) * (1 - Math.exp(-16 * dt));
  updateFighter(playerModel, dt, time, P.state === 'roll' ? 1 : P.moving);
  playerModel.root.updateMatrixWorld(true);
  playerModel.tip.getWorldPosition(v2); playerModel.base.getWorldPosition(v3);
  playerTrail.update(v3, v2, P.state === 'ult' || (P.state === 'attack' && P.t > 0.04 && P.t < (P.heavy ? 0.44 : 0.3)));
}
function hitBoss(heavy, ult) {
  const stag = B.state === 'stagger', lv = LEVELS[G.level], echo = G.echoT > 0 && !ult;
  const dmg = Math.round(14 * G.boons.dmg * (heavy ? 1.9 : 1) * (stag ? 1.8 : 1) * (echo ? 1.25 : 1) * (ult ? 1.25 : 1));
  G.combo++; G.comboT = 3.2; G.maxCombo = Math.max(G.maxCombo, G.combo); if (!ult) addUlt(heavy ? 9 : 5);
  B.hp -= dmg; G.score += Math.round(dmg * 2 * comboMult()); bossModel.flash = 0.32; bossModel.flashTint = 1; G.hitstop = stag || heavy ? 0.11 : 0.06; G.shake = Math.max(G.shake, stag || heavy ? 0.55 : 0.28); G.fovKick = Math.max(G.fovKick, heavy || stag ? 1 : 0.5); sfx.hit(); if (heavy || stag) sfx.slam();
  const hx = lerp(P.pos.x, B.pos.x, 0.7), hz = lerp(P.pos.z, B.pos.z, 0.7);
  burst(v1.set(hx, 1.6, hz), stag ? 0xffe08a : 0xffffff, stag || heavy ? 40 : 18, 9, 3, 0.45); burst(v1.set(hx, 1.6, hz), lv.color, 14, 6, 2, 0.6);
  dmgNumber(B.pos.x, 2.4 + lv.scale, B.pos.z, String(dmg), stag ? '#ffe08a' : '#ffffff', stag || heavy);
  if (heavy || stag) rumble(120, 0.7, 0.5);
  if (hasMut('thorns') && !ult && !stag && ++B.openHits >= 3) { B.openHits = 0; pop('THORNS', '#ff7a5a'); burst(v1.set(hx, 1.6, hz), 0xff4a2a, 40, 9, 3, 0.5); damagePlayer(Math.round(8 * lv.dmg), 'thorns'); }
  if (!stag) { B.poise += ult ? 8 : heavy ? 36 : 14; if (B.poise >= 100 && B.hp > 0) { pop('POSTURE BROKEN', '#ffe08a'); sfx.parry(); G.hitstop = 0.15; breakBoss(); } }
  if (!B.enraged && B.hp <= B.maxHp * 0.5 && B.hp > 0) { B.enraged = true; taunt(localTaunt(lv, G.profile, 'half')); burst(v1.set(B.pos.x, 2, B.pos.z), lv.color, 110, 12, 6, 1.2); G.shake = 1; pop('PHASE II', '#ff7a5a'); rumble(400, 1, 1); G.flashT = 0.1; spawnRing(B.pos.x, B.pos.z, 11, lv.color); B.hazT = 1.2; B.boltCD = 2; if (music) { music.setIntensity(2); music.stinger('phase'); } askAI('half').then((j) => { if (j && j.line && G.state === 'fight') taunt(j.line); if (j && j.plan && G.brain) G.brain.setPlan(j.plan); }); }
  if (B.echoAt && B.echoAt.length && B.hp > 0 && B.hp / B.maxHp <= B.echoAt[0]) { B.echoAt.shift(); if (!E.on) E.spawnIn = 1.6; }
  if (B.hp <= 0) { B.hp = 0; B.state = 'dead'; B.t = 0; clearTele(); B.atk = null; bossDied(); }
}

// ---------------------------------------------------------------- boss
function beginAttack(name, dist) {
  const lv = LEVELS[G.level], def = hasMut('sealed') ? { ...ATTACKS[name], parry: false } : ATTACKS[name], tempo = lv.tempo * (B.enraged ? 0.87 : 1) * (B.chain ? 0.72 : 1);
  const a = { name, def, hit: false, dodged: false, ox: B.pos.x, oz: B.pos.z, ang: 0, lockAt: lv.id === 3 ? 0.72 : 0.6, waveR: 0 };
  const sc = lv.scale;
  if (name === 'slash' || name === 'feint') { a.shape = 'sector'; a.half = 0.95; a.r = 3.4 + sc * 0.75; a.off = 0; }
  else if (name === 'sweepLeft' || name === 'sweepRight') { a.shape = 'sector'; a.half = 1.26; a.r = 4.9 + sc * 0.75; a.off = name === 'sweepLeft' ? 0.78 : -0.78; }
  else if (name === 'slam') { a.shape = 'sector'; a.half = Math.PI; a.r = 4.2 + sc * 0.6; a.off = 0; }
  else if (name === 'lunge') { a.shape = 'rect'; a.len = clamp(dist + 3, 6, 13); a.off = 0; }
  else if (name === 'shockwave') { a.shape = 'wave'; a.off = 0; }
  else if (name === 'blink') { a.shape = 'sector'; a.half = 1.05; a.r = 3.7 + sc * 0.75; a.off = 0; a.lockAt = 0.86; }
  else if (name === 'beam') {                                                    // the lance turns the way this player habitually rolls
    const f = G.profile.favouriteDodge(); a.dirSign = G.profile.confidence > 0.4 && f.dir === 'left' ? 1 : G.profile.confidence > 0.4 && f.dir === 'right' ? -1 : (Math.random() < 0.5 ? 1 : -1);
    a.shape = 'beam'; a.len = R + 3; a.off = -a.dirSign * 0.95; a.lockAt = 0.55;
  }
  B.openHits = 0;
  B.atk = a; B.state = 'windup'; B.t = 0; B.dur = def.windup * tempo; makeTele(a);
  sfx.windup(!def.parry);
  if (G.brain.insight) insight(G.brain.insight);
}
function teleProgress(a, u) {
  if (a.name === 'blink') return u < 0.5 ? 0 : (u - 0.5) / 0.5;
  if (hasMut('hesitate') && a.name !== 'feint' && a.shape !== 'wave' && a.shape !== 'beam') return u < 0.35 ? (u / 0.35) * 0.6 : u < 0.78 ? 0.6 : 0.6 + ((u - 0.78) / 0.22) * 0.4;
  if (a.name !== 'feint') return u;
  return u < 0.3 ? (u / 0.3) * 0.62 : u < 0.86 ? 0.62 : 0.62 + ((u - 0.86) / 0.14) * 0.38;      // fills, hesitates, snaps
}
// which clip each attack plays, and the moment in that clip where the weapon lands
const BOSS_CLIP = {
  slash: ['Sword_Attack', 0.42], feint: ['Sword_Attack', 0.42], sweepLeft: ['Sword_Attack', 0.4], sweepRight: ['Sword_Attack', 0.4],
  lunge: ['Sword_Attack', 0.34], slam: ['Jump_Start', 0.55], shockwave: ['Spell_Simple_Idle_Loop', 1.5], blink: ['Sword_Attack', 0.42], beam: ['Spell_Simple_Idle_Loop', 1.5],
};
const ease = (u) => u * u * (3 - 2 * u);
function updateBoss(dt, time) {
  const lv = LEVELS[G.level], m = bossModel, A = m.anim;
  const dx = P.pos.x - B.pos.x, dz = P.pos.z - B.pos.z, dist = Math.hypot(dx, dz) || 0.001, gx = dx / dist, gz = dz / dist;
  let trailOn = false, moveSp = 0, hidden = false; B.spin = 0; B.lift = 0;
  const turn = (rate) => { B.face += clamp(angDiff(Math.atan2(gx, gz), B.face), -rate * dt, rate * dt); };
  B.t += dt; B.poise = Math.max(0, B.poise - 6 * dt);
  if (G.state === 'fight' && B.state !== 'dead' && B.state !== 'spawn' && P.state !== 'dead') bossHazards(dt, lv, dist, gx, gz);
  if (B.state === 'dead') {
    A.play('Death01', { loop: false, fade: 0.1 }); updateFighter(m, dt * 0.8, time, 0);
    if (Math.random() < 0.5) burst(v1.set(B.pos.x + (Math.random() - .5) * 2, 0.5 + Math.random() * 2, B.pos.z + (Math.random() - .5) * 2), lv.color, 3, 2, 3, 1.1);
    m.root.position.copy(B.pos); m.root.position.y = -Math.max(0, B.t - 2.4) * 1.2; bossTrail.update(v3, v3, false); return;
  }
  if (B.state === 'spawn') {
    A.play('Sword_Idle', { fade: 0 }); turn(3); B.lift = -(1 - ease(Math.min(1, B.t / B.dur))) * lv.scale * 2.4;
    if (Math.random() < 0.6) burst(v1.set(B.pos.x + (Math.random() - .5) * 2.4, 0.1, B.pos.z + (Math.random() - .5) * 2.4), lv.color, 3, 3, 5, 0.9);
    if (B.t >= B.dur) { B.state = 'idle'; B.cool = 0.6; G.shake = 0.5; sfx.slam(); }
  } else if (B.state === 'idle') {
    turn(5); const want = 2.3 + lv.scale * 0.5; let moving = false;
    if (dist > want) { const sp = lv.speed * 1.2 * (B.enraged ? 1.2 : 1); B.pos.x += gx * sp * dt; B.pos.z += gz * sp * dt; moving = true; moveSp = 0.6; }
    A.play(moving ? 'Walk_Loop' : 'Sword_Idle', { fade: 0.25, scale: moving ? lv.speed / (1.25 * lv.scale) * 1.15 : 0.8 });
    B.cool -= dt;
    if (B.cool <= 0 && P.state !== 'dead' && (dist < 6.2 || B.cool < -1.4)) {
      const ctx = { dist, playerHpFrac: P.hp / 100, bossHpFrac: B.hp / B.maxHp, playerHealing: P.state === 'heal', playerAttacking: P.state === 'attack' };
      beginAttack(G.brain.choose(ctx), dist);
    }
  } else if (B.state === 'windup') {
    const a = B.atk, u = B.t / B.dur, clip = BOSS_CLIP[a.name];
    if (u < a.lockAt) { turn(a.name === 'slam' ? 2 : 6); a.ox = B.pos.x; a.oz = B.pos.z; a.ang = Math.atan2(gz, gx) + a.off; a.gx = gx; a.gz = gz; a.dist = dist; }
    if (a.name === 'blink') {
      hidden = u > 0.14 && u < 0.5;
      if (!a.tp && u >= 0.5) {                                                     // reappear on the side this player habitually rolls to
        a.tp = true; const f = G.profile.confidence > 0.4 ? G.profile.favouriteDodge().dir : 'back';
        const d = { left: [-gz, gx], right: [gz, -gx], back: [gx, gz], forward: [-gx, -gz] }[f];
        burst(v1.set(B.pos.x, 2, B.pos.z), lv.color, 50, 7, 4, 0.7);
        B.pos.set(P.pos.x + d[0] * 3.1, 0, P.pos.z + d[1] * 3.1); const rr = Math.hypot(B.pos.x, B.pos.z); if (rr > G.ringR - 0.7) { B.pos.x *= (G.ringR - 0.7) / rr; B.pos.z *= (G.ringR - 0.7) / rr; }
        B.face = Math.atan2(P.pos.x - B.pos.x, P.pos.z - B.pos.z); a.ox = B.pos.x; a.oz = B.pos.z; a.ang = Math.atan2(P.pos.z - B.pos.z, P.pos.x - B.pos.x);
        burst(v1.set(B.pos.x, 2, B.pos.z), lv.color, 60, 8, 4, 0.7); sfx.bolt(); G.shake = Math.max(G.shake, 0.3);
      } else if (u < 0.14 && Math.random() < 0.7) burst(v1.set(B.pos.x, 1 + Math.random() * 3, B.pos.z), lv.color, 3, 4, 2, 0.5);
    }
    placeTele(a);
    const pr = teleProgress(a, u);
    a.tele.visible = (a.name !== 'blink' || u >= 0.5) && (!hasMut('eclipse') || u > (a.name === 'blink' ? 0.66 : 0.52));
    if (a.shape === 'sector') a.fill.scale.setScalar(Math.max(0.02, pr)); else if (a.shape === 'rect' || a.shape === 'beam') a.fill.scale.x = Math.max(0.02, pr); else a.fill.scale.setScalar(1 + Math.sin(u * 20) * 0.3);
    if (a.name === 'shockwave' || a.name === 'beam') { if (A.name !== 'Spell_Simple_Idle_Loop') { A.play('Spell_Simple_Enter', { loop: false, fade: 0.1 }); if (B.t > 0.45) A.play('Spell_Simple_Idle_Loop', { fade: 0.1 }); } B.lift = Math.sin(u * Math.PI / 2) * 0.5; if (Math.random() < 0.5) burst(v1.set(B.pos.x, 0.2, B.pos.z), 0xff8a00, 2, 5, 2, 0.5); }
    else { A.play(clip[0], { loop: false, fade: 0.1 }); A.scrub(clip[1] * Math.min(1, pr)); }        // the wind-up animation follows the red zone exactly
    if (a.name === 'sweepLeft' || a.name === 'sweepRight') B.spin = (a.name === 'sweepLeft' ? -1 : 1) * 0.9 * pr;
    if (a.name === 'slam') B.lift = u > 0.5 ? Math.sin((u - 0.5) / 0.5 * Math.PI / 2) * 2.6 : 0;
    if (B.t >= B.dur) {
      B.state = 'active'; B.t = 0; B.dur = a.def.active;
      a.tele.visible = true;
      if (a.name === 'shockwave') { A.play('Spell_Simple_Shoot', { loop: false, restart: true, fade: 0.05, scale: 0.8 }); sfx.slam(); G.shake = 0.5; }
      else if (a.name === 'beam') { a.beamA.visible = a.beamB.visible = a.beamC.visible = true; a.fill.scale.x = 1; sfx.ult(); sfx.slam(); G.shake = 0.6; rumble(500, 0.5, 1); }
      else if (a.name === 'slam') { A.play('Jump_Land', { loop: false, restart: true, fade: 0.05, scale: 1.0 }); }
      else { A.release(a.name === 'lunge' ? 1.5 : 1.25); sfx.swing(); if (a.shape === 'sector') spawnSlash(B.pos.x, B.pos.z, Math.PI / 2 - a.ang, a.r * 0.92, lv.color, 0.95 * lv.scale, a.half, 0.84, 0.5); }
    }
  } else if (B.state === 'active') {
    const a = B.atk, u = B.t / B.dur; trailOn = a.name !== 'shockwave' && a.name !== 'beam';
    if (a.name === 'beam') {
      a.ang += a.dirSign * (TAU + 0.7) / a.def.active * dt; placeTele(a); B.face = Math.atan2(Math.cos(a.ang), Math.sin(a.ang)); B.lift = 0.5;
      const k = 0.8 + Math.sin(time * 40) * 0.2; a.beamA.scale.set(1, k, k); G.shake = Math.max(G.shake, 0.12);
      const rr = 2 + Math.random() * (R - 2); if (Math.random() < 0.8) burst(v1.set(a.ox + Math.cos(a.ang) * rr, 1.2, a.oz + Math.sin(a.ang) * rr), lv.color, 2, 3, 2, 0.4);
    }
    if (a.name === 'lunge') { const sp = (a.len - 1.5) / a.def.active; B.pos.x += a.gx * sp * dt; B.pos.z += a.gz * sp * dt; moveSp = 1; }
    else if (a.name === 'shockwave') { a.waveR = 1.2 + u * 15; a.fill.scale.setScalar(a.waveR); a.fill.material.opacity = 0.95 * (1 - u * 0.6); }
    else if (a.name === 'sweepLeft' || a.name === 'sweepRight') { const d = a.name === 'sweepLeft' ? -1 : 1; B.spin = d * 0.9 - d * (0.9 + TAU) * ease(u); moveSp = 1; }
    else if (a.name === 'slam') { B.lift = 2.6 * Math.max(0, 1 - u * 2.2); if (!a.landed && u > 0.45) { a.landed = true; sfx.slam(); G.shake = 1.0; burst(v1.set(B.pos.x, 0.3, B.pos.z), 0xffa040, 90, 13, 5, 0.8); spawnRing(B.pos.x, B.pos.z, a.r, 0xff8a00); } }
    // resolve the hit
    const live = a.name !== 'slam' || u > 0.45;
    if (live && !a.hit && !a.dodged && P.state !== 'dead' && inZone(a, P.pos.x, P.pos.z)) {
      if (P.invuln) { if (!a.dodged) { a.dodged = true; perfectDodge(); } }
      else if (P.hurtCD <= 0) {
        if (a.def.parry && P.state === 'parry' && P.t < (G.curse === 'dullParry' ? 0.13 : 0.26)) {                       // parried!
          a.hit = true; a.parried = true; P.parryOK = true; G.profile.noteParry(true); G.score += 60; addUlt(28); rumble(160, 0.9, 0.9); pop('PARRIED! STRIKE NOW', '#ffe08a'); sfx.parry(); G.hitstop = 0.16; G.shake = 0.5; G.fovKick = 1;
          burst(v1.set(lerp(P.pos.x, B.pos.x, 0.35), 1.5, lerp(P.pos.z, B.pos.z, 0.35)), 0xffe08a, 60, 10, 3, 0.6);
          G.profile.noteOutcome(a.name, false); breakBoss();
        } else { a.hit = true; damagePlayer(Math.round(a.def.dmg * lv.dmg), a.name); }
      }
    }
    if (B.state === 'active' && B.t >= B.dur) {
      G.profile.noteOutcome(a.name, a.hit); clearTele();
      const rec = { slash: 0.75, feint: 0.85, sweepLeft: 0.95, sweepRight: 0.95, lunge: 1.05, slam: 1.25, shockwave: 0.9, blink: 0.85, beam: 1.5 }[a.name] * lv.tempo * (G.curse === 'shortOpen' ? 0.7 : 1);
      const canChain = (lv.id === 3 || (lv.id === 2 && B.enraged)) && B.chain < (lv.id === 3 && B.enraged ? 2 : 1) && a.name !== 'slam' && a.name !== 'shockwave' && a.name !== 'beam' && Math.random() < (B.enraged ? 0.6 : 0.45);
      B.atk = null; B.state = 'recover'; B.t = 0; B.dur = canChain ? 0.22 : rec; B.chainNext = canChain;
      if (!canChain) G.profile.noteOpening();
    }
  } else if (B.state === 'recover') {
    turn(1.5); trailOn = B.t < 0.15;
    if (B.t >= B.dur) {
      if (B.chainNext) { B.chain++; B.chainNext = false; const ctx = { dist, playerHpFrac: P.hp / 100, bossHpFrac: B.hp / B.maxHp, playerHealing: P.state === 'heal', playerAttacking: P.state === 'attack' }; beginAttack(G.brain.choose(ctx), dist); }
      else { B.chain = 0; B.state = 'idle'; B.cool = lv.cooldown * 0.62 * (B.enraged ? 0.7 : 1) * (0.7 + Math.random() * 0.6); }
    }
  } else if (B.state === 'stagger') {
    A.play('Crouch_Idle_Loop', { fade: 0.12 });
    if (B.t >= B.dur) { B.state = 'idle'; B.cool = 0.5; B.poise = 0; }
  }
  const br = Math.hypot(B.pos.x, B.pos.z); if (br > G.ringR - 0.7) { B.pos.x *= (G.ringR - 0.7) / br; B.pos.z *= (G.ringR - 0.7) / br; }
  m.root.position.copy(B.pos); m.root.position.y = B.lift; m.root.rotation.y = B.face + B.spin; m.root.visible = !hidden;
  updateFighter(m, dt, time, moveSp);
  m.bladeMat.emissiveIntensity = Math.min(0.85, m.look.sword.glow * 0.22 * (B.state === 'windup' || B.state === 'active' ? 2.2 : 1) * (B.enraged ? 1.3 : 1));
  m.root.updateMatrixWorld(true);
  m.tip.getWorldPosition(v2); m.base.getWorldPosition(v3); bossTrail.update(v3, v2, trailOn);
  if (m.look.sword.flame && Math.random() < 0.5) burst(v1.copy(v2).lerp(v3, Math.random()), 0xff6a20, 1, 0.6, 1.5, 0.5);
  bossLight.position.set(B.pos.x, 3.2 * lv.scale / 1.9 + B.lift, B.pos.z); bossLight.intensity = (B.enraged ? 70 : 40) + Math.sin(time * 5) * 6;
}
function perfectDodge() {
  G.score += 25; addUlt(16);
  if (G.echoCD <= 0) { G.echoT = 1.35; G.echoCD = 4.5; setEcho(true); sfx.echo(); pop('ECHO TIME  ·  STRIKE', '#9fe8ff'); G.fovKick = 1; }
  else pop('PERFECT DODGE +25', '#9fe8ff');
}
// ---- phase-two hazards: erupting ground sigils and thrown spectral blades
const hazards = [];
function clearHazards() { for (const h of hazards) { scene.remove(h.g); h.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } hazards.length = 0; }
function spawnSigil(x, z, r, delay, dmg) {
  const g = new THREE.Group(); const m = (geo, op) => { const q = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff8a1e, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); q.rotation.x = -Math.PI / 2; g.add(q); return q; };
  m(new THREE.RingGeometry(r * 0.93, r, 40), 0.9); const fill = m(new THREE.CircleGeometry(r, 40), 0.3);
  const pr = Math.hypot(x, z); if (pr > G.ringR) { x *= G.ringR / pr; z *= G.ringR / pr; }
  g.position.set(x, 0.1, z); scene.add(g); hazards.push({ kind: 'sigil', g, fill, x, z, r, t: 0, delay, dmg, done: false });
}
function spawnBolt(x, z, dx, dz, dmg, color) {
  const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })); b.scale.set(0.5, 0.5, 2.4); g.add(b);
  g.position.set(x, 1.3, z); g.rotation.y = Math.atan2(dx, dz); scene.add(g); hazards.push({ kind: 'bolt', g, x, z, dx, dz, t: 0, dmg, color, done: false });
}
function bossHazards(dt, lv, dist, gx, gz) {
  B.hazT -= dt; B.boltCD -= dt;
  if (B.enraged && B.hazT <= 0 && B.state !== 'stagger') {
    B.hazT = 5.4 - lv.id * 0.7 + Math.random() * 1.2; const n = 2 + lv.id, dmg = Math.round(12 * lv.dmg);
    spawnSigil(P.pos.x, P.pos.z, 2.3, 1.05, dmg);
    for (let i = 1; i < n; i++) { const a = Math.random() * TAU, d = 2.8 + Math.random() * 3.2; spawnSigil(P.pos.x + Math.cos(a) * d, P.pos.z + Math.sin(a) * d, 2.0, 1.05 + i * 0.16, dmg); }
    sfx.windup(true);
  }
  if (lv.id >= 2 && B.boltCD <= 0 && B.state === 'idle' && dist > 7) {                       // punish hanging back
    B.boltCD = (B.enraged ? 2.4 : 3.6) + Math.random(); const n = lv.id === 3 || B.enraged ? 3 : 1, base = Math.atan2(gz, gx);
    for (let i = 0; i < n; i++) { const a = base + (i - (n - 1) / 2) * 0.24; spawnBolt(B.pos.x + Math.cos(a) * 1.5, B.pos.z + Math.sin(a) * 1.5, Math.cos(a), Math.sin(a), Math.round(10 * lv.dmg), lv.color); }
    sfx.bolt(); bossModel.flash = 0.25;
  }
}
function updateHazards(dt) {
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i]; h.t += dt;
    if (h.kind === 'sigil') {
      const u = h.t / h.delay;
      if (!h.done) { h.fill.scale.setScalar(Math.max(0.05, Math.min(1, u))); h.fill.material.opacity = 0.25 + 0.35 * u;
        if (u >= 1) { h.done = true; sfx.erupt(); G.shake = Math.max(G.shake, 0.45); burst(v1.set(h.x, 0.3, h.z), 0xff9a30, 46, 6, 14, 0.7);
          const col = new THREE.Mesh(new THREE.CylinderGeometry(h.r * 0.8, h.r, 9, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0xff8a1e, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); col.position.y = 4.5; h.g.add(col); h.col = col;
          if (P.state !== 'dead' && !P.invuln && P.hurtCD <= 0 && Math.hypot(P.pos.x - h.x, P.pos.z - h.z) < h.r) damagePlayer(h.dmg, 'eruption'); } }
      else { const f = (h.t - h.delay) / 0.35; h.col.material.opacity = 0.38 * Math.max(0, 1 - f); h.col.scale.set(1 - f * 0.5, 1, 1 - f * 0.5); h.fill.material.opacity = 0.5 * Math.max(0, 1 - f); if (f >= 1) h.kill = true; }
    } else {
      const sp = 15; h.x += h.dx * sp * dt; h.z += h.dz * sp * dt; h.g.position.set(h.x, 1.3, h.z); h.g.rotation.z += dt * 9;
      if (Math.random() < 0.6) burst(v1.set(h.x, 1.3, h.z), h.color, 1, 1, 1, 0.35);
      const d = Math.hypot(P.pos.x - h.x, P.pos.z - h.z);
      if (d < 1.0 && P.state !== 'dead') { if (P.invuln) { if (!h.done) { h.done = true; perfectDodge(); } } else if (!h.done && P.hurtCD <= 0) { damagePlayer(h.dmg, 'bolt'); h.kill = true; } }
      if (h.t > 2.4 || Math.hypot(h.x, h.z) > R + 1) h.kill = true;
    }
    if (h.kill) { scene.remove(h.g); h.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); hazards.splice(i, 1); }
  }
}
// ---- "Your Echo": a shadow copy of you that fights the way the profile says you fight.
// It strings as many strikes together as you do per opening, and rolls the way you roll.
const E = { on: false, model: null, pos: new THREE.Vector3(0, 0, 99), hp: 0, maxHp: 1, state: 'idle', t: 0, dur: 0, face: 0, cool: 1, left: 0, tele: null, fill: null, ang: 0, rollDir: new THREE.Vector3(), hit: false, spawnIn: 0 };
function clearEchoTele() { if (E.tele) { scene.remove(E.tele); E.tele.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); E.tele = null; } }
function killEcho(silent) {
  E.spawnIn = 0; if (!E.on) return; E.on = false; E.model.root.visible = false; clearEchoTele();
  if (!silent) { burst(v1.set(E.pos.x, 1.3, E.pos.z), 0xb48cff, 90, 9, 5, 0.9); spawnRing(E.pos.x, E.pos.z, 4, 0xb48cff); pop('ECHO SHATTERED +150', '#c9a2ff'); G.score += 150; addUlt(30); sfx.parry(); G.hitstop = 0.12; rumble(200, 0.8, 0.8); }
  E.pos.set(0, 0, 99);
}
function spawnEcho() {
  if (!E.model) E.model = makeFighter(GL.mannequin, 'echo', scene);
  const ax = P.pos.x - B.pos.x, az = P.pos.z - B.pos.z, al = Math.hypot(ax, az) || 1;
  E.pos.set(P.pos.x + ax / al * 4.5, 0, P.pos.z + az / al * 4.5); const r = Math.hypot(E.pos.x, E.pos.z); if (r > G.ringR - 0.5) { E.pos.x *= (G.ringR - 0.5) / r; E.pos.z *= (G.ringR - 0.5) / r; }
  E.on = true; E.model.root.visible = true; E.maxHp = E.hp = 55 + G.level * 20; E.state = 'spawn'; E.t = 0; E.dur = 1.0; E.cool = 0.4;
  const f = G.profile.favouriteDodge();
  pop('YOUR ECHO RISES', '#c9a2ff'); taunt(G.profile.dodgeTotal >= 3 ? `I kept a copy of you. It rolls ${f.dir}, like you do.` : 'I kept a copy of you. Fight it.', 4);
  burst(v1.set(E.pos.x, 1, E.pos.z), 0xb48cff, 70, 6, 6, 1); sfx.echo(); G.shake = 0.5;
}
function echoReact() {                                   // when you swing at it, it rolls the way you habitually roll
  if (!E.on || P.target !== 'echo' || (E.state !== 'idle' && E.state !== 'recover')) return;
  if (Math.random() > 0.3 + G.profile.confidence * 0.25) return;
  const gx = P.pos.x - E.pos.x, gz = P.pos.z - E.pos.z, l = Math.hypot(gx, gz) || 1, fx = gx / l, fz = gz / l, f = G.profile.favouriteDodge().dir;
  const d = { left: [fz, -fx], right: [-fz, fx], back: [-fx, -fz], forward: [-fz, fx] }[f];
  E.rollDir.set(d[0], 0, d[1]); E.state = 'roll'; E.t = 0; E.dur = 0.46; clearEchoTele(); E.model.anim.play('Roll', { loop: false, restart: true, fade: 0.05, scale: 1.9 });
}
function hitEcho(heavy) {
  if (E.state === 'roll' && E.t < 0.34) { dmgNumber(E.pos.x, 2.3, E.pos.z, 'dodged', '#c9a2ff', false); return; }
  const stag = E.state === 'stagger', dmg = Math.round(14 * G.boons.dmg * (heavy ? 1.9 : 1) * (stag ? 1.6 : 1) * (G.echoT > 0 ? 1.4 : 1));
  E.hp -= dmg; E.model.flash = 0.5; E.model.flashTint = 1; dmgNumber(E.pos.x, 2.4, E.pos.z, String(dmg), '#e6d6ff', heavy); sfx.hit(); G.hitstop = 0.05; G.shake = Math.max(G.shake, 0.25);
  G.combo++; G.comboT = 3.2; G.maxCombo = Math.max(G.maxCombo, G.combo); G.score += Math.round(dmg * 2 * comboMult()); addUlt(4);
  burst(v1.set(E.pos.x, 1.5, E.pos.z), 0xd8c4ff, 16, 7, 3, 0.4);
  if (E.hp <= 0) killEcho(false); else if (heavy && !stag) { E.state = 'stagger'; E.t = 0; E.dur = 0.8; clearEchoTele(); }
}
function updateEcho(dt, time) {
  if (E.spawnIn > 0 && G.state === 'fight') { E.spawnIn -= dt; if (E.spawnIn <= 0 && B.state !== 'dead') spawnEcho(); }
  if (!E.on) return;
  const m = E.model, A = m.anim, lv = LEVELS[G.level];
  const dx = P.pos.x - E.pos.x, dz = P.pos.z - E.pos.z, dist = Math.hypot(dx, dz) || 0.001, gx = dx / dist, gz = dz / dist; let mv = 0;
  E.t += dt;
  if (E.state === 'spawn') { A.play('Sword_Idle', { fade: 0.1 }); E.face = Math.atan2(gx, gz); if (E.t >= E.dur) E.state = 'idle'; }
  else if (E.state === 'idle') {
    E.face = Math.atan2(gx, gz); E.cool -= dt;
    if (dist > 2.3) { E.pos.x += gx * 5.4 * dt; E.pos.z += gz * 5.4 * dt; mv = 1; A.play('Jog_Fwd_Loop', { fade: 0.15, scale: 1.2 }); } else A.play('Sword_Idle', { fade: 0.2 });
    if (E.cool <= 0 && dist < 3 && P.state !== 'dead') { E.left = clamp(Math.round(G.profile.greed), 1, 3); echoWind(0.5, gx, gz); }
  } else if (E.state === 'windup') {
    const u = E.t / E.dur; A.play('Sword_Attack', { loop: false, fade: 0.06 }); A.scrub(0.42 * Math.min(1, u)); if (E.fill) E.fill.scale.setScalar(Math.max(0.05, u));
    if (u >= 1) { E.state = 'active'; E.t = 0; E.dur = 0.12; E.hit = false; A.release(1.8); sfx.swing(); spawnSlash(E.pos.x, E.pos.z, Math.PI / 2 - E.ang, 3, 0xb48cff, 1.2, 0.9, 0.7, 0.6); }
  } else if (E.state === 'active') {
    const inZ = dist < 3.3 && Math.abs(angDiff(Math.atan2(dz, dx), E.ang)) < 0.95;
    if (!E.hit && inZ && P.state !== 'dead') {
      if (P.invuln) { E.hit = true; if (P.state === 'roll') perfectDodge(); }
      else if (P.state === 'parry' && P.t < 0.26) { E.hit = true; P.parryOK = true; G.profile.noteParry(true); pop('PARRIED YOURSELF', '#ffe08a'); sfx.parry(); G.hitstop = 0.12; addUlt(20); E.state = 'stagger'; E.t = 0; E.dur = 1.4; clearEchoTele(); }
      else if (P.hurtCD <= 0) { E.hit = true; damagePlayer(Math.round(9 * lv.dmg), 'echo'); }
    }
    if (E.state === 'active' && E.t >= E.dur) { clearEchoTele(); if (--E.left > 0 && dist < 4.2) echoWind(0.3, gx, gz); else { E.state = 'recover'; E.t = 0; E.dur = 0.85; } }
  } else if (E.state === 'recover') { if (E.t >= E.dur) { E.state = 'idle'; E.cool = 0.7 + Math.random() * 0.9; } }
  else if (E.state === 'roll') { const sp = 5.4 / E.dur * (E.t / E.dur < 0.75 ? 1.2 : 0.4); E.pos.x += E.rollDir.x * sp * dt; E.pos.z += E.rollDir.z * sp * dt; E.face = Math.atan2(E.rollDir.x, E.rollDir.z); mv = 1; if (E.t >= E.dur) { E.state = 'idle'; E.cool = 0.15; } }
  else if (E.state === 'stagger') { A.play('Crouch_Idle_Loop', { fade: 0.1 }); if (E.t >= E.dur) { E.state = 'idle'; E.cool = 0.5; } }
  const r = Math.hypot(E.pos.x, E.pos.z); if (r > G.ringR) { E.pos.x *= G.ringR / r; E.pos.z *= G.ringR / r; }
  const bx = E.pos.x - B.pos.x, bz = E.pos.z - B.pos.z, bd = Math.hypot(bx, bz) || 1, minB = 1 + lv.scale * 0.5; if (bd < minB) { E.pos.x = B.pos.x + bx / bd * minB; E.pos.z = B.pos.z + bz / bd * minB; }
  m.root.position.copy(E.pos); m.root.position.y = E.state === 'spawn' ? -(1 - E.t / E.dur) * 2 : 0; m.root.rotation.y += angDiff(E.face, m.root.rotation.y) * (1 - Math.exp(-16 * dt));
  updateFighter(m, dt, time, mv);
}
function echoWind(dur, gx, gz) {
  E.state = 'windup'; E.t = 0; E.dur = dur; E.ang = Math.atan2(gz, gx); E.face = Math.atan2(gx, gz); clearEchoTele();
  const g = new THREE.Group(); g.position.set(E.pos.x, 0.07, E.pos.z); g.rotation.y = -E.ang;
  g.add(flat(new THREE.CircleGeometry(3, 28, -0.9, 1.8), 0xb040ff, 0.16)); E.fill = flat(new THREE.CircleGeometry(3, 28, -0.9, 1.8), 0xd060ff, 0.5); E.fill.position.y = 0.02; g.add(E.fill);
  scene.add(g); E.tele = g;
}
function breakBoss() {                                  // boss drops to a knee: free hits for double damage
  bossModel.root.visible = true; clearTele(); B.atk = null; B.state = 'stagger'; B.t = 0; B.dur = 2.0; B.chain = 0; B.poise = 0; G.profile.noteOpening();
  bossModel.anim.play('Crouch_Idle_Loop', { fade: 0.1, restart: true });
}

// ---------------------------------------------------------------- hit effects
const slashes = [];
function spawnSlash(x, z, face, radius, color, y = 1.2, half = 1.15, inner = 0.55, op = 0.85) {
  const geo = new THREE.RingGeometry(radius * inner, radius, 28, 1, -half, half * 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  mesh.rotation.x = -Math.PI / 2; const g = new THREE.Group(); g.add(mesh); g.position.set(x, y, z); g.rotation.y = face - Math.PI / 2; scene.add(g);
  slashes.push({ g, mesh, t: 0, life: 0.2, grow: 0.12, op });
}
function spawnRing(x, z, radius, color) {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  mesh.rotation.x = -Math.PI / 2; const g = new THREE.Group(); g.add(mesh); g.position.set(x, 0.12, z); g.scale.setScalar(radius * 0.3); scene.add(g);
  slashes.push({ g, mesh, t: 0, life: 0.45, ring: radius });
}
function updateSlashes(dt) {
  for (let i = slashes.length - 1; i >= 0; i--) {
    const s = slashes[i]; s.t += dt; const u = s.t / s.life;
    if (u >= 1) { scene.remove(s.g); s.mesh.geometry.dispose(); s.mesh.material.dispose(); slashes.splice(i, 1); continue; }
    s.mesh.material.opacity = (s.op || 0.85) * (1 - u);
    if (s.ring) s.g.scale.setScalar(s.ring * (0.3 + u * 0.8)); else s.g.scale.setScalar(1 + u * s.grow);
  }
}
const dmgEls = []; const dmgV = new THREE.Vector3();
function dmgNumber(x, y, z, text, color, big) {
  let el = dmgEls.find((e) => !e.busy); if (!el) { if (dmgEls.length > 12) return; el = { node: document.createElement('div') }; el.node.className = 'dmg'; $('hud').appendChild(el.node); dmgEls.push(el); }
  el.busy = true; el.t = 0; el.w = [x + (Math.random() - .5) * 0.8, y, z + (Math.random() - .5) * 0.8]; el.node.textContent = text; el.node.style.color = color; el.node.style.fontSize = big ? '30px' : '20px'; el.node.style.display = 'block';
}
function updateDmg(dt) {
  for (const el of dmgEls) { if (!el.busy) continue; el.t += dt; if (el.t > 0.8) { el.busy = false; el.node.style.display = 'none'; continue; }
    dmgV.set(el.w[0], el.w[1] + el.t * 1.6, el.w[2]).project(camera);
    el.node.style.transform = `translate(${(dmgV.x * 0.5 + 0.5) * innerWidth}px,${(-dmgV.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-50%) scale(${1 + Math.max(0, 0.15 - el.t) * 4})`; el.node.style.opacity = String(Math.min(1, (0.8 - el.t) * 3)); }
}

// simple scripted player used only for automated testing (?autoplay=left|mixed)
let botT = 0;
function botInput(dist) {
  botT -= 1 / 60; const o = { x: 0, y: dist > 3.2 ? 1 : 0 };
  if (G.state !== 'fight' || P.state !== 'idle') return o;
  if (B.state === 'windup' && B.t / B.dur > 0.82 && B.atk) {
    const dirs = AUTOPLAY === 'mixed' ? [[-1, 0], [1, 0], [0, -1]] : [[-1, 0]]; const d = dirs[Math.floor(Math.random() * dirs.length)];
    P.queued = { a: 'roll', t: 0.2 }; return { x: d[0], y: d[1] };
  }
  if ((B.state === 'recover' || B.state === 'stagger') && dist < 3.6 && P.st > 20 && botT <= 0) { P.queued = { a: 'attack', t: 0.2 }; botT = 0.1; }
  if (P.hp < 40 && P.flasks > 0 && B.state === 'recover') P.queued = { a: 'heal', t: 0.2 };
  if (G.ult >= 100 && dist < 6 && B.state !== 'spawn') P.queued = { a: 'ult', t: 0.2 };
  if (E.on) { const dE = Math.hypot(E.pos.x - P.pos.x, E.pos.z - P.pos.z);
    if (E.state === 'windup' && E.t / E.dur > 0.6 && dE < 3.4) { P.queued = { a: 'roll', t: 0.2 }; return { x: Math.random() < 0.5 ? -1 : 1, y: 0 }; }
    if ((E.state === 'recover' || E.state === 'stagger' || E.state === 'idle') && dE < 3 && P.st > 20 && B.state !== 'windup' && botT <= 0) { P.queued = { a: 'attack', t: 0.2 }; botT = 0.1; } }
  return o;
}

// ---------------------------------------------------------------- HUD + camera
let hudT = 0, lagB = 1, lagP = 1, uiCine = false, uiLow = false, uiCombo = 0;
function updateHUD(force) {
  setBar('stBar', P.st / 100); setBar('poiseBar', B.state === 'stagger' ? 1 - B.t / B.dur : B.poise / 100);
  setBar('ultBar', G.ult / 100);
  { const bf = clamp(B.hp / B.maxHp, 0, 1), pf = clamp(P.hp / 100, 0, 1);                     // pale trail that drains behind each health bar
    lagB = force || bf > lagB ? bf : Math.max(bf, lagB - 0.0045); lagP = force || pf > lagP ? pf : Math.max(pf, lagP - 0.006);
    $('bossBar').firstElementChild.style.transform = `scaleX(${lagB})`; $('bossBar').lastElementChild.style.transform = `scaleX(${bf})`;
    $('hpBar').firstElementChild.style.transform = `scaleX(${lagP})`; $('hpBar').lastElementChild.style.transform = `scaleX(${pf})`; }
  { const cine = G.state === 'bossdead' || (G.state === 'fight' && B.state === 'spawn'), low = G.state === 'fight' && P.hp > 0 && P.hp < 30;
    if (cine !== uiCine) { uiCine = cine; document.body.classList.toggle('cine', cine); } if (low !== uiLow) { uiLow = low; document.body.classList.toggle('low', low); } }
  if (G.combo !== uiCombo) { if (G.combo > uiCombo) { const c = $('combo'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); } uiCombo = G.combo; }
  hudT -= 1; if (hudT > 0 && !force) return; hudT = 6;
  { const el = $('combo'), on = G.combo >= 2; el.classList.toggle('on', on); if (on) { let rk = ''; for (const [n, r] of RANKS) if (G.combo >= n) rk = r; $('comboN').textContent = G.combo + ' HITS'; $('comboM').textContent = '×' + comboMult().toFixed(1); $('comboR').textContent = rk; } }
  $('ultWrap').classList.toggle('ready', G.ult >= 100); $('bUlt').classList.toggle('ready', G.ult >= 100); $('hUlt').classList.toggle('ready', G.ult >= 100);
  $('hHeal').classList.toggle('dim', P.flasks <= 0); $('hAtk').classList.toggle('dim', P.st < 6); $('hRoll').classList.toggle('dim', P.st < 7);
  $('flasks').textContent = '🧪'.repeat(Math.max(0, P.flasks)) || '—';
  $('lives').textContent = '♥'.repeat(G.lives) + '♡'.repeat(Math.max(0, 3 - G.lives));
  $('score').textContent = G.score; const s = Math.floor(G.fightTime); $('timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('memory').textContent = memoryLine();
}
const camPos = new THREE.Vector3(0, 6, 16), camLook = new THREE.Vector3();
function updateCamera(dt, time) {
  const portrait = camera.aspect < 1;
  if (G.state === 'menu' || G.state === 'over') {                                // slow orbit behind the menus
    const a = time * 0.12; camPos.set(Math.cos(a) * 12.5, 5.5, Math.sin(a) * 12.5); camLook.set(0, 2.4, 0);
    camera.position.lerp(camPos, 1 - Math.exp(-2 * dt)); camera.lookAt(camLook); return;
  }
  const fx = B.pos.x - P.pos.x, fz = B.pos.z - P.pos.z, d = Math.hypot(fx, fz) || 1, nx = fx / d, nz = fz / d;
  const back = (portrait ? 8.2 : 5.9) + clamp(d * 0.14, 0, 1.8), up = (portrait ? 5.2 : 3.5) + clamp(d * 0.06, 0, 1);
  v1.set(P.pos.x - nx * back - nz * 1.1, up, P.pos.z - nz * back + nx * 1.1);
  const cr = Math.hypot(v1.x, v1.z); if (cr > R - 0.2) { v1.x *= (R - 0.2) / cr; v1.z *= (R - 0.2) / cr; }
  camPos.x = damp(camPos.x, v1.x, 5, dt); camPos.y = damp(camPos.y, v1.y, 5, dt); camPos.z = damp(camPos.z, v1.z, 5, dt);
  v2.set(lerp(P.pos.x, B.pos.x, 0.55), 1.5 + LEVELS[G.level].scale * 0.55, lerp(P.pos.z, B.pos.z, 0.55));
  camLook.x = damp(camLook.x, v2.x, 8, dt); camLook.y = damp(camLook.y, v2.y, 8, dt); camLook.z = damp(camLook.z, v2.z, 8, dt);
  camera.position.copy(camPos);
  if (G.shake > 0) { camera.position.x += (Math.random() - .5) * G.shake * 0.6; camera.position.y += (Math.random() - .5) * G.shake * 0.6; G.shake = Math.max(0, G.shake - dt * 2.2); }
  if (G.fovKick > 0.001) { G.fovKick = Math.max(0, G.fovKick - dt * 5); camera.fov = (camera.aspect < 1 ? 74 : 55) + G.fovKick * 3.5; camera.updateProjectionMatrix(); }
  camera.lookAt(camLook);
}

// ---------------------------------------------------------------- main loop
let last = performance.now(), time = 0, fpsAcc = 0, fpsN = 0, quality = 2;
function lowerQuality() {
  if (quality === 2) { quality = 1; useBloom = false; }
  else if (quality === 1) { quality = 0; renderer.shadowMap.enabled = false; moonLight.castShadow = false; torchLights.forEach((l, i) => { l.visible = i < 2; }); pixelRatio = 1; resize(); scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => m.needsUpdate = true); }); }
}
function frame(now) {
  requestAnimationFrame(frame); pollPad();
  let rdt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.state === 'fight' && !paused) { fpsAcc += rdt; fpsN++; if (fpsN >= 90) { if (fpsN / fpsAcc < 27 && quality > 0) lowerQuality(); fpsAcc = 0; fpsN = 0; } }
  const steps = SPEED > 1 ? SPEED : 1;
  for (let s = 0; s < steps; s++) step(rdt);
  floorMat.emissiveIntensity = 0.45 + Math.sin(time * 1.7) * 0.15 + (B.enraged && G.state === 'fight' ? 0.8 : 0);
  if (useBloom) composer.render(); else renderer.render(scene, camera);
}
// closing ring wall, eclipse darkness and lightning
const ringWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 64, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6a1e, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
ringWall.visible = false; scene.add(ringWall);
const BASE_EXPOSURE = renderer.toneMappingExposure, BASE_MOON = moonLight.intensity;
function updateWorldFx(dt, time) {
  const shrunk = RP - G.ringR; ringWall.visible = shrunk > 0.15;
  if (ringWall.visible) { ringWall.scale.set(G.ringR + 0.9, 4.5, G.ringR + 0.9); ringWall.position.y = 2.25; ringWall.material.opacity = Math.min(0.32, shrunk * 0.08) * (0.8 + Math.sin(time * 9) * 0.2);
    for (let i = 0; i < 3; i++) { const a = Math.random() * TAU; burst(v1.set(Math.cos(a) * (G.ringR + 0.9), 0.2, Math.sin(a) * (G.ringR + 0.9)), 0xff7a2a, 1, 1.5, 5, 0.7); } }
  const fighting = G.state === 'fight';
  G.dark = damp(G.dark, fighting && hasMut('eclipse') ? 1 : 0, 2, dt);
  let flash = 0;
  if (fighting && (B.enraged || G.level === 2)) { G.flashT -= dt; if (G.flashT <= 0) { G.flashT = 5 + Math.random() * 9; G.flashV = 1; noise(1.4, 0.35, 140); tone(55, 1.2, 'sine', 0.3, -20); } }
  if (G.flashV > 0.01) { G.flashV *= Math.exp(-dt * 7); flash = G.flashV * (0.6 + Math.random() * 0.4); }
  renderer.toneMappingExposure = BASE_EXPOSURE * (1 - G.dark * 0.62) + flash * 0.9; moonLight.intensity = BASE_MOON * (1 - G.dark * 0.8) + flash * 6;
}
function step(rdt) {
  if (paused) return;
  let dt = rdt * G.slow;
  if (G.hitstop > 0) { G.hitstop -= rdt; dt *= 0.05; }
  time += dt; G.time = time;
  if (G.state === 'fight' || G.state === 'dead' || G.state === 'bossdead') {
    if (G.state === 'fight') G.fightTime += dt;
    const bdt = dt * (G.echoT > 0 ? 0.2 : 1);                        // Echo Time: the boss and its hazards crawl, you do not
    if (G.echoT > 0) { G.echoT -= rdt; if (G.echoT <= 0) setEcho(false); }
    G.echoCD = Math.max(0, G.echoCD - rdt); if (G.comboT > 0) { G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; }
    updatePlayer(dt, time); updateBoss(bdt, time); updateEcho(bdt, time); updateHazards(bdt); if (G.state === 'fight') updateDirector(bdt); updateHUD(false);
  } else if (bossModel) {
    playerModel.anim.play('Idle_Loop'); bossModel.anim.play('Sword_Idle'); updateFighter(playerModel, dt, time, 0); updateFighter(bossModel, dt, time, 0);
    playerModel.root.position.copy(P.pos); bossModel.root.position.copy(B.pos); playerModel.root.rotation.y = Math.PI; bossModel.root.rotation.y = 0;
  }
  updateWorldFx(rdt, time);
  updateParticles(dt, time); updateArena(dt, time); updateSlashes(dt); updateDmg(rdt); updateCamera(rdt, time);
  if (tauntTimer > 0) { tauntTimer -= rdt; if (tauntTimer <= 0) $('taunt').classList.remove('on'); }
  if (popTimer > 0) { popTimer -= rdt; if (popTimer <= 0) $('pop').classList.remove('on'); }
  if (insightTimer > 0) { insightTimer -= rdt; if (insightTimer <= 0) $('insight').classList.remove('on'); }
}
resize(); show('sWelcome');
const startBtn = $('btnStart'); startBtn.disabled = true; startBtn.textContent = 'Loading…';
loadAssets().then(() => {
  buildArena(); buildPlayer(); buildBoss(LEVELS[0]); B.pos.set(0, 0, -5); P.pos.set(0, 0, 7); playerModel.root.position.copy(P.pos);
  startBtn.disabled = false; startBtn.textContent = 'Enter the Gate'; requestAnimationFrame(frame);
}).catch((e) => { startBtn.textContent = 'Could not load'; console.error(e); });
