// Konsolen-Text des Hof-Servers (sudo agraropen, Proxmox-Konsole): neu → „Hof einrichten“, sonst Einladung; Hof-Code nur als Notweg
import { describe, expect, it } from 'vitest';
import { konsolenText } from '../../../../server/konsole.ts';
import { pairLink, qrRows, qrText } from './pair';

const A = 'https://192.168.1.20:8443', CODE = 'ABCD-EFGH', PIN = 'x'.repeat(43);

describe('Konsole des Hof-Servers', () => {
  it('neuer Hof-Server: Adresse im Browser öffnen und Hof einrichten; QR-Code nur mit der Adresse (ohne Hof-Code)', () => {
    const t = konsolenText(A, CODE, PIN, true);
    expect(t).toMatch(/Adresse im Browser öffnen und den Hof einrichten/);
    expect(t).toMatch(/„Hof einrichten“ – dieses Gerät wird Betriebsführer/);
    expect(t.startsWith(qrText(qrRows(A)))).toBe(true);
    expect(t).not.toContain(qrText(qrRows(pairLink(A, CODE, PIN))));
  });
  it('Hof-Code steht immer nur als Notweg da', () => {
    for (const neu of [true, false]) {
      const t = konsolenText(A, CODE, PIN, neu);
      const zeilen = t.split('\n').filter(z => z.includes(CODE));
      expect(zeilen).toHaveLength(1);
      expect(zeilen[0]).toMatch(/Notweg – kein Betriebsführer-Gerät mehr da/);
    }
  });
  it('eingerichtet: weitere Geräte per „Gerät hinzufügen“ oder „Zugang anfragen“; QR-Code mit Hof-Code nur unter „Notweg“', () => {
    const t = konsolenText(A, CODE, PIN, false);
    expect(t).toMatch(/„Gerät hinzufügen“/);
    expect(t).toMatch(/„Zugang anfragen“/);
    expect(t).not.toMatch(/Hof einrichten/);
    const qr = t.indexOf(qrText(qrRows(pairLink(A, CODE, PIN))));
    expect(qr).toBeGreaterThan(t.indexOf('Als QR-Code (Notweg)'));
  });
});
