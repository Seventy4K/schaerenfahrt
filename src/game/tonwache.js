// Hält den Ton am Leben, vor allem in Safari auf iPad und iPhone. Dort legt das System den Ton nach App-Wechsel, Sperre oder Anruf still
// (Zustand 'interrupted' statt 'suspended') und lässt ihn oft erst bei der nächsten Berührung wieder starten.
const GESTEN = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
export function wecken(ac) { if (ac && ac.state !== 'running' && ac.state !== 'closed') ac.resume()?.catch?.(() => {}); }
// Als Medienwiedergabe anmelden, sonst schaltet der Stumm-Modus am iPad den Spielton ab. Vor dem AudioContext aufrufen.
export function spielton() { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} }
export function wachhalten(audio) {
  if (audio.wache) return; audio.wache = true;
  for (const g of GESTEN) addEventListener(g, () => wecken(audio.ac), { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wecken(audio.ac);
    else if (navigator.audioSession && audio.ac?.state === 'running') audio.ac.suspend().catch(() => {}); // Medienwiedergabe liefe sonst im Hintergrund weiter
  });
}
