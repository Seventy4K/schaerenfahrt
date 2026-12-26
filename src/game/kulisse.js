// Was hinter dem Abgrund liegt: ein vorgerechnetes Rundbild der Riesenkaverne (tools/kulisse), auf eine Kuppel im Unendlichen gelegt.
// Weil es sich beim Fahren nicht verschiebt, wirkt es endlos weit. Wasserfälle und Wolken bewegen sich darüber im Shader, die Entfernung je Bildpunkt steht im Datenbild.
import * as THREE from 'three';
import farbe from '../data/kulisse.webp'; import daten from '../data/kulisse-daten.webp';
const tex = (src, srgb) => { const t = new THREE.Texture(), i = new Image(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.userData.p = new Promise(r => { i.onload = () => { t.image = i; t.needsUpdate = true; r(true); }; i.onerror = () => r(false); }); i.src = src; return t; };

// Lücken, die nie zuziehen, nach Blickrichtung: Fluchtpunkt der Hallen, größter Fall, ein Wahrzeichen (im festen Bild die Rippen). uGap = Richtung, Rand außen, Rand innen. n lässt die Ränder ausfransen
export const GAPS = [-0.02, 0.34, 0.17, -0.78, 0.27, 0.12, 0.40, 0.22, 0.10];
export const GAP_GLSL = `uniform vec3 uGap[3]; float gap(vec3 d, float n){ float a=atan(d.x,-d.z)+(n-.5)*.22, g=0.; for(int i=0;i<3;i++) g=max(g,smoothstep(uGap[i].y,uGap[i].z,abs(a-uGap[i].x))); return g; }`;

// Umkehrung der Abbildung in tools/kulisse/kulisse.c, dir(): zur Mitte hin dichter, damit der Fluchtpunkt scharf bleibt
const MAP_GLSL = `
float inv(float y, float a, float b){ float r=clamp(y/(a+b*.55),-1.,1.); for(int i=0;i<4;i++) r-=(a*r+b*r*r*r-y)/(a+3.*b*r*r); return r; }
vec2 pano(vec3 d){ return vec2(inv(atan(d.x,-d.z)/1.92,.62,.38),inv(asin(clamp(d.y,-1.,1.)),.55,.47))*.5+.5; }`;

const blank = (W, H) => { const t = new THREE.DataTexture(null, W, H); t.source.dataReady = false; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
const _p = new THREE.Vector2();

// Farbe des Rundbilds in Blickrichtung wd, samt Wolken, Fließen und Stimmung
const BILD_GLSL = `
uniform sampler2D uPano,uInfo,uPanoB,uInfoB,uNoise; uniform float uTime,uDim,uVeil,uDa,uMix,uBlick; uniform vec3 uTint; ${MAP_GLSL}${GAP_GLSL}
// Weich vergrößern (B-Spline aus vier Abfragen): ohne das sieht man oben, wo ein Bildpunkt viele am Schirm füllt, das Raster
vec3 weich(sampler2D t, vec2 uv, vec2 dx, vec2 dy, float k){ vec3 h=textureGrad(t,uv,dx,dy).rgb; if(k<=0.) return h; vec2 S=vec2(textureSize(t,0)), p=uv*S-.5, f=fract(p), i=p-f, f2=f*f, f3=f2*f;
  vec2 a=(1.-f)*(1.-f)*(1.-f)/6., b=(4.-6.*f2+3.*f3)/6., c=(1.+3.*f+3.*f2-3.*f3)/6., g0=a+b, g1=1.-g0, u0=(i-.5+b/g0)/S, u1=(i+1.5+f3/6./g1)/S;
  return mix(h,(textureLod(t,u0,0.).rgb*g0.x+textureLod(t,vec2(u1.x,u0.y),0.).rgb*g1.x)*g0.y+(textureLod(t,vec2(u0.x,u1.y),0.).rgb*g0.x+textureLod(t,u1,0.).rgb*g1.x)*g1.y,k); }
vec3 bild(vec3 wd){ vec3 d=vec3(wd.x*cos(uBlick)+wd.z*sin(uBlick),wd.y,wd.z*cos(uBlick)-wd.x*sin(uBlick)); vec2 uv=pano(d); if(abs(uv.x-.5)>.4995)return vec3(.05,.07,.08)*uDim;
  vec2 dx=dFdx(uv), dy=dFdy(uv), W=fwidth(uv)*vec2(textureSize(uPano,0)); float gross=smoothstep(.95,.45,max(W.x,W.y)); // 1 = hier ist das Bild vergrößert
  vec3 c=weich(uPano,uv,dx,dy,gross); if(uMix>0.) c=mix(c,weich(uPanoB,uv,dx,dy,gross),uMix); c*=1.-.45*smoothstep(.10,.35,min(c.g,c.b)-c.r); // Adern in der Ferne nur ahnen lassen
  vec3 info=mix(texture2D(uInfo,uv).rgb,texture2D(uInfoB,uv).rgb,uMix); vec2 q=info.rg; float far=q.r; // far 0..1 = 100 m bis 17 km, logarithmisch
  // Hoch oben reicht die Auflösung nie für nahen Fels: feine Struktur aus dem Rauschen dazu, je näher, desto kräftiger
  vec2 st=d.xz/(1.+max(d.y,-.5)); vec4 r1=texture2D(uNoise,st*2.3), r2=texture2D(uNoise,st*5.9+r1.rg*.12), r3=texture2D(uNoise,st*14.7+r2.gb*.10); float nah=gross*smoothstep(.62,.30,far)*(1.-q.g)*(1.-info.b); c*=1.+nah*((r1.b-.5)*.35+(r2.r-.5)*.75+(r3.g-.5)*.75);
  // Wasserfälle: das Bild liefert weiche Bahnen, hier fließen Strähnen langsam hinab, ferne langsamer. Zwei feste Tempi statt eines je Bildpunkt, sonst verzerrt sich das Muster mit der Zeit
  float a=atan(d.x,-d.z), e=d.y, t=uTime, dist=smoothstep(.46,.62,far);
  float n1=texture2D(uNoise,vec2(a*21.,(e+t*.0085)*3.4)).r*.45+texture2D(uNoise,vec2(a*39.+.3,(e+t*.0120)*6.5)).g*.35+texture2D(uNoise,vec2(a*64.+.7,(e+t*.0150)*13.)).b*.20;
  float n2=texture2D(uNoise,vec2(a*52.+.2,(e+t*.0032)*8.)).g*.55+texture2D(uNoise,vec2(a*86.,(e+t*.0045)*17.)).b*.45, w=smoothstep(.28,.74,mix(n1,n2,dist));
  c=mix(c,mix(c*vec3(.46,.53,.56),c*1.16+.01,w),smoothstep(.04,.55,q.g));
  float puff=texture2D(uNoise,vec2(a*6.+t*.0016,(e-t*.0016)*7.)).r*.6+texture2D(uNoise,vec2(a*15.-t*.0024,(e-t*.0028)*16.)).g*.4; c*=1.+info.b*(puff-.5)*.9; // Gischt am Fuß quillt langsam hoch
  // Wolkenbänke in zwei Entfernungen: sie ziehen hinter nahen Felsen durch, reißen auf und schließen sich
  float n=texture2D(uNoise,vec2(a*.42+uTime*.0011,e*1.5)).r*.6+texture2D(uNoise,vec2(a*1.25-uTime*.0016,e*3.6+.3)).g*.4, m=texture2D(uNoise,vec2(a*.85-uTime*.0007+.5,e*2.7)).b*.6+texture2D(uNoise,vec2(a*2.3+uTime*.001,e*6.+.7)).r*.4;
  float th=mix(.66,.50,uVeil), hang=smoothstep(.62,.10,abs(e-.10)), k1=smoothstep(th,th+.26,n)*smoothstep(.38,.46,far)*hang*.72, k2=smoothstep(th-.05,th+.2,m)*smoothstep(.56,.66,far)*hang*.62;
  float lit=pow(max(dot(wd,normalize(vec3(sin(uGap[0].x+.04),.02,-cos(uGap[0].x+.04)))),0.),5.); vec3 fog=mix(vec3(.20,.28,.31),vec3(.60,.70,.72),lit); float clear=1.-.85*gap(wd,n); k1*=clear; k2*=clear; c=mix(c,fog*1.05,k2); c=mix(c,fog*.88,k1);
  c=mix(fog*(.62+.5*n),c,uDa); // noch kein Bild: nur heller Dunst, aus dem es dann auftaucht
  c=mix(c,c*c*(3.-2.*c),.45); c*=mix(uTint,vec3(dot(uTint,vec3(.333))),.55*smoothstep(.35,.85,c.g)); /* helle Stellen bleiben fast weiß, sonst wirkt es eingefärbt */ return c*uDim; }`;

export class Kulisse {
  // bild = Rundbild (rundbild.js), das nach und nach feinere Stufen liefert. Ohne bild, oder wenn das Rechnen scheitert, das feste Bild
  constructor(uniforms, renderer, bild, blick = 0) { // blick = Richtung der Öffnung (0 = nach -z, positiv = rechts), das Bild dreht sich mit
    this.blick = blick; this.bild = bild; this.queue = []; this.now = null; this.next = null; this.part = null; this.seen = false; this.uniforms = { ...uniforms, uPano: { value: null }, uInfo: { value: null }, uPanoB: { value: null }, uInfoB: { value: null }, uMix: { value: 0 }, uBlick: { value: blick }, uDa: { value: 0 } };
    if (!bild) this.fixed(); else bild.attach({
      gaps: g => this.gaps(g), begin: (W, H) => { this.part = [blank(W, H), blank(1024, 384)]; for (const t of this.part) { renderer.initTexture(t); t.generateMipmaps = false; } this.rows = H; },
      part: (y, n, c, i) => { const [a, b] = this.part, k = a.image.width / 1024; this.rows -= n; if (!this.rows) a.generateMipmaps = b.generateMipmaps = true; for (const [t, p, W, h, d] of [[a, y, a.image.width, n, c], [b, y / k, 1024, n / k, i]]) { const s = new THREE.DataTexture(d, W, h); s.needsUpdate = true; renderer.copyTextureToTexture(s, t, null, _p.set(0, p)); s.dispose(); } }, // Streifen für Streifen auf die Grafikkarte, damit kein Bild lange stockt
      done: () => { this.queue.push(this.part); this.part = null; }, image: (...a) => { this.queue.push(a.slice(0, 2).map(i => { const t = new THREE.Texture(i); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; renderer.initTexture(t); i.close(); return t; })); },
      fail: () => { this.part?.forEach(t => t.dispose()); this.part = null; if (!this.now && !this.queue.length) this.fixed(); } });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }', fragmentShader: BILD_GLSL + 'varying vec3 vD; void main(){ gl_FragColor=vec4(bild(normalize(vD)),1.); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 901; this.mesh.matrixAutoUpdate = false;
    // Dasselbe Bild klein und weich als Luftfarbe (AIR_GLSL in hoehle.js): So nehmen Dunst, Fels, Wasser und Fälle vorn die Farben an, die hinten in derselben Richtung stehen
    this.R = renderer; this.luft = new THREE.WebGLRenderTarget(128, 64, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.luft.texture.wrapS = THREE.RepeatWrapping; this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: BILD_GLSL + 'varying vec2 vU; void main(){ float a=clamp((vU.x-.5)*6.28318-uBlick,-1.88,1.88)+uBlick, e=(vU.y-.5)*3.14159; gl_FragColor=vec4(bild(vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e))),1.); }' })); this.quad.frustumCulled = false; this.wait = 0; this.cam = new THREE.Camera();
  }
  fixed() { const t = [tex(farbe), tex(daten)]; Promise.all(t.map(t => t.userData.p)).then(a => { if (this.gone || !a[0]) return t.forEach(t => t.dispose()); this.gaps(GAPS); this.queue.push(t); }); }
  gaps(g) { this.known = true; this.uniforms.uGap.value.forEach((v, i) => { v.fromArray(g, i * 3); v.x += this.blick; }); }
  update(dt, visible) { // Neue Stufen weich einblenden; sieht gerade keiner hin, sofort
    const u = this.uniforms, step = visible ? dt : 9; if (!this.now && this.queue.length) { this.now = this.queue.pop(); this.drop(); [u.uPano.value, u.uInfo.value] = [u.uPanoB.value, u.uInfoB.value] = this.now; }
    if (this.now) u.uDa.value = Math.min(1, u.uDa.value + step / 5); if (this.now && !this.next && this.queue.length) { this.next = this.queue.pop(); this.drop(); [u.uPanoB.value, u.uInfoB.value] = this.next; u.uMix.value = 0; }
    if (this.next && (u.uMix.value = Math.min(1, u.uMix.value + step / 2.5)) === 1) { this.now.forEach(t => t.dispose()); this.now = this.next; this.next = null; [u.uPano.value, u.uInfo.value] = this.now; u.uMix.value = 0; }
    if (visible && (this.wait -= dt) <= 0) { this.wait = 0.25; const R = this.R, old = R.getRenderTarget(); R.setRenderTarget(this.luft); R.render(this.quad, this.cam); R.setRenderTarget(old); } }
  drop() { this.queue.flat().forEach(t => t.dispose()); this.queue = []; }
  dispose() { this.gone = true; this.luft.dispose(); this.quad.geometry.dispose(); this.quad.material.dispose(); this.bild?.dispose(); this.drop(); for (const l of [this.now, this.next, this.part]) l?.forEach(t => t.dispose()); }
}
