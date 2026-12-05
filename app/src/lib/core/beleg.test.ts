import { describe, it, expect } from 'vitest';
import { pruefen, istPdf, belegText } from './beleg';
import { BELEG_PDF_MAX } from '../sync/core';

describe('Belege prüfen', () => {
  it('PDF bis zur Grenze ja, darüber mit klarer Meldung nein', () => {
    expect(pruefen({ name:'ls.pdf', type:'application/pdf', size:BELEG_PDF_MAX })).toBe('');
    const m = pruefen({ name:'scan.pdf', type:'application/pdf', size:BELEG_PDF_MAX + 1 });
    expect(m).toMatch(/„scan.pdf“ ist zu groß/);
    expect(m).toMatch(/höchstens 3 MB/);
  });
  it('Fotos immer (werden verkleinert); anderes nicht', () => {
    expect(pruefen({ name:'IMG_1.heic', type:'image/heic', size:12e6 })).toBe('');
    expect(pruefen({ name:'tabelle.xlsx', type:'application/vnd.ms-excel', size:1000 })).toMatch(/weder Foto noch PDF/);
  });
  it('PDF auch an der Endung erkannt (manche Handys geben keinen Typ an)', () => {
    expect(istPdf({ name:'Rechnung.PDF', type:'' })).toBe(true);
  });
  it('Text für Listen und Kontrollmappe', () => {
    expect(belegText('LS-77', 2)).toBe('LS-77 (2 Anhänge)');
    expect(belegText('LS-77', 0)).toBe('LS-77');
    expect(belegText(null, 1)).toBe('1 Anhang');
    expect(belegText(null, 0)).toBe('');
  });
});
