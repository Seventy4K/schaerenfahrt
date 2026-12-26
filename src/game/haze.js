// Dunst rund um die Figur: Alles jenseits der Sichtweite löst sich im Himmel dahinter auf (statt in einer Einheitsfarbe).
// Dafür wird der Himmel klein vorgerendert und in jedem Material als Nebelfarbe benutzt.
import * as THREE from 'three';
import data from '../data/sight.json';
import { lerp } from '../core/noise.js';

const shared = { uFogSky: { value: null }, uFogPx: { value: new THREE.Vector2(1, 1) } }, C = THREE.ShaderChunk;
C.fog_vertex = '#ifdef USE_FOG\n vFogDepth = length( mvPosition.xyz );\n#endif';
C.fog_pars_fragment += '\n#ifdef USE_FOG\n uniform sampler2D uFogSky; uniform vec2 uFogPx;\n#endif';
C.fog_fragment = `#ifdef USE_FOG
 float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
 #ifdef FOG_ADD
 gl_FragColor.rgb *= 1. - fogFactor;
 #else
 if( fogFactor > 0. ) gl_FragColor.rgb = mix( gl_FragColor.rgb, texture2D( uFogSky, gl_FragCoord.xy * uFogPx ).rgb, fogFactor );
 #endif
#endif`;
// Jedes Material bekommt die gemeinsamen Uniforms, auch wenn es ein eigenes onBeforeCompile mitbringt
const inner = new WeakMap(), wrap = new WeakMap(), P = THREE.Material.prototype;
Object.defineProperty(P, 'onBeforeCompile', {
  configurable: true, set(f) { inner.set(this, f); },
  get() { let w = wrap.get(this); if (!w) wrap.set(this, w = (s, r) => { inner.get(this)?.(s, r); Object.assign(s.uniforms, shared); if (this.blending === THREE.AdditiveBlending) s.fragmentShader = '#define FOG_ADD\n' + s.fragmentShader; }); return w; },
});
P.customProgramCacheKey = function () { return (this.blending === THREE.AdditiveBlending ? '+' : '') + (inner.get(this) || ''); };

export class Haze {
  constructor(ctx) {
    this.ctx = ctx; this.spy = 0; this.sea = null; this.fov = data.spyFov; ctx.scene.fog = new THREE.Fog(0xaabbcc, data.near, data.far);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); shared.uFogSky.value = this.rt.texture; this.size = new THREE.Vector2(); this.scene = new THREE.Scene();
  }
  // spying: Fernrohr am Auge. Der Dunst weicht zügig zurück und schließt sich wieder.
  update(dt, spying, storm, low) {
    this.spy += ((spying ? 1 : 0) - this.spy) * (1 - Math.exp(-dt * 7)); if (this.spy < 0.002) this.spy = 0;
    const boat = this.ctx.player?.mode === 'boot' || this.ctx.player?.ride || this.ctx.player?.deck ? 1 : 0; this.sea = this.sea === null || !dt ? boat : this.sea + (boat - this.sea) * (1 - Math.exp(-dt * 0.9)); // auf dem Wasser reicht der Blick weiter, beim Ein- und Aussteigen gleitet er
    const f = this.ctx.scene.fog, sea = lerp(1, data.sea, this.sea) * lerp(1, data.clear, this.ctx.wind?.clear || 0), w = lerp(1, data.storm, storm) * lerp(1, data.dusk, low); f.near = lerp(data.near * sea, Math.max(data.near * sea, data.spyNear), this.spy) * w; f.far = lerp(data.far * sea, Math.max(data.far * sea, data.spyFar), this.spy) * w;
    const cam = this.ctx.camera; cam.far = Math.min(f.far * 1.6 + 30, Math.max(f.far, 640) + 414); cam.updateProjectionMatrix();
  }
  prerender() {
    const { renderer: r, camera, sky } = this.ctx; if (!this.dome) { this.dome = sky.softDome(); this.scene.add(this.dome); }
    r.getDrawingBufferSize(this.size); const w = Math.ceil(this.size.x / 5), h = Math.ceil(this.size.y / 5); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); shared.uFogPx.value.set(1 / this.size.x, 1 / this.size.y);
    r.setRenderTarget(this.rt); r.render(this.ctx.cave?.air || this.scene, camera); r.setRenderTarget(null);
  }
  dispose() { this.rt.dispose(); this.dome?.material.dispose(); }
}
export { data as sight };
