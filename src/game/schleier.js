// Der Schleier: ein Bildschirm-Quad, hinter dem die Welten getauscht werden. art 0 = Untergang (Wasser steigt über die Linse, Tiefe, Blasen), 1 = durch den Wasserfall.
// Er ist immer in Bewegung, deshalb fällt nicht auf, dass dahinter geladen wird.
import * as THREE from 'three';
export class Schleier {
  constructor(ctx) {
    this.u = { uK: { value: 0 }, uDeep: { value: 0 }, uTime: { value: 0 }, uArt: { value: 0 }, uAsp: { value: 1 }, uEyes: { value: 0 }, uNoise: ctx.sky.uniforms.uNoise };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vU; void main(){ vU=position.xy; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `
uniform float uK,uDeep,uTime,uArt,uAsp,uEyes; uniform sampler2D uNoise; varying vec2 vU;
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float bubbles(vec2 p, float s, float v){ p*=s; float c=floor(p.x), h=h1(vec2(c,s)); p.y-=uTime*v*(.6+h*.9); vec2 i=vec2(c,floor(p.y)), f=fract(p)-.5; float k=h1(i+s); if(k<.62) return 0.; f+=vec2(sin(uTime*3.+k*30.)*.14+(k-.8)*.5,(h1(i+3.)-.5)*.5); float r=.05+.16*fract(k*7.); float d=length(f); return smoothstep(r,r*.82,d)*(.18+.82*smoothstep(r*.55,r*.95,d))+smoothstep(r*.3,.0,length(f-vec2(-r*.35,r*.4)))*.8; }
void main(){
  vec2 p=vec2(vU.x*uAsp,vU.y); float n=texture2D(uNoise,p*.21+vec2(uTime*.02,-uTime*.05)).r, m=texture2D(uNoise,p*.6+vec2(-uTime*.03,uTime*.07)).g; vec3 c; float a;
  if(uArt<.5){ // Wasserlinie steigt von unten über das Bild
    float line=mix(-1.5,1.6,uK)+.10*sin(p.x*3.1+uTime*2.3)+.05*sin(p.x*7.3-uTime*3.1)+.12*(n-.5), d=line-vU.y; a=smoothstep(0.,.03,d)*mix(.55,1.,smoothstep(.0,.9,d+uK*uK*1.4)); if(uK>=1.) a=1.;
    float up=vU.y*.5+.5; vec3 top=mix(vec3(.10,.30,.33),vec3(.010,.032,.045),uDeep), low=mix(vec3(.012,.060,.075),vec3(.001,.004,.008),uDeep); c=mix(low,top,up*up); float ray=texture2D(uNoise,vec2(p.x*.33/(1.6-vU.y*.5)+.2,uTime*.013)).b; c+=vec3(.12,.30,.30)*pow(ray,3.)*up*up*(1.-uDeep)*1.3; c+=vec3(.02,.05,.055)*(n*m)*(1.-uDeep*.7);
    float foam=smoothstep(.10,.0,abs(d-.02))*smoothstep(.25,.7,m+.2)*(1.-smoothstep(.92,1.,uK)); c+=vec3(.5,.62,.62)*foam;
    float b=bubbles(p,3.,2.6)*.55+bubbles(p+3.7,6.5,3.4)*.45+bubbles(p+9.1,13.,4.6)*.35; c+=vec3(.20,.38,.40)*b*(1.-uDeep*.72);
    for(int i=0;i<4;i++){ float f=float(i), s=i<2?-1.:1., q=vU.y*1.3+f*1.7; float x=s*uAsp*(1.02-.30*uDeep*(1.-.4*mod(f,2.)))+.16*sin(q*2.1+uTime*(.8+f*.13)+f*2.)*uAsp, w=.13+.07*sin(q+f); float t=smoothstep(w,w*.72,abs(p.x-x)); c=mix(c,vec3(.0015,.004,.006)+vec3(.018,.012,.014)*smoothstep(w*.2,w,abs(p.x-x)),t*.92*smoothstep(.15,.7,uDeep)); }
    for(int i=0;i<2;i++){ vec2 e=p-vec2(i==0?-.26:.26,-.42+.03*sin(uTime*.9)); float r=length(e*vec2(1.,1.5)); c+=vec3(1.,.42,.08)*uEyes*(exp(-r*9.)*.30+smoothstep(.085,.05,r)*.9*(1.-smoothstep(.03,.0,abs(e.y)-.004)*smoothstep(.07,.04,abs(e.x)))); }
  } else { // Vorhang aus fallendem Wasser
    float s=texture2D(uNoise,vec2(p.x*.55,vU.y*.10+uTime*.55)).r*.6+texture2D(uNoise,vec2(p.x*1.9,vU.y*.22+uTime*.9)).g*.4; a=smoothstep(1.-uK*1.25,1.35-uK*1.25,s*.6+.4*(1.-abs(vU.x)*.6)); if(uK>=1.) a=1.; c=mix(vec3(.13,.21,.25),vec3(.60,.76,.82),smoothstep(.3,.8,s)); c=mix(c,vec3(.75,.88,.92),uDeep); }
  gl_FragColor=vec4(c,a); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2000; this.mesh.visible = false; this.mesh.name = 'schleier'; ctx.scene.add(this.mesh); this.ctx = ctx;
  }
  set(k, deep, art = 0, eyes = 0) { const u = this.u; this.mesh.visible = k > 0.002; u.uK.value = k; u.uDeep.value = deep; u.uArt.value = art; u.uEyes.value = eyes; u.uAsp.value = this.ctx.camera.aspect; }
  update(dt) { this.u.uTime.value = (this.u.uTime.value + dt) % 600; }
}
