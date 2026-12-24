// Proviant: Schub fürs Boot. Hebt die Fahrt für einige Sekunden auf ein festes Vielfaches des Tempos davor, bei jedem Schiff und Wind.
import data from '../data/proviant.json';
import { clamp } from './noise.js';
export { data as proviant };

export class Schub {
  constructor() { this.left = 0; this.t = 0; this.cruise = 0; this.rest = 0; this.goal = 0; }
  get on() { return this.left > 0; }
  get ready() { return this.left < data.extend; } // kurz vor Schluss darf nachgelegt werden
  get steady() { return data.steady; }
  start(d) {
    if (!this.ready) return false;
    if (!this.on) { this.t = 0; this.goal = Math.min(data.cap * d.drag.hullSpeed, data.factor * Math.max(this.cruise, d.drag.hullSpeed * data.floor)); }
    this.left += data.time; return true;
  }
  stop() { if (this.on) { this.left = 0; this.rest = data.settle; } }
  // true, wenn der Schub gerade ausläuft
  tick(dt) { if (!this.on) return false; this.t += dt; if ((this.left -= dt) > 0) return false; this.left = 0; this.rest = data.settle; return true; }
  // Kraft nach vorn; u: Fahrt, drag: Widerstand des Rumpfs, mass: Gewicht. Merkt sich ohne Schub das Reisetempo, aber nicht den Nachlauf
  force(u, drag, mass, dt) {
    if (!this.on) { if (this.rest > 0) this.rest -= dt; else this.cruise += (Math.max(0, u) - this.cruise) * (1 - Math.exp(-dt / data.smooth)); return 0; }
    const e = clamp(this.t / data.ease, 0, 1); return e * Math.max(0, mass * clamp((this.goal - u) * data.grip, -2, data.accel) + Math.max(0, drag));
  }
}
