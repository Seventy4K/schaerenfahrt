// Rechnet das Rundbild einer Höhle aus ihrem Seed, auf dem Gerät und nebenher: tools/kulisse/kulisse.c als WebAssembly in Hintergrund-Fäden.
// Beginnt mit dem Schacht, erst grob, dann feiner. Das fertige Bild bleibt auf dem Gerät gespeichert, beim nächsten Besuch ist es sofort da.
import bytes from '../data/rundbild.wasm';
const BILD = 2, KEEP = 12; // Fassung der Regeln; so viele Bilder bleiben gespeichert
const DW = 1024, DH = 384;

const WORK = `let x,W,H,B,C,D,m; onmessage=async e=>{ const d=e.data; try {
  if(d.wasm){ const M=await WebAssembly.instantiate(d.wasm,{}); x=M.instance.exports; x._initialize&&x._initialize(); x.start(d.seed); C=x.color(); D=x.info(); postMessage({gaps:new Float32Array(x.memory.buffer,x.gaps(),9).slice()}); return; }
  const {W,H,y,n}=d, k=W/${DW}, c=new Uint8Array(W*n*4), s=new Float32Array(${DW}*3*n/k), i=new Uint8Array(${DW}*4*n/k).fill(255);
  for(let r=0;r<n;r++){ x.line(y+r,W,H); const m=x.memory.buffer; c.set(new Uint8Array(m,C,W*4),(n-1-r)*W*4); const q=new Uint8Array(m,D,W*3), o=(n/k-1-(r/k|0))*${DW}*3; for(let a=0;a<W;a++) for(let b=0;b<3;b++) s[o+(a/k|0)*3+b]+=q[a*3+b]; }
  for(let a=0,l=s.length/3;a<l;a++) for(let b=0;b<3;b++) i[a*4+b]=s[a*3+b]/(k*k)+.5; postMessage({y,c,i},[c.buffer,i.buffer]);
} catch(f){ postMessage({fehler:String(f)}); } };`;

// Gespeicherte Bilder. Jeder Fehler hier (privates Fenster, voller Speicher) heißt nur: neu rechnen
const db = () => new Promise((ok, no) => { const r = indexedDB.open('heimvind-rundbild', 1); r.onupgradeneeded = () => r.result.createObjectStore('b'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = no; });
const ask = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('b', mode), r = f(t.objectStore('b')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = no; }); } finally { d.close(); } };
const load = async key => { const v = await ask('readonly', s => s.get(key)); if (!v) return null; const [a, b] = await Promise.all(v.b.map(b => createImageBitmap(new Blob([b.d], { type: b.t }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' }))); return { a, b, gaps: v.gaps, W: a.width }; };
const keep = async (key, cs, gaps) => { const b = []; for (const [c, t, q] of [[cs[0], 'image/jpeg', 0.9], [cs[1], 'image/png']]) { const o = await c.convertToBlob({ type: t, quality: q }); b.push({ t, d: await o.arrayBuffer() }); } // als Rohdaten, Blobs in der Datenbank mag Safari nicht immer
  await ask('readwrite', s => { s.put({ b, gaps, at: Date.now() }, key); const all = [], r = s.openCursor(); r.onsuccess = () => { const c = r.result; if (c) { all.push([c.value.at, c.key]); c.continue(); } else all.sort((p, q) => q[0] - p[0]).slice(KEEP).forEach(k => s.delete(k[1])); }; }); };

export class Rundbild {
  // seed = Zahl ungleich 0, fine = volle Auflösung. sink: gaps(9 Zahlen), begin(W, H), part(y, n, farbe, daten) mit Zeilen von unten nach oben, done(letzte Stufe), image(a, b), fail(). Es darf später kommen, bis dahin wartet alles
  constructor(seed, fine, slow = () => false) { this.slow = slow; /* true = Bildrate niedrig, dann rechnet nur noch ein Faden */ this.key = `${BILD}/${seed}/${fine ? 4096 : 2048}`; this.seed = seed; this.steps = fine ? [1024, 2048, 4096] : [1024, 2048]; this.log = []; this.sink = null; this.w = []; this.t0 = performance.now(); this.run(); }
  attach(sink) { this.sink = sink; const l = this.log; this.log = []; for (const [f, ...a] of l) sink[f](...a); }
  tell(...m) { if (this.dead) return; if (this.sink) this.sink[m[0]](...m.slice(1)); else { this.log.push(m); if (m[0] === 'done') { const i = this.log.findLastIndex(l => l[0] === 'begin'); this.log = this.log.filter((l, j) => j >= i || l[0] === 'gaps'); } } } // gröbere Stufen vergessen, sobald eine feinere fertig ist
  async run() {
    try { const old = await load(this.key).catch(() => null); if (this.dead) return; if (old) { this.tell('gaps', old.gaps); this.tell('image', old.a, old.b, old.W); this.ready = 'gespeichert'; return; } this.start(); } catch { this.fail(); }
  }
  start() {
    const url = URL.createObjectURL(new Blob([WORK], { type: 'text/javascript' })), n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 2)); this.url = url; this.level = -1; this.next();
    for (let i = 0; i < n; i++) { const w = new Worker(url); w.onerror = () => this.fail(); w.onmessage = e => this.got(w, e.data); w.postMessage({ wasm: bytes, seed: this.seed }); this.w.push(w); }
  }
  next() { const W = this.W = this.steps[++this.level]; if (!W) return false; this.H = W * 3 / 8; this.y = 0; this.left = this.H; this.tell('begin', W, this.H); if (this.level === this.steps.length - 1) try { this.cs = [new OffscreenCanvas(W, this.H), new OffscreenCanvas(DW, DH)]; this.cx = this.cs.map(c => c.getContext('2d', { alpha: false })); } catch { this.cx = null; } return true; }
  feed(w) { if (this.dead || !this.w.includes(w)) return; if (w !== this.w[0] && this.slow()) { w.idle = false; setTimeout(() => this.feed(w), 400); return; } if (this.y >= this.H) { w.idle = true; return; } w.idle = false; const y = this.y; this.y += 8; w.postMessage({ W: this.W, H: this.H, y, n: 8 }); }
  got(w, d) {
    if (this.dead) return; if (d.fehler) return this.fail(d.fehler); if (d.gaps) { if (!this.gaps) { this.gaps = d.gaps; this.tell('gaps', d.gaps); } return this.feed(w); }
    const k = this.W / DW, n = 8 / k; this.tell('part', this.H - d.y - 8, 8, d.c, d.i); if (this.cx) { this.put(this.cx[0], d.c, this.W, d.y, 8); this.put(this.cx[1], d.i, DW, d.y / k, n); } this.left -= 8;
    if (this.left > 0) return this.feed(w); const last = this.level === this.steps.length - 1; this.tell('done', last); (this.times ||= []).push([this.W, Math.round(performance.now() - this.t0)]);
    if (last) { this.stop(); if (this.cx) keep(this.key, this.cs, this.gaps).then(() => { this.ready = 'gerechnet'; }, () => { this.ready = 'ohne Speicher'; }).finally(() => { this.cs = this.cx = null; }); else this.ready = 'ohne Speicher'; return; }
    this.next(); for (const o of this.w) if (o === w || o.idle) this.feed(o);
  }
  put(cx, a, W, y, n) { const o = new ImageData(W, n), r = W * 4; for (let i = 0; i < n; i++) o.data.set(a.subarray((n - 1 - i) * r, (n - i) * r), i * r); cx.putImageData(o, 0, y); }
  fail(why) { if (this.dead) return; this.stop(); this.ready = 'Fehler ' + (why || ''); this.tell('fail'); }
  stop() { for (const w of this.w) w.terminate(); this.w = []; if (this.url) URL.revokeObjectURL(this.url); this.url = null; }
  dispose() { this.stop(); this.dead = true; this.log = []; this.sink = null; this.cs = this.cx = null; }
}
