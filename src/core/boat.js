// Segelboot als Starrkörper mit 6 Freiheitsgraden. Lokal: -z = Bug, +x = Steuerbord, +y = oben.
// Auftrieb aus Rumpf-Samples, Segel / Kiel / Ruder als Flügel. Keine Three.js-Abhängigkeit, läuft auch headless.
import { Schub } from './proviant.js';
import { shipOf } from './ships.js';
import { clamp, smooth } from './noise.js';
const RHO_W = 1000, RHO_A = 1.225, G = 9.81, D = Math.PI / 180;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Tempoverlust 0..1 bei Wasserstand k (0..1): Stützpunkte [Wasserstand, Verlust] in boat.json, dazwischen gerade
export function waterLoss(k, pts) {
  for (let i = 1; i < pts.length; i++) if (k <= pts[i][0]) { const [a, p] = pts[i - 1], [b, q] = pts[i]; return p + (q - p) * (k - a) / (b - a); }
  return pts[pts.length - 1][1];
}

// Unter ~10° Anstellwinkel killt das Tuch und verliert Auftrieb: daraus entsteht die No-Go-Zone.
export function sailCoef(a, s = shipOf(0).sail) { return [s.cl * Math.sin(2 * a) * smooth(s.luffFrom * D, s.luffTo * D, Math.abs(a)), s.cd * (1 - Math.cos(2 * a)) + s.cd0]; }
export function bestSailAngle(phi, s = shipOf(0).sail) { // Segelwinkel mit dem meisten Vortrieb für scheinbaren Wind phi (0 = von vorn)
  const p = Math.abs(phi); let best = -1e9, b = 0;
  for (let deg = s.minAngle; deg <= s.maxAngle; deg++) {
    const [cl, cd] = sailCoef(Math.max(0, p - deg * D), s), f = cl * Math.sin(p) - cd * Math.cos(p);
    if (f > best) { best = f; b = deg; }
  }
  return b;
}

export class Boat {
  constructor(env, ship = 0) {
    this.env = env; this.style = null; // style: Gestaltung, gehört game/shipStyle.js
    this.pos = [0, 0, 0]; this.vel = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.w = [0, 0, 0]; // w lokal
    this.stage = 0; this.hoist = 0; this.row = 0; this.sheet = 45; this.autoTrim = true; this.boom = 0; // stage: gewählte Segelstufe, hoist: wie weit das Tuch wirklich steht (0..2)
    this.rudder = 0; this.steer = 0;
    this.schub = new Schub(); this.crew = true; this.moored = null; this.righting = 0; this.capsized = false; this.time = 0;
    this.water = 0; this.slosh = [0, 0]; this.hike = 0; this.bail = false; this.help = { bail: 0, hike: 0 }; this.swing = 0; this.events = []; // Wasser im Boot (kg), Hinauslehnen 0..1, Ösfass; events: brecher, halse, kentern
    this.sunk = 0; this.safe = false; // sunk: Sekunden seit dem Volllaufen (0 = schwimmt), safe: kann nicht sinken
    this.hitWait = 0; this.capSide = 1; this.ease = 0; this.song = 0; this.stroke = 0; this.beat = null; this.turn = 0; this.risk = 0; // aus core/takt.js: ease Anteil Widerstand, den guter Trimm abnimmt, song fester Tempobonus des Trommellieds in m/s, beat Schlagfolge des Lieds; stroke: Phase des Riemenschlags, turn: geglättete Drehrate, risk: Kurve in Kipprichtung 0..1
    this.tel = { speed: 0, leeway: 0, heel: 0, pitch: 0, tw: 0, twa: 0, aw: 0, awa: 0, alpha: 0, luff: 0, drive: 0, side: 0, best: 45, grounded: false, water: 0, forces: [] };
    this._s = {}; this._w = {}; this.F = [0, 0, 0]; this.T = [0, 0, 0]; this.setShip(ship);
  }
  // Schiffstyp wechseln; Lage und Fahrt bleiben
  setShip(ship) {
    const data = this.d = shipOf(ship), b = data.buoyancy, s = []; this.ship = data.nr; this.samples = s; this.water = 0; this.sheet = 45; this.schub.stop();
    const dz = data.length / b.rows, dx = data.beam / b.cols;
    for (let i = 0; i < b.rows; i++) for (let j = 0; j < b.cols; j++) {
      const u = (i + 0.5) / b.rows * 2 - 1, v = (j + 0.5) / b.cols * 2 - 1;
      const taper = Math.sqrt(1 - Math.min(0.94, u * u * 0.85)); // spitz zu Bug und Heck
      s.push({ x: v * data.beam / 2 * taper, z: u * data.length / 2, y: -data.draft - 0.12 + 0.24 * u * u + 0.2 * v * v, a: dx * dz * taper });
    }
    const A = s.reduce((t, p) => t + p.a, 0);
    this.area = A; this.n15 = s.length / 15; this.len6 = data.length / 6; this.heft = data.inertia.roll / 620; // Verhältnis zur Jolle
  }
  place(x, z, heading) {
    this.schub.stop(); this.pos = [x, 0.05, z]; this.vel = [0, 0, 0]; this.w = [0, 0, 0]; this.capsized = false; this.righting = 0; this.water = 0; this.slosh = [0, 0]; this.hike = 0; this.bail = false; this.swing = 0; this.turn = 0; this.risk = 0; this.sunk = 0; this.events.length = 0;
    this.q = [0, Math.sin(heading / 2), 0, Math.cos(heading / 2)];
  }
  rot(v, o = [0, 0, 0]) {
    const [x, y, z, w] = this.q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    o[0] = v[0] + w * tx + y * tz - z * ty; o[1] = v[1] + w * ty + z * tx - x * tz; o[2] = v[2] + w * tz + x * ty - y * tx; return o;
  }
  unrot(v, o = [0, 0, 0]) {
    const [a, b, c, w] = this.q, x = -a, y = -b, z = -c, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    o[0] = v[0] + w * tx + y * tz - z * ty; o[1] = v[1] + w * ty + z * tx - x * tz; o[2] = v[2] + w * tz + x * ty - y * tx; return o;
  }
  heading() { const f = this.rot([0, 0, -1]); return Math.atan2(-f[0], -f[2]); }
  // Kraft (lokal) an lokalem Punkt
  addLocal(fx, fy, fz, x, y, z, name) {
    const f = this.rot([fx, fy, fz]);
    this.F[0] += f[0]; this.F[1] += f[1]; this.F[2] += f[2];
    y -= this.d.cgHeight;
    this.T[0] += y * fz - z * fy; this.T[1] += z * fx - x * fz; this.T[2] += x * fy - y * fx;
    if (name) this.tel.forces.push({ name, f, p: [x, y + this.d.cgHeight, z] });
  }
  addWorld(fx, fy, fz, x, y, z) { const f = this.unrot([fx, fy, fz]); this.addLocal(f[0], f[1], f[2], x, y, z); }
  pointVelLocal(vl, x, y, z) { const w = this.w; y -= this.d.cgHeight; return [vl[0] + w[1] * z - w[2] * y, vl[1] + w[2] * x - w[0] * z, vl[2] + w[0] * y - w[1] * x]; }

  get cloth() { const s = this.d.sail.stages, i = Math.min(s.length - 2, this.hoist | 0); return s[i] + (s[i + 1] - s[i]) * (this.hoist - i); } // Anteil der Segelfläche, der gerade steht
  // Segel setzen und bergen: jede Stufe braucht stageTime Sekunden. Ohne Crew oder gekentert fällt das Tuch sofort.
  setSail(dt) { const v = dt / this.d.sail.stageTime; this.hoist = this.crew && !this.capsized && !this.sunk ? this.hoist + clamp(this.stage - this.hoist, -v, v) : Math.min(this.hoist, this.stage); }
  get full() { return this.water / this.d.flood.max; } // Wasserstand 0..1, bei 1 geht das Boot unter
  get gone() { return this.sunk > this.d.flood.goneAfter; }
  get pull() { return this.row || (this.schub.on && !this.stage ? 1 : 0); } // sichtbarer Riemenschlag
  emit(type, power, side) { if (this.events.length < 8) this.events.push({ type, power, side }); }

  step(dt, t) {
    const d = this.d, env = this.env, tel = this.tel, hullMass = d.mass + (this.crew ? d.crewMass : 0), mass = hullMass + this.water, fl = d.flood;
    this.time = t; this.F = [0, -hullMass * G, 0]; this.T = [0, 0, 0]; tel.forces = []; tel.grounded = false;
    const up = this.rot([0, 1, 0]), vl = this.unrot(this.vel);
    // pace: Das Boot legt pace-mal so viel Strecke zurück, wie Segel, Kiel und Widerstand rechnen. So bleiben Krängung, Trimm und Drehrate beim höheren Tempo gleich.
    // vel und tel.speed sind echte m/s; vs, vw, u, v und alle Werte in boat.json (hullSpeed, maxSpeed …) sind Rechenfahrt = echte Fahrt / pace
    const full = this.full, P = d.pace * (1 - waterLoss(full, fl.loss)), vs = this.unrot([this.vel[0] / P, this.vel[1], this.vel[2] / P]);
    // song: fester Vortrieb des Trommellieds in m/s. Alle Kräfte rechnen, als liefe das Wasser so schnell mit: Das Boot wird genau um diesen Betrag schneller, Krängung und Trimm bleiben gleich
    vs[2] += this.song / P;
    const surf = [0, 0]; // Schub der Wellen: wirkt in echten m/s, sonst würde das schnelle Boot auf jeder Welle davonschießen
    if (this.sunk) this.sunk += dt; const down = smooth(0, fl.sinkTime, this.sunk), lift = d.buoyancy.fill * (1 - fl.low * full * full) * (1 - down); // volles Boot liegt tiefer, bei 100 % trägt es nicht mehr
    const wet = { n: 0 }, cur = [0, 0, 0]; let near = 0, ship = 0, hit = 0, hitX = 0; // cur: Bahngeschwindigkeit der Wellen am Rumpf

    // --- Auftrieb, Dämpfung, Grundberührung ---
    const p = [0, 0, 0];
    // Abstoßen vom Grund geht nur zum tieferen Wasser hin, Drehen auf der Stelle immer
    const ahead = this.row && this.crew ? this.rot([0, 0, -2.5 * this.row]) : null;
    const push = ahead ? env.heightAt(this.pos[0] + ahead[0], this.pos[2] + ahead[2]) < env.heightAt(this.pos[0], this.pos[2]) - 0.02 : false;
    for (const s of this.samples) {
      this.rot([s.x, s.y, s.z], p); const wx = p[0] + this.pos[0], wy = p[1] + this.pos[1], wz = p[2] + this.pos[2];
      const o = env.ocean.sample(wx, wz, t, this._s), sub = clamp(o.y - wy, 0, d.hullHeight);
      const pv = this.rot(this.pointVelLocal(vl, s.x, s.y, s.z));
      if (sub > 0) {
        wet.n++; cur[0] += o.vx || 0; cur[2] += o.vz || 0;
        const f = RHO_W * G * s.a * lift * sub, damp = (1 - 0.85 * down) * clamp(-d.buoyancy.heaveDamping * s.a * (pv[1] - (o.vy || 0)) * Math.min(1, sub * 4), -d.buoyancy.slam, d.buoyancy.slam);
        // entlang der Wellennormalen: dadurch schiebt eine Welle das Boot (Surfen)
        this.addWorld(f * o.nx, f + damp, f * o.nz, s.x, s.y, s.z); surf[0] += f * o.nx; surf[1] += f * o.nz;
        if (o.br > 0) { // Brecher: der Kamm rauscht mit Wellengeschwindigkeit gegen die Bordwand. Quer zur See wirft er das Boot um, vor der See schiebt er nur
          const h = Math.hypot(o.vx, o.vz) || 1, bx = o.vx / h * d.breaker.speed - this.vel[0], bz = o.vz / h * d.breaker.speed - this.vel[2], bv = Math.hypot(bx, bz), k = o.br * d.breaker.force * s.a / this.area * bv;
          const L = this.unrot([bx * k, 0, bz * k]); this.addLocal(L[0], L[1], L[2] * 0.25, s.x, d.breaker.y, s.z); hit += o.br * Math.abs(L[0]) / d.breaker.force; hitX += L[0]; ship += o.br * Math.abs(L[0]) / d.breaker.force * fl.breaker;
        }
      }
      else if (o.y - wy > -0.9) near++;
      // Bordkante unter Wasser: es läuft Wasser ins Boot
      if (!this.capsized && Math.abs(s.x) > 0.3) { const e = this.rot([Math.sign(s.x) * (Math.abs(s.x) + 0.3), fl.rail + 0.3 * Math.abs(s.z / 3 / this.len6) ** 3 * this.len6, s.z]), dip = o.y - (e[1] + this.pos[1]); if (dip > 0) ship += fl.rate * Math.min(dip, 0.4); }
      const gh = env.heightAt(wx, wz), g = gh - wy;
      if (g > 0) { // entlang der Bodennormalen: an Klippen prallt das Boot ab statt hinaufzuklettern
        tel.grounded = true; let gx = env.heightAt(wx + 0.75, wz) - gh, gz = env.heightAt(wx, wz + 0.75) - gh; 
        const st = smooth(0.15, 0.6, Math.hypot(gx, gz) / 0.75) / 0.75; gx *= st; gz *= st; // flacher Strand: Haftreibung hält, kein Kriechen
        const ny = 1 / Math.sqrt(1 + gx * gx + gz * gz), nx = -gx * ny, nz = -gz * ny, vn = pv[0] * nx + pv[1] * ny + pv[2] * nz;
        const N = clamp(d.ground.stiffness * g * ny - d.ground.damping * vn, 0, d.ground.max), tx = pv[0] - vn * nx, tz = pv[2] - vn * nz, v = Math.hypot(tx, tz) + 0.15;
        const mu = push || (ahead && Math.abs(this.steer) > 0.3) ? d.ground.pushFriction : d.ground.friction; // mit dem Riemen abstoßen hebt den Kiel an
        this.addWorld(nx * N - tx / v * N * mu, ny * N, nz * N - tz / v * N * mu, s.x, s.y, s.z);
      }
    }
    // Sog: hält das Boot über Wellenkämmen am Wasser (nur wenn fast der ganze Rumpf frei liegt)
    if (wet.n < 5 * this.n15 && near > 7 * this.n15 && !this.capsized && !this.sunk) this.F[1] -= d.buoyancy.stick * (1 - wet.n / 5 / this.n15) * near;
    const inWater = clamp(wet.n / 6 / this.n15, 0, 1), upright = clamp(up[1], 0, 1);

    // --- Wasser im Boot: schwappt mit Verzögerung nach unten und zieht das Boot weiter in die Krängung ---
    this.hitWait -= dt; if (hit > d.breaker.report && this.hitWait <= 0) { this.hitWait = 1.6; this.emit('brecher', clamp(hit / (d.breaker.report * 3), 0.3, 1), Math.sign(hitX)); }
    if (this.moored || !this.crew) this.water = Math.max(0, this.water - fl.moored * dt);
    else if (!this.capsized && !this.sunk) {
      this.water = clamp(this.water + (Math.min(ship, fl.fastest * fl.max) + (env.rain || 0) * fl.rain - (this.bail ? fl.bail : fl.drain) - this.help.bail * fl.bail) * dt, 0, fl.max * (this.safe ? 0.99 : 1));
      if (this.water >= fl.max) { this.sunk = dt; this.schub.stop(); this.stage = 0; this.row = 0; this.bail = false; this.emit('sinken', 1, 0); }
    }
    if (this.water > 1) {
      const rt = this.rot([1, 0, 0]), bk = this.rot([0, 0, 1]), sl = this.slosh, k = 1 - Math.exp(-dt / fl.lag); sl[0] += (clamp(-rt[1] * 2.2, -1, 1) * fl.reach - sl[0]) * k; sl[1] += (clamp(-bk[1] * 2, -1, 1) * 1.1 * this.len6 - sl[1]) * k;
      this.addWorld(0, -this.water * G, 0, sl[0], -0.15, sl[1]);
    }

    // --- Rumpf ---
    if (wet.n) { cur[0] /= wet.n; cur[2] /= wet.n; }
    const cl0 = this.unrot(cur), vw = [vs[0] - cl0[0] / P, vs[1], vs[2] - cl0[2] / P]; // Fahrt durchs Wasser
    const u = -vw[2], v = vw[0], dr = d.drag;
    let R = (u > 0 ? dr.forward : dr.reverse) * u * Math.abs(u); // quadratisch
    const over = Math.abs(u) - dr.hullSpeed; if (over > 0) R += Math.sign(u) * dr.hullSpeedDrag * over * over / (1 + (over / dr.plane) ** 2); // Rumpfgeschwindigkeit; mit genug Druck oder auf einer Welle kommt das Boot ins Gleiten
    const wild = over - dr.hullSpeed * (dr.glideMax - 1); if (wild > 0) R += Math.sign(u) * dr.hullSpeedDrag * dr.glideDrag * wild * wild; // Gleiten hat eine Grenze: im Unwetter schießt das Boot sonst von der Welle
    R += 6 * u;
    if (u > 0 && this.crew) R *= 1 - this.ease;
    this.addLocal(0, 0, R * inWater, 0, -0.1, 0);

    // --- Kiel: Unterwasserflügel, F ≈ -C·v_vor·v_quer, plus Querwiderstand ---
    const keel = -(d.keel.coef * Math.abs(u) * v + dr.lateral * v * Math.abs(v) + 60 * v) * inWater;
    this.addLocal(keel, 0, Math.abs(keel) * 0.05 * Math.sign(u), 0, d.keel.y, d.keel.z, 'Kiel');

    // --- Ruder: nur mit Anströmung wirksam (∝ v²). Bei Rückwärtsfahrt legt die Crew die Pinne um: steer meint immer den Bug ---
    const rd = d.rudder; this.rudder += clamp(this.steer * rd.maxAngle * (u < -0.15 ? -1 : 1) - this.rudder, -rd.rate * dt, rd.rate * dt);
    const rv = this.pointVelLocal(vw, 0, -0.2, rd.z), wash = this.row > 0 ? d.oars.wash : 0, ru = -rv[2] + wash;
    const V2 = ru * ru + rv[0] * rv[0], gam = clamp(this.rudder * Math.sign(ru) + Math.atan2(rv[0], Math.abs(ru) + 0.05), -0.75, 0.75);
    const rf = -rd.coef * V2 * 1.5 * Math.sin(2 * gam) * inWater;
    this.addLocal(rf, 0, Math.abs(rf * Math.sin(this.rudder)) * 0.35 * Math.sign(u), 0, -0.2, rd.z, 'Ruder');

    // --- Schub aus Proviant (core/proviant.js) ---
    const boost = this.schub.force(u, R, mass, dt) * inWater; if (this.schub.on && this.crew && !tel.grounded) {
      this.addLocal(0, 0, -boost, 0, -0.1, 0); const st = this.schub.steady; this.T[2] -= d.inertia.roll * (this.w[2] * st[0] + this.rot([1, 0, 0])[1] * st[1]); // die Crew hält das schnelle Boot aufrecht, auch im Sprung über eine Welle
    }

    // --- Rudern ---
    { const B = this.beat; this.stroke += dt * (B ? B.rate + 2 * clamp(wrap(B.phase - this.stroke), -1, 1) : 4); if (B) B.phase += B.rate * dt; } // im Lied zieht die Crew auf den Schlag
    if (this.row && (inWater > 0.4 || (tel.grounded && (push || this.steer))) && this.crew) {
      const o = d.oars, lim = clamp(1 - (this.row * u) / o.maxSpeed, 0, 1), pulse = 0.65 + 0.35 * Math.sin(this.stroke);
      this.addLocal(0, 0, -this.row * (this.row > 0 ? o.force : o.reverseForce) * (tel.grounded ? (push ? o.push : inWater > 0.4 ? 1 : 0) : 1) * lim * pulse, 0, -0.05, 0);
      this.T[1] += -this.steer * o.turn;
    }

    // --- Segel: Flügel im scheinbaren Wind ---
    const sl = d.sail, W = env.windAt(this.pos[0], this.pos[2], this._w), wl = this.unrot([W.x, 0, W.z]);
    const sv = this.pointVelLocal(vs, 0, sl.ceHeight, sl.ceZ), ax = wl[0] - sv[0], az = wl[2] - sv[2];
    const q0 = Math.hypot(ax, az), phi = Math.atan2(ax, az); // 0 = Wind von vorn, + = weht nach Steuerbord
    tel.best = bestSailAngle(phi, sl);
    if (this.autoTrim) { const goal = clamp(tel.best - sl.autoTrimError * Math.min(1, Math.abs(phi)), sl.minAngle, sl.maxAngle); 
      // Bei starker Krängung fiert die Automatik die Schot
      const ease = Math.max(0, Math.abs(tel.heel) - sl.easeHeel) * 3, g2 = Math.min(sl.maxAngle, goal + ease); this.sheet += clamp(g2 - this.sheet, -30 * dt, (ease ? 90 : 30) * dt); }
    const lim = this.sheet * D, lee = Math.abs(phi) > Math.PI - sl.byLee && this.boom * phi < 0 && Math.abs(this.boom) > 0.3, free = lee ? Math.sign(this.boom) * lim : clamp(phi, -lim, lim); // Baum weht nach Lee, bis die Schot hält; platt vor dem Wind bleibt er zunächst auf seiner Seite
    // Rahsegel: am Mast symmetrisch, wechselt vor dem Wind die Seite ohne überzuschlagen
    if (sl.square && Math.abs(free - this.boom) > Math.PI / 2) this.boom += Math.sign(free - this.boom) * Math.PI;
    this.setSail(dt); const cloth = this.cloth, boom0 = this.boom, area = sl.area * cloth; this.boom += clamp(free - this.boom, -sl.boomRate * dt, sl.boomRate * dt);
    // Patenthalse: schlägt der Baum bei achterlichem Wind mit loser Schot über, reißt er das Boot mit
    const moved = this.boom - boom0; this.swing = moved * this.swing >= 0 && Math.abs(moved) > sl.boomRate * dt * 0.5 ? this.swing + moved : 0;
    if (Math.abs(this.swing) > 0.9 && Math.abs(free - this.boom) < 0.02 && Math.abs(phi) > 2 && area && sl.gybe && !this.capsized && this.crew) {
      const p = clamp((q0 - 6) / 10, 0, 1) * Math.min(1, Math.abs(this.swing) / 2.2) * Math.sqrt(cloth); if (p > 0.05) { this.w[2] -= Math.sign(this.swing) * p * sl.gybe; this.emit('halse', p, Math.sign(this.swing)); } this.swing = 0;
    }
    const al = clamp(wrap(phi - this.boom), -Math.PI / 2 - 0.3, Math.PI / 2 + 0.3);
    const fxd = q0 ? ax / q0 : 0, fzd = q0 ? az / q0 : 0, [cl, cd] = sailCoef(al, sl);
    const Q = 0.5 * RHO_A * q0 * q0, k = Q * area * sl.forceScale;
    const Fx = k * (cl * fzd + cd * fxd), Fz = k * (-cl * fxd + cd * fzd);
    // Beim Kentern liegt das Segel im Wasser: keine Kraft
    const live = this.capsized ? 0 : 1, reef = 0.72 + 0.28 * cloth;
    if (area) this.addLocal(Fx * live, 0, Fz * live, 0, sl.ceHeight * reef, sl.ceZ, 'Segel');
    // --- Kippen: geradeaus weht der Wind bei starker Krängung über das Segel hinweg und wirft das Boot allein nicht um.
    // Eine Kurve, deren Fliehkraft in dieselbe Richtung kippt (Anluven), hebt diesen Schutz auf und drückt selbst mit ---
    const st = d.steady; this.turn += (this.w[1] - this.turn) * (1 - Math.exp(-dt / st.lag)); const out = this.turn * Math.max(0, u), lean = Math.sign(Fx) || 1; // out > 0: Fliehkraft nach Steuerbord
    this.risk = this.capsized ? 0 : smooth(st.from, st.to, out * lean); // 0 = geradeaus, 1 = scharfe Kurve in Kipprichtung
    if (!this.capsized) {
      const tilt = -Math.asin(clamp(this.rot([1, 0, 0])[1], -1, 1)) / D, over = smooth(st.heel[0], st.heel[1], tilt * lean), calm = 1 - this.risk; // over: Krängung nach Lee
      this.T[2] += Fx * (sl.ceHeight * reef - d.cgHeight) * (area ? over * st.spill * calm : 0);
      this.T[2] += Math.sign(tilt) * smooth(st.hold[0], st.hold[1], Math.abs(tilt)) * calm * st.stiff * d.capsize.right; // breiter Rumpf stützt sich ab, auch gegen Wellen von der Seite
      this.T[2] -= mass * clamp(out, -st.max, st.max) * st.arm * d.beam / 2.1 * inWater * upright;
    }
    // Im toten Winkel ohne Fahrt: Segel back halten drückt den Bug herum (sonst hinge man im Wind fest)
    if (area && live && this.crew) this.T[1] -= this.steer * Q * area * sl.backwind * (1 - smooth(0.35, 0.8, Math.abs(phi))) * (1 - smooth(1, 3, u)) * inWater;
    this.addLocal(Q * sl.windage * fxd * 1.5, 0, Q * sl.windage * fzd, 0, 0.4, 0);

    // --- Crew lehnt sich nach Luv (nur bei Fahrt mit Segel) ---
    const heel = Math.asin(clamp(-this.rot([1, 0, 0])[1], -1, 1));
    if (this.crew && !this.capsized) this.T[2] += clamp(heel * 2.2, -1, 1) * d.crewMass * G * (sl.hike + ((this.bail ? 0 : this.hike) + this.help.hike) * sl.hikeOut) * upright;

    // --- Drehdämpfung ---
    const w = this.w, dw = 0.15 + 0.85 * inWater;
    this.T[0] -= dr.pitch * w[0] * dw; this.T[1] -= (dr.yaw * w[1] + dr.yawQuad * w[1] * Math.abs(w[1])) * dw;
    this.T[2] -= (dr.roll * w[2] + dr.rollQuad * w[2] * Math.abs(w[2])) * dw;

    // --- Festmachen / Aufrichten ---
    if (this.moored) {
      const m = this.moored; this.F[0] += (m.x - this.pos[0]) * d.mooring.k - this.vel[0] * d.mooring.c; this.F[2] += (m.z - this.pos[2]) * d.mooring.k - this.vel[2] * d.mooring.c;
      if (m.heading != null) this.T[1] += wrap(m.heading - this.heading()) * d.mooring.yaw;
    }
    if (!this.sunk && up[1] < Math.cos(d.capsize.angle * D)) { if (!this.capsized) { this.capsized = true; this.schub.stop(); this.capSide = Math.sign(heel) || 1; this.stage = 0; this.row = 0; this.bail = false; this.water = Math.max(this.water, fl.capsize); this.emit('kentern', 1, Math.sign(heel)); } }
    if (this.capsized) {
      this.vel[0] *= 1 - 0.6 * dt; this.vel[2] *= 1 - 0.6 * dt;
      // Das vollgesogene Segel hält das Boot auf der Seite, wer am Schwert zieht (F), hebt es langsam an
      if (this.righting < d.capsize.rightingTime) this.T[2] -= this.capSide * d.capsize.hold * clamp((up[1] + 0.2 - 0.5 * this.righting / d.capsize.rightingTime) * 2, -1, 1) - w[2] * -400 * this.heft;
      if (this.righting >= d.capsize.rightingTime) {
        // aufrichtendes Moment, bis das Boot wieder steht
        const ax2 = this.unrot([up[2], 0, -up[0]]); const l = Math.hypot(...ax2);
        if (l > 0.02 && up[1] < 0.97) for (let i = 0; i < 3; i++) this.T[i] -= ax2[i] / l * d.capsize.right * (up[1] < 0 ? 1 : 0.4 + l * 0.6);
        else if (up[1] < 0) this.T[2] += d.capsize.right;
        if (up[1] > 0.93) { this.capsized = false; this.righting = 0; }
      }
    }

    // --- Integration (semi-implizit) ---
    for (let i = 0; i < 3; i++) this.vel[i] += this.F[i] / mass * dt; // Höhe, Wellenschub
    this.vel[0] += (this.F[0] - surf[0] * (1 - d.buoyancy.surf)) / mass * (P - 1) * dt; this.vel[2] += (this.F[2] - surf[1] * (1 - d.buoyancy.surf)) / mass * (P - 1) * dt;
    if (this.row > 0 && this.song > 0) { // Rudern vor der See: sonst hängt das schnellere Boot auf dem Wellenrücken fest. Im Lied zieht die Crew über den Kamm
      const f = this.rot([0, 0, -1]), hold = surf[0] * f[0] + surf[1] * f[2], astern = clamp((-wl[2] / (Math.hypot(wl[0], wl[2]) || 1) - 0.8) * 5, 0, 1);
      if (hold < 0) { const k = -hold * Math.min(0.5, this.song / 4) * d.oars.crest * astern / mass * (1 + d.buoyancy.surf * (P - 1)) * dt; this.vel[0] += f[0] * k; this.vel[2] += f[2] * k; }
    }
    if (this.sunk) { this.vel[1] = Math.max(this.vel[1], -fl.sinkSpeed); const k = Math.exp(-dt * 1.5); this.vel[0] *= k; this.vel[2] *= k; for (let i = 0; i < 3; i++) w[i] *= k; } // langsam und ruhig, damit man es sieht
    const I = [d.inertia.pitch, d.inertia.yaw, d.inertia.roll], L = [I[0] * w[0], I[1] * w[1], I[2] * w[2]];
    w[0] += (this.T[0] - (w[1] * L[2] - w[2] * L[1])) / I[0] * dt;
    w[1] += (this.T[1] - (w[2] * L[0] - w[0] * L[2])) / I[1] * dt;
    w[2] += (this.T[2] - (w[0] * L[1] - w[1] * L[0])) / I[2] * dt;
    for (let i = 0; i < 3; i++) { w[i] = clamp(w[i], -4, 4); this.pos[i] += this.vel[i] * dt; }
    const [x, y, z, s] = this.q, h = dt / 2;
    const n = [x + h * (s * w[0] + y * w[2] - z * w[1]), y + h * (s * w[1] + z * w[0] - x * w[2]), z + h * (s * w[2] + x * w[1] - y * w[0]), s - h * (x * w[0] + y * w[1] + z * w[2])];
    const nl = 1 / Math.hypot(...n); this.q = n.map(c => c * nl);

    // --- Telemetrie ---
    const twl = Math.atan2(wl[0], wl[2]);
    Object.assign(tel, { speed: u * P + this.song, leeway: Math.abs(u) > 0.4 ? Math.atan2(v, Math.abs(u)) / D : 0, heel: heel / D, pitch: Math.asin(clamp(this.rot([0, 0, -1])[1], -1, 1)) / D, tw: W.speed, twa: twl / D, aw: q0, awa: phi / D,
      alpha: al / D, drive: -Fz * live, side: Fx * live, water: this.water, luff: area && Math.abs(al) < 5 * D ? 1 : 0, wind: [W.x, W.z] });
  }
}

// Fährt jeden Kurs automatisch und misst die erreichte Geschwindigkeit. Glattes Wasser, konstanter Wind.
export function polarTest(windSpeed = 7, { stage = 2, step = 10, auto = false, seconds = 50, ship = 0 } = {}) {
  const res = [];
  for (let deg = 0; deg <= 180; deg += step) {
    const env = { ocean: { sample: (x, z, t, o) => (o.y = 0, o.nx = 0, o.ny = 1, o.nz = 0, o) }, heightAt: () => -50, windAt: (x, z, o) => (o.x = 0, o.z = windSpeed, o.speed = windSpeed, o) };
    const b = new Boat(env, ship); b.place(0, 0, deg * D); b.stage = b.hoist = stage; b.autoTrim = auto; b.sheet = 60; // Wind weht nach +z, Bug 0° = -z
    let sum = 0, n = 0, lee = 0, heel = 0, dx = 0, dz = 0; const dt = 1 / 60, N = seconds * 60;
    for (let i = 0; i < N; i++) {
      if (!auto) b.sheet = b.tel.best;
      const err = wrap(b.heading() - deg * D); b.steer = clamp(err * 3 + b.w[1] * 2, -1, 1);
      if (i === N >> 1) { dx = b.pos[0]; dz = b.pos[2]; }
      b.step(dt, i * dt);
      if (i > N / 2) { sum += b.tel.speed; lee += Math.abs(b.tel.leeway); heel = Math.max(heel, Math.abs(b.tel.heel)); n++; }
    }
    res.push({ deg, speed: sum / n, leeway: lee / n, heel, vmg: -(b.pos[2] - dz) / (seconds / 2), capsized: b.capsized });
  }
  return res;
}
