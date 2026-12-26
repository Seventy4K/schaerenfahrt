// Was hinter dem Abgrund liegt: ein vorgerechnetes Rundbild der Riesenkaverne (tools/kulisse), auf eine Kuppel im Unendlichen gelegt.
// Weil es sich beim Fahren nicht verschiebt, wirkt es endlos weit. Wasserfälle und Wolken bewegen sich darüber im Shader, die Entfernung je Bildpunkt steht im Datenbild.
import * as THREE from 'three';
import farbe from '../data/kulisse.webp'; import daten from '../data/kulisse-daten.webp';
const tex = (src, srgb) => { const t = new THREE.Texture(), i = new Image(); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.userData.p = new Promise(r => { i.onload = () => { t.image = i; t.needsUpdate = true; r(true); }; i.onerror = () => r(false); }); i.src = src; return t; };

// Lücken, die nie zuziehen, nach Blickrichtung: Fluchtpunkt der Hallen, großer Fall links, Rippen rechts. n lässt die Ränder ausfransen
export const GAP_GLSL = `float gap(vec3 d, float n){ float a=atan(d.x,-d.z)+(n-.5)*.22; return max(max(smoothstep(.34,.17,abs(a+.02)),smoothstep(.27,.12,abs(a+.78))),smoothstep(.22,.10,abs(a-.40))); }`;

// Umkehrung der Abbildung in tools/kulisse/kulisse.c, dir(): zur Mitte hin dichter, damit der Fluchtpunkt scharf bleibt
const MAP_GLSL = `
float inv(float y, float a, float b){ float r=clamp(y/(a+b*.55),-1.,1.); for(int i=0;i<4;i++) r-=(a*r+b*r*r*r-y)/(a+3.*b*r*r); return r; }
vec2 pano(vec3 d){ return vec2(inv(atan(d.x,-d.z)/1.92,.62,.38),inv(asin(clamp(d.y,-1.,1.)),.55,.47))*.5+.5; }`;

export class Kulisse {
  constructor(uniforms) {
    this.t = [tex(farbe), tex(daten)]; this.uniforms = { ...uniforms, uPano: { value: this.t[0] }, uInfo: { value: this.t[1] }, uDa: { value: 0 } }; this.ready = Promise.all(this.t.map(t => t.userData.p)).then(a => { this.uniforms.uDa.value = a[0] ? 1 : 0; });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({ uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }', fragmentShader: `
uniform sampler2D uPano,uInfo,uNoise; uniform float uTime,uDim,uVeil,uDa; varying vec3 vD; ${MAP_GLSL}${GAP_GLSL}
void main(){ vec3 d=normalize(vD); vec2 uv=pano(d); if(uDa<.5||abs(uv.x-.5)>.4995){ gl_FragColor=vec4(vec3(.05,.07,.08)*uDim,1.); return; }
  vec3 c=texture2D(uPano,uv).rgb; c*=1.-.45*smoothstep(.10,.35,min(c.g,c.b)-c.r); // Adern in der Ferne nur ahnen lassen
  vec2 q=texture2D(uInfo,uv).rg; float far=q.r; // far 0..1 = 100 m bis 17 km, logarithmisch
  float a=atan(d.x,-d.z), e=d.y; float s=mix(1.4,.45,far); // ferne Fälle strömen scheinbar langsamer
  float w=texture2D(uNoise,vec2(a*9.,e*2.6+uTime*.030*s)).r*.6+texture2D(uNoise,vec2(a*23.,e*5.5+uTime*.062*s)).g*.4; c*=1.+q.g*(w-.5)*1.5;
  // Wolkenbänke in zwei Entfernungen: sie ziehen hinter nahen Felsen durch, reißen auf und schließen sich
  float n=texture2D(uNoise,vec2(a*.42+uTime*.0011,e*1.5)).r*.6+texture2D(uNoise,vec2(a*1.25-uTime*.0016,e*3.6+.3)).g*.4, m=texture2D(uNoise,vec2(a*.85-uTime*.0007+.5,e*2.7)).b*.6+texture2D(uNoise,vec2(a*2.3+uTime*.001,e*6.+.7)).r*.4;
  float th=mix(.66,.50,uVeil), hang=smoothstep(.62,.10,abs(e-.10)), k1=smoothstep(th,th+.26,n)*smoothstep(.38,.46,far)*hang*.72, k2=smoothstep(th-.05,th+.2,m)*smoothstep(.56,.66,far)*hang*.62;
  float lit=pow(max(dot(d,normalize(vec3(.02,.02,-1.))),0.),5.); vec3 fog=mix(vec3(.20,.28,.31),vec3(.60,.70,.72),lit); float clear=1.-.85*gap(d,n); k1*=clear; k2*=clear; c=mix(c,fog*1.05,k2); c=mix(c,fog*.88,k1);
  c=mix(c,c*c*(3.-2.*c),.45); gl_FragColor=vec4(c*uDim,1.); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 901; this.mesh.matrixAutoUpdate = false;
  }
  dispose() { this.t.forEach(t => t.dispose()); }
}
