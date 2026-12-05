// Hof-Server im Heimnetz finden: die Handy-App schickt einen UDP-Rundruf an Port 8443,
// jeder Hof-Server antwortet mit Name, Port und Fingerabdruck – NIE mit dem Hof-Code.
// Gegenstück: HofPin.discover() in app/android/.../HofPin.java
import dgram from 'node:dgram';

// fest, auch wenn der Hof-Server einen anderen TCP-Port hat (AGRAROPEN_DISCOVERY_PORT nur zum Testen)
export const DISCOVERY_PORT = Number(process.env.AGRAROPEN_DISCOVERY_PORT ?? 8443);
export const ASK = 'AGRAROPEN-SUCHE 1';

/** Nur aus privaten Netzen antworten (Heimnetz, VPN) */
export const privateIp = (a: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|127\.)/.test(a);

/**
 * Antwort-Inhalt kommt bei jeder Anfrage frisch (Name kann sich ändern).
 * Die Anfrage muss mindestens so lang sein wie die Antwort – so taugt der Server nicht als Verstärker.
 */
export function startDiscovery(reply: () => object) {
  const s = dgram.createSocket({ type:'udp4', reuseAddr:true });
  s.on('message', (msg, from) => {
    if (!msg.toString('latin1').startsWith(ASK) || !privateIp(from.address)) return;
    const out = Buffer.from(JSON.stringify({ app:'AgrarOpen', ...reply() }));
    if (out.length <= msg.length) s.send(out, from.port, from.address);   // die App füllt ihre Anfrage auf 512 Bytes auf
  });
  s.on('error', e => { console.error(`Suche im Heimnetz aus (UDP ${DISCOVERY_PORT}): ${e.message}`); try { s.close(); } catch { } });
  s.bind(DISCOVERY_PORT);
  return s;
}
