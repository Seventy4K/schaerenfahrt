// Verhindert versehentliches Zoomen der Seite (Finger spreizen, Doppeltippen). iOS beachtet user-scalable=no nicht, deshalb hier und mit touch-action in style.css.
// Ist die Seite trotzdem schon vergrößert, bleibt die Geste frei, damit man wieder herauskommt. Eigene Zweifingergesten laufen über Pointer-Ereignisse und sind nicht betroffen.
export function lockZoom() {
  const v = window.visualViewport, big = () => (v?.scale ?? 1) > 1.02, stop = e => { if (e.cancelable && !big()) e.preventDefault(); }, o = { passive: false, capture: true };
  for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, stop, o);
  for (const n of ['touchstart', 'touchmove']) document.addEventListener(n, e => { if (e.touches.length > 1) stop(e); }, o);
  const mark = () => document.documentElement.classList.toggle('gezoomt', big()); v?.addEventListener('resize', mark); mark();
}
