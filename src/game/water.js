// Meer: abgestuftes Gitter um die Kamera (auf Weltraster gerastet, Stufen gehen weich ineinander über),
// Wellenversatz identisch mit Ocean.sample, Normalen und Schaum pro Fragment.
import * as THREE from 'three';
import { fillWaveUniforms, WAVE_GLSL, WAVE_N, PACKETS, fillPacketUniforms } from '../core/ocean.js';
import { GUST_GLSL } from '../core/wind.js';
import { rng } from '../core/noise.js';
import { SKY_GLSL } from './sky.js';
import { HULL_CUT_GLSL } from './boatView.js';
import coop from '../data/coop.json';

const HULLS = coop.maxPlayers; // Boote, in denen kein Wasser gezeichnet wird
const SNAP = 8; // gröbste Zelle: so liegen alle feineren Punkte nach dem Nachrücken wieder am selben Weltort
function clipGrid(base) {
  // Stufen: Zelle c bis halbe Kantenlänge e
  const levels = []; for (let c = base, e = 32; c <= SNAP; c *= 2, e = e < 64 ? 72 : e * 2) levels.push([c, Math.round(e / (2 * SNAP)) * 2 * SNAP]);
  const pos = [], idx = []; let inner = 0;
  for (const [c, e] of levels) {
    const n = Math.round(2 * e / c), id = new Int32Array((n + 1) * (n + 1)).fill(-1), at = (i, j) => { const k = j * (n + 1) + i; if (id[k] < 0) { id[k] = pos.length / 3; pos.push(-e + i * c, c, -e + j * c); } return id[k]; };
    // y = Zellgröße; aType: äußere Kante der Stufe steht in edge
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = -e + (i + 0.5) * c, z = -e + (j + 0.5) * c; if (Math.abs(x) < inner && Math.abs(z) < inner) continue;
      const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), f = at(i + 1, j + 1); idx.push(a, d, b, b, d, f);
    }
    inner = e;
  }
  // Schürze bis hinter den Horizont
  const r = [inner, 1200, 2600, 6000], q = 16;
  for (let k = 0; k < r.length - 1; k++) for (let s = 0; s < 4 * q; s++) {
    const p = (R, m) => { const side = (m / q | 0) % 4, u = (m % q) / q * 2 - 1, v = [[u, -1], [1, u], [-u, 1], [-1, -u]][side]; pos.push(v[0] * R, 99, v[1] * R); return pos.length / 3 - 1; };
    const a = p(r[k], s), b = p(r[k], s + 1), c = p(r[k + 1], s), d = p(r[k + 1], s + 1); idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.levels = levels; return g;
}

// Kachelbare Kräuseltextur aus vielen ganzzahligen Wellen: rg = Neigung, b = Höhe, a = zelliger Schaum
function rippleTexture(size = 256) {
  const r = rng(99), W = [], px = new Uint8Array(size * size * 4), sx = new Float32Array(size * size), sy = sx.slice(), h = sx.slice(), TAU = Math.PI * 2;
  for (let i = 0; i < 60; i++) { const a = (r() - 0.5) * 2.6 + (r() < 0.25 ? Math.PI : 0), f = 2 + Math.pow(r(), 1.2) * 34; const u = Math.round(Math.cos(a) * f), v = Math.round(Math.sin(a) * f), k = Math.hypot(u, v) || 1; W.push([u, v, 1 / Math.pow(k, 1.25), r() * TAU]); }
  const pts = []; const G = 13; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) pts.push([(i + r()) / G, (j + r()) / G]);
  let ms = 0, mh = 0;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const k = j * size + i, x = i / size, y = j / size;
    for (const [u, v, a, p] of W) { const q = TAU * (u * x + v * y) + p, c = Math.cos(q) * a; h[k] += Math.sin(q) * a; sx[k] += c * u; sy[k] += c * v; } ms = Math.max(ms, Math.abs(sx[k]), Math.abs(sy[k])); mh = Math.max(mh, Math.abs(h[k])); }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const k = j * size + i, wob = 0.02 * h[k] / mh, x = i / size + wob, y = j / size - wob; let d1 = 9, d2 = 9;
    const ci = Math.floor(x * G), cj = Math.floor(y * G);
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const p = pts[((cj + b + G * 2) % G) * G + (ci + a + G * 2) % G], ox = Math.floor((ci + a) / G), oy = Math.floor((cj + b) / G), d = Math.hypot(p[0] + ox - x, p[1] + oy - y) * G; if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    px[k * 4] = 127.5 + 127 * sx[k] / ms; px[k * 4 + 1] = 127.5 + 127 * sy[k] / ms; px[k * 4 + 2] = 127.5 + 127 * h[k] / mh; px[k * 4 + 3] = 255 * Math.max(0, Math.min(1, 1 - (d2 - d1) * 1.7)); }
  const t = new THREE.DataTexture(px, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// Gelände aus der Höhentextur (Texel = Rasterpunkt), außerhalb der Welt −40 wie heightAt
export const GROUND_GLSL = `
uniform highp sampler2D uHeight; uniform vec3 uGrid; // N, Zelle, halbe Weltgröße
float groundAt(vec2 p){ vec2 q=(p+uGrid.z)/uGrid.y; float m=uGrid.x-1.; if(q.x<0.||q.y<0.||q.x>m||q.y>m) return -40.;
  vec2 i=min(floor(q),m-1.), f=q-i; ivec2 a=ivec2(i);
  float b=texelFetch(uHeight,a+ivec2(1,0),0).r, c=texelFetch(uHeight,a+ivec2(0,1),0).r; // gleiche Dreiecksteilung wie das Gelände
  if(f.x+f.y<=1.){ float o=texelFetch(uHeight,a,0).r; return o+f.x*(b-o)+f.y*(c-o); }
  float e=texelFetch(uHeight,a+ivec2(1,1),0).r; return e+(1.-f.x)*(c-e)+(1.-f.y)*(b-e); }`;

const VERT = `
precision highp int;
${WAVE_GLSL}${GROUND_GLSL}
uniform vec2 uOrigin,uCam; uniform vec4 uEdge; uniform float uBase; varying vec2 vRest; varying vec3 vW; varying float vAtt; varying float vFar;
#include <fog_pars_vertex>
void main(){
  float cell=position.y; vec2 p=position.xz+uOrigin; vec2 dc=abs(p-uCam); float d=max(dc.x,dc.y);
  if(cell<${SNAP.toFixed(1)}){ // zum Stufenrand hin auf das doppelt so grobe Gitter gleiten
    float lv=log2(cell/uBase); float e=lv<.5?uEdge.x:lv<1.5?uEdge.y:lv<2.5?uEdge.z:uEdge.w;
    float m=smoothstep(e*.62,e-${(SNAP * 0.5 + 0.5).toFixed(1)}-2.*cell,d); vec2 odd=mod(floor(p/cell+.5),2.); p-=odd*cell*m; }
  float flat_=1.-smoothstep(uEdge.w*.45,uEdge.w*.85,length(p-uCam)); vFar=flat_;
  float att=waveAtt(groundAt(p)); vec3 o=flat_>0.?waveOffset(p,0.)*att*flat_:vec3(0.);
  vRest=p; vAtt=att; vW=vec3(p.x+o.x,o.y,p.y+o.z); vec4 mvPosition=viewMatrix*vec4(vW,1.); gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}`;
const FRAG = `
precision highp int;
${WAVE_GLSL}${GROUND_GLSL}${GUST_GLSL}${SKY_GLSL}${HULL_CUT_GLSL}
uniform sampler2D uRipple,uWake; uniform vec3 uWakeBox,uAmbient; uniform vec4 uScroll; uniform float uTime,uWind,uGustAmp,uHs,uRain,uCut; // hinter z = uCut ist kein Wasser (Abgrund in der Höhle)
varying vec2 vRest; varying vec3 vW; varying float vAtt; varying float vFar;
#include <fog_pars_fragment>
void main(){
  vec3 V=cameraPosition-vW; float dist=length(V); V/=dist;
  float hull=hullField(vW); if(hull<0.||vW.z<uCut+5.*smoothstep(33.,37.,abs(vW.x-4.))) discard;
  float px=max(length(dFdx(vRest)),length(dFdy(vRest)));
  vec3 ws=waveSlope(vRest,vAtt,max(px*2.2,(dist-90.)*.022));
  float patch_=texture2D(uNoise,vRest*.0061+uTime*.0007).b; ws.xy*=mix(1.,.35+1.3*patch_,smoothstep(40.,220.,dist)); // bricht das Wellenmuster in der Ferne
  float ground=groundAt(vW.xz), col=max(vW.y-ground,0.);
  // Böen: dunkle, rauere Felder, die mit dem Wind wandern
  float gust=gustAt(vW.xz)*uGustAmp, blow=clamp(uWind*(1.+gust)/14.,0.,1.4);
  float gn=texture2D(uNoise,vW.xz*.021+uScroll.xy*.02).r, cat=smoothstep(.05,.24,gust+(gn-.5)*.22)*smoothstep(1.5,5.,uWind);
  // Kräuselung in drei Maßstäben, Mipmaps blenden sie in der Ferne aus
  vec2 P=vRest; vec4 r1=texture2D(uRipple,(P+uScroll.xy)*.27), r2=texture2D(uRipple,(P.yx*vec2(1.,-1.)+uScroll.zw)*.083+.3), r3=texture2D(uRipple,(P+uScroll.zw*.6)*.0231+.7), r4=texture2D(uRipple,(P.yx+uScroll.yx*1.3)*.83+.15);
  vec2 rip=(r1.xy-.5)*.8+vec2(-r2.y+.5,r2.x-.5)*.95+(r3.xy-.5)*.6+(r4.yx-.5)*.45*smoothstep(45.,8.,dist); float amp=(.10+.34*blow+.22*cat)*mix(.55,1.,smoothstep(.1,2.5,col));
  vec4 wk=vec4(0.); vec2 wuv=(vW.xz-uWakeBox.xy)*uWakeBox.z+.5; if(uWakeBox.z>0.&&all(greaterThan(wuv,vec2(0.)))&&all(lessThan(wuv,vec2(1.)))) wk=texture2D(uWake,wuv)*(1.-smoothstep(.42,.5,max(abs(wuv.x-.5),abs(wuv.y-.5))));
  vec2 drops=vec2(0.); // Regen: kurz aufspringende Ringe nah an der Kamera
  if(uRain>.02&&dist<38.){ for(int k=0;k<2;k++){ vec2 g=vW.xz*(k==0?2.1:3.3)+float(k)*.37, id=floor(g); vec2 h=fract(sin(vec2(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3))))*43758.5453); float tt=uTime*1.7+h.x*9., n=floor(tt), a=tt-n; vec2 o=fract(h+n*vec2(.37,.71))*.5+.25, e=fract(g)-o; float l=length(e);
      drops+=e/max(l,.02)*sin((l-a*.24)*70.)*smoothstep(.05,.0,abs(l-a*.24))*(1.-a)*step(fract(h.y+n*.61),uRain); } drops*=.55*smoothstep(38.,14.,dist); }
  vec2 sl=ws.xy+rip*amp+wk.yz+drops; vec3 N=normalize(vec3(-sl.x,1.,-sl.y));
  float ndv=dot(N,V); if(ndv<.03){ N=normalize(N+V*(.03-ndv)*1.2); ndv=max(dot(N,V),.02); }
  float rough=.035+.045*blow+.03*cat+.17*smoothstep(12.,260.,dist);
  // Glatte Welle für die Farbe, damit die Facetten nicht rauschen
  float F=.02+.98*pow(1.-ndv,5.); F*=mix(1.,.62,clamp(rough*3.,0.,1.));
  vec3 R=reflect(-V,N); R.y=abs(R.y)*.92+.06; R=normalize(R); vec3 refl=skyBase(R); 
#ifndef LOW
  vec4 cl=clouds(R); refl=mix(refl,cl.rgb,cl.a*.55);
#endif

  // Wasserkörper
  float sunUp=clamp(uSunDir.y*1.6+.25,0.,1.); vec3 light=uSunColor*.27*sunUp+uAmbient*.34;
  float path=col*(.55+.45/max(ndv,.3)); float T=exp(-path*.42);
  vec3 deep=vec3(.006,.060,.082), mid=vec3(.012,.165,.175), shal=vec3(.060,.40,.36);
  vec3 body=mix(mix(shal,mid,smoothstep(.3,3.2,col)),deep,smoothstep(2.,11.,col));
  body=mix(body,vec3(.020,.075,.082),uStorm*.6);
  float crest=max(vW.y,0.)/(uHs+.35), sss=pow(max(dot(V,-normalize(vec3(uSunDir.x,.0,uSunDir.z)+1e-4)),0.),3.)*(1.-uSunDir.y);
  body+=vec3(.012,.17,.145)*(crest*.32+clamp(crest,0.,1.)*sss*.9)*vAtt; body*=1.-.42*cat*(1.-T); body*=light;
  vec3 c=mix(body,refl,F);
  // Sonnen- bzw. Mondglitzern, wird mit der Ferne breiter
  vec3 H=normalize(uSunDir+V); float ndh=max(dot(N,H),0.), a2=pow(rough,2.)*1.1+.0012, D=a2/(3.1416*pow(ndh*ndh*(a2-1.)+1.,2.)), FH=.02+.98*pow(1.-max(dot(V,H),0.),5.);
  vec3 spec=uSunColor*min(D*FH*.32,14.)*smoothstep(.0,.1,uSunDir.y)*(1.-.75*uStorm); c+=spec; float sa=clamp(dot(spec,vec3(.33)),0.,1.);
  // Kontaktschatten am Rumpf
  c*=1.-.5*exp(-max(hull,0.)*2.6);
  // Schaum: Brandung, brechende Kämme, Kielwasser
  float ft=texture2D(uRipple,(P+uScroll.zw*.35)*.31).a, ft2=texture2D(uRipple,(P.yx+uScroll.xy*.2)*.105+.4).a, fb=texture2D(uNoise,P*.045+uTime*.004).g, lace=mix(ft,ft2,.45);
  float swash=.12*sin(uTime*.9+fb*9.), near=col+swash*.6; float run=sin(near*5.2+uTime*1.25+fb*11.);
  float shore=smoothstep(.34+.3*fb,.02,near)*.95+smoothstep(.62,1.,run)*smoothstep(1.7,.35,near)*smoothstep(.02,.3,near)*(.35+.65*fb);
  shore=smoothstep(.30,.75,shore*(.55+lace*.75));
  float wild=smoothstep(7.5,14.,uWind*(1.+gust*.5)); float big=texture2D(uNoise,P*.0127-uTime*.0021).a, gale=smoothstep(13.,19.,uWind), br=smoothstep(.15-.07*gale,.42-.16*gale,ws.z*(.35+1.45*big*(.6+.8*fb)))*wild;
  float streak=wild*smoothstep(.62-.1*gale,.95-.1*gale,fb*.75+gn*.4)*(.35+.4*gale); float fl=texture2D(uRipple,P*.71+.2).a, caps=clamp(smoothstep(1.02-br*.85,1.45-br*.85,lace*.62+fl*.38+.12*br)*step(.001,br)*(.72+.28*fl)+streak*smoothstep(.45,.85,lace),0.,1.);
  caps=max(caps,smoothstep(.9,1.9,packetCrest+(lace-.5)*1.1)*.85); // weiße Kämme der Tierwellen, die Gassen dazwischen bleiben glatt
  float wl=mix(lace,texture2D(uRipple,P*.62).a,.55), wake=smoothstep(.12,.75,wk.x*(.4+wl*.95));
  float foam=clamp(max(max(shore,caps*smoothstep(.4,2.,col)),wake),0.,1.)*mix(1.,.6,smoothstep(60.,500.,dist));
  float lip=smoothstep(uCut+13.,uCut+1.,vW.z); foam=max(foam,lip*smoothstep(.62-.45*lip,.95-.30*lip,lace*.6+texture2D(uNoise,vec2(P.x*.11,P.y*.018-uTime*.045)).r*.5)); // vor dem Absturz zieht das Wasser Streifen
  vec3 fc=vec3(.80,.86,.86)*(uSunColor*.26*max(dot(N,uSunDir)*.6+.4,0.)+uAmbient*.30);
  c=mix(c,fc,foam*.92);
  float alpha=1.-T*(1.-F); alpha=max(max(alpha,sa),foam*.92); alpha=mix(alpha,1.,smoothstep(9.,14.,col));
  alpha*=smoothstep(.0,.05,col);
  gl_FragColor=vec4(c,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
  #ifdef USE_FOG
  float aus=smoothstep(uCut+120.,uCut+8.,vW.z+(fb-.5)*60.)*smoothstep(9.,60.,dist); if(aus>0.) gl_FragColor=mix(gl_FragColor,vec4(texture2D(uFogSky,gl_FragCoord.xy*uFogPx).rgb,1.),aus*.92); // zum Absturz hin löst sich der See im Dunst der Ferne auf, statt an einer Linie zu enden
  #endif
}`;

export class Water {
  constructor(ctx) {
    this.ctx = ctx; const base = ctx.quality === 'niedrig' ? 1 : 0.5, geo = clipGrid(base), ed = geo.levels.map(l => l[1]), n = ed.length, w = ctx.world, V2 = () => new THREE.Vector2();
    const dummy = new THREE.DataTexture(new Float32Array(4).fill(-40), 2, 2, THREE.RedFormat, THREE.FloatType); dummy.needsUpdate = true;
    // uEdge.w ist immer die äußerste Stufe (dort laufen die Wellen flach aus)
    this.uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uWave: { value: Array.from({ length: WAVE_N }, () => new THREE.Vector4()) }, uWaveP: { value: new Float32Array(WAVE_N) }, uPacket: { value: Array.from({ length: PACKETS * 3 }, () => new THREE.Vector4()) }, uTime: { value: 0 },
      uHeight: { value: dummy }, uCut: { value: -1e6 }, uGrid: { value: new THREE.Vector3(2, 1536, 768) }, uOrigin: { value: V2() }, uCam: { value: V2() }, uBase: { value: base }, uEdge: { value: new THREE.Vector4(ed[0], ed[1], ed[2], ed[3] ?? ed[n - 1]) },
      uGust: { value: V2() }, uGustAmp: { value: 0.3 }, uSquall: { value: new THREE.Vector3() }, uRain: { value: 0 }, uWind: { value: 7 }, uHs: { value: 0.5 }, uRipple: { value: rippleTexture() }, uScroll: { value: new THREE.Vector4() },
      uWake: { value: null }, uWakeBox: { value: new THREE.Vector3() }, uHullInv: { value: Array.from({ length: HULLS }, () => new THREE.Matrix4()) }, uHullOn: { value: new Float32Array(HULLS).fill(-1) }, uHullA: { value: Array.from({ length: HULLS }, () => new THREE.Vector4(3, 1, 2.5, 0.72)) }, uHullB: { value: Array.from({ length: HULLS }, () => new THREE.Vector4(0.5, 0.5, 0.34, -0.4)) } };
    this.outer = ed[n - 1]; this.uniforms.uOuter = { value: this.outer };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT.replaceAll('uEdge.w*', 'uOuter*').replace('uniform float uBase;', 'uniform float uBase,uOuter;'), fragmentShader: FRAG, defines: ctx.quality === 'niedrig' ? { LOW: 1, HULLS } : { HULLS }, transparent: true, fog: true, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = -5; this.mesh.matrixAutoUpdate = false; ctx.scene.add(this.mesh); this.update(0);
  }
  update(dt) {
    const { ctx, uniforms: u } = this, w = ctx.world, wind = ctx.wind, cam = ctx.camera?.position;
    if (!this.bound && ctx.sky) { for (const k in ctx.sky.uniforms) u[k] = ctx.sky.uniforms[k]; this.bound = true; }
    const hT = ctx.terrain?.heightTexture; if (hT && u.uHeight.value !== hT) { u.uHeight.value = hT; const N = hT.image.width; u.uGrid.value.set(N, w?.cell ?? 3, w?.half ?? 768); }
    fillWaveUniforms(ctx.time ?? 0, u.uWave.value, u.uWaveP.value); fillPacketUniforms(ctx.ocean, u.uPacket.value); u.uTime.value = (ctx.time ?? 0) % 6283.1853; u.uHs.value = ctx.ocean?.height ?? 0.5;
    if (cam) { u.uCam.value.set(cam.x, cam.z); u.uOrigin.value.set(Math.round(cam.x / SNAP) * SNAP, Math.round(cam.z / SNAP) * SNAP); }
    if (wind) { u.uGust.value.set(wind.gx || 0, wind.gz || 0); u.uGustAmp.value = wind.gustAmp; if (wind.sq) u.uSquall.value.set(wind.sq[0], wind.sq[1], wind.squall); u.uRain.value = wind.rain || 0; u.uWind.value = wind.speed;
      const s = u.uScroll.value, c = Math.cos(wind.dir) * dt, d = Math.sin(wind.dir) * dt, a = 0.35 + wind.speed * 0.05, b = 0.7 + wind.speed * 0.11; s.x -= c * a; s.y -= d * a; s.z -= c * b; s.w -= d * b; }
    const bv = ctx.boatView; if (bv) { u.uWake.value = bv.wakeTexture; u.uWakeBox.value.copy(bv.wakeBox); }
    const hulls = [bv, ...(ctx.otherBoats || [])]; for (let i = 0; i < HULLS; i++) { const h = hulls[i]; u.uHullOn.value[i] = !h ? -1 : h.hullDry ? 1 : 0; if (h) { u.uHullInv.value[i].copy(h.group.matrixWorld).invert(); const q = h.ship.hull; u.uHullA.value[i].set(q.hl, q.hb, ...q.full); u.uHullB.value[i].set(q.sheer, ...q.rise, q.keel); } }
  }
}
