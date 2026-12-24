// Sichtbares Unwetter: Regen, Blitze mit verzögertem Donner, Gischtfahnen und Ansagen. Liest nur ctx.wind und ctx.time.
import * as THREE from 'three';
import data from '../data/weather.json';
import { clamp, smooth, rng } from '../core/noise.js';
const BOX = [34, 20, 34], SOUND = 340;

export class Storm {
  constructor(ctx) {
    this.ctx = ctx; this.flash = 0; this.wet = 0; this.thunder = []; this.lastI = null; this.warned = null; this.off = new THREE.Vector3(); this.vel = new THREE.Vector3(0, -13, 0); this.o = {};
    // Regen: Striche in einem Kasten, der mit der Kamera wandert und in sich umläuft
    const n = this.n = { niedrig: 1100, hoch: 3400 }[ctx.quality] ?? 2200, r = rng(41), p = new Float32Array(n * 18), e = new Float32Array(n * 12);
    for (let i = 0; i < n; i++) { const a = [r(), r(), r()], k = r(); [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]].forEach(([s, v], j) => { p.set(a, (i * 6 + j) * 3); e.set([s, v], (i * 6 + j) * 2); }); void k; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 2));
    this.rainU = { uOff: { value: this.off }, uVel: { value: this.vel }, uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color() }, uA: { value: 0 } };
    this.rain = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.rainU,
      vertexShader: `attribute vec2 aE; uniform vec3 uOff,uVel,uCam; varying float vA; void main(){ vec3 B=vec3(${BOX.map(v => v.toFixed(1)).join()});
        vec3 q=mod(position*B+uOff-uCam,B)-.5*B; vec3 w=q+uCam; vec3 d=normalize(uVel); float len=.055*length(uVel)*(.6+.8*fract(position.x*37.));
        vec3 v=normalize(q+vec3(0.,.001,0.)), s=normalize(cross(d,v)); float z=length(q); w+=d*(aE.y-.5)*len+s*aE.x*(.0035+z*.00055);
        vA=smoothstep(.8,3.,z)*(1.-smoothstep(11.,17.,z))*mix(.35,1.,aE.y); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform vec3 uCol; uniform float uA; varying float vA; void main(){ gl_FragColor=vec4(uCol,uA*vA);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    this.rain.frustumCulled = false; this.rain.renderOrder = 6; this.rain.visible = false; ctx.scene.add(this.rain);
    // Blitz: Zickzackband, wird für jeden Einschlag neu gefaltet
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 6 * 80), 3).setUsage(THREE.DynamicDrawUsage)); bg.setDrawRange(0, 0);
    this.bolt = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 6, 8), transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); this.bolt.frustumCulled = false; this.bolt.renderOrder = 5; this.bolt.visible = false; ctx.scene.add(this.bolt);
  }
  fold(s, x, z, cam) { // Band aus kurzen Stücken mit ein paar Ästen, zur Kamera gedreht
    const r = rng((s.shape * 1e9) | 0), P = this.bolt.geometry.attributes.position, a = P.array; let k = 0; const rx = cam.z - z, rz = x - cam.x, l = Math.hypot(rx, rz) || 1, ux = rx / l, uz = rz / l, w0 = 0.004 * l + 0.12;
    const seg = (A, B, wa, wb) => { if (k + 18 > a.length) return; const q = [A[0] - ux * wa, A[1], A[2] - uz * wa, A[0] + ux * wa, A[1], A[2] + uz * wa, B[0] + ux * wb, B[1], B[2] + uz * wb, B[0] - ux * wb, B[1], B[2] - uz * wb]; for (const i of [0, 1, 2, 0, 2, 3]) { a[k++] = q[i * 3]; a[k++] = q[i * 3 + 1]; a[k++] = q[i * 3 + 2]; } };
    const walk = (p, y1, n, spread, w, depth) => { const dy = (y1 - p[1]) / n; for (let i = 0; i < n; i++) { const q = [p[0] + (r() - 0.5) * spread, p[1] + dy, p[2] + (r() - 0.5) * spread]; seg(p, q, w * (1 - i / n * 0.5), w * (1 - (i + 1) / n * 0.5)); if (depth && r() < 0.3) walk([...q], q[1] - 18 - r() * 25, 5, spread * 1.3, w * 0.45, 0); p = q; } };
    walk([x + (r() - 0.5) * 30, 120, z + (r() - 0.5) * 30], 0, 18, 11, w0, 1); P.needsUpdate = true; this.bolt.geometry.setDrawRange(0, k / 3);
  }
  update(dt) {
    const c = this.ctx, W = c.wind, cam = c.camera.position, t = c.time, L = data.lightning, sky = c.sky.uniforms, p = c.player?.pos ?? cam;
    // Regen
    this.wet += ((W.rain || 0) - this.wet) * Math.min(1, dt * 0.6); const A = smooth(0.02, 0.4, W.rain || 0); this.rain.visible = A > 0.01;
    if (this.rain.visible) { const o = W.at(cam.x, cam.z, this.o); this.vel.set(o.x * 0.75, -12.5, o.z * 0.75); this.off.addScaledVector(this.vel, dt); for (const [i, k] of ['x', 'y', 'z'].entries()) this.off[k] %= BOX[i]; this.rainU.uCam.value.copy(cam); this.rain.geometry.setDrawRange(0, 6 * Math.round(this.n * clamp(0.25 + 0.75 * W.rain, 0, 1)));
      this.rainU.uCol.value.copy(sky.uHorizon.value).multiplyScalar(1.5).addScalar(0.03 + this.flash * 0.5); this.rainU.uA.value = (0.38 + 0.16 * W.rain) * A; }
    // Blitz und Donner: reine Funktion der Zeit, nur der Donner merkt sich seinen Weg
    const i = Math.floor(t / L.every); this.flash = 0; let show = null;
    for (const j of [i - 1, i]) { const s = W.thunder > 0.01 ? W.weather.strike(j, W.thunder) : null; if (!s) continue; const age = t - s.t; if (age < 0 || age > 0.7) continue;
      const f = age < 0.07 ? 1 : age < 0.13 ? 0.25 : age < 0.2 ? 0.85 : Math.max(0, 0.6 * (1 - (age - 0.2) / 0.5)), T = L.tile, near = (v, o) => o + Math.round((v - o) / T) * T, x = near(p.x, s.x), z = near(p.z, s.z), d = Math.hypot(x - p.x, z - p.z);
      this.flash = Math.max(this.flash, f * s.power * clamp(1.15 - d / 420, 0.4, 1)); show = { s, x, z, age };
      if (this.lastI !== s.i) { this.lastI = s.i; this.fold(s, x, z, cam); this.thunder.push({ at: t + d / SOUND, d, power: s.power }); } }
    this.bolt.visible = !!show && show.age < 0.32; if (show) this.bolt.material.opacity = show.age < 0.07 || (show.age > 0.13 && show.age < 0.2) ? 1 : 0.35;
    this.thunder = this.thunder.filter(q => { if (t < q.at) return true; if (t - q.at < 1) { c.audio?.play('donner', { near: clamp(1 - q.d / 300, 0, 1), vol: q.power }); if (q.d < 90) c.fx?.shake?.(0.25); } return false; });
    c.sky.flash = this.flash;
    this.warn();
  }
  warn() { // einmal je Lage ansagen, damit man Segel kürzen kann
    const c = this.ctx, f = c.wind.forecast(); if (c.paused || !c.playing) return;
    if (f && f.inS < 25) { const k = f.kind + Math.round((c.time + f.inS) / 10); if (this.warned !== k) { this.warned = k; c.toast(c.player?.mode === 'boot' ? 'Dunkle Wolken ziehen auf. Kürze das Segel oder such eine Bucht.' : 'Dunkle Wolken ziehen auf.', 6); } }
    if (c.wind.kind === 'unwetter' && this.kind && this.kind !== 'unwetter' && c.player?.mode === 'boot') c.toast('Unwetter! Nimm die Wellen mit Bug oder Heck.', 5); this.kind = c.wind.kind;
  }
}
