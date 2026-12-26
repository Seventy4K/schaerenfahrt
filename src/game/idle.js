// Ruhehaltung im Stand: atmen, Gewicht langsam von einem Bein aufs andere, ab und zu ein Blick zur Seite.
// o = Pose (Belegung siehe player.js), t = Zeit in s, w = 0..1. Die Füße bleiben stehen, die Beine rechnet player.js nach.
const hold = x => { const s = Math.sin(x); return s * (1.5 - 0.5 * s * s); }; // Sinus, der an den Enden verweilt
export function idlePose(o, t, w) {
  if (w <= 0.01) return;
  const br = Math.sin(t * 1.7) * w, side = hold(t * 0.55) * w, look = Math.sin(t * 0.37 + 1) ** 3 * w; // Atem 3,7 s, Standbein 11 s, Blick 17 s
  o[1] -= 0.014 * w - br * 0.003; o[6] += br * 0.022; o[9] -= br * 0.016; o[12] += br * 0.012; o[19] += br * 0.012; // Brust und Schultern heben sich, der Kopf bleibt ruhig
  o[0] += side * 0.042; o[5] += side * 0.05; o[4] += side * 0.05; o[8] -= side * 0.075; o[7] -= side * 0.03; // Hüfte über dem Standbein, Schultern gleichen aus
  o[13] += side * 0.015; o[20] -= side * 0.015; o[7] += look * 0.07; o[10] += look * 0.3;
}
