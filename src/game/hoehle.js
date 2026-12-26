// Das Gewölbe unter dem Meer: Fels, Wasserfälle, Dunst, Licht aus dem Schacht. Form und Höhen kommen aus core/hohlraum.js.
// Größe entsteht hier durch Staffelung, nicht durch Masse: dunkler Rahmen vorn, heller Dunst hinten, winzige Vögel, langsam fallendes Wasser.
// Alles Licht der Felsen steckt im Shader oder ist je Punkt vorgerechnet, es kostet also keine zusätzlichen Lampen oder Schatten.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HALL, SHAFT, SIDES } from '../core/hohlraum.js';
import { clamp, hashString, lerp, rng, smooth } from '../core/noise.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, f1 = v => v.toFixed(1);

// Farbe der Luft in Blickrichtung d, schon in Bildschirmfarbe. Zwei Lichter (Himmelsloch, Ferne) mit Stärke; im Kanal blenden die Werte der beiden Räume ineinander
export const AIR_GLSL = `
uniform float uDim; uniform vec3 uAirSky,uAirFar,uAirAmp;
vec3 air(vec3 ro, vec3 d){ vec3 h=normalize(uAirSky-ro), f=normalize(uAirFar-ro); float g=max(dot(d,h),0.), w=max(dot(d,f),0.);
  return (vec3(.024,.040,.050)*uAirAmp.x*(.55+.9*clamp(d.y*.5+.5,0.,1.))+vec3(.27,.36,.41)*uAirAmp.y*pow(g,7.)+vec3(.19,.265,.30)*uAirAmp.z*(pow(w,5.)*.75+pow(w,28.)*.55))*uDim; }`;
const AIRS = { schacht: { sky: V(...SHAFT.sky), far: V(SHAFT.fall[0], 90, SHAFT.fall[1]), amp: V(1, 1, 0.32) }, kaverne: { sky: V(HALL.light[0], 240, HALL.light[1]), far: V(10, 230, -2600), amp: V(1, 0.45, 1.35) } };
const FOG = { schacht: [0.0040, 1.1], kaverne: [0.0019, 1.0] }; // Dichte und Form: in der Kaverne steigt der Dunst langsam, damit auch in 2 km noch Ebenen zu trennen sind
const TONE = 'gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

const ROCK_V = `
attribute vec2 aLit; varying vec3 vW,vN; varying vec2 vL;
void main(){ vec4 p=vec4(position,1.); vec3 n=normal;
#ifdef USE_INSTANCING
  p=instanceMatrix*p; n=mat3(instanceMatrix)*(n/vec3(dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)));
#endif
  vW=p.xyz; vN=n; vL=aLit; gl_Position=projectionMatrix*viewMatrix*p; }`;
const ROCK_F = `
${AIR_GLSL}
uniform sampler2D uNoise; uniform float uTime,uLampOn,uGuide; uniform vec3 uLamp,uSky,uFall; uniform vec2 uFog; uniform vec4 uGate,uHut,uFire[3]; uniform vec3 uMark[6]; varying vec3 vW,vN; varying vec2 vL;
vec4 tri(vec3 p, vec3 w){ return texture2D(uNoise,p.zy)*w.x+texture2D(uNoise,p.xz)*w.y+texture2D(uNoise,p.xy)*w.z; }
void main(){
  vec3 V=cameraPosition-vW; float dist=length(V); V/=dist; vec3 n=normalize(vN), fl=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(fl,n)<0.) fl=-fl;
  vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; vec4 a=tri(vW*.0123,w), b=tri(vW*.047+.3,w), d=tri(vW*.19+.7,w);
  float near=smoothstep(70.,12.,dist), mid=smoothstep(260.,60.,dist); float lay=vW.y*.42+a.g*3.+b.r*.9, st=fract(lay), lip=smoothstep(.0,.16,st)*smoothstep(1.,.72,st); // Bänke: jede Schicht hat eine helle Oberkante und eine dunkle Fuge
  float ck=abs(b.r-.5)*2., cd=abs(d.g-.5)*2., crack=min(smoothstep(.0,.13,ck),mix(1.,smoothstep(.0,.16,cd),near)); vec3 N=normalize(mix(n,fl,.55)+(b.xyz-.5)*1.1*mid+(d.xyz-.5)*.95*near+vec3(0.,(st-.5)*.55*mid*(1.-abs(n.y)),0.));
  float band=texture2D(uNoise,vec2(vW.y*.021+a.r*.16,a.g*.3)).r, drip=texture2D(uNoise,vec2((vW.x+vW.z)*.036,vW.y*.0035)).g; // Schichten und nasse Bahnen
  vec3 c=mix(vec3(.050,.056,.058),vec3(.105,.088,.070),smoothstep(.3,.75,a.r*.6+band*.4)); c*=.55+.9*band*(.6+.8*b.g); c*=.55+.9*d.r; c*=mix(1.,.70+.30*crack,.35+.65*mid)*mix(1.,.58+.52*lip,mid*(1.-smoothstep(.6,.9,abs(n.y))));
  float wet=clamp(smoothstep(.45,.72,drip)+smoothstep(3.,.2,vW.y),0.,1.); c*=1.-.45*wet;
  float moss=smoothstep(.42,.85,N.y+(b.b-.5)*1.1)*smoothstep(.2,.6,a.b); c=mix(c,vec3(.030,.058,.040)*(.6+d.g),moss*.8);
  float sand=smoothstep(.75,.95,n.y)*smoothstep(4.5,2.,vW.y); c=mix(c,vec3(.085,.082,.075)*(.55+.9*d.g),sand);
  vec3 S=uSky-vW; float sl=length(S); S/=sl; vec3 F=uFall-vW; float fd=length(F); F/=fd;
  float sun=vL.y*max(dot(N,S),0.); vec3 L=vec3(.62,.86,1.05)*sun*4.6/(1.+sl*sl*.00003)+vec3(.11,.175,.21)*vL.x*(.55+.45*N.y)*1.35+vec3(.30,.44,.50)*max(dot(N,F)*.7+.3,0.)*vL.x*1.9/(1.+fd*fd*.0006);
  vec3 K=uLamp-vW; float kd=length(K); K/=kd; L+=mix(vec3(.25,.42,.46)*.9,vec3(1.,.55,.23)*5.5,uLampOn)*(max(dot(N,K),0.)*.85+.15)/(1.+kd*kd*.028);
  if(uHut.w>0.){ vec3 T=uHut.xyz-vW; float td=length(T); T/=td; L+=vec3(1.,.52,.20)*uHut.w*(max(dot(N,T),0.)*.85+.15)/(1.+td*td*.05); } // Feuerschein der Hütte
  for(int i=0;i<3;i++) if(uFire[i].w>0.){ vec3 T=uFire[i].xyz-vW; float td=length(T); T/=td; L+=vec3(1.,.50,.19)*uFire[i].w*(max(dot(N,T),0.)*.8+.2)/(1.+td*td*.012); } // die alten Feuer leuchten weit
  if(uGate.w>0.){ vec3 T=uGate.xyz-vW; float td=length(T); T/=td; L+=vec3(.42,.80,.95)*uGate.w*(max(dot(N,T),0.)*.8+.2)/(1.+td*td*.012); } // Schein aus dem Bogentor
  vec3 o=c*L; o+=wet*vec3(.45,.6,.7)*(pow(max(dot(reflect(-V,N),S),0.),18.)*vL.y*.35+pow(max(dot(reflect(-V,N),F),0.),10.)*vL.x*.10/(1.+fd*fd*.0002));
  // Leuchtende Adern: Grat eines verzerrten Rauschens, nur in einzelnen Gegenden, atmet langsam
  vec4 q=tri(vW*.0105+a.xyz*.10,w); float r=1.-abs(q.g*2.-1.), gate=smoothstep(.56,.72,texture2D(uNoise,vW.xz*.0047+.13).b+smoothstep(30.,0.,vW.y)*.10), g=0.;
  for(int i=0;i<6;i++) g=max(g,smoothstep(26.,3.,distance(vW,uMark[i]))); gate=max(gate,g*uGuide);
  float pulse=.65+.35*sin(uTime*.7+q.r*22.), vein=smoothstep(.955,.996,r)*smoothstep(.42,.75,d.b*.7+b.r*.5), halo=smoothstep(.80,1.,r); vec3 cy=vec3(.03,.50,.58)*gate*pulse;
  o+=cy*(1.-sand*.8)*(vein*1.9+halo*halo*.05);
  c=o; ${TONE}
  float fog=1.-exp(-pow(dist*uFog.x,uFog.y)); fog=max(fog,smoothstep(26.,-2.,vW.y)*smoothstep(90.,520.,dist)*.85); gl_FragColor.rgb=mix(gl_FragColor.rgb,air(cameraPosition,-V),fog);
}`;
const FALL_V = `attribute vec2 aFlow; attribute float aSide; varying vec2 vF; varying float vS; varying vec3 vW; void main(){ vF=aFlow; vS=aSide; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
// aFlow = (Meter quer, Sekunden im Fall): das Muster wird nach unten von selbst länger, wie bei echtem Wasser
const FALL_F = `${AIR_GLSL}
uniform sampler2D uNoise; uniform float uTime; uniform vec2 uFog; varying vec2 vF; varying float vS; varying vec3 vW;
void main(){ float t=vF.y-uTime; vec2 p=vec2(vF.x*.045,t*.16); float a=texture2D(uNoise,p).r, b=texture2D(uNoise,p*vec2(3.1,2.3)+.4).g, e=texture2D(uNoise,p*vec2(9.,4.5)+.8).b;
  float body=a*.5+b*.33+e*.25, edge=1.-smoothstep(.45,1.,abs(vS)+(b-.5)*.55), dens=smoothstep(.34,.72,body+.12*edge)*edge;
  float dist=distance(cameraPosition,vW); vec3 c=mix(vec3(.10,.155,.185),vec3(.62,.78,.86),smoothstep(.45,.85,body))*(.55+.5*smoothstep(0.,150.,vW.y)); gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float fog=(1.-exp(-pow(dist*uFog.x,uFog.y)))*.80; gl_FragColor.rgb=mix(gl_FragColor.rgb,air(cameraPosition,normalize(vW-cameraPosition))*1.25,fog); gl_FragColor.a=dens*.9*smoothstep(.0,.12,vF.y+.02)*smoothstep(-1.,7.,vW.y); }`;
// Nebelkarten: weiche, wandernde Quads. Wenige große statt vieler kleiner, damit sie auch am Handy bezahlbar bleiben
const MIST_V = `attribute vec4 aPos; attribute vec4 aMove; uniform float uTime; varying vec2 vU; varying float vA,vR;
void main(){ float u=fract(uTime*aMove.w+aPos.w); vec3 c=aPos.xyz+aMove.xyz*u; float s=position.z*(.55+.75*u); vec4 p=viewMatrix*vec4(c,1.); vU=position.xy; vR=aPos.w*40.; vA=smoothstep(0.,.2,u)*smoothstep(1.,.45,u)*smoothstep(6.,34.,-p.z); p.xy+=position.xy*s*vec2(1.25,1.); gl_Position=projectionMatrix*p; }`;
const MIST_F = `${AIR_GLSL}
uniform sampler2D uNoise; uniform float uTime; varying vec2 vU; varying float vA,vR; void main(){ float r=length(vU); if(r>1.) discard; float n=texture2D(uNoise,vU*.22+vec2(vR,vR*.37-uTime*.006)).r*.6+texture2D(uNoise,vU*.55+vR+uTime*.008).g*.4;
  gl_FragColor=vec4(vec3(.215,.285,.325)*uDim,pow(1.-r,1.3)*smoothstep(.25,.8,n)*vA*.85); }`;
const SHAFT_V = `attribute vec2 aT; varying vec3 vW,vN; varying float vT,vK; void main(){ vW=position; vN=normal; vT=aT.x; vK=aT.y; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const SHAFT_F = `uniform sampler2D uNoise; uniform float uTime; varying vec3 vW,vN; varying float vT,vK; void main(){ vec3 V=normalize(cameraPosition-vW); float e=abs(dot(normalize(vec3(vN.x,0.,vN.z)),normalize(vec3(V.x,0.,V.z)))), a=atan(vN.z,vN.x); float s=texture2D(uNoise,vec2(a*.35+vK,uTime*.004)).r*.6+texture2D(uNoise,vec2(a*1.2,uTime*.009+.5+vK)).g*.4;
  float k=pow(e,2.2)*smoothstep(.3,.75,s)*smoothstep(0.,.3,vT)*smoothstep(1.,.75,vT); gl_FragColor=vec4(vec3(.22,.31,.36)*k*vK,1.); }`;
const AIRDOME_V = 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }';

function strip(W, path, side, rows = 34, cols = 8) { // path(t) → [x,y,z] der Strahlmitte nach t Sekunden, W(t) = halbe Breite, side = Richtung der Breite
  const p = [], fl = [], s = [], idx = [], T = path.T; for (let j = 0; j <= rows; j++) { const t = T * j / rows, [x, y, z] = path(t), w = W(t / T); for (let i = 0; i <= cols; i++) { const u = i / cols * 2 - 1, bulge = (1 - u * u) * w * 0.22; p.push(x + side[0] * u * w - side[1] * bulge, y, z + side[1] * u * w + side[0] * bulge); fl.push(u * w, t); s.push(u); if (i < cols && j < rows) { const a = j * (cols + 1) + i; idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aFlow', new THREE.Float32BufferAttribute(fl, 2)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(s, 1)); g.setIndex(idx); return g;
}
const drop = (x, y0, z, y1, vx = 0, vz = 0) => { const T = Math.sqrt(2 * (y0 - y1) / 9.81), f = t => [x + vx * t, y0 - 4.905 * t * t, z + vz * t]; f.T = T; return f; };

const beam = (x, z, r0, r1, h, k) => { const g = new THREE.CylinderGeometry(r0, r1, h, 32, 6, true).translate(x, h / 2 - 1, z), p = g.attributes.position, t = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { t[i * 2] = (p.getY(i) + 1) / h; t[i * 2 + 1] = k; } g.setAttribute('aT', new THREE.BufferAttribute(t, 2)); return g; };

export class Hoehle {
  constructor(ctx, data) {
    this.ctx = ctx; this.data = data; this.group = new THREE.Group(); this.low = ctx.quality === 'niedrig'; this.zones = {}; this.mix = 0;
    const u = this.uniforms = { uNoise: ctx.sky.uniforms.uNoise, uTime: { value: 0 }, uDim: { value: 1 }, uAirSky: { value: V() }, uAirFar: { value: V() }, uAirAmp: { value: V() }, uLamp: { value: V(0, -99, 0) }, uLampOn: { value: 0 }, uHut: { value: new THREE.Vector4() }, uFire: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uVeil: { value: 1 }, uGuide: { value: 1 }, uMark: { value: [...data.parts, data.dock].map(p => V(p.x, 1, p.z)).concat(V(46, 12, 143), V(39, 12, 153)) } }; this.px = { value: 800 };
    // Luft hinter allem, und dieselbe Luft klein vorgerendert als Nebelfarbe für Boot, Figur und Wasser (haze.js)
    const dome = o => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, vertexShader: AIRDOME_V, fragmentShader: `${AIR_GLSL} varying vec3 vD; void main(){ gl_FragColor=vec4(air(cameraPosition,normalize(vD)),1.); }`, ...o })); m.frustumCulled = false; return m; };
    const back = dome({ depthFunc: THREE.LessEqualDepth }); back.renderOrder = 900; this.group.add(back); this.air = new THREE.Scene(); this.air.add(dome({ depthTest: false })); this.tone();
  }
  // Einen Raum aufbauen, wieder in Häppchen. cav kommt aus buildCavity
  * add(name, cav) {
    const shaft = name === 'schacht', g0 = new THREE.Group(), r = this.r = rng(hashString(this.ctx.world.seed + '|' + name)), A = AIRS[name], u = { ...this.uniforms, uSky: { value: V(...cav.box.sky) }, uFall: { value: shaft ? V(SHAFT.fall[0], 30, SHAFT.fall[1]) : V(0, 80, -430) }, uFog: { value: new THREE.Vector2(...FOG[name]) }, uGate: { value: shaft ? new THREE.Vector4(27, 6, 137, 7) : new THREE.Vector4() } }; this.u = u; this.cav = cav; if (!shaft) this.far = u.uFog; this.at = g0;
    const M = this.M = (o, g, order = 0) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, ...o })); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = order; g0.add(m); return m; };
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(cav.positions, 3)); g.setAttribute('normal', new THREE.BufferAttribute(cav.normals, 3)); g.setAttribute('aLit', new THREE.BufferAttribute(cav.light, 2)); g.setIndex(new THREE.BufferAttribute(cav.index, 1)); M({ vertexShader: ROCK_V, fragmentShader: ROCK_F }, g); if (shaft) this.glimmer(cav); yield; this.cones(shaft); yield;
    const F = shaft ? [strip(t => 1.6 + 2.6 * t, drop(SHAFT.sky[0] + 1, 318, SHAFT.sky[2] + 1, -1, (SHAFT.fall[0] - SHAFT.sky[0] - 2) / 8, (SHAFT.fall[1] - SHAFT.sky[2] - 5) / 8), [1, 0.25], 60, 8), strip(t => 3 + 5 * t, drop(SHAFT.sky[0], 318, SHAFT.sky[2] + 3, -1, (SHAFT.fall[0] - SHAFT.sky[0]) / 8, (SHAFT.fall[1] - SHAFT.sky[2] - 3) / 8), [1, 0.25], 70, 12), strip(t => 0.4 + 0.7 * t, drop(92, 63, 184, 1), [1, 0]), strip(t => 0.25 + 0.5 * t, drop(56, 102, 156, -1), [0.6, 0.8]), strip(t => 0.8 + 1.2 * t, drop(56, 215, 176, -1), [0.6, 0.8]), ...SIDES.map(s => this.side(s, cav))]
      : [strip(t => 3 + 3 * t, drop(HALL.left.x - 22, 168, -72, HALL.left.top), [0, 1]), strip(t => 11 + 3 * t, drop(HALL.left.x + 3, HALL.left.top + 1, -78, -1, 3.4), [0, 1], 34, 14), strip(t => 3 + 1.5 * t, drop(HALL.left.x + 3, HALL.left.top + 1, -46, -1, 2.6), [0, 1]), strip(t => 8 + 3 * t, drop(HALL.right.x - 2, HALL.right.top + 1, -40, -1, -3.2), [0, -1], 38, 12), strip(t => 2 + 2 * t, drop(HALL.right.x + 18, 176, -40, HALL.right.top), [0, -1]), strip(t => 0.7 + 1.3 * t, drop(-30, 172, -66, -1), [1, 0]), strip(t => 0.8 + 1.6 * t, drop(60, 168, -150, -1), [1, 0]), strip(t => 5 + 3 * t, drop(-76, 180, -244, -1), [1, 0.1], 40, 10)];
    if (!shaft) F.push(...this.kulisse()); M({ vertexShader: FALL_V, fragmentShader: FALL_F, transparent: true, depthWrite: false, side: THREE.DoubleSide }, mergeGeometries(F), 1); yield; this.mist(M, shaft); if (!shaft) this.curtains(M); this.life(M, shaft);
    const B = shaft ? [beam(SHAFT.sky[0], SHAFT.sky[2] - 4, 8, 22, 315, 0.55)] : [beam(...HALL.light, 14, 26, 280, 0.8), beam(-60, -500, 18, 44, 300, 0.6), beam(70, -860, 24, 60, 360, 0.55), beam(-80, -1400, 34, 90, 460, 0.5)];
    M({ vertexShader: SHAFT_V, fragmentShader: SHAFT_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }, mergeGeometries(B), 3); this.group.add(g0); this.zones[name] = g0; g0.visible = false;
  }
  // Kaltes Licht aus der Tiefe der Seitenkavernen, fest in die Punkte gerechnet: so liest man die Öffnung von unten als Gang, nicht als schwarzes Loch
  glimmer(cav) {
    const p = cav.positions, l = cav.light; for (let i = 0, k = 0; i < p.length; i += 3, k += 2) for (const s of SIDES) { const up = p[i + 1] - s.y; if (up < -3 || up > s.r * 3.4) continue; const x = p[i] - SHAFT.x, z = p[i + 2] - SHAFT.z, u = x * s.dx + z * s.dz, w = Math.abs(z * s.dx - x * s.dz); if (w < s.r * 1.6) l[k] += 7.5 * smooth(SHAFT.r - 1, SHAFT.r + 17, u) * smooth(s.r * 1.6, s.r, w); }
  }
  // Wasser aus einer Seitenkaverne: fließt über ihren Boden zur Lippe und stürzt von dort frei in den Schacht
  side(s, cav) {
    const at = d => [SHAFT.x + s.dx * d, SHAFT.z + s.dz * d], solid = d => { const [x, z] = at(d); return cav.sample(x, s.y - 2.5, z) < 0; }; let lip = SHAFT.r + 6; while (lip > 8 && solid(lip - 0.5)) lip -= 0.5; const run = 9 / s.v, T = Math.sqrt(2 * (s.y + 1.6) / 9.81), f = t => { const d = lip - 0.6 + (run - t) * s.v, [x, z] = at(d), q = Math.max(0, t - run); return [x, s.y + 0.55 + Math.max(0, run - t) * 0.12 - 4.905 * q * q, z]; }; f.T = run + T;
    return strip(u => s.r * (0.20 + 0.08 * u) + (u > run / f.T ? 0.9 * (u - run / f.T) : 0), f, [s.dz, -s.dx], 56, 8);
  }
  // Die Ferne: zehn gestaffelte Felstore von 280 m bis über 3 km. Nur Umrisse mit etwas Wölbung, zusammen unter 5000 Dreiecke, aber echte Entfernungen, daher stimmt die langsame Verschiebung beim Fahren.
  kulisse() {
    const r = this.r, G = [], falls = []; let z = -334;
    for (let q = 0; q < 10; q++) {
      const far = -z - 320, W = 152 + far * 0.125 + r() * 22, T = 168 + far * 0.13 + r() * 26, cx = Math.sin(q * 1.9 + 0.6) * (10 + far * 0.035), N = 96, rows = 5, P = [], I = [], ph = r() * 99, lean = r() < 0.5 ? -1 : 1, D = 30 + far * 0.06;
      for (let i = 0; i <= N; i++) { const t = i / N, a = Math.PI * t, c = Math.cos(a), sn = Math.sin(a), e = 0.62, up = smooth(0.25, 0.6, sn); // Superellipse, von unten rechts über die Decke nach unten links
        const wob = 1 + 0.10 * Math.sin(a * 5 + ph) + 0.07 * Math.sin(a * 11 + ph * 2) + 0.035 * Math.sin(a * 29 + ph * 3) - (c * lean > 0 ? 0.16 * smooth(0.2, 0.9, c * lean) : 0), icicle = up * Math.max(0, Math.sin(a * 23 + ph) + Math.sin(a * 41 + ph * 1.7) - 0.75) * 0.2 * (r() * 0.6 + 0.5);
        const x0 = Math.sign(c) * Math.abs(c) ** e * W * wob, y0 = sn ** e * T * (wob - icicle);
        for (let j = 0; j <= rows; j++) { const v = j / rows, k = 1 + v * v * 3.2, b = Math.sin(v * 2.2) * D * (0.7 + 0.3 * Math.sin(a * 7 + ph)); P.push(cx + x0 * k + (j ? (r() - 0.5) * W * 0.05 : 0), y0 * (1 + v * v * 3) + (sn < 0.12 ? -8 : 0), z + b); if (i < N && j < rows) { const o = i * (rows + 1) + j; I.push(o, o + 1, o + rows + 1, o + 1, o + rows + 2, o + rows + 1); } } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); G.push(g);
      for (let k = 0; k < 4; k++) { const s = [-0.52, 0.55, -0.24, 0.22][k], x = cx + W * (s + 0.12 * (r() - 0.5)), w = (k > 1 ? 4 : 7) + far * 0.012 + r() * 5; if (k > 1 && (q + k) % 2) continue; const h = T * (k > 1 || k ^ q & 1 ? 1.15 : 0.25 + 0.35 * r()), c = new THREE.CylinderGeometry(h > T ? w * 1.7 : w * 0.25, w * 1.5, h, 9, 18, true), p = c.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / h + 0.5, m = 1 - 0.42 * Math.sin(Math.PI * y) + 0.10 * Math.sin(y * 11 + ph) + 0.07 * Math.sin(y * 29 + ph * 2) + 0.05 * Math.sin(p.getX(i) * 9 + y * 30); p.setXYZ(i, x + p.getX(i) * m + Math.sin(y * 4 + ph) * w * 0.3, y * h - 4, z + D * 1.4 + p.getZ(i) * m); } c.deleteAttribute('uv'); c.computeVertexNormals(); G.push(c); } // Säulen vor jedem Tor
      const n = q < 6 ? 2 : 1; for (let k = 0; k < n; k++) { const x = cx + (k ? 1 : -1) * lean * W * (0.30 + 0.42 * r()), H = T * (0.55 + 0.4 * r()), w = 3 + far * 0.011 + r() * 3; falls.push(strip(t => w * (0.6 + 0.6 * t), drop(x, H, z + D * 1.5 + 3, -1), [1, 0], 18, 6)); }
      z *= 1.31;
    }
    const m = mergeGeometries(G.map(g => { g.deleteAttribute('uv'); return g; })), lit = new Float32Array(m.attributes.position.count * 2); for (let i = 0; i < lit.length; i += 2) { lit[i] = 0.4; lit[i + 1] = 0.06; } m.setAttribute('aLit', new THREE.BufferAttribute(lit, 2)); this.M({ vertexShader: ROCK_V, fragmentShader: ROCK_F, side: THREE.DoubleSide }, m);
    // Der See dahinter: eine glatte Fläche, die nur noch die Luft spiegelt
    const s = new THREE.PlaneGeometry(9000, 5200).rotateX(-Math.PI / 2).translate(0, 0.25, -2600 - 325); this.M({ transparent: true, vertexShader: 'varying vec3 vW; void main(){ vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: `${AIR_GLSL} uniform vec2 uFog; uniform sampler2D uNoise; uniform float uTime; varying vec3 vW; void main(){ vec3 d=vW-cameraPosition; float l=length(d); d/=l; float n=texture2D(uNoise,vec2(vW.x*.004,vW.z*.0011+uTime*.004)).r; vec3 c=air(cameraPosition,normalize(vec3(d.x,-d.y+.05+.10*n,d.z)))*(.45+.5*n); gl_FragColor=vec4(mix(c,air(cameraPosition,d),1.-exp(-pow(l*uFog.x,uFog.y))),smoothstep(-326.,-440.,vW.z)); }` }, s, -1);
    return falls;
  }
  // Zapfen an der Decke und Säulen im Wasser, zwei Formen, je ein Zeichenaufruf
  cones(shaft) {
    const { cav, r } = this, S = cav.sample, D = this.data, down = [], up = [], free = (x, z, d) => Math.hypot(x - D.dock.x, z - D.dock.z) > d && D.parts.every(p => Math.hypot(x - p.x, z - p.z) > d);
    const hang = (x, z, y0, len, rad) => { if (S(x, y0, z) < 0) return; let y = y0; const top = y0 + 170; while (y < top && S(x, y, z) > 0) y += 1.5; if (y >= top || y < y0 + 4) return; down.push([x, y + rad * 0.9 + 1.5, z, Math.min(len, (y - y0) * 0.7), rad]); };
    const stand = (x, z, h, rad) => { if (!free(x, z, 9 + rad)) return; const g = cav.heightAt(x, z); if (g > 1.5 || S(x, h + 6, z) < 0) return; up.push([x, -4.5, z, h + 4.5, rad]); cav.cone(x, z, rad * 1.7 + 1.5, h); };
    if (shaft) { for (let i = 0; i < 70; i++) { const a = r() * TAU; hang(SHAFT.x + Math.cos(a) * 22, SHAFT.z + Math.sin(a) * 22, 20 + r() * 200, 4 + 10 * r(), 0.7 + 1.4 * r()); } }
    else { // Rahmen: große Zapfen dicht über der Einfahrt, dahinter erst öffnet sich die Halle
      for (let i = 0; i < 46; i++) hang(-38 + r() * 80, 26 + r() * 30, 9, 5 + 20 * r() ** 1.6, 0.9 + 2.2 * r()); hang(-10, 44, 9, 18, 3.4); hang(17, 46, 9, 15, 2.8); hang(-19, 38, 10, 24, 4);
      for (let i = 0; i < 90; i++) hang((r() * 2 - 1) * 150, 24 - r() * 300, 44, 12 + 48 * r() ** 2, 2 + 5 * r());
      for (const [x, z, h, q] of [[-27, 36, 13, 3.4], [-34, 27, 6, 2.4], [33, 32, 9, 3], [40, 22, 4, 2.2], [-24, -28, 3, 2], [30, -44, 5, 2.4], [36, -50, 2.5, 1.8], [-44, -62, 19, 4.5], [40, -112, 12, 4], [-26, -150, 8, 3]]) stand(x, z, h, q);
      for (let i = 0; i < 90; i++) { const x = (r() * 2 - 1) * 150, z = 30 - r() * 305, e = S(x, 2, z); if (e > 1 && e < 12 && Math.hypot(x - HALL.light[0], z - HALL.light[1]) > 26) stand(x, z, 1.5 + 15 * r() ** 2, 1.4 + 2.8 * r()); } }
    const make = (list, dir) => { if (!list.length) return; const g = new THREE.CylinderGeometry(dir > 0 ? 0.07 : 1, dir > 0 ? 1 : 0.05, 1, 9, 9, true), p = g.attributes.position, q = rng(5); g.translate(0, dir > 0 ? 0.5 : -0.5, 0); const rf = [...Array(10)].map(() => 0.82 + q() * 0.42), rot = [...Array(10)].map(() => (q() - 0.5) * 0.35); for (let i = 0; i < p.count; i++) { const j = Math.round(Math.abs(p.getY(i)) * 9), a = Math.atan2(p.getZ(i), p.getX(i)), t = Math.abs(p.getY(i)), k = rf[j] * (1 + 0.16 * Math.sin(a * 3 + j) + 0.1 * Math.sin(a * 5)) * (0.42 + 0.58 * (1 - t) ** 0.7), l = Math.hypot(p.getX(i), p.getZ(i)); const R = lerp(1, 0.06, t ** 0.75) * k; p.setX(i, Math.cos(a) * R + rot[j] * 0.3 * t); p.setZ(i, Math.sin(a) * R); }
      g.computeVertexNormals(); const lit = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { lit[i * 2] = 0.62; lit[i * 2 + 1] = 0.35; } g.setAttribute('aLit', new THREE.BufferAttribute(lit, 2)); const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: ROCK_V, fragmentShader: ROCK_F, side: THREE.DoubleSide }), list.length), o = new THREE.Object3D(); list.forEach(([x, y, z, h, w], i) => { o.position.set(x, y, z); o.rotation.set((r() - 0.5) * 0.1, r() * TAU, (r() - 0.5) * 0.1); o.scale.set(w, h, w * (0.8 + r() * 0.4)); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; this.at.add(m); };
    make(down, -1); make(up, 1); this.tips = down.filter(d => shaft || d[2] > -30).map(d => [d[0], d[1] - d[3], d[2]]);
  }
  mist(M, shaft) {
    const r = this.r, P = [], A = [], B = [], k = this.low ? 0.5 : 1, idx = [], add = (n, x, y, z, w, h, d, s, up, sp) => { for (let i = 0; i < n * k; i++) { const q = P.length / 3, S = s * (0.7 + 0.6 * r()), a = [x + (r() * 2 - 1) * w, y + r() * h, z + (r() * 2 - 1) * d, r()], b = [(r() * 2 - 1) * s * 0.6, up * (0.6 + 0.8 * r()), s * (0.2 + 0.7 * r()), sp * (0.7 + 0.6 * r())]; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(u, v, S); A.push(...a); B.push(...b); } idx.push(q, q + 1, q + 2, q, q + 2, q + 3); } };
    if (shaft) { add(18, SHAFT.fall[0], 1, SHAFT.fall[1] - 2, 10, 3, 5, 9, 9, 0.1); add(12, SHAFT.x - 4, 40, SHAFT.z, 14, 210, 14, 16, 4, 0.025); add(9, 38, 1, 144, 6, 5, 4, 7, 1.5, 0.05); }
    else { add(10, HALL.left.x + 14, 1, -78, 5, 5, 12, 14, 12, 0.08); add(7, HALL.right.x - 12, 1, -40, 5, 5, 9, 12, 11, 0.08); add(5, HALL.left.x - 10, HALL.left.top, -72, 6, 3, 6, 11, 7, 0.06); add(6, -76, 1, -244, 6, 4, 5, 13, 10, 0.07); add(8, ...[HALL.light[0], 0, HALL.light[1]], 9, 2, 9, 9, 16, 0.12); // Gischt
      add(9, 0, 4, -90, 100, 12, 60, 32, 4, 0.012); add(9, 0, 6, -285, 150, 40, 20, 60, 4, 0.01); add(10, 0, 20, -480, 220, 60, 90, 120, 6, 0.007); add(5, 0, 1, 20, 34, 4, 16, 14, 2, 0.02); } // Dunstbänke zwischen den Ebenen
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aPos', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aMove', new THREE.Float32BufferAttribute(B, 4)); g.setIndex(idx); M({ vertexShader: MIST_V, fragmentShader: MIST_F, transparent: true, depthWrite: false }, g, 4);
  }
  // Nebelvorhänge quer durch die Hallen. uVeil 1 = dicht, 0 = offen: dann reißen überall Fenster auf und man sieht zwischen den Säulen in die Ferne
  curtains(M) {
    const P = [], U = [], I = [], L = [[-1500, 1400, 420, 1.15], [-820, 900, 300, 1.1], [-440, 560, 210, 1.1], [-300, 340, 150, 1], [-228, 300, 96, 0.9], [-118, 270, 66, 0.75], [-30, 230, 42, 0.55]].filter((_, i) => !this.low || i % 2 === 0); for (const [z, w, h, k] of L) for (let i = 0; i <= 12; i++) { const u = i / 12 * 2 - 1; for (const v of [0, 1]) { const q = P.length / 3; P.push(u * w, v * h - 1, z + u * u * w * 0.16); U.push(u * w, v, z, k); if (i < 12 && !v) I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(U, 4)); g.setIndex(I);
    M({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute vec4 aU; varying vec4 vU; varying vec3 vW; void main(){ vU=aU; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: `${AIR_GLSL}
uniform sampler2D uNoise; uniform float uTime,uVeil; varying vec4 vU; varying vec3 vW;
void main(){ vec3 d=vW-cameraPosition; float l=length(d); d/=l; float s=.0042/(1.+abs(vU.z)*.0016), k=abs(vU.z)*.0137, t=uTime*(.0042+.002*fract(k));
  vec2 p=vec2(vU.x*s+k+t,vW.y*s*2.1-t*.35); float n=texture2D(uNoise,p).r*.55+texture2D(uNoise,p*2.7+vec2(-t*1.6,k)).g*.30+texture2D(uNoise,p*6.3+vec2(t*2.,k)).b*.15;
  float v=vU.y, th=mix(.60,.30,uVeil)+v*v*.34-(1.-v)*(1.-v)*.05, a=smoothstep(th,th+.24,n)*smoothstep(1.,.55,v)*smoothstep(16.,80.,l)*vU.w*.9;
  if(a<.004) discard; vec3 c=air(cameraPosition,d)*1.12+vec3(.022,.034,.040)*(.5+n)*uDim; gl_FragColor=vec4(c,min(a,.96)); }` }, g, 2);
  }
  life(M, shaft) { // Maßstab und Leben: Vögel im Licht des Schachts, Tropfen von den Zapfen, glimmende Schwebstoffe
    const r = this.r, p = [], b = [], n = this.low ? 14 : 26; for (let i = 0; i < n; i++) { const q = shaft ? [6 + r() * 9, 50 + r() * 150, r() * TAU, (0.3 + r() * 0.2) * (r() < 0.8 ? 1 : -1)] : [14 + r() * 60, 30 + r() * 60, r() * TAU, (0.10 + r() * 0.09) * (r() < 0.8 ? 1 : -1)]; for (const v of [[0, 0, -0.7], [-1.7, 1, 0.3], [0, 0, 0.35], [0, 0, -0.7], [0, 0, 0.35], [1.7, 1, 0.3]]) { p.push(...v); b.push(...q); } }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(b, 4));
    M({ side: THREE.DoubleSide, vertexShader: `attribute vec4 aB; uniform float uTime; varying vec3 vW; void main(){ float a=aB.z+uTime*aB.w, s=sign(aB.w), f=sin(uTime*(7.+aB.x*.05)+aB.z*9.)*smoothstep(-.3,.4,sin(uTime*.6+aB.z*5.)); vec3 q=vec3(position.x,position.y*(f*.9+.25),position.z)*.6; float h=-a+(s>0.?3.14159:0.); q.xz=mat2(cos(h),sin(h),-sin(h),cos(h))*q.xz; vW=vec3(${f1(shaft ? SHAFT.x : 4)},aB.y+sin(uTime*.23+aB.z*3.)*6.,${f1(shaft ? SHAFT.z : -150)})+vec3(cos(a)*aB.x,0.,sin(a)*aB.x)+q; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`, fragmentShader: `${AIR_GLSL} varying vec3 vW; void main(){ vec3 d=vW-cameraPosition; float l=length(d); gl_FragColor=vec4(mix(vec3(.02,.03,.035),air(cameraPosition,d/l),1.-exp(-l*.0024)),1.); }` }, g);
    const dp = [], dt = [], tips = this.tips.slice(0, this.low ? 14 : 34); for (const [x, y, z] of tips) { const q = [r() * 9, 3 + r() * 5, y]; for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { dp.push(x, y, z); dt.push(u, v, ...q); } }
    if (dp.length) { g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); const ib = new THREE.InterleavedBuffer(new Float32Array(dt), 5); g.setAttribute('aU', new THREE.InterleavedBufferAttribute(ib, 2, 0)); g.setAttribute('aT', new THREE.InterleavedBufferAttribute(ib, 3, 2)); M({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'attribute vec2 aU; attribute vec3 aT; uniform float uTime; varying float vA; void main(){ float t=mod(uTime+aT.x,aT.y), y=aT.z-4.9*t*t; vA=step(0.,y)*(1.-aU.y*.7); vec4 p=viewMatrix*vec4(position.x,y+aU.y*min(.35+t*.5,1.6),position.z,1.); p.x+=aU.x*.022; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying float vA; void main(){ if(vA<.01) discard; gl_FragColor=vec4(.42,.55,.6,vA*.55); }' }, g, 2); }
    const mp = [], mq = [], N = this.low ? 120 : 260; for (let i = 0; i < N; i++) { const near = r() < 0.4; if (shaft) mp.push(near ? 48 + r() * 50 : -8 + r() * 60, 0.4 + r() ** 2 * 14, near ? 148 + r() * 45 : 106 + r() * 44); else mp.push((r() * 2 - 1) * 60, 0.4 + r() ** 2 * 16, 70 - r() * 190); mq.push(r()); }
    g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(mq, 1)); const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uPx: this.px }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute float aQ; uniform float uTime,uPx; varying float vA; void main(){ vec3 q=position+vec3(sin(uTime*.21+aQ*40.),sin(uTime*.33+aQ*70.)*.6,cos(uTime*.17+aQ*55.))*1.6; vec4 p=viewMatrix*vec4(q,1.); vA=(.35+.65*pow(.5+.5*sin(uTime*(.5+aQ)+aQ*90.),3.))*smoothstep(90.,30.,-p.z); gl_Position=projectionMatrix*p; gl_PointSize=clamp(uPx*(.03+.05*aQ)/max(-p.z,.5),1.2,14.); }', fragmentShader: 'varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(.16,.75,.78)*pow(max(1.-r,0.),2.)*vA,1.); }' })); pts.renderOrder = 5; pts.frustumCulled = false; this.at.add(pts);
  }
  marks(list) { this.uniforms.uMark.value.slice(-2).forEach((m, i) => list[i] && m.set(list[i].x, 2, list[i].z)); } // Adern leuchten auch am Weg in der Halle
  tone() { const u = this.uniforms, a = AIRS.schacht, b = AIRS.kaverne, k = this.mix; u.uAirSky.value.lerpVectors(a.sky, b.sky, k); u.uAirFar.value.lerpVectors(a.far, b.far, k); u.uAirAmp.value.lerpVectors(a.amp, b.amp, k).multiplyScalar(1 - 0.75 * Math.sin(Math.PI * k)); } // im Kanal ist es fast schwarz, danach öffnet sich das Licht
  // Licht und Wasserfarben für Figur, Boot und See
  light() {
    const s = this.ctx.sky, u = s.uniforms, k = this.mix, dark = 1 - 0.8 * Math.sin(Math.PI * k), d = u.uSunDir.value.set(-0.12, 0.88, lerp(0.3, -0.5, k)).normalize(); s.sun.color.set('#a9cfe0'); s.sun.intensity = 1.1 * dark; s.hemi.color.set('#5c8291'); s.hemi.groundColor.set('#1c2a2e'); s.hemi.intensity = 1.5 * lerp(dark, 1, 0.3);
    u.uSunColor.value.setRGB(0.30, 0.42, 0.50).multiplyScalar(dark); u.uAmbient.value.setRGB(0.055, 0.095, 0.115).multiplyScalar(dark); u.uZenith.value.setRGB(0.006, 0.013, 0.018); u.uHorizon.value.setRGB(0.020, 0.036, 0.045).multiplyScalar(lerp(1, 2.2, k) * dark); u.uStorm.value = 0; u.uCover.value = 0; u.uCloudLit.value.setRGB(0.012, 0.02, 0.026); u.uCloudDark.value.setRGB(0.008, 0.014, 0.018); u.uFog.value.setRGB(0.06, 0.09, 0.11);
    s.aim(d); const c = this.ctx.camera.position, f = this.uniforms.uAirFar.value; u.uGlowDir.value.set(f.x - c.x, k < 0.5 ? 20 : 150, f.z - c.z).normalize(); u.uGlow.value.setRGB(0.14, 0.20, 0.235).multiplyScalar(dark * lerp(0.6, 1.2, k)); // der Fall im Schacht und das ferne Licht spiegeln sich im See
    const g = this.ctx.scene.fog; g.near = lerp(20, 30, k); g.far = lerp(190, 760, k); const cam = this.ctx.camera, far = 5600; if (cam.far !== far) { cam.far = far; cam.updateProjectionMatrix(); }
  }
  update(dt, lamp, on, guide) {
    const u = this.uniforms, z = this.ctx.camera.position.z, x = this.ctx.camera.position.x; this.mix = x > 40 && z > 125 ? 0 : 1 - smooth(74, 126, z); this.tone(); const Z = this.zones; if (Z.schacht) Z.schacht.visible = z > 84; if (Z.kaverne) Z.kaverne.visible = z < 96 || z < 138 && x < 40;
    u.uTime.value += dt; if (this.far) this.far.value.x = FOG.kaverne[0] * (0.72 + 0.55 * u.uVeil.value); u.uLamp.value.copy(lamp); u.uLampOn.value += (on - u.uLampOn.value) * Math.min(1, dt * 2.5); u.uGuide.value += (guide - u.uGuide.value) * Math.min(1, dt); this.px.value = this.ctx.renderer.domElement.height; this.light();
  }
  get ready() { return !!this.zones.schacht; }
  dispose() { const seen = new Set(); for (const root of [this.group, this.air]) root.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) if (!seen.has(m)) { seen.add(m); m.dispose(); } }); this.group.removeFromParent(); }
}
