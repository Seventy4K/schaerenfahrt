// Verbindet die Browser direkt miteinander (WebRTC). Der freie Vermittler von PeerJS bringt sie nur zusammen.
// Stern: Der Gastgeber ist unter dem Namen der Sitzung erreichbar und reicht Nachrichten der Gäste weiter.
// Klappt etwas nicht, wird im Hintergrund weiter versucht, bis der Raum verlassen wird. Vorlage: Koop des Steinkönig-Spiels.
import { Peer } from 'peerjs';

const RETRY = 2500, DEAD = 9000, PATIENCE = 6; // PATIENCE: Runden zu je RETRY, ein ladendes Spiel blockiert den Browser lange
const BACKLOG = 16000; // staut sich so viel, fällt ein Positionsstand aus, der nächste enthält ohnehin alles

// trouble: 'busy' verbindet noch, 'broker' Vermittler nicht erreichbar, 'absent' unter dem Code ist niemand, 'blocked' keine direkte Verbindung, 'taken' Code gerade belegt, null alles gut
export function openRoom(role, name, max, { open, close, message }, broker = globalThis.__koopBroker) {
  const id = role === 'host' ? name : `${name}-${crypto.randomUUID().slice(0, 8)}`, lines = new Map();
  let client = null, trouble = 'busy', line = null, heard = 0, rounds = 0, left = false;

  const attach = conn => {
    conn.on('open', () => {
      if (role === 'host' && lines.size >= max - 1 && !lines.has(conn.peer)) { conn.send({ t: 'voll' }); setTimeout(() => conn.close(), 600); return; }
      heard = Date.now(); trouble = null; lines.set(conn.peer, conn); open(conn.peer);
    });
    conn.on('data', m => { if (!m || typeof m !== 'object' || typeof m.t !== 'string') return; if (lines.get(conn.peer) === conn) { heard = Date.now(); message(conn.peer, m); } });
    const drop = () => { if (line === conn) line = null; if (lines.get(conn.peer) === conn) { lines.delete(conn.peer); close(conn.peer); } };
    conn.on('close', drop);
    conn.on('error', e => { if (e.type === 'message-too-big') return; if (e.type === 'negotiation-failed' && !lines.size) trouble = 'blocked'; drop(); });
  };
  const call = () => { const old = line; line = null; old?.close(); rounds = 0; line = client.connect(name, { serialization: 'json', reliable: true }) ?? null; if (line) attach(line); };
  const connect = () => {
    client?.destroy(); rounds = 0; const c = client = new Peer(id, broker || {});
    c.on('open', () => { if (['busy', 'broker', 'taken'].includes(trouble)) trouble = null; if (role === 'guest' && !line) call(); });
    if (role === 'host') c.on('connection', attach);
    c.on('error', e => {
      if (c !== client) return;
      if (e.type === 'peer-unavailable') { trouble = 'absent'; line = null; } else if (e.type === 'unavailable-id') trouble = 'taken'; else if (!lines.size && !c.open) trouble = 'broker';
    });
  };
  const check = () => {
    if (left || !client) return; rounds++;
    if (!client.open) { // eine stehende Verbindung zum Mitspieler braucht den Vermittler nicht mehr
      if (client.disconnected && !client.destroyed) client.reconnect(); else if ((client.destroyed || rounds > PATIENCE) && !lines.size) { if (trouble !== 'taken') trouble = 'broker'; connect(); }
    } else if (role === 'guest') {
      if (!line) call(); else if (line.open ? Date.now() - heard > DEAD : rounds > PATIENCE) { if (!line.open) trouble = 'blocked'; call(); }
    }
  };
  if ('RTCPeerConnection' in globalThis) connect(); else trouble = 'blocked';
  const timer = setInterval(check, RETRY), leave = () => { if (left) return; left = true; clearInterval(timer); lines.clear(); client?.destroy(); };
  addEventListener('pagehide', leave);
  return {
    id, get trouble() { return trouble; }, get size() { return lines.size; }, leave: () => { removeEventListener('pagehide', leave); leave(); },
    // to: nur an diesen, except: an alle anderen, loose: darf bei Stau ausfallen
    send(m, { to, except, loose } = {}) { for (const [p, c] of lines) if ((!to || p === to) && p !== except && c.open && !(loose && ((c.dataChannel?.bufferedAmount ?? 0) + (c.bufferSize || 0) * 1000 > BACKLOG))) c.send(m); },
  };
}
