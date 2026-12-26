// Wandelsturm im Spiel: Wolkenwand, Schaden, Warnungen, Klang, Karte. Lage und neues Land rechnet core/wandelsturm.js aus Seed und Zeit.
import * as THREE from 'three';
import { Wandelsturm as Core } from '../core/wandelsturm.js';
import data from '../data/storm.json';
import { clamp, hash2, lerp, smooth } from '../core/noise.js';
import { berth } from './shipyard.js'; import { RIDGE, Sturmblick } from './sturmblick.js';
const TAU = Math.PI * 2, $ = id => document.getElementById(id);

// Umriss um die Mittellinie: s läuft 0..1 einmal herum, R ist der Abstand. Lokal: x quer über den Ring (nach außen), z in Zugrichtung
const CAP = `uniform float uL; vec4 cap(float s,float R){ float P=4.*uL+6.28318*R, d=fract(s)*P, q=3.14159*R;
  if(d<2.*uL) return vec4(-uL+d,R,0.,1.); d-=2.*uL; if(d<q){ float a=d/R; return vec4(uL+sin(a)*R,cos(a)*R,sin(a),cos(a)); } d-=q;
  if(d<2.*uL) return vec4(uL-d,-R,0.,-1.); d-=2.*uL; float a=d/R; return vec4(-uL-sin(a)*R,-cos(a)*R,-sin(a),-cos(a)); }`;
const WALL_V = `${CAP} uniform float uT,uH; attribute float aShell; varying vec3 vW; varying vec2 vS; varying float vD,vK,vF; varying vec3 vN;
void main(){ float h=position.y, a=position.x*6.28318, R=${data.killAt.toFixed(1)}-aShell*15.; R+=(6.5*sin(a*3.+h*5.-uT*.17+aShell*2.)+4.5*sin(a*7.-h*9.-uT*.29+aShell)+2.5*sin(a*13.+h*15.-uT*.4))*(.35+h); R*=.97-.16*sin(min(h*1.35,1.)*3.14159)+.62*h*h*h; // unten Säule, Taille, oben Amboss
  vec4 c=cap(position.x,R); vec3 p=vec3(c.x,-9.+h*uH*(1.-.07*aShell),c.y); vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vS=vec2(position.x,h); vK=aShell; vD=distance(w.xz,cameraPosition.xz); vN=mat3(modelMatrix)*vec3(c.z,0.,c.w);
  vF=abs(dot(normalize(vN.xz),(cameraPosition.xz-w.xz)/(vD+.01))); gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z=min(gl_Position.z,gl_Position.w*.99995); }`; // auch hinter der Sichtweite noch zeichnen
const WALL_F = `${RIDGE} uniform sampler2D uNoise; uniform vec3 uFog,uSunDir; uniform float uT,uFlash,uFlashS; varying vec2 vS; varying float vD,vK,vF; varying vec3 vN;
void main(){ float open=ridge(); if(open<=0.) discard; float k=vK, h=vS.y, sp=uT*(.0052+.0016*k); float u=vS.x+h*.33-sp; vec2 q=vec2(u*2.,h*.62+k*.37); // Schlieren steigen schräg auf und drehen sich
  float a=texture2D(uNoise,q).r, b=texture2D(uNoise,vec2((u-sp*.7)*5.+a*.35,h*1.7+k*.21-uT*.004)).g, c=texture2D(uNoise,vec2((u-sp*1.6)*14.+b*.4,h*4.6-uT*.009)).b;
  float n=smoothstep(.27,.73,a*.46+b*.36+c*.18), roll=smoothstep(.2,.8,fract(h*5.5+vS.x*3.+a*1.4-uT*.012))*smoothstep(1.,.86,fract(h*5.5+vS.x*3.+a*1.4-uT*.012));
  float body=n*.75+roll*.35, edge=smoothstep(.02,.55,vF+(n-.5)*.55), top=smoothstep(1.,.55,h+(.5-n)*.5);
  float al=smoothstep(.02+.42*h-.12*k,.34+.42*h-.12*k,body+.20*(1.-h))*edge*top;
  float lum=dot(uFog,vec3(.3,.55,.15)), lit=.5+.5*dot(normalize(vN),normalize(uSunDir+1e-4)), crest=smoothstep(.45,1.05,body);
  vec3 col=mix(vec3(.050,.060,.085),vec3(.50,.54,.60),crest*(.40+.60*h))*(lum*1.15+.02)*(.62+.62*lit); col+=vec3(.06,.13,.11)*lum*pow(1.-h,3.)*(.4+n); // grünlicher Schein über dem Boden
  float ds=abs(fract(vS.x-uFlashS+.5)-.5), fl=uFlash*exp(-ds*ds*170.)*(1.-h*.6); col+=vec3(.55,.60,1.)*fl*(.12+1.1*crest);
  float bolt=abs(fract(vS.x-uFlashS+.5)-.5+(a-.5)*.09+(c-.5)*.022); col+=vec3(.95,.95,1.)*uFlash*smoothstep(.0028,.0004,bolt)*step(h,.62)*step(k,.5);
  al*=open*(1.-.5*smoothstep(300.,1900.,vD)); col=mix(col,uFog,.60*smoothstep(170.,1700.,vD)); if(al<.004) discard; col=clamp(col,0.,1.);
  gl_FragColor=vec4(mix(col*12.92,1.055*pow(col,vec3(.41666))-.055,step(.0031308,col)),al); }`;
const BITS_V = `${CAP} uniform float uT,uPx; attribute vec4 aB; varying float vA,vK; // aB: Platz, Abstand, Höhe, Zufall
void main(){ float R=${(data.killAt + 3).toFixed(1)}+aB.y*aB.y*85., sp=uT*(.022+.016*aB.w)*(1.-.5*aB.y); vec4 c=cap(aB.x-sp,R); float up=fract(aB.z+uT*(.03+.05*aB.w)); vec3 p=vec3(c.x,.4+up*(9.+46.*(1.-aB.y))+2.*sin(uT*1.7+aB.w*40.),c.y);
  vec4 v=modelViewMatrix*vec4(p,1.); float d=length(v.xyz); vK=step(.55,aB.w); vA=sin(up*3.14159)*(1.-aB.y*.6)*(1.-smoothstep(170.,340.,d))*smoothstep(1.5,6.,d); gl_Position=projectionMatrix*v; gl_PointSize=clamp(uPx*(.10+.26*aB.w*aB.w)/d,1.,14.); if(vA<=.01) gl_Position=vec4(2.,2.,2.,1.); }`;
const BITS_F = `uniform vec3 uFog; varying float vA,vK; void main(){ vec2 q=gl_PointCoord-.5; if(dot(q,q)>.25) discard; vec3 c=mix(min(uFog*1.25+.05,1.),uFog*vec3(.30,.26,.18),vK); gl_FragColor=vec4(mix(c*12.92,1.055*pow(c,vec3(.41666))-.055,step(.0031308,c)),vA*.8); }`;

export class Wandel {
  constructor(ctx, saved) {
    this.ctx = ctx; this.core = new Core(ctx.world); this.data = data; this.skip = saved?.skip || 0; this.fast = 1; this.tickT = 0; this.warned = 0; this.near = 0; this.dist = 1e9; this.flash = 0; this.sweeps = [];
    this.apply(this.core.sync(this.t), true); this.build(); this.update(0);
    // Haken für core/wind.js: der Sturm saugt an und dreht in seiner Zugrichtung
    ctx.wind.local = (x, z, o) => { const p = this.pos, d = this.core.distance(x, z, this.t), k = data.wind * smooth(data.windReach, data.killAt, d); if (k <= 0) return; const l = clamp(x * p.c + z * p.s, this.core.r0, this.core.r1), dx = (p.c * l - x) / (d || 1), dz = (p.s * l - z) / (d || 1); o.x += (dx * 0.35 + dz * 0.94) * k; o.z += (dz * 0.35 - dx * 0.94) * k; };
  }
  get t() { return (this.ctx.time || 0) + this.skip; }
  save() { return { skip: Math.round(this.skip * 100) / 100 }; }
  catchUp() { this.apply(this.core.sync(this.t)); } // sofort auf die aktuelle Zeit bringen, ohne die Arbeit auf Bilder zu verteilen (Beitritt im Koop)
  load(o) { if (!o || !Number.isFinite(o.skip) || Math.abs(o.skip - this.skip) < 1) return; this.skip = o.skip; }

  build() {
    const low = this.ctx.quality === 'niedrig', shells = low ? 2 : 3, n = 96, m = 18, P = [], K = [], I = [], U = this.ctx.sky.uniforms, L = (this.core.r1 - this.core.r0) / 2;
    for (let s = shells - 1; s >= 0; s--) { const o = P.length / 3; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { P.push(i === n ? 0.99999 : i / n, j / m, 0); K.push(s); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = o + j * (n + 1) + i; I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aShell', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I);
    const u = this.u = { uL: { value: L }, uT: { value: 0 }, uH: { value: data.height }, uNoise: U.uNoise, uFog: U.uFog, uSunDir: U.uSunDir, uFlash: { value: 0 }, uFlashS: { value: 0 }, uPx: { value: 700 } }; this.blick = new Sturmblick(this.ctx, L, data.killAt, low); Object.assign(u, this.blick.uniforms);
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: WALL_V, fragmentShader: WALL_F, transparent: true, depthWrite: false, side: THREE.DoubleSide }); this.wall = new THREE.Mesh(g, mat); this.wall.frustumCulled = false; this.wall.renderOrder = -6; // nach dem Himmel, vor dem Wasser
    this.twin = new THREE.Mesh(g, mat); this.twin.frustumCulled = false; this.twin.onBeforeRender = (r, s, cam) => this.blick.update(cam, this.pos); const [front, back] = this.blick.ghosts(U.uFog); this.ctx.scene.add(front); this.ctx.sky.haze.scene.add(this.twin, back); // im Dunstbild: was im Dunst vor der Wand liegt, nimmt ihre Farbe an
    const c = low ? 350 : 900, B = new Float32Array(c * 4); for (let i = 0; i < B.length; i++) B[i] = Math.random(); const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(c * 3), 3)); b.setAttribute('aB', new THREE.BufferAttribute(B, 4));
    this.bits = new THREE.Points(b, new THREE.ShaderMaterial({ uniforms: u, vertexShader: BITS_V, fragmentShader: BITS_F, transparent: true, depthWrite: false })); this.bits.frustumCulled = false; this.bits.renderOrder = 4; this.ctx.scene.add(this.wall, this.bits);
  }

  // Neues Land in alle Teile der Welt tragen
  apply(d, first) {
    if (!d) return; const c = this.ctx; c.terrain.reshape(d); c.seaLife?.reshape(d); c.enemies?.reshape(d); if (first) return;
    c.explore?.forget(d.swept); for (const f of this.sweeps) f(d.swept);
    const p = c.player; if (p.mode === 'land' && d.swept(p.pos.x, p.pos.z)) p.pos.y = Math.max(p.pos.y, c.terrain.groundAt(p.pos.x, p.pos.z)); // nur bei Zeitsprung oder Unverwundbarkeit möglich
  }

  update(dt) {
    const c = this.ctx, p = c.player; this.skip += dt * (this.fast - 1); const t = this.t, a = this.core.at(t); this.pos = { ...a, c: Math.cos(a.angle), s: Math.sin(a.angle) };
    if (!this.core.prepare(t) || this.fast > 1) this.apply(this.core.sync(t));
    const d = this.dist = this.core.distance(p.pos.x, p.pos.z, t); this.near = smooth(data.windReach, data.killAt + 20, d); c.sky.stormBoost = this.near;
    this.look(dt, t); this.sound(dt); if (dt) { this.hurt(dt, d); this.rescueBoat(t); this.words(d); }
  }
  look(dt, t) {
    const c = this.ctx, a = this.pos, u = this.u; for (const m of [this.wall, this.twin, this.bits]) { m.position.set(a.x, 0, a.z); m.rotation.y = -a.angle; m.updateMatrixWorld(); } u.uT.value = t % 7200; u.uPx.value = c.renderer.domElement.height / Math.tan(c.camera.fov * Math.PI / 360) * 0.5;
    this.bits.visible = this.dist < (this.ctx.wind.clear > 0.1 ? 950 : 460); // Blitze: aus der Zeit, damit alle dasselbe sehen
    const T = t / 3.1, i = Math.floor(T), f = T - i, on = hash2(91, i, 1) < 0.55, at = hash2(91, i, 2) * 0.6, x = f - at; u.uFlashS.value = hash2(91, i, 3); u.uFlash.value = on && x > 0 && x < 0.2 ? (1 - x / 0.2) * (0.55 + 0.45 * Math.sign(Math.sin(x * 130))) : 0;
    if (on && x > 0 && this.bolt !== i) { this.bolt = i; const q = clamp(1 - this.dist / 1300, 0, 1); if (q > 0) this.thunder = { at: Math.min(3.5, this.dist / 340), v: q * q }; } if (this.thunder && (this.thunder.at -= dt) < 0) { this.clap(this.thunder.v); this.thunder = null; }
  }
  hurt(dt, d) {
    const c = this.ctx, p = c.player; if (p.mode === 'tot' || c.god) { this.tickT = 0; return; } if (d >= data.hurtAt) { this.tickT = data.tick * 0.6; return; }
    if (d <= data.killAt) return this.kill(); if ((this.tickT += dt) < data.tick) return; this.tickT = 0; const k = this.core.damageAt(d), boat = p.mode === 'boot'; p.damage(k, { silent: d > 150, storm: true }); c.fx?.shake?.(0.12 + 0.3 * this.near); if (p.mode === 'tot') this.lost(boat);
  }
  kill() { const p = this.ctx.player, boat = p.mode === 'boot'; this.ctx.fx?.shake?.(1); p.damage(1e4, { silent: true, storm: true }); if (p.mode === 'tot') this.lost(boat); }
  lost(boat) { const c = this.ctx, s = berth(c.world, c.boat.d); c.toast('Der Wandelsturm hat dich verschlungen.', 5); if (boat) { c.abandon?.(); c.boat.place(s.x, s.z, s.heading); c.boat.moored = { ...s }; } }
  rescueBoat(t) { // verlassene Boote gehen nie verloren, die Strömung trägt sie vor dem Sturm her nach innen
    const c = this.ctx, b = c.boat; if (b.crew || c.player.mode === 'boot' || this.core.distance(b.pos[0], b.pos[2], t) > data.boatRescue) return; const x0 = b.pos[0], z0 = b.pos[2], a0 = Math.atan2(z0, x0), R = c.world.core;
    for (let r = R - 60; r > 80; r -= 12) for (let i = 0; i < 40; i++) { const a = a0 + (i & 1 ? 1 : -1) * (i >> 1) * 0.05, x = Math.cos(a) * r, z = Math.sin(a) * r; let ok = true; for (let k = 0; ok && k < 8; k++) { const u = x + Math.cos(k * 0.785) * 4, v = z + Math.sin(k * 0.785) * 4; ok = c.terrain.groundAt(u, v) < -1.6 && !c.seaLife?.L.solidNear(u, v, 1); }
      if (ok) { const h = Math.atan2(x, z); b.place(x, z, h); b.moored = { x, z, heading: h }; c.toast('Die Strömung hat dein Boot vor dem Wandelsturm in Sicherheit getragen.', 5); return; } }
    const s = berth(c.world, b.d); b.place(s.x, s.z, s.heading); b.moored = { ...s };
  }
  words(d) {
    const c = this.ctx, w = c.world, p = c.player.pos, r = Math.hypot(p.x, p.z), el = $('storm'), lv = d < data.hurtAt ? 2 : d < data.warnAt ? 1 : 0;
    if (lv > this.warned) c.toast(lv === 2 ? 'Der Wandelsturm zerrt an dir! Weg von der Wolkenwand, dort drin überlebt niemand.' : 'Der Wandelsturm ist nah. Halte Abstand zur Wolkenwand.', 5); if (lv >= this.warned || d > data.warnAt + 80) this.warned = lv;
    if (r > w.core + 20 && !this.told) { this.told = true; c.toast('Hier draußen bleibt nichts, wie es ist: Einmal pro Stunde zieht der Wandelsturm vorbei und formt das Land neu.', 8); }
    if (!el) return; let txt = ''; const m = Math.max(0, Math.round((d - data.killAt) / 10) * 10); if (d < data.warnAt) txt = `Wandelsturm: noch ${m} m bis zur Wolkenwand`; else if (r > w.core) { const e = this.core.eta(p.x, p.z, this.t) / 60; txt = `Wandelring: Sturm in ${e < 1.5 ? 'einer Minute' : Math.round(e) + ' Minuten'}`; }
    if (el.textContent !== txt) el.textContent = txt; el.hidden = !txt; el.className = lv === 2 ? 'weh' : '';
  }

  // ---------- Klang ----------
  sound(dt) {
    const A = this.ctx.audio, ac = A?.ac; if (!ac || !A.master) return; if (!this.hum) { const len = ac.sampleRate * 4, buf = ac.createBuffer(1, len, ac.sampleRate), x = buf.getChannelData(0); let l = 0; for (let i = 0; i < len; i++) { l = l * 0.985 + (Math.random() * 2 - 1) * 0.12; x[i] = l; } for (let i = 0; i < 8000; i++) { const k = i / 8000; x[i] = x[i] * k + x[len - 8000 + i] * (1 - k); } // nahtlose Schleife
        const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = (len - 8000) / ac.sampleRate; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160; const g = ac.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(A.master); s.start(); this.hum = { s, f, g, ac }; }
    if ((this.humT = (this.humT || 0) - dt) > 0) return; this.humT = 0.12; const k = smooth(700, 110, this.dist), n = ac.currentTime; this.hum.g.gain.setTargetAtTime(this.ctx.paused ? 0 : k * k * 0.9, n, 0.3); this.hum.f.frequency.setTargetAtTime(110 + 520 * k * k, n, 0.3);
  }
  clap(v) { const A = this.ctx.audio; if (!A?.ac || A.ac.state !== 'running' || !A._out) return; const d = A._out({ vol: v }, 0.5); if (!d) return; const t = A.ac.currentTime + 0.01; A._n(d, t, 2.6, 'lowpass', 420, 60, 0.8, 0.9, 0.03); A._n(d, t + 0.25, 2.2, 'lowpass', 180, 45, 0.7, 0.7, 0.2); }

  // ---------- Karte und Kompass ----------
  drawMap(cv) {
    const g = cv.getContext('2d'), S = Math.min(cv.width, cv.height), w = this.ctx.world, k = S / (2 * w.half), u = S / 700, a = this.pos; g.save(); g.translate(cv.width / 2, cv.height / 2);
    g.lineCap = 'round'; g.setLineDash([7 * u, 7 * u]); g.lineWidth = 1.6 * u; g.strokeStyle = 'rgba(92,60,34,.6)'; g.beginPath(); g.arc(0, 0, w.core * k, 0, TAU); g.stroke(); g.setLineDash([]); g.lineWidth = 2 * u; g.strokeStyle = '#3a2c20'; g.beginPath(); g.arc(0, 0, w.radius * k, 0, TAU); g.stroke();
    g.rotate(a.angle); const L = (this.core.r1 - this.core.r0) / 2 * k, R = data.killAt * k, m = (this.core.r0 + this.core.r1) / 2 * k; g.translate(m, 0); g.fillStyle = 'rgba(180,50,30,.16)'; g.beginPath(); g.roundRect(-L - 2 * R, -2 * R, 2 * L + 4 * R, 4 * R, 2 * R); g.fill();
    g.fillStyle = 'rgba(44,48,62,.9)'; g.beginPath(); g.roundRect(-L - R, -R, 2 * L + 2 * R, 2 * R, R); g.fill(); g.strokeStyle = '#d9d2c0'; g.lineWidth = 2 * u; for (const x of [-L * 0.95, L * 0.95]) { g.beginPath(); for (let i = 0; i < 40; i++) { const q = i / 39, b = q * 9 + this.t * 0.8, r = q * R * 0.72; g.lineTo(x + Math.cos(b) * r, Math.sin(b) * r); } g.stroke(); }
    g.fillStyle = '#a8321f'; g.beginPath(); g.moveTo(0, R * 1.95); g.lineTo(-R * 0.5, R * 1.3); g.lineTo(R * 0.5, R * 1.3); g.fill(); g.restore(); // Pfeil in Zugrichtung
  }
  // Panel: nah an den Sturm, bevorzugt auf festen Boden vor ihm
  lookout() {
    const w = this.ctx.world, t = this.t; let best = null; for (let i = 0; i < 2600; i++) { const a = this.pos.angle + (hash2(5, i, 1) - 0.35) * 1.1, r = lerp(w.core - 150, w.edge - 60, hash2(5, i, 2)), x = Math.cos(a) * r, z = Math.sin(a) * r, d = this.core.distance(x, z, t), h = w.heightAt(x, z); if (d < 240 || d > 420 || h < 1.5) continue; const v = Math.abs(d - 260) + (w.normalAt(x, z)[1] < 0.8 ? 90 : 0) - Math.min(h, 25); if (!best || v < best.v) best = { x, z, v }; }
    const p = best || { x: this.pos.c * (w.core - 160), z: this.pos.s * (w.core - 160) }, mx = this.pos.x - p.x, mz = this.pos.z - p.z; return { x: p.x, z: p.z, heading: Math.atan2(-mx, -mz), land: !!best };
  }
  dispose() { this.hum?.s.stop(); this.hum = null; this.wall.geometry.dispose(); this.wall.material.dispose(); this.blick.dispose(); }
}
