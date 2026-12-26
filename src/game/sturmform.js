// Gestalt des Wandelsturms, nur fürs Auge. Drei Zonen: oben ein ausladender Wolkenschirm, in der Mitte die dunkle Wand (Tod bei killAt),
// unten ein Saum aus Staub und Gischt, der bei hurtAt endet, also dort, wo der Schaden beginnt.
import * as THREE from 'three';
import data from '../data/storm.json';
import { RIDGE } from './sturmblick.js';
const N = v => v.toFixed(1), KILL = N(data.killAt), HURT = N(data.hurtAt);

// Umriss um die Mittellinie: s läuft 0..1 einmal herum, R ist der Abstand. Lokal: x quer über den Ring (nach außen), z in Zugrichtung
export const CAP = `uniform float uL; vec4 cap(float s,float R){ const float K=${KILL}; float P=4.*uL+6.28318*K, d=fract(s)*P, q=3.14159*K;
  if(d<2.*uL) return vec4(-uL+d,R,0.,1.); d-=2.*uL; if(d<q){ float a=d/K; return vec4(uL+sin(a)*R,cos(a)*R,sin(a),cos(a)); } d-=q;
  if(d<2.*uL) return vec4(uL-d,-R,0.,-1.); d-=2.*uL; float a=d/K; return vec4(-uL-sin(a)*R,-cos(a)*R,-sin(a),-cos(a)); }`;
const OUT = 'gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z=min(gl_Position.z,gl_Position.w*.99995);'; // auch hinter der Sichtweite noch zeichnen
const SRGB = c => `mix(${c}*12.92,1.055*pow(${c},vec3(.41666))-.055,step(.0031308,${c}))`;

export const WALL_V = `${CAP} uniform sampler2D uNoise; uniform float uT,uH; attribute float aShell; varying vec3 vW,vN; varying vec2 vS; varying float vD,vK,vF,vC;
vec2 prof(float h,float a){ float k=aShell, c=smoothstep(.30,1.,h), t=a/6.28318+h*.33-uT*.0052; // R und Höhe: Säule, Taille, Schirm
  float R=${KILL}-k*13.+(5.*sin(a*3.+h*5.-uT*.17+k*2.)+4.*sin(a*7.-h*9.-uT*.29+k)+2.5*sin(a*13.+h*15.-uT*.4))*(.5+1.6*h);
  float puff=textureLod(uNoise,vec2(t*3.,h*.9+k*.37),0.).r*.62+textureLod(uNoise,vec2(t*9.,h*2.4+k*.21-uT*.003),0.).g*.38-.5; R+=puff*(16.+95.*smoothstep(.05,.5,h)); // Wolkenballen beulen den Umriss aus
  R*=1.-.17*sin(min(h*2.2,1.)*3.14159); float lobe=.74+.20*sin(a*2.-uT*.011+1.3)+.13*sin(a*3.+uT*.017)+.11*sin(a*5.-uT*.031+k*1.7)+.07*sin(a*11.+uT*.05+k*2.9);
  return vec2(R+${N(data.canopy)}*(1.-.16*k)*lobe*pow(c,1.7), -9.+uH*(1.-.06*k)*(h-.20*c*c+.05*c*sin(a*4.+k*2.+uT*.02))); }
void main(){ float h=position.y, a=position.x*6.28318; vec2 p=prof(h,a), q=prof(h+.02,a)-p; vec4 c=cap(position.x,p.x), w=modelMatrix*vec4(c.x,p.y,c.y,1.); vW=w.xyz; vS=vec2(position.x,h); vK=aShell; vC=smoothstep(.45,.85,h);
  vD=distance(w.xz,cameraPosition.xz); vN=normalize(mat3(modelMatrix)*vec3(c.z*q.y,-q.x,c.w*q.y)); vF=abs(dot(vN,normalize(cameraPosition-w.xyz))); ${OUT} }`;
export const WALL_F = `${RIDGE} uniform sampler2D uNoise; uniform vec3 uFog,uSunDir; uniform float uT,uFlash,uFlashS; varying vec2 vS; varying float vD,vK,vF,vC; varying vec3 vN;
void main(){ float open=ridge(0); if(open<=0.) discard; float k=vK, h=vS.y, sp=uT*(.0052+.0016*k); float u=vS.x+h*.33-sp; vec2 q=vec2(u*2.,h*.62+k*.37); // Schlieren steigen schräg auf und drehen sich
  float a=texture2D(uNoise,q).r, b=texture2D(uNoise,vec2((u-sp*.7)*5.+a*.35,h*1.7+k*.21-uT*.004)).g, c=texture2D(uNoise,vec2((u-sp*1.6)*14.+b*.4,h*4.6-uT*.009)).b;
  float n=smoothstep(.27,.73,a*.46+b*.36+c*.18), r=fract(h*5.5+vS.x*3.+a*1.4-uT*.012), roll=smoothstep(.2,.8,r)*smoothstep(1.,.86,r)*smoothstep(.05,.25,h)*(1.-.6*vC);
  float body=n*.75+roll*.35, soft=mix(.78,.42,vC), edge=smoothstep(.0,soft,vF-.10+(n-.5)*.75), top=smoothstep(1.,.70,h+(.5-n)*.42);
  float al=smoothstep(.02+.34*h-.12*k,.38+.34*h-.12*k,body+.24*(1.-h))*edge*top;
  float lum=dot(uFog,vec3(.3,.55,.15)), lit=.5+.5*dot(normalize(vN),normalize(uSunDir+1e-4)), crest=smoothstep(.45,1.05,body);
  vec3 col=mix(vec3(.050,.060,.085),vec3(.50,.54,.60),crest*(.34+.52*h))*(lum*1.15+.02)*(.62+.62*lit)*mix(.82,1.12,vC); col+=vec3(.06,.13,.11)*lum*pow(1.-h,3.)*(.4+n); // grünlicher Schein über dem Boden
  float ds=abs(fract(vS.x-uFlashS+.5)-.5), fl=uFlash*exp(-ds*ds*170.)*(1.-h*.6); col+=vec3(.55,.60,1.)*fl*(.12+1.1*crest);
  float bolt=abs(fract(vS.x-uFlashS+.5)-.5+(a-.5)*.09+(c-.5)*.022); col+=vec3(.95,.95,1.)*uFlash*smoothstep(.0028,.0004,bolt)*step(h,.62)*step(k,.5);
  al*=open*(1.-.5*smoothstep(300.,1900.,vD)); col=mix(col,uFog,.60*smoothstep(170.,1700.,vD)); if(al<.004) discard; col=clamp(col,0.,1.); gl_FragColor=vec4(${SRGB('col')},al); }`;

// Saum: mehrere niedrige Schleier hintereinander, nach außen flacher und dünner. aG ist die Bodenhöhe darunter, aQ 0 (Wand) .. 1 (Schadensgrenze)
const SKIRT_V = `${CAP} uniform float uT; attribute float aQ,aG; varying vec3 vW; varying vec2 vS; varying float vD,vK,vF,vL;
void main(){ float a=position.x*6.28318, v=position.y, q=aQ, R=mix(${KILL}+10.,${HURT}-8.,q)+5.*sin(a*5.-uT*.21+q*9.)+3.*sin(a*12.-uT*.37+q*4.)-v*(1.-q)*16.;
  float H=mix(74.,17.,pow(q,.7))*(.74+.22*sin(a*4.-uT*.13+q*7.)+.16*sin(a*9.-uT*.24+q*3.)); vec4 c=cap(position.x,R), w=modelMatrix*vec4(c.x,max(aG,0.)-3.+v*H,c.y,1.);
  vW=w.xyz; vS=vec2(position.x,v); vK=q; vL=smoothstep(-.4,.8,aG); vD=distance(w.xyz,cameraPosition); vec2 n=(mat3(modelMatrix)*vec3(c.z,0.,c.w)).xz; vF=abs(dot(n,normalize(cameraPosition.xz-w.xz))); ${OUT} }`;
const SKIRT_F = `${RIDGE} uniform sampler2D uNoise; uniform vec3 uFog; uniform float uT,uFlash,uFlashS; varying vec2 vS; varying float vD,vK,vF,vL;
void main(){ float open=ridge(1); if(open<=0.) discard; float q=vK, v=vS.y, u=vS.x-uT*(.0075+.002*q)+v*.012;
  float a=texture2D(uNoise,vec2(u*5.+q*.31,v*.22+q*.7-uT*.006)).r, b=texture2D(uNoise,vec2(u*15.+a*.25,v*.5+q*.4-uT*.013)).g, c=texture2D(uNoise,vec2(u*41.+b*.3,v*1.1-uT*.03)).b, n=smoothstep(.28,.72,a*.45+b*.35+c*.20);
  float al=smoothstep(v*1.05-.10,v*1.05+.42,n*(1.05-.25*q))*smoothstep(1.,.6,v)*mix(.78,.50,q)*smoothstep(.0,.55,vF+(n-.5)*.4)*mix(.25,1.,smoothstep(20.,105.,vD))*smoothstep(3.,22.,vD);
  float lum=dot(uFog,vec3(.3,.55,.15)); vec3 dust=vec3(.46,.40,.32), spray=vec3(.74,.80,.84), col=mix(spray,dust,vL)*(lum*1.05+.015)*(.50+.55*n)*mix(.80,1.,q);
  float ds=abs(fract(vS.x-uFlashS+.5)-.5); col+=vec3(.55,.60,1.)*uFlash*exp(-ds*ds*170.)*.35*n;
  al*=open*(1.-.45*smoothstep(300.,1700.,vD)); col=mix(col,uFog,.65*smoothstep(170.,1500.,vD)); if(al<.004) discard; col=clamp(col,0.,1.); gl_FragColor=vec4(${SRGB('col')},al); }`;

export class Saum {
  constructor(ctx, uniforms, L, low) {
    this.ctx = ctx; this.L = L; const n = this.n = 72, m = 5, rows = this.rows = low ? 3 : 5, P = [], Q = [], I = [];
    for (let k = 0; k < rows; k++) { const o = P.length / 3; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { P.push(i === n ? 0.99999 : i / n, j / m, 0); Q.push(k / (rows - 1)); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = o + j * (n + 1) + i; I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } }
    this.m = m; const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(Q, 1)); this.ground = new THREE.BufferAttribute(new Float32Array(Q.length), 1); g.setAttribute('aG', this.ground); g.setIndex(I);
    this.mat = new THREE.ShaderMaterial({ uniforms, vertexShader: SKIRT_V, fragmentShader: SKIRT_F, transparent: true, depthWrite: false, side: THREE.BackSide });
    this.meshes = [3, 2].map(o => { const s = new THREE.Mesh(g, this.mat); s.frustumCulled = false; s.renderOrder = o; return s; }); // Szene (nach dem Wasser) und Dunstbild
  }
  // Der Saum liegt auf dem Gelände. Der Sturm wandert langsam, deshalb genügt je Bild eine Reihe; nach einem Sprung alle.
  update(pos) {
    const { n, m, rows, L, ground: G } = this, w = this.ctx.world, jump = !this.last || Math.hypot(pos.x - this.last.x, pos.z - this.last.z) > 12, K = data.killAt, P = 4 * L + 2 * Math.PI * K; this.last = { x: pos.x, z: pos.z }; this.turn = ((this.turn ?? 0) + 1) % rows;
    for (let k = jump ? 0 : this.turn; k < (jump ? rows : this.turn + 1); k++) for (let i = 0; i <= n; i++) {
      const R = K + 10 + (data.hurtAt - K - 18) * k / (rows - 1); let d = (i === n ? 0 : i / n) * P, x, z; if (d < 2 * L) { x = -L + d; z = R; } else if ((d -= 2 * L) < Math.PI * K) { x = L + Math.sin(d / K) * R; z = Math.cos(d / K) * R; } else if ((d -= Math.PI * K) < 2 * L) { x = L - d; z = -R; } else { d -= 2 * L; x = -L - Math.sin(d / K) * R; z = -Math.cos(d / K) * R; }
      let h = 0; for (let e = -2; e <= 2; e++) { const b = 1 + e * 0.05, f = e * 7, X = x * b - z / R * f, Z = z * b + x / R * f; h += Math.max(-1, w.heightAt(pos.x + X * pos.c - Z * pos.s, pos.z + X * pos.s + Z * pos.c)) / 5; } h = Math.min(h, 26); const o = (k * (m + 1)) * (n + 1) + i; for (let j = 0; j <= m; j++) { const q = o + j * (n + 1); G.array[q] = jump ? h : G.array[q] + (h - G.array[q]) * 0.3; }
    }
    G.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
