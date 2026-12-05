// Zahlen und Datum im österreichischen Format
export const fmt = (n: number | null | undefined, d = 0) =>
  Number(n || 0).toLocaleString('de-AT', { minimumFractionDigits:d, maximumFractionDigits:d });
export const fha = (n: number) => fmt(n, 2) + ' ha';
export const feur = (n: number) => fmt(Math.round(n)) + ' €';
export const rateStr = (v: number, u: string) => u === 'l' ? fmt(v, 2) : fmt(v, v % 1 ? 1 : 0);
export const totStr = (v: number, u: string) => u === 'l' || u === 'Einh.' ? fmt(v, 1) : fmt(v);
export const fdate = (s: string) => new Date(s).toLocaleDateString('de-AT', { weekday:'short', day:'2-digit', month:'2-digit' });
// lokales Datum (YYYY-MM-DD) bzw. Datum mit Uhrzeit (YYYY-MM-DDTHH:MM), wie es <input type="datetime-local"> braucht
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString();
export const isoDate = (offsetDays = 0) => { const d = new Date(); d.setDate(d.getDate() + offsetDays); return local(d).slice(0, 10); };
export const nowLocal = () => local(new Date()).slice(0, 16);
export const fdt = (s: string) => {
  const d = new Date(s);
  return d.toLocaleDateString('de-AT', { day:'2-digit', month:'2-digit', year:'numeric' }) + ' ' + d.toLocaleTimeString('de-AT', { hour:'2-digit', minute:'2-digit' });
};
