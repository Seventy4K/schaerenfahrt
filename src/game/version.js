// Neue Versionen stören niemanden: Ein laufendes Spiel läuft weiter, Koop-Runden bleiben bei ihrer Version.
// Jede veröffentlichte Version bleibt unter v/<Kennung>/ erreichbar, stand.json nennt die neueste (tools/release.mjs).
/* global __BUILD__ */
export const BUILD = __BUILD__;
const web = /^https?:$/.test(location.protocol) && !window.claude, OLD = /v\/[0-9a-f]{10}\/(index\.html)?$/, ID = /^[0-9a-f]{10}$/, ROUND = 'koopstand', AUTO = 'beitritt';
const root = location.origin + location.pathname.replace(OLD, '').replace(/index\.html$/, ''), pinned = OLD.test(location.pathname), at = v => `${root}v/${v}/`;
export const session = (k, v) => { try { return v === undefined ? sessionStorage.getItem(k) : v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { return null; } };
const ask = (url, o) => fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4000), ...o }).then(r => r.ok ? r : null).catch(() => null);
const exists = async v => web && ID.test(v) && !!await ask(at(v), { method: 'HEAD' });

export const version = {
  kept: false, newest: BUILD, asked: -1e9, // kept: diese Version liegt auch unter ihrer eigenen Adresse
  get outdated() { return this.newest !== BUILD; },
  // Vor dem Start: Läuft in diesem Fenster eine Runde einer anderen Version, dorthin zurück; alte Adresse ohne Runde führt zur neuesten
  async route(invited) {
    if (!web) return false; const v = session(ROUND); if (v && v !== BUILD) { if (await exists(v)) { location.replace(at(v) + location.hash); return true; } session(ROUND, null); }
    if (pinned && !v && !invited && await ask(root, { method: 'HEAD' })) { location.replace(root); return true; } return false;
  },
  async check(done) { // höchstens einmal je Minute
    if (!web || performance.now() - this.asked < 6e4) return; this.asked = performance.now(); const s = await (await ask(root + 'stand.json'))?.json().catch(() => null); if (!s) return;
    if (ID.test(s.stand)) this.newest = s.stand; this.kept ||= await exists(BUILD); done?.();
  },
  async load() { session(ROUND, null); if (!web) return location.reload(); await ask(root, { cache: 'reload' }); if (pinned || location.hash) location.replace(root); if (!pinned) location.reload(); },
  hold() { if (this.kept) session(ROUND, BUILD); }, release() { session(ROUND, null); },
  link(href) { return this.kept ? at(BUILD) : href; },
  async follow(v, code, before) { if (!await exists(v)) return false; before(); session(ROUND, v); session(AUTO, '1'); location.href = `${at(v)}#koop-${code}`; return true; }, // zur Version des Gastgebers wechseln
  arrived() { const a = session(AUTO); session(AUTO, null); return !!a; },
};
