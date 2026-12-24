// Effekte: gepoolte Partikel, Splitter, Raumtexte, Hitstop und Kamerastoß. Keine Allokation pro Frame.
import * as THREE from 'three';
const rnd = (a = 1, b) => b === undefined ? (Math.random() * 2 - 1) * a : a + Math.random() * (b - a);
const nowMs = () => performance.now();

class Quads { // Billboards; stretch > 0 zieht sie entlang der Geschwindigkeit
  constructor(scene, n, additive) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ life: 0 }));
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (name, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.pos = at('iPos', 3); this.vel = at('iVel', 3); this.col = at('iCol', 4); this.siz = at('iSiz', 3); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec3 iPos,iVel,iSiz;attribute vec4 iCol;varying vec4 vC;varying vec2 vU;varying float vS;
        void main(){vC=iCol;vU=position.xy;vS=iSiz.z;vec4 p=viewMatrix*vec4(iPos,1.);vec2 q=position.xy;
        if(iSiz.y>0.){vec3 v=(viewMatrix*vec4(iVel,0.)).xyz;float l=length(v.xy);vec2 d=l>.001?v.xy/l:vec2(0.,1.);
          p.xy+=d*q.y*(iSiz.x+iSiz.y*l)+vec2(-d.y,d.x)*q.x*iSiz.x;}else p.xy+=q*iSiz.x;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec4 vC;varying vec2 vU;varying float vS;void main(){float r=length(vU);if(r>1.)discard;
        float a=vS>.5?smoothstep(1.,.86,r)*smoothstep(.66,.86,r):(vS<-.5?smoothstep(1.,.7,r):pow(1.-r,1.3));gl_FragColor=vec4(vC.rgb,vC.a*a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 6 : 5; scene.add(this.mesh);
  }
  // kind: 0 weich, 1 Ring, -1 fester Tropfen
  add(x, y, z, vx, vy, vz, life, size, grow, stretch, r, g, b, a, grav = 0, drag = 0, kind = 0) {
    const p = this.p[this.i = (this.i + 1) % this.n]; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; p.size = size; p.grow = grow;
    p.stretch = stretch; p.r = r; p.g = g; p.b = b; p.a = a; p.grav = grav; p.drag = drag; p.kind = kind;
  }
  update(dt) {
    let k = 0;
    for (const p of this.p) {
      if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) continue;
      const f = Math.exp(-p.drag * dt); p.vx *= f; p.vz *= f; p.vy = p.vy * f - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      const u = p.life / p.max; this.pos.setXYZ(k, p.x, p.y, p.z); this.vel.setXYZ(k, p.vx, p.vy, p.vz); this.col.setXYZW(k, p.r, p.g, p.b, p.a * Math.min(1, u * 1.6)); this.siz.setXYZ(k, p.size, p.stretch, p.kind); k++;
    }
    if (k || this.g.instanceCount) for (const a of [this.pos, this.vel, this.col, this.siz]) a.needsUpdate = true;
    this.g.instanceCount = k; this.mesh.visible = k > 0;
  }
}

export class Trail { // Schwungspur einer Klinge: Band aus den letzten Klingenlagen
  constructor(scene, color = 0xdfe8ea, n = 14, opacity = 0.5) {
    this.n = n; this.k = 0; this.fade = 0; const g = this.g = new THREE.BufferGeometry(), idx = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 6), 3); this.al = new THREE.BufferAttribute(new Float32Array(n * 2), 1); g.setAttribute('position', this.pos); g.setAttribute('al', this.al);
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(color) }, o: { value: opacity } },
      vertexShader: 'attribute float al;varying float a;void main(){a=al;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying float a;uniform vec3 c;uniform float o;void main(){gl_FragColor=vec4(c,a*a*o);\n#include <colorspace_fragment>\n}' }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
  }
  update(dt, on, a, b) { // a = innen, b = Klingenspitze (Welt)
    const P = this.pos.array, n = this.n;
    if (on) {
      if (this.fade <= 0) for (let i = 0; i < n; i++) { a.toArray(P, i * 6); b.toArray(P, i * 6 + 3); }
      else P.copyWithin(6, 0, (n - 1) * 6);
      a.toArray(P, 0); b.toArray(P, 3); this.fade = 1;
    } else this.fade -= dt * 7;
    this.mesh.visible = this.fade > 0; if (!this.mesh.visible) return;
    for (let i = 0; i < n; i++) { const v = (1 - i / (n - 1)) * this.fade; this.al.array[i * 2] = v * 0.1; this.al.array[i * 2 + 1] = v; }
    this.pos.needsUpdate = this.al.needsUpdate = true;
  }
}

export class Fx {
  constructor(ctx) {
    this.ctx = ctx; this.add = new Quads(ctx.scene, 200, true); this.soft = new Quads(ctx.scene, 260, false);
    this.stopUntil = 0; this.trauma = 0; this.t = 0; this.now = nowMs;
    const S = 170, g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0, 0); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.25); p.setZ(i, p.getZ(i) * 0.4); } g.computeVertexNormals(); }
    this.sm = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ flatShading: true }), S); this.sm.frustumCulled = false; this.sm.count = 0; this.sm.castShadow = true;
    this.sm.setColorAt(0, new THREE.Color(1, 1, 1)); ctx.scene.add(this.sm); this.sp = Array.from({ length: S }, () => ({ life: 0, c: new THREE.Color(), q: new THREE.Quaternion(), ax: new THREE.Vector3() })); this.si = 0;
    this._m = new THREE.Matrix4(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._q = new THREE.Quaternion();
    this.tex = new Map(); this.texts = Array.from({ length: 6 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); s.visible = false; s.renderOrder = 20; ctx.scene.add(s); return { s, life: 0, y: 0 }; }); this.ti = 0;
  }
  // Zeitfaktor für main: dt * hitScale. Läuft mit echter Uhr, daher auch bei angehaltenem dt sicher zu Ende.
  get hitScale() { return this.now() < this.stopUntil ? 0.04 : 1; }
  hitstop(ms) { this.stopUntil = Math.max(this.stopUntil, this.now() + Math.min(ms, 160)); }
  shake(a) { this.trauma = Math.min(1, Math.max(this.trauma, a)); }
  shakeOffset(out) { const a = this.trauma * this.trauma, t = this.now() / 1000; return out.set(Math.sin(t * 61) + Math.sin(t * 37 + 1), Math.sin(t * 53 + 2) + Math.sin(t * 43), Math.sin(t * 47 + 4)).multiplyScalar(a * 0.13); }

  sparks(p, { n = 16, color = [1, 0.62, 0.22], speed = 6, flash = 1 } = {}) {
    if (flash) { this.add.add(p.x, p.y, p.z, 0, 0, 0, 0.09, 0.16 * flash, 2 * flash, 0, 1, 0.75, 0.45, 0.6); this.add.add(p.x, p.y, p.z, 0, 0, 0, 0.2, 0.08, 2.6 * flash, 0, color[0], color[1], color[2], 0.32, 0, 0, 1); }
    for (let i = 0; i < n; i++) { const a = rnd(Math.PI), e = rnd(1), s = rnd(0.35, 1) * speed, c = Math.sqrt(1 - e * e); this.add.add(p.x, p.y, p.z, Math.cos(a) * c * s, e * s + 1.4, Math.sin(a) * c * s, rnd(0.2, 0.5), rnd(0.012, 0.022), 0, 0.018, color[0] * 1.6, color[1] * 1.6, color[2] * 1.6, 1, 11, 1.5); }
  }
  splinters(p, { n = 9, color = 0x8a6440, color2 = 0xc9a26b, speed = 3.4, size = 1, dir = null } = {}) {
    for (let i = 0; i < n; i++) {
      const s = this.sp[this.si = (this.si + 1) % this.sp.length], a = rnd(Math.PI), v = rnd(0.3, 1) * speed;
      s.x = p.x + rnd(0.12) * size; s.y = p.y + rnd(0.15) * size; s.z = p.z + rnd(0.12) * size; s.vx = Math.cos(a) * v + (dir ? dir.x * speed * 0.6 : 0); s.vz = Math.sin(a) * v + (dir ? dir.z * speed * 0.6 : 0); s.vy = rnd(0.3, 1.1) * speed;
      s.life = s.max = rnd(1.1, 2.2); s.w = rnd(0.025, 0.055) * size; s.h = rnd(0.09, 0.24) * size; s.ax.set(rnd(), rnd(), rnd()).normalize(); s.spin = rnd(14); s.q.setFromAxisAngle(s.ax, rnd(3)); s.c.set(Math.random() < 0.6 ? color : color2).multiplyScalar(rnd(0.8, 1.15)); s.gy = null;
    }
  }
  dust(p, n = 5, { size = 0.22, color = [0.62, 0.56, 0.46], a = 0.24, speed = 0.9 } = {}) { for (let i = 0; i < n; i++) this.soft.add(p.x + rnd(0.15), p.y + 0.08, p.z + rnd(0.15), rnd(speed), rnd(0.2, 0.8), rnd(speed), rnd(0.45, 0.9), size * rnd(0.6, 1.1), size * 1.8, 0, color[0], color[1], color[2], a, -0.2, 2.2); }
  splash(p, n = 12, k = 1) {
    for (let i = 0; i < n; i++) { const a = rnd(Math.PI), s = rnd(0.4, 1.5) * k; this.soft.add(p.x + Math.cos(a) * 0.15, p.y + 0.04, p.z + Math.sin(a) * 0.15, Math.cos(a) * s, rnd(1.2, 3.2) * k, Math.sin(a) * s, rnd(0.35, 0.7), rnd(0.018, 0.045), 0, 0.012, 0.86, 0.94, 0.97, 0.85, 9.8, 0.4, -1); }
    for (let i = 0; i < 3; i++) this.soft.add(p.x + rnd(0.2), p.y + 0.12, p.z + rnd(0.2), rnd(0.4), 0.5 * k, rnd(0.4), 0.5, 0.16 * k, 0.7 * k, 0, 0.85, 0.93, 0.96, 0.22, 1, 1);
  }
  leaves(p, n = 8, color = [0.32, 0.42, 0.16]) { for (let i = 0; i < n; i++) this.soft.add(p.x + rnd(0.4), p.y + rnd(0.4), p.z + rnd(0.4), rnd(1.6), rnd(0.3, 2), rnd(1.6), rnd(0.8, 1.7), rnd(0.018, 0.036), 0, 0, color[0] * rnd(0.8, 1.3), color[1] * rnd(0.8, 1.3), color[2], 0.95, 2.2, 1.6, -1); }
  glow(p, color = [1, 0.12, 0.05], size = 0.5, life = 0.35) { this.add.add(p.x, p.y, p.z, 0, 0, 0, life, size, size * 2, 0, color[0], color[1], color[2], 0.8); this.add.add(p.x, p.y, p.z, 0, 0, 0, life, size * 0.4, size * 7, 0, color[0], color[1], color[2], 0.7, 0, 0, 1); }

  text(str, p, { color = '#f4ead2', size = 1, life = 0.9 } = {}) {
    const key = str + color; let t = this.tex.get(key);
    if (!t) { // Zwischenspeicher, Text wird nur einmal gezeichnet
      if (this.tex.size > 48) { for (const [k, v] of this.tex) if (!this.texts.some(e => e.s.visible && e.s.material.map === v)) { v.dispose(); this.tex.delete(k); break; } }
      const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.font = '700 74px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.strokeStyle = 'rgba(16,14,12,.82)'; g.lineWidth = 13; g.strokeText(str, 256, 66, 490); g.fillStyle = color; g.fillText(str, 256, 66, 490); t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.tex.set(key, t);
    }
    const e = this.texts[this.ti = (this.ti + 1) % this.texts.length]; e.s.material.map = t; e.s.material.needsUpdate = true; e.life = e.max = life; e.size = size; e.y = p.y; e.s.position.set(p.x + rnd(0.12), p.y, p.z + rnd(0.12)); e.s.visible = true;
  }

  update(dt) {
    this.t += dt; this.trauma = Math.max(0, this.trauma - dt * 2.1); this.add.update(dt); this.soft.update(dt);
    let k = 0; const T = this.ctx.terrain;
    for (const s of this.sp) {
      if (s.life <= 0) continue; s.life -= dt; if (s.life <= 0) continue;
      s.vy -= 12 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      if (s.vy < 0) { if (s.gy === null) s.gy = T?.groundAt ? T.groundAt(s.x, s.z) : 0; if (s.y < s.gy + 0.02) { s.gy = null; s.y = (T?.groundAt ? T.groundAt(s.x, s.z) : 0) + 0.02; if (s.vy < -1.5) { s.vy *= -0.3; s.vx *= 0.55; s.vz *= 0.55; s.spin *= 0.5; } else { s.vy = 0; s.vx = s.vz = s.spin = 0; } } }
      s.q.multiply(this._q.setFromAxisAngle(s.ax, s.spin * dt)); const u = Math.min(1, s.life * 3);
      this._m.compose(this._p.set(s.x, s.y, s.z), s.q, this._s.set(s.w * u, s.h * u, s.w * u)); this.sm.setMatrixAt(k, this._m); this.sm.setColorAt(k, s.c); k++;
    }
    if (k) { this.sm.instanceMatrix.needsUpdate = true; this.sm.instanceColor.needsUpdate = true; } this.sm.count = k; this.sm.visible = k > 0;
    for (const e of this.texts) {
      if (e.life <= 0) continue; e.life -= dt; if (e.life <= 0) { e.s.visible = false; continue; }
      const u = 1 - e.life / e.max, pop = u < 0.12 ? 0.6 + u / 0.12 * 0.55 : Math.max(1, 1.15 - (u - 0.12) * 1.5), d = this.ctx.camera ? Math.max(3, this.ctx.camera.position.distanceTo(e.s.position)) : 5, w = 0.27 * d * e.size * pop;
      e.s.position.y = e.y + u * 0.5; e.s.scale.set(w, w / 4, 1); e.s.material.opacity = Math.min(1, (1 - u) * 3);
    }
  }
}
