// Berge vor dem Wandelsturm: Die Wand ist viel weiter zu sehen als das Gelände. Berge im Dunst nehmen aber die Farbe dahinter an, und jenseits
// der Sichtweite werden sie gar nicht gezeichnet. Darum wird je Blickrichtung die Geländekante bis zur Wand gesucht; darunter bleibt die Wand weg.
import * as THREE from 'three';
const NONE = -1; // Steigung, wenn nichts im Weg steht

export const RIDGE = `uniform highp sampler2D uRidge; uniform vec4 uRidgeA; varying vec3 vW; // uRidgeA: Mittelrichtung x/z, halber Winkel, Spalten
float ridge(int row){ // Reihe 0: Kante bis zur Wand, 1: nur bis zum Saum
  vec2 q=vW.xz-cameraPosition.xz; float a=atan(uRidgeA.x*q.y-uRidgeA.y*q.x,dot(uRidgeA.xy,q)), u=clamp(a/uRidgeA.z*.5+.5,0.,1.)*(uRidgeA.w-1.), i=min(floor(u),uRidgeA.w-2.);
  float h=mix(texelFetch(uRidge,ivec2(int(i),row),0).r,texelFetch(uRidge,ivec2(int(i)+1,row),0).r,u-i); return smoothstep(-.0008,.0012,(vW.y-cameraPosition.y)/(length(q)+.01)-h); }`;

// Ferner Umriss: Berge jenseits der Sicht stehen als blasse Kante vor dem Sturm, sonst schwebte er abgeschnitten im Himmel. Nur in seiner Richtung.
const GHOST_V = `uniform highp sampler2D uRidge; uniform vec4 uRidgeA; varying float vA,vH; void main(){ float h=texelFetch(uRidge,ivec2(int(position.x),0),0).r, u=position.x/(uRidgeA.w-1.)*2.-1., a=u*uRidgeA.z, c=cos(a), s=sin(a), top=max(h,-.03);
  vH=position.y; vA=smoothstep(.95,.55,abs(u))*smoothstep(.0,.06,h); vec3 d=vec3(uRidgeA.x*c-uRidgeA.y*s,mix(-.03,top,position.y),uRidgeA.y*c+uRidgeA.x*s);
  gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+d*200.,1.); gl_Position.z=gl_Position.w*.999995; }`;
const GHOST_F = `uniform vec3 uFog; varying float vA,vH; void main(){ float a=vA*(.12+.38*vH); if(a<.004) discard; vec3 c=uFog*vec3(.50,.58,.68); gl_FragColor=vec4(mix(c*12.92,1.055*pow(c,vec3(.41666))-.055,step(.0031308,c)),a); }`;

export class Sturmblick {
  constructor(ctx, L, data, low) {
    this.ctx = ctx; this.L = L; this.wall = data.killAt; this.skirt = data.hurtAt; this.reach = L + data.killAt + data.canopy; this.n = low ? 200 : 360; this.row = new Float32Array(this.n * 2).fill(NONE);
    this.tex = new THREE.DataTexture(this.row, this.n, 2, THREE.RedFormat, THREE.FloatType); this.tex.needsUpdate = true; this.uniforms = { uRidge: { value: this.tex }, uRidgeA: { value: new THREE.Vector4(1, 0, Math.PI, this.n) } };
  }
  // Zwei gleiche Netze: eins für die Szene, eins für das Dunstbild
  ghosts(uFog) {
    const P = [], I = []; for (let i = 0; i < this.n; i++) { P.push(i, 0, 0, i, 1, 0); if (i) I.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1); }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    this.mat = new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uFog }, vertexShader: GHOST_V, fragmentShader: GHOST_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    return [-5, 1].map(o => { const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = o; return m; }); // gleich nach der Wand
  }
  // pos: Sturmmitte mit c/s der Ringrichtung. Vor dem Dunst verdeckt schon das gezeichnete Gelände, deshalb beginnt die Suche erst dort.
  update(camera, pos) {
    const { row, n, L, wall: W, skirt: V, reach } = this, w = this.ctx.world, { H, N, cell, half: O } = w, e = camera.matrixWorld.elements, x0 = e[12], y0 = e[13], z0 = e[14], mx = pos.x - x0, mz = pos.z - z0, D = Math.hypot(mx, mz) || 1, half = D > reach * 1.02 ? Math.asin(reach / D) : Math.PI, A = this.uniforms.uRidgeA.value;
    A.set(mx / D, mz / D, half, n); const from = this.ctx.scene.fog.near * 0.8, mid = Math.atan2(mz, mx), near2 = (L + V + 5) ** 2;
    for (let i = 0; i < n; i++) {
      const a = mid + (i / (n - 1) * 2 - 1) * half, dx = Math.cos(a), dz = Math.sin(a), end = Math.min(D + W, Math.max(0, mx * dx + mz * dz)); let best = NONE, at = 0, step = 0, out = null;
      for (let d = from, s; d < end; d += s) { // grob über die Rasterpunkte
        s = Math.max(4, d * 0.014); const x = x0 + dx * d, z = z0 + dz * d, px = x - pos.x, pz = z - pos.z;
        if (px * px + pz * pz < near2) { const l = Math.max(-L, Math.min(L, px * pos.c + pz * pos.s)), q = Math.hypot(px - pos.c * l, pz - pos.s * l); if (q < W) break; if (q < V && !out) out = [best, at, step]; }
        const h = H[Math.round((z + O) / cell) * N + Math.round((x + O) / cell)], k = (h - y0) / d; if (h >= 0.3 && k > best) { best = k; at = d; step = s; }
      }
      const fine = (k, at, s) => { if (k === NONE) return k; k = NONE; const look = d => { const q = (w.heightAt(x0 + dx * d, z0 + dz * d) - y0) / d; if (q > k) { k = q; at = d; } }; look(at); for (; s > 0.4; s /= 2) { const m = at; look(m - s); look(m + s); } return k; }; // Grat genau treffen, sonst flimmert die Kante beim Gehen
      row[i] = fine(best, at, step); row[n + i] = !out || out[1] === at ? row[i] : fine(...out);
    }
    this.tex.needsUpdate = true;
  }
  dispose() { this.tex.dispose(); this.geo?.dispose(); this.mat?.dispose(); }
}
