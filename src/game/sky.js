// Himmel: Verlauf, Sonne/Mond, ziehende Wolken, Sterne, Nordlicht, Sturm. Setzt Licht und Nebel für die ganze Szene.
import * as THREE from 'three';
import { Haze } from './haze.js';
import { clamp, lerp, smooth, rng } from '../core/noise.js';

// Farbstimmung nach Sonnenhöhe e = sin(Höhenwinkel). Farben sRGB, m = Helligkeit (linear, vor dem Tone-Mapping)
const KEYS = [
  { e: -0.30, zen: '#0a1a38', zm: 0.5, hor: '#2a4f6c', hm: 0.5, sun: '#9fc0ff', sm: 0.0, sky: '#5478a8', gnd: '#24343f', am: 1.35 },
  { e: -0.12, zen: '#13264d', zm: 0.5, hor: '#5a5878', hm: 0.55, sun: '#ff8a5a', sm: 0.0, sky: '#6e84b4', gnd: '#2c2f3c', am: 1.05 },
  { e: 0.00, zen: '#2f4d80', zm: 0.6, hor: '#e08a62', hm: 0.72, sun: '#ff7a3c', sm: 0.5, sky: '#9a9cc0', gnd: '#4a3c3a', am: 1.05 },
  { e: 0.12, zen: '#3f6ea6', zm: 0.65, hor: '#edb784', hm: 0.74, sun: '#ffa35c', sm: 2.3, sky: '#a9b8d6', gnd: '#5c5144', am: 1.3 },
  { e: 0.35, zen: '#3b7ab4', zm: 0.68, hor: '#c3d6da', hm: 0.72, sun: '#ffe0b0', sm: 3.3, sky: '#b4d0e6', gnd: '#66634f', am: 1.5 },
  { e: 0.75, zen: '#3478b6', zm: 0.7, hor: '#bcd8e2', hm: 0.74, sun: '#fff0d4', sm: 3.7, sky: '#bcd8ec', gnd: '#6c6a54', am: 1.6 },
].map(k => ({ ...k, zen: new THREE.Color(k.zen).multiplyScalar(k.zm), hor: new THREE.Color(k.hor).multiplyScalar(k.hm), sun: new THREE.Color(k.sun), sky: new THREE.Color(k.sky), gnd: new THREE.Color(k.gnd) }));
const FLASH = new THREE.Color('#cfdcff'), MOON = new THREE.Color('#a8c4f0'), ST_ZEN = new THREE.Color('#3a4a55'), ST_HOR = new THREE.Color('#76868a');

// ACES wie im Renderer (three.js), damit Nebel (wird nach dem Tone-Mapping gemischt) exakt zum Horizont passt
export function acesToRef(c, exposure, out) {
  const e = exposure / 0.6, r = c.r * e, g = c.g * e, b = c.b * e, f = v => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  const x = f(0.59719 * r + 0.35458 * g + 0.04823 * b), y = f(0.076 * r + 0.90834 * g + 0.01566 * b), z = f(0.0284 * r + 0.13383 * g + 0.83777 * b);
  return out.setRGB(clamp(1.60475 * x - 0.53108 * y - 0.07367 * z, 0, 1), clamp(-0.10208 * x + 1.10813 * y - 0.00605 * z, 0, 1), clamp(-0.00327 * x - 0.07276 * y + 1.07602 * z, 0, 1));
}

// Kachelbares Rauschen (periodisches Wertrauschen, mehrere Oktaven) als RGBA-Textur mit Mipmaps: vier unabhängige Felder
export function noiseTexture(size = 256, seed = 7, base = 4, oct = 6) {
  const px = new Uint8Array(size * size * 4);
  for (let ch = 0; ch < 4; ch++) {
    const f = new Float32Array(size * size), r = rng(seed * 31 + ch); let amp = 1, tot = 0;
    for (let o = 0, n = base; o < oct && n <= size; o++, n *= 2, amp *= 0.5) {
      const g = Float32Array.from({ length: n * n }, () => r()); tot += amp;
      for (let j = 0; j < size; j++) { const v = j / size * n, j0 = v | 0, fy = v - j0, sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10), a = j0 * n, b = ((j0 + 1) % n) * n;
        for (let i = 0; i < size; i++) { const u = i / size * n, i0 = u | 0, fx = u - i0, sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), i1 = (i0 + 1) % n;
          const p = g[a + i0] + (g[a + i1] - g[a + i0]) * sx, q = g[b + i0] + (g[b + i1] - g[b + i0]) * sx; f[j * size + i] += amp * (p + (q - p) * sy); } }
    }
    let lo = 1e9, hi = -1e9; for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < f.length; i++) px[i * 4 + ch] = (f[i] - lo) / (hi - lo) * 255;
  }
  const t = new THREE.DataTexture(px, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// Von Himmel und Wasserspiegelung gemeinsam benutzt
export const SKY_GLSL = `
uniform vec3 uSunDir,uSunColor,uZenith,uHorizon,uGlowDir,uGlow,uCloudLit,uCloudDark; uniform float uStorm,uCover; uniform sampler2D uNoise; uniform vec2 uCloudOff;
vec3 skyBase(vec3 d){ float h=max(d.y,0.); vec3 c=mix(uZenith,uHorizon,exp(-h*4.2));
  float s=max(dot(d,uGlowDir),0.); // warmer Schein um die Sonne, am Horizont in die Breite gezogen
  return c+uGlow*(pow(s,7.)*.42*exp(-h*2.6)+pow(s,60.)*.5); }
float cloudN(vec2 q){ float a=texture2D(uNoise,q*.055).r, b=texture2D(uNoise,q*.19+.37).g, c=texture2D(uNoise,q*.61+.11).b; return a*.62+b*.27+c*.11; }
vec4 clouds(vec3 d){ if(d.y<.005) return vec4(0.);
  vec2 q=d.xz/(d.y+.16)*1.35+uCloudOff; float n=cloudN(q), lo=mix(.66,.34,uCover), c=smoothstep(lo,lo+.24,n);
  vec2 sd=normalize(uGlowDir.xz+1e-4)*.35; float n2=cloudN(q+sd), lit=clamp(.62+(n-n2)*3.2-(n-lo)*.9,0.,1.);
  float s=max(dot(d,uGlowDir),0.); vec3 col=mix(uCloudDark,uCloudLit,lit)+uGlow*pow(s,10.)*(1.-c*.75)*.8;
  return vec4(col,c*smoothstep(.02,.2,d.y)*.94); }
`;

export class Sky {
  constructor(ctx) {
    this.ctx = ctx; const V = () => new THREE.Vector3(), C = () => new THREE.Color();
    this.uniforms = { uSunDir: { value: V() }, uSunColor: { value: C() }, uZenith: { value: C() }, uHorizon: { value: C() }, uFog: { value: C() }, uFogDensity: { value: 0.0012 }, uStorm: { value: 0 },
      uGlowDir: { value: V() }, uGlow: { value: C() }, uCloudLit: { value: C() }, uCloudDark: { value: C() }, uCover: { value: 0.4 }, uNoise: { value: noiseTexture() }, uCloudOff: { value: new THREE.Vector2(3.1, 7.7) }, uAmbient: { value: C() } };
    this.own = { uSunPos: { value: V() }, uMoonPos: { value: V() }, uNight: { value: 0 }, uTime: { value: 0 }, uDisc: { value: C() }, uHaze: { value: 0.06 }, uExp: { value: 1 } };
    this.sun = new THREE.DirectionalLight(0xffffff, 3); const s = this.sun, R = this.range = 42, size = ctx.quality === 'niedrig' ? 1024 : 2048;
    s.castShadow = true; s.shadow.mapSize.set(size, size); Object.assign(s.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 20, far: 320 }); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.05;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.4); ctx.scene.add(s, s.target, this.hemi);
    this.haze = new Haze(ctx);
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, ...this.own }, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth,
      vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`,
      fragmentShader: `${SKY_GLSL}
uniform vec3 uSunPos,uMoonPos,uDisc,uFog; uniform float uNight,uTime,uHaze,uExp; varying vec3 vD;
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float stars(vec3 d,float s){ vec3 p=d*s,i=floor(p),f=fract(p)-.5; float r=h31(i); if(r<.93) return 0.;
  vec3 o=(vec3(h31(i+7.),h31(i+13.),h31(i+29.))-.5)*.6; float b=(r-.93)/.07, tw=.75+.25*sin(uTime*(1.5+3.*b)+r*400.);
  return smoothstep(.15,.0,length(f-o))*(.25+b*b*1.6)*tw; }
void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d); vec4 cl=clouds(d); float open=1.-cl.a;
  if(uNight>.01&&d.y>-.02){ float a=uTime*.0015; vec3 r=vec3(d.x*cos(a)-d.y*sin(a),d.x*sin(a)+d.y*cos(a),d.z);
    float band=exp(-pow(dot(r,normalize(vec3(.5,.35,-.8)))*3.6,2.)), dust=texture2D(uNoise,r.xy*.8+r.z*.3).g;
    vec3 st=vec3(.8,.9,1.1)*(stars(r,70.)+stars(r,130.)*(.35+band))+vec3(.09,.12,.2)*band*dust*dust*.9;
    // Nordlicht: Vorhänge im Norden
    float az=d.x/max(.2,length(d.xz)), fold=texture2D(uNoise,vec2(az*.35+uTime*.0016,uTime*.0011)).r, ray=texture2D(uNoise,vec2(az*2.6+fold*1.4-uTime*.004,.3)).b;
    float base=.13+fold*.3, v=(d.y-base)/(.08+.34*ray); float au=smoothstep(0.,.12,v)*exp(-max(v,0.)*2.4)*smoothstep(.1,-.55,d.z)*smoothstep(.35,.75,fold+ray*.35);
    st+=mix(vec3(.08,.75,.42),vec3(.3,.2,.7),clamp(v*.9,0.,1.))*au*.55;
    c+=st*uNight*open*(1.-uStorm)*smoothstep(.0,.14,d.y); }
  float sd=dot(d,uSunPos); c+=uDisc*(smoothstep(.99935,.9996,sd)*9.+pow(max(sd,0.),900.)*1.2)*mix(1.,.0,cl.a);
  float md=dot(d,uMoonPos); if(uNight>.01&&md>.9){ vec3 mx=normalize(cross(uMoonPos,vec3(0.,1.,.01))),my=cross(mx,uMoonPos); vec2 m=vec2(dot(d,mx),dot(d,my))/.034; float r=length(m);
    float crater=texture2D(uNoise,m*.16+.4).r; vec3 moon=vec3(1.,1.02,1.08)*(1.15-.75*smoothstep(.45,.75,crater))*smoothstep(1.,.95,r);
    c=mix(c,moon*1.5,smoothstep(1.,.95,r)*uNight*(1.-cl.a*.9)); c+=vec3(.2,.3,.45)*uNight*(exp(-r*.5)*.35+pow(md,60.)*.12)*(1.-uStorm*.8); }
  c=mix(c,cl.rgb,cl.a);
  gl_FragColor=vec4(c,1.);
#ifdef SOFT
  vec3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*(c*uExp/.6); a=(a*(a+.0245786)-.000090537)/(a*(.983729*a+.4329510)+.238081);
  c=clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*a,0.,1.); c=mix(c,uFog,1.-smoothstep(-.005,uHaze,d.y));
  gl_FragColor=vec4(mix(c*12.92,1.055*pow(c,vec3(.41666))-.055,step(.0031308,c)),1.); return;
#endif
  #include <tonemapping_fragment>
  gl_FragColor.rgb+=(h31(vec3(gl_FragCoord.xy,3.))-.5)/160.;
  #include <colorspace_fragment>
  gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(uFog,1.)).rgb,1.-smoothstep(-.005,uHaze,d.y)); }` }));
    this.dome.frustumCulled = false; this.dome.renderOrder = 900; this.dome.matrixAutoUpdate = false; ctx.scene.add(this.dome);
    this.stormBoost = 0; this.flash = 0; // stormBoost: zusätzliche Verdunklung von außen (Wandelsturm), flash: Blitzlicht 0..1
    this._a = C(); this._b = C(); this.update(0);
  }
  // Zweite Kuppel für die Nebelfarbe: gleiche Himmelswerte, Tone-Mapping im Shader
  softDome() { const m = this.dome.material, s = new THREE.Mesh(this.dome.geometry, new THREE.ShaderMaterial({ uniforms: m.uniforms, side: m.side, depthWrite: false, depthTest: false, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, defines: { SOFT: 1 } })); s.frustumCulled = false; return s; }
  update(dt) {
    const { ctx, uniforms: u, own: o } = this, day = ctx.day ?? 0.5, wind = ctx.wind;
    const a = (day - 0.25) * Math.PI * 2, tilt = 0.72; // Nordische Bahn: Mittagssonne ~46° hoch im Süden
    const S = o.uSunPos.value.set(Math.cos(a), Math.sin(a) * tilt, Math.sin(a) * Math.sqrt(1 - tilt * tilt)).normalize(); // Osten → Süden → Westen
    const M = o.uMoonPos.value.set(-S.x * 0.9, -S.y * 0.8 + 0.12, S.z * 0.9 * -1 + 0.25).normalize(), e = S.y;
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].e < e) i++; const A = KEYS[i], B = KEYS[i + 1], k = clamp((e - A.e) / (B.e - A.e), 0, 1);
    const st = u.uStorm.value = Math.min(1, Math.max(wind?.dark ?? smooth(9, 14, wind?.speed ?? 7), this.stormBoost)), fury0 = wind?.thunder ?? 0, night = o.uNight.value = 1 - smooth(-0.2, -0.02, e), lum = lerp(A.hm, B.hm, k) * (1 - 0.55 * night), fury = fury0 * (1 - 0.75 * night);
    u.uZenith.value.lerpColors(A.zen, B.zen, k); u.uHorizon.value.lerpColors(A.hor, B.hor, k);
    // Sturm: graugrün, dunkler
    u.uZenith.value.lerp(this._a.copy(ST_ZEN).multiplyScalar(lum * 0.75), st * 0.85); u.uHorizon.value.lerp(this._a.copy(ST_HOR).multiplyScalar(lum * 0.72), st * 0.8);
    if (fury > 0) { u.uZenith.value.multiplyScalar(1 - 0.45 * fury); u.uHorizon.value.multiplyScalar(1 - 0.34 * fury); }
    if (this.flash > 0) { u.uZenith.value.lerp(FLASH, this.flash * 0.45); u.uHorizon.value.lerp(FLASH, this.flash * 0.55); }
    const sunI = lerp(A.sm, B.sm, k) * (1 - 0.72 * st), moonI = 1.35 * smooth(-0.02, -0.16, e) * smooth(0, 0.15, M.y) * (1 - 0.6 * st), useMoon = e < -0.02;
    const col = this._b.lerpColors(A.sun, B.sun, k); u.uGlowDir.value.copy(S); u.uGlow.value.copy(col).multiplyScalar(smooth(-0.22, 0.02, e) * lerp(1, 0.3, smooth(0.1, 0.5, e)) * (1 - 0.75 * st)); o.uDisc.value.copy(col).multiplyScalar(smooth(-0.06, 0, e) * (1 - 0.9 * st));
    if (night > 0.6) { u.uGlowDir.value.copy(M); u.uGlow.value.copy(MOON).multiplyScalar(0.12 * smooth(0.6, 1, night) * (1 - st)); }
    // Aktives Hauptlicht: Sonne oder Mond
    const dir = u.uSunDir.value.copy(useMoon ? M : S); if (dir.y < 0.06) { dir.y = 0.06; dir.normalize(); }
    this.sun.color.copy(useMoon ? MOON : col); this.sun.intensity = useMoon ? moonI : sunI; u.uSunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    this.hemi.color.lerpColors(A.sky, B.sky, k); this.hemi.groundColor.lerpColors(A.gnd, B.gnd, k); this.hemi.intensity = lerp(A.am, B.am, k) * (1 - 0.32 * st) * (1 - 0.25 * fury) + this.flash * 2.2; if (this.flash > 0) this.hemi.color.lerp(FLASH, this.flash * 0.7);
    u.uAmbient.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity);
    // Wolken
    u.uCover.value = lerp(0.42 + 0.12 * Math.sin((ctx.time ?? 0) * 0.004), 1.0, st) * (1 - 0.75 * (wind?.clear || 0) * (1 - st));
    u.uCloudLit.value.copy(u.uHorizon.value).multiplyScalar(0.55).add(this._a.copy(u.uSunColor.value).multiplyScalar(0.17)).add(this._a.copy(u.uZenith.value).multiplyScalar(0.25));
    u.uCloudDark.value.copy(u.uZenith.value).multiplyScalar(0.55).add(this._a.copy(u.uHorizon.value).multiplyScalar(lerp(0.42, 0.24, st)));
    if (fury > 0) { u.uCloudLit.value.multiplyScalar(1 - 0.35 * fury); u.uCloudDark.value.multiplyScalar(1 - 0.3 * fury); } if (this.flash > 0) u.uCloudLit.value.lerp(FLASH, this.flash * 0.7);
    const v = (wind?.speed ?? 7) * 0.0016 * dt; u.uCloudOff.value.x -= Math.cos(wind?.dir ?? 0) * v; u.uCloudOff.value.y -= Math.sin(wind?.dir ?? 0) * v;
    // Nebel = Horizontfarbe nach dem Tone-Mapping
    acesToRef(u.uHorizon.value, ctx.renderer?.toneMappingExposure ?? 1, u.uFog.value); const low = smooth(0.25, 0, Math.abs(e)); // Dunst in der Dämmerung
    u.uFogDensity.value = lerp(0.00115 + 0.0005 * low, 0.0029, st); ctx.scene.fog.color.copy(u.uFog.value); this.haze.update(dt, !!ctx.spy, st, low); o.uExp.value = ctx.renderer?.toneMappingExposure ?? 1; o.uHaze.value = lerp(lerp(0.2, 0.3, st), 0.07, this.haze.spy);
    o.uTime.value = (ctx.time ?? 0) % 10000;
    this.aim(dir);
  }
  aim(dir) { // Schatten folgt dem Fokus, auf Texel gerastet (kein Flimmern)
    const { ctx } = this;
    const f = ctx.focus ?? ctx.camera?.position; if (!f) return; const L = this.sun, t = L.target.position, tex = this.range * 2 / L.shadow.mapSize.x;
    const r = this._r ??= new THREE.Vector3(), up = this._u ??= new THREE.Vector3(); r.set(0, 1, 0).cross(dir).normalize(); up.copy(dir).cross(r);
    const px = Math.round(f.dot(r) / tex) * tex, py = Math.round(f.dot(up) / tex) * tex, pz = f.dot(dir); t.set(0, 0, 0).addScaledVector(r, px).addScaledVector(up, py).addScaledVector(dir, pz);
    L.position.copy(t).addScaledVector(dir, 150); L.updateMatrixWorld(); L.target.updateMatrixWorld();
  }
}
