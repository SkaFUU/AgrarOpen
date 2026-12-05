// Text für Konsole, sudo agraropen, Proxmox-Konsole und Server-Fenster:
// neuer Hof-Server → Adresse im Browser öffnen und den Hof einrichten (QR-Code nur mit der Adresse, kein Code darin);
// eingerichtet → weitere Geräte per Einladung („Gerät hinzufügen“) oder „Zugang anfragen“.
// Der Hof-Code steht immer dabei, aber als Notweg (kein Betriebsführer-Gerät mehr da).
import { pairLink, qrRows, qrText } from '../app/src/lib/sync/pair.ts';

export function konsolenText(addr: string, code: string, pin: string, neu: boolean) {
  const notweg = `  Notweg – kein Betriebsführer-Gerät mehr da:  Hof-Code ${code}\n  (meldet ein Gerät als Betriebsführer an; nicht weitergeben)`;
  if (neu) return `${qrText(qrRows(addr))}\n\n  Neuer Hof-Server: Adresse im Browser öffnen und den Hof einrichten\n  (oder mit der Handy-Kamera scannen):  ${addr}\n`
    + `  Zertifikatswarnung bestätigen, dann „Hof einrichten“ – dieses Gerät wird Betriebsführer.\n\n${notweg}`;
  return `  Hof-Server:  ${addr}\n  Weitere Geräte: am Betriebsführer-Gerät Einrichten → Geräte & Hof-Server → „Gerät hinzufügen“\n`
    + `  (QR-Code oder Code) – oder am neuen Gerät „Zugang anfragen“.\n\n${notweg}\n  Als QR-Code (Notweg):\n\n${qrText(qrRows(pairLink(addr, code, pin)))}`;
}
