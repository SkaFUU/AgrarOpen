// Stickstoff-Düngebedarf je Schlag und Erntejahr

export type Gabe = { nJeEinheit: number; menge: number; organisch: boolean; anrechenbar?: number };
export type NPlanInput = {
  bedarf: number;           // kg N/ha laut Ertragslage
  vorfruchtAbschlag: number;
  gaben: Gabe[];            // schon ausgebrachte Düngungen für diese Kultur und dieses Erntejahr
  organischAnrechenbar: number;  // Standardanteil, wenn bei der Gabe nichts steht (z. B. 0,7)
};
export type NPlanResult = { erlaubt: number; organisch: number; mineralisch: number; gedüngt: number; offen: number; ueber: number };

/** Anrechenbarer N einer Gabe je ha. */
export const nAnrechenbar = (g: Gabe, standard: number) =>
  g.nJeEinheit * g.menge * (g.organisch ? (g.anrechenbar ?? standard) : 1);

export function nPlan(x: NPlanInput): NPlanResult {
  let organisch = 0, mineralisch = 0;
  for (const g of x.gaben) {
    const n = nAnrechenbar(g, x.organischAnrechenbar);
    if (g.organisch) organisch += n; else mineralisch += n;
  }
  const erlaubt = Math.max(0, x.bedarf - x.vorfruchtAbschlag), gedüngt = organisch + mineralisch;
  return { erlaubt, organisch, mineralisch, gedüngt, offen:Math.max(0, erlaubt - gedüngt), ueber:Math.max(0, gedüngt - erlaubt) };
}

/** Menge eines Düngers (je ha) für den offenen Bedarf. kg auf 10 gerundet, m³ auf ganze. */
export function mengeFuer(offenN: number, nJeEinheit: number, einheit: string, organisch: boolean, anrechenbar: number): number {
  if (nJeEinheit <= 0) return 0;
  const m = offenN / (nJeEinheit * (organisch ? anrechenbar : 1));
  return einheit === 'm³' ? Math.round(m) : Math.round(m / 10) * 10;
}

/** Erntejahr einer Arbeit: Winterungen ab August zählen zur Ernte im Folgejahr. */
export function erntejahr(datum: string, winterung: boolean): number {
  const d = new Date(datum);
  return winterung && d.getMonth() >= 7 ? d.getFullYear() + 1 : d.getFullYear();
}
/** Ab August wird für die Ernte im nächsten Jahr geplant. */
export const planungsjahr = (heute = new Date()) => heute.getMonth() >= 7 ? heute.getFullYear() + 1 : heute.getFullYear();
