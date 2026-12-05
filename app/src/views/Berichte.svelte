<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { isNative, printPage } from '../lib/native';
  import Icon from '../lib/ui/Icon.svelte';
  import OepulCheck from '../lib/ui/OepulCheck.svelte';
  import { data, F, M, G, Pr, crop, visibleFields, anhangZahl } from '../lib/data.svelte';
  import { belegText } from '../lib/belege';
  import { measureCost, nStatus, seasons, duengeHinweise, wirtschaftsduengerN, napvJahr, saatDatum, ernteDatum, letzteProbe, pUeber, tierJahr, schlaegeJahr, abgabenJahr, uebernahmenJahr, WD_NAME, wdOhneArt, mittelWerte, nWirksam, ART_FESTLEGEN, tierBestandFehlt, bestandFehltText, psmZeilen } from '../lib/logic';
  import { can } from '../lib/sync/sync.svelte';
  import { lagerM3 } from '../lib/tiere';
  import { TYPES, N_EFF_ORGANIC, type TypeKey } from '../lib/laender/at';
  import { planungsjahr } from '../lib/core/duengung';
  import { LAND } from '../lib/laender/index';
  import { go, say, nav } from '../lib/nav.svelte';
  import { fdt, feur, fha, fmt, rateStr } from '../lib/fmt';
  import { bioVorhanden, istBio, bioStand, standName, wwAm } from '../lib/bio.svelte';
  import { warum } from '../lib/auflagen';
  import { lagerAm } from '../lib/zukauf';
  import { pachtSicht, setBezahlt } from '../lib/pacht';
  import { abrechnung, feldPacht } from '../lib/core/pacht';

  type Tab = 'nplan' | 'dueng' | 'psm' | 'tag' | 'kost' | 'pacht' | 'oepul' | 'bio';
  // Reiter in drei Gruppen; Prüfen nur, wenn das Länderpaket eine Förderprüfung hat; Bio-Aufzeichnung nur mit Bio-Flächen
  // Pacht nur für den Betriebsführer (andere Geräte haben keine Pachtdaten)
  const bio = $derived(bioVorhanden());
  const GROUPS = $derived<[string, [Tab, string, string][]][]>([
    ['Aufzeichnungen', [['dueng', 'Düngung', 'spreader'], ['psm', 'Pflanzenschutz', 'sprayer'], ['tag', 'Arbeitstagebuch', 'book']]],
    ['Planung & Auswertung', [['nplan', 'Düngeplanung', 'calendar'], ['kost', 'Kosten und DB', 'chart'], ...(pachtSicht() ? [['pacht', 'Pacht', 'contract'] as [Tab, string, string]] : [])]],
    ...(LAND.foerderung || bio ? [['Prüfen', [...(LAND.foerderung ? [['oepul', LAND.foerderung.titel, 'check']] : []), ...(bio ? [['bio', 'Bio-Aufzeichnung', 'seed']] : [])]] as [string, [Tab, string, string][]]] : []),
  ]);
  // Filter Wirtschaftsweise (nur mit Bio-Flächen): je Schlag zum Zeitpunkt der Arbeit
  let wf = $state<'alle' | 'bio' | 'konv'>('alle');
  const passt = (fieldId: string, tag: string) => { if (!bio || wf === 'alle') return true; const f = F(fieldId); return !!f && istBio(f, tag.slice(0, 10)) === (wf === 'bio'); };
  const kontrolle = $derived(data.settings.kontrolle ?? null);
  let tab = $state<Tab>('dueng');
  let year = $state(new Date().getFullYear());
  // Sprung von „Heute“ (Jänner-Hinweis): go('ausw', 'napv8:<Jahr>') → Reiter Düngung, Jahr, zur Stickstoff-Bilanz
  $effect(() => {
    const f = nav.field;
    if (f?.startsWith('napv8:')) untrack(() => {
      tab = 'dueng'; year = Number(f.slice(6)); nav.field = null;
      tick().then(() => document.querySelector('.napv8')?.scrollIntoView({ block:'start' }));
    });
  });
  // Kontrollmappe: Düngung, Pflanzenschutz, Düngerecht-Hinweise und Förderprüfung hintereinander drucken, je Teil eine Seite
  let mappe = $state(false);
  async function printMappe() {
    mappe = true; await tick();
    if (isNative) {
      // Android-Druckdienst: die Seite muss so bleiben, bis der Druck fertig oder abgebrochen ist
      try { await printPage(`Kontrollmappe ${year}`); } catch (e: any) { say(e?.message ?? String(e)); }
      mappe = false; return;
    }
    const done = () => { mappe = false; removeEventListener('afterprint', done); };
    addEventListener('afterprint', done);
    printPage(`Kontrollmappe ${year}`);
  }
  const dmy = (s: string | null | undefined) => s ? s.slice(0, 10).split('-').reverse().join('.') : '–';
  // Berichte und Mappe: Schläge, die im Jahr bewirtschaftet wurden (schlaegeJahr) – ein später ausgeblendeter Schlag bleibt in früheren Jahren.
  // Nur Düngeplanung (kommende Ernte) und Heute/Karte nehmen die heute sichtbaren Schläge.
  const sj = $derived(schlaegeJahr(year));
  const begrRows = $derived(data.covers.filter(c => c.year === year).flatMap(c => { const f = F(c.fieldId); return f ? [{ c, f, p:Pr(c.productId) }] : []; }));
  const pRows = $derived(pUeber(year));
  // Bio-Teil: Zukäufe, Lager Anfang/Ende, Fruchtfolgeplan (letzte 5 Erntejahre + Planungsjahr)
  const zukaufJahr = $derived(data.zukauf.filter(z => z.at.startsWith(String(year))).sort((a, b) => a.at.localeCompare(b.at)));
  const lagerJahr = $derived(data.products.filter(p => p.stock != null && !p.hidden).map(p => {
    const anfang = lagerAm(p.id, `${year - 1}-12-31`) ?? 0, ende = lagerAm(p.id, `${year}-12-31`) ?? 0;
    const zu = data.zukauf.filter(z => z.productId === p.id && z.at.startsWith(String(year))).reduce((s, z) => s + z.menge, 0);
    return { p, anfang, ende, zu, ab:Math.round((anfang + zu - ende) * 100) / 100 };
  }));
  const ffJahre = $derived(Array.from({ length:6 }, (_, i) => Y - 5 + i));
  // Biodiversitätsflächen: Schläge mit Code DIV im Jahr, ihre Arbeiten des Jahres der Reihe nach
  const divRows = $derived(sj.filter(f => /\bDIV\b/.test(f.codes[year] ?? '')).map(f => ({ f,
    ms:data.measures.filter(m => m.at.startsWith(String(year)) && m.fields.some(x => x.fieldId === f.id)).sort((a, b) => a.at.localeCompare(b.at)) })));
  // Tierhaltung: Bestand, Lagerraum, Abgaben/Übernahmen des Jahres (null ohne Tierhaltung)
  const tj = $derived(tierJahr(year));
  /** Teile der Kontrollmappe – nur, was für den Betrieb zutrifft (Reihenfolge = Inhaltsverzeichnis) */
  const teile = $derived([
    { id:'dueng', titel:`Dünge-Aufzeichnung ${year}`, an:true },
    { id:'napv', titel:`${LAND.duengeRecht?.titel ?? ''}: Verbotszeiträume und Wirtschaftsdünger ${year}`, an:!!LAND.duengeRecht },
    { id:'napv8', titel:`Stickstoff-Aufzeichnung ${LAND.duengeRecht?.titel ?? ''} § 8 ${year}`, an:!!LAND.duengeRecht?.aufzeichnung },
    // Tierhaltung nur, wenn der Betrieb sie eingeschaltet hat (Länderpaket + Schalter unter Betrieb)
    { id:'tiere', titel:`Tierhaltung und Wirtschaftsdünger ${year}`, an:!!tj },
    { id:'psm', titel:`Pflanzenschutz-Aufzeichnung ${year}`, an:true },
    { id:'oepul', titel:`${LAND.foerderung?.titel ?? ''}-Prüfung · Antrag ${year}`, an:!!LAND.foerderung },
    { id:'begr', titel:`Begrünung von Ackerflächen (Anlage ${year})`, an:!!LAND.begruenung && begrRows.length > 0 },
    { id:'boden', titel:'Bodenuntersuchungen und Phosphor', an:!!LAND.boden && data.soils.length > 0 },
    { id:'div', titel:`Biodiversitätsflächen: Nutzung ${year}`, an:divRows.length > 0 },
    // Bio nur, wenn im gedruckten Jahr Bio- oder Umstellungsflächen bewirtschaftet wurden
    { id:'bio', titel:`Bio-Aufzeichnung ${year}`, an:bio && sj.some(f => wwAm(f, year).art !== 'konv') },
  ].filter(t => t.an));
  const lnHa = $derived(schlaegeJahr(year).reduce((s, f) => s + f.ha, 0));   // Schläge, die in diesem Jahr bewirtschaftet wurden
  const bioHa = $derived(bio ? sj.filter(f => istBio(f, `${year}-12-31`)).reduce((s, f) => s + f.ha, 0) : 0);
  // Kopf- und Fußzeile jeder Seite (CSS-Seitenränder; Seitenzahl vom Druckdienst)
  const cssStr = (s: string) => '"' + s.replace(/[\\"]/g, m => '\\' + m).replace(/[\n\r]/g, ' ') + '"';
  const seitenCss = $derived(`<style>@page { size:A4; margin:16mm 14mm 16mm;@top-left { content:${cssStr(`${data.settings.farm?.name ?? ''}${data.settings.farm?.nr ? ' · Betriebsnummer ' + data.settings.farm.nr : ''}`)}; font:9pt sans-serif; color:#555; }
    @top-right { content:${cssStr(`Kontrollmappe ${year}`)}; font:9pt sans-serif; color:#555; }
    @bottom-right { content:"Seite " counter(page) " von " counter(pages); font:9pt sans-serif; color:#555; } }</style>`);
  // Dateiname beim „Als PDF speichern“: Kontrollmappe <Jahr> bzw. Bericht und Jahr (wie die CSV)
  const druckTitel = () => mappe ? `Kontrollmappe ${year}`
    : `${GROUPS.flatMap(g => g[1]).find(t => t[0] === tab)?.[1] ?? 'Bericht'}${tab === 'oepul' ? '' : ' ' + (tab === 'kost' ? ky : tab === 'nplan' ? Y : year)}`
      .replace(/\s*[\\/:*?"<>|]+\s*/g, ' - ');   // ÖPUL / GLÖZ → ÖPUL - GLÖZ (kein / im Dateinamen)
  const druck = () => printPage(druckTitel()).catch((e: any) => say(e?.message ?? String(e)));
  const years = $derived([...new Set([new Date().getFullYear(), ...data.measures.map(m => +m.at.slice(0, 4))])].sort((a, b) => b - a));
  const Y = planungsjahr();
  let ky = $state(planungsjahr());
  // Kosten je Erntejahr: alle Schläge mit Arbeiten in diesem Jahr (auch später ausgeblendete)
  const kyears = $derived([...new Set(data.fields.flatMap(f => seasons(f).map(s => s.y)))].sort((a, b) => b - a));

  // Arbeiten des Jahres, je Schlag eine Zeile
  const inYear = $derived(data.measures.filter(m => m.at.startsWith(String(year))).sort((a, b) => a.at.localeCompare(b.at)));
  // Bio-Aufzeichnung: alles, was im Jahr auf Bio-/Umstellungsschlägen eingesetzt wurde
  const bioRows = $derived(inYear.filter(m => m.productId || m.bioOk?.length).flatMap(m => m.fields.filter(mf => { const f = F(mf.fieldId); return f && istBio(f, m.at.slice(0, 10)); })
    .map(mf => ({ m, mf, f:F(mf.fieldId)!, p:Pr(m.productId) }))));
  const inYearW = $derived(inYear.filter(m => m.fields.some(mf => passt(mf.fieldId, m.at))));
  // w: Werte der Arbeit (eingefroren am Tag der Arbeit, Stufe 16) – eine spätere Änderung am Mittel ändert die Aufzeichnung nicht
  const perField = (type: string) => inYear.filter(m => m.type === type).flatMap(m => m.fields.filter(mf => passt(mf.fieldId, m.at)).map(mf => ({ m, mf, f:F(mf.fieldId), p:Pr(m.productId), w:mittelWerte(m) })));

  const nrows = $derived(visibleFields().map(f => ({ f, n:nStatus(f) })));   // Planung: heute sichtbare Schläge
  const ntot = $derived(nrows.reduce((s, r) => s + (r.n.c && !r.n.none ? (r.n.offen ?? 0) * r.f.ha : 0), 0));

  // Pacht (nur Betriebsführer): Abrechnungsjahre und Summe für die Kosten-Tabelle
  const haOf = (id: string) => F(id)?.ha ?? 0;
  const pachtJahre = $derived.by(() => { const y = new Date().getFullYear(); return [y + 1, y, y - 1, y - 2]; });
  const mitPacht = $derived(pachtSicht() && data.pacht.length > 0);
  const krows = $derived(data.fields.filter(f => passt(f.id, `${ky}-06-30`)).flatMap(f => { const s = seasons(f).find(x => x.y === ky); return s ? [{ f, s }] : []; }));
  const kpacht = $derived(mitPacht ? krows.reduce((s, { f }) => s + feldPacht(f.id, ky, data.pacht, haOf).eur, 0) : 0);
  const ksum = $derived(krows.reduce((a, { f, s }) => ({ ha:a.ha + f.ha, mach:a.mach + s.mach, mat:a.mat + s.mat, rev:a.rev + s.rev }), { ha:0, mach:0, mat:0, rev:0 }));
  const use = $derived.by(() => {
    const u: Record<string, { n: number; ha: number; h: number; eur: number }> = {};
    for (const m of inYearW) { if (!m.toolId) continue; const k = measureCost(m), x = u[m.toolId] ??= { n:0, ha:0, h:0, eur:0 }; x.n++; x.ha += k.ha; x.h += k.std; x.eur += k.mach; }
    return Object.entries(u);
  });

  // Tabelle als CSV (Strichpunkt, Excel-tauglich)
  let box: HTMLDivElement;
  function csv() {
    const tables = [...box.querySelectorAll('table')];
    if (!tables.length) { say('Keine Tabelle zum Speichern'); return; }
    const q = (s: string) => /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    const text = tables.map(t => [...t.rows].map(r => [...r.cells].map(c => q(c.innerText.trim())).join(';')).join('\r\n')).join('\r\n\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + text], { type:'text/csv;charset=utf-8' }));
    a.download = `agraropen-${tab}-${tab === 'kost' ? ky : tab === 'nplan' ? Y : year}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
</script>

<svelte:head>{#if mappe}{@html seitenCss}{/if}</svelte:head>
<div class="view">
  <div class="vhead"><h1 class:noprint={mappe}>Berichte</h1>
    <div class="btnrow noprint"><button onclick={druck}><Icon name="doc" cls="s" /> Drucken / PDF</button><button onclick={csv}>CSV für Excel</button>
      <button class="cta sm" onclick={printMappe} title="Düngung, Pflanzenschutz, {LAND.duengeRecht ? LAND.duengeRecht.titel + ', ' : ''}{LAND.foerderung ? LAND.foerderung.titel + '-Prüfung' : ''} – je Teil eine Seite"><Icon name="book" /> Kontrollmappe {year}</button></div></div>
  <div class="rgroups noprint">
    {#each GROUPS as [g, ts]}
      <div class="rg" style="--n:{ts.length}"><h2 class="cap">{g}</h2>
        <div class="stabs" role="tablist">{#each ts as [k, n, i]}<button role="tab" aria-selected={tab === k} class:on={tab === k} onclick={() => tab = k}><Icon name={i} cls="s" /><span>{n}</span></button>{/each}</div></div>
    {/each}
  </div>
  {#if tab === 'dueng' || tab === 'psm' || tab === 'tag'}
    <div class="chips noprint">{#each years as y}<button class="chip" class:on={year === y} onclick={() => year = y}>{y}</button>{/each}</div>
  {:else if tab === 'kost'}
    <div class="chips noprint">{#each kyears as y}<button class="chip" class:on={ky === y} onclick={() => ky = y}>Ernte {y}</button>{/each}</div>
  {:else if tab === 'bio'}
    <div class="chips noprint">{#each years as y}<button class="chip" class:on={year === y} onclick={() => year = y}>{y}</button>{/each}</div>
  {:else if tab === 'pacht'}
    <div class="chips noprint">{#each pachtJahre as y}<button class="chip" class:on={year === y} onclick={() => year = y}>{y}</button>{/each}</div>
  {/if}
  {#if bio && (tab === 'dueng' || tab === 'psm' || tab === 'tag' || tab === 'kost')}
    <div class="chips noprint" role="group" aria-label="Wirtschaftsweise">{#each [['alle', 'Alle Schläge'], ['bio', 'Bio und Umstellung'], ['konv', 'Konventionell']] as [k, n]}<button class="chip" class:on={wf === k} onclick={() => wf = k as typeof wf}>{n}</button>{/each}</div>
  {/if}

  <div bind:this={box} style="display:contents">
  {#if mappe}
    <!-- Kontrollmappe: nur zum Drucken aufgebaut, danach wieder die normale Ansicht. Deckblatt, dann je Teil eine Seite -->
    {@render deckblatt()}
    {#each teile as t (t.id)}
      <div class="pbreak mteil">
        {#if t.id === 'dueng'}{@render duengPart()}
        {:else if t.id === 'napv'}{@render napvPart()}
        {:else if t.id === 'napv8'}{@render napv8Part()}
        {:else if t.id === 'tiere'}{@render tierePart()}
        {:else if t.id === 'psm'}{@render psmPart()}
        {:else if t.id === 'oepul'}<h2 class="cap">{LAND.foerderung?.titel}-Prüfung · Antrag {year}</h2><OepulCheck jahr={year} />
        {:else if t.id === 'begr'}{@render begrPart()}
        {:else if t.id === 'boden'}{@render bodenPart()}
        {:else if t.id === 'div'}{@render divPart()}
        {:else if t.id === 'bio'}{@render bioPart()}{/if}
      </div>
    {/each}
  {:else if tab === 'bio' && bio}
    {@render bioPart()}
  {:else if tab === 'oepul' && LAND.foerderung}
    <h2 class="cap printonly">{LAND.foerderung.titel}-Prüfung</h2>
    <OepulCheck />
  {:else if tab === 'nplan'}
    <h2 class="cap printonly">Düngeplanung Stickstoff · Ernte {Y}</h2>
    <p class="muted">Stickstoff für die Ernte {Y}, in kg N. Einen Schlag antippen für Ertragslage und Vorschlag.</p>
    <div class="tblw"><table><thead><tr><th>Schlag</th><th>Kultur</th><th class="r">ha</th><th class="r">erlaubt/ha</th><th class="r">gedüngt/ha</th><th class="r">offen/ha</th><th class="r">offen gesamt</th><th></th></tr></thead>
      <tbody>
        {#each nrows as { f, n } (f.id)}
          {@const ok = n.c && !n.none}
          <tr onclick={() => go('kartei', f.id)} style="cursor:pointer"><td>{f.name}</td><td>{#if n.c}{crop(n.c).name}{:else}<span class="muted">nicht gesetzt</span>{/if}</td><td class="r">{fmt(f.ha, 2)}</td>
            <td class="r">{ok ? fmt(n.erlaubt) : '–'}</td><td class="r">{ok ? fmt(n.gedüngt) : '–'}</td><td class="r">{#if ok}<b>{fmt(n.offen)}</b>{:else}–{/if}</td><td class="r">{ok ? fmt((n.offen ?? 0) * f.ha) : '–'}</td>
            <td>{#if n.ueber}<span class="warnc"><Icon name="warn" cls="s" /></span> über{/if}</td></tr>
        {/each}
        <tr class="sum"><td>Summe offen</td><td></td><td></td><td></td><td></td><td></td><td class="r">{fmt(ntot)}</td><td></td></tr>
      </tbody></table></div>
    <p class="muted" style="font-size:12.5px">{#if LAND.nRegeln}Obergrenze nach NAPV Anlage 3 Tab. 1 je Kultur und Ertragslage (Ertragslage beim Schlag), abzüglich Vorfrucht nach Abschnitt III; Wirtschaftsdünger jahreswirksam nach § 1 Abs. 2 Z 12. Grünland vereinfacht (Beispielwerte, nicht NAPV Abschnitt VI).{:else}Beispielwerte.{/if} Ohne Gewähr.</p>

  {:else if tab === 'dueng'}
    {@render duengPart()}
    {#if LAND.duengeRecht}{@render napvPart()}{/if}
    {#if LAND.duengeRecht?.aufzeichnung}{@render napv8Part()}{/if}
    <p class="muted" style="font-size:12.5px">Nährstoffgehalte laut Betriebsmittel, bei Gülle am besten aus der eigenen Analyse.</p>

  {:else if tab === 'psm'}
    {@render psmPart()}
    <div class="note noprint"><Icon name="doc" cls="s" /><span>Seit 1.1.2026 sind Pflanzenschutz-Aufzeichnungen elektronisch und maschinenlesbar zu führen (EU-Durchführungsverordnung 2023/564). Der passende Export kommt mit dem Länderpaket. Bis dahin gibt es die CSV-Datei.</span></div>
  {:else if tab === 'tag'}
    {@render tagPart()}
  {:else if tab === 'pacht' && pachtSicht()}
    {@render pachtPart()}
  {:else}
    {@render kostPart()}
  {/if}
  </div>
</div>

{#snippet duengPart()}
    {@const rows = perField('dueng')}
    <h2 class="cap printonly">Dünge-Aufzeichnung {year}</h2>
    <div class="tblw"><table><thead><tr><th>Datum</th><th>Schlag</th><th class="r">ha</th><th>Kultur</th><th>Dünger</th><th class="r">je ha</th><th class="r">gesamt</th><th class="r">N kg/ha</th><th class="r">davon anrechenbar</th><th class="r">P₂O₅</th><th class="r">K₂O</th></tr></thead>
      <tbody>{#each rows as { m, mf, f, p, w }}
        {#if p && w && m.rate}
          <tr><td>{fdt(m.at)}</td><td>{f?.name ?? '?'}</td><td class="r">{fmt(mf.ha, 2)}</td><td>{crop(mf.cropId).name}</td><td>{p.name}</td><td class="r">{rateStr(m.rate, p.unit)} {p.unit}</td>
            <td class="r">{rateStr(m.rate * mf.ha, p.unit)} {p.unit}</td><td class="r">{fmt(w.n * m.rate)}</td><td class="r">{fmt(w.n * m.rate * nWirksam(w))}</td><td class="r">{fmt(w.P * m.rate)}</td><td class="r">{fmt(w.K * m.rate)}</td></tr>
        {/if}
      {:else}<tr><td colspan="11" class="muted">Keine Düngung in {year}.</td></tr>{/each}
      {#if rows.some(x => x.w && x.m.rate)}
        {@const sN = rows.reduce((s, { m, mf, w }) => s + (w && m.rate ? w.n * m.rate * mf.ha : 0), 0)}
        {@const sW = rows.reduce((s, { m, mf, w }) => s + (w && m.rate ? w.n * m.rate * nWirksam(w) * mf.ha : 0), 0)}
        <tr class="sum"><td colspan="7">Summe N gesamt (kg, alle Schläge)</td><td class="r">{fmt(sN, 1)}</td><td class="r">{fmt(sW, 1)}</td><td></td><td></td></tr>
      {/if}</tbody></table></div>
{/snippet}

{#snippet begrPart()}
    <!-- ÖPUL-Begrünung: je Schlag Variante, Anlage, Umbruch, Mischung; dazu Anbau/Ernte der Hauptkultur aus den Arbeiten -->
    <div class="shead"><h2 class="cap">Begrünung von Ackerflächen · Anlage {year}</h2><button class="why noprint" onclick={() => warum('oepul-begruenung')}>ⓘ Warum?</button></div>
    <div class="tblw"><table><thead><tr><th>Schlag</th><th>Variante</th><th>angelegt</th><th>umgebrochen</th><th>Mischung</th><th class="r">kg/ha</th><th>Hauptkultur {year}: angebaut · geerntet</th><th>Folgekultur {year + 1}: angebaut</th></tr></thead>
      <tbody>{#each begrRows as { c, f, p }}
        <tr><td>{f.name}</td><td>{c.variant ?? 'ohne ÖPUL'}</td><td>{dmy(c.sown)}</td><td>{dmy(c.ended)}</td>
          <td>{p ? p.name : ''}{p?.mix.length ? ` (${p.mix.map(k => `${k.art} ${k.share} %`).join(', ')})` : ''}</td><td class="r">{c.rate != null ? fmt(c.rate, 1) : ''}</td>
          <td>{dmy(saatDatum(f, year))} · {dmy(ernteDatum(f, year))}</td><td>{dmy(saatDatum(f, year + 1))}</td></tr>
      {:else}<tr><td colspan="8" class="muted">Keine Begrünung mit Anlage {year} eingetragen.</td></tr>{/each}</tbody></table></div>
    <p class="muted" style="font-size:12px">„–“ = nicht eingetragen. Anbau und Ernte der Hauptkultur kommen aus den Säen- und Ernte-Arbeiten.</p>
{/snippet}

{#snippet bodenPart()}
    <!-- Bodenproben: letzte Probe je Schlag mit Gehaltsklassen; Phosphor über der Schwelle mit Bodenprobe als Bedarfsnachweis -->
    {@const R = LAND.boden!}
    <h2 class="cap">Bodenuntersuchungen · letzte Probe je Schlag</h2>
    <div class="tblw"><table><thead><tr><th>Schlag</th><th>Probe vom</th><th>Labor</th><th class="r">pH</th><th>P</th><th>K</th><th>Mg</th><th class="r">Humus</th></tr></thead>
      <tbody>{#each sj as f (f.id)}
        {@const s = letzteProbe(f)}
        {@const sw = s ? (s.schwere ?? (s.ton != null ? R.schwereAusTon(s.ton) : 'mittel')) : 'mittel'}
        {@const gr = crop(f.cur).grp === 'gl'}
        <tr><td>{f.name}</td>{#if s}<td>{dmy(s.at)}</td><td>{s.lab ?? ''}</td><td class="r">{s.ph != null ? fmt(s.ph, 1) : ''}</td>
          <td>{s.p != null ? `${fmt(s.p)} (${R.stufeP(s.p, gr)})` : ''}</td><td>{s.k != null ? `${fmt(s.k)} (${R.stufeK(s.k, sw, gr)})` : ''}</td>
          <td>{s.mg != null ? `${fmt(s.mg)} (${R.stufeMg(s.mg, sw)})` : ''}</td><td class="r">{s.humus != null ? fmt(s.humus, 1) + ' %' : ''}</td>
          {:else}<td colspan="7" class="muted">keine Bodenprobe eingetragen</td>{/if}</tr>
      {/each}</tbody></table></div>
    <p class="muted" style="font-size:12px">Werte in {R.einheit}, Gehaltsklasse in Klammern (A sehr niedrig … E sehr hoch).</p>
    {#if LAND.phosphor}
      {@const P = LAND.phosphor}
      <div class="shead"><h2 class="cap">Phosphor über {P.schwelle} {P.einheit} · Ernte {year}</h2><button class="why noprint" onclick={() => warum('phosphor')}>ⓘ Warum?</button></div>
      <div class="tblw"><table><thead><tr><th>Schlag</th><th>Gaben (mineralisch)</th><th class="r">Summe</th><th>Bodenprobe als Bedarfsnachweis</th></tr></thead>
        <tbody>{#each pRows as { f, erg, gaben } (f.id)}
          <tr><td>{f.name}</td><td>{gaben.map(g => `${dmy(g.datum)} ${g.mittel} ${fmt(g.p2o5Ha)}`).join(' · ')}</td><td class="r">{fmt(erg.summe)} {P.einheit}</td>
            <td class:warnc={!erg.probe}>{erg.probe ? `Probe vom ${dmy(erg.probe)}` : `FEHLT – keine Bodenuntersuchung der letzten ${P.probeMaxJahre} Jahre`}</td></tr>
        {:else}<tr><td colspan="4" class="muted">Kein Schlag über {P.schwelle} {P.einheit}.</td></tr>{/each}</tbody></table></div>
      <p class="muted" style="font-size:12px">{P.zeitraum}. Nach {P.quelle.titel} (Stand {P.quelle.stand}), ohne Gewähr. Die App rechnet je Schlag; die Regel gilt je Feldstück.</p>
    {/if}
{/snippet}

{#snippet divPart()}
    <!-- Biodiversitätsflächen (Code DIV im Mehrfachantrag): 1. und 2. Nutzung aus den eingetragenen Arbeiten; Termine werden nicht bewertet -->
    <div class="shead"><h2 class="cap">Biodiversitätsflächen · Nutzung {year}</h2><button class="why noprint" onclick={() => warum('oepul-ubb')}>ⓘ Warum?</button></div>
    <div class="tblw"><table><thead><tr><th>Schlag</th><th class="r">ha</th><th>1. Nutzung</th><th>2. Nutzung</th></tr></thead>
      <tbody>{#each divRows as { f, ms } (f.id)}
        <tr><td>{f.name}</td><td class="r">{fmt(f.ha, 2)}</td>
          {#each [0, 1] as i}<td class:warnc={!ms[i]}>{ms[i] ? `${dmy(ms[i].at)} · ${ms[i].name}` : 'keine Nutzung eingetragen'}</td>{/each}</tr>
      {/each}</tbody></table></div>
    <p class="muted" style="font-size:12px">Als Nutzung zählt jede Arbeit, die im Jahr auf dem Schlag eingetragen ist (z. B. Vorlage „Biodiversitätsfläche mähen/häckseln“). Ob die Termine den Auflagen entsprechen, prüft die App nicht.</p>
{/snippet}

{#snippet deckblatt()}
    <!-- Deckblatt: Betrieb, Jahr, Flächen, Kontrollstelle, Inhalt (nur gedruckt bzw. in der Vorschau) -->
    <section class="deck">
      <h1>Kontrollmappe {year}</h1>
      <div class="tblw"><table class="kv"><tbody>
        <tr><td>Betrieb</td><td><b>{data.settings.farm?.name ?? ''}</b></td></tr>
        {#if data.settings.farm?.nr}<tr><td>Betriebsnummer (LFBIS)</td><td>{data.settings.farm.nr}</td></tr>{/if}
        {#if data.settings.farm?.adresse}<tr><td>Adresse</td><td>{data.settings.farm.adresse}</td></tr>{/if}
        <tr><td>Jahr</td><td>{year}</td></tr>
        <tr><td>Landwirtschaftliche Nutzfläche</td><td>{fha(lnHa)}{bio ? ` · davon Bio und Umstellung ${fha(bioHa)}` : ''}</td></tr>
        {#if bio && (kontrolle?.name || kontrolle?.nr)}<tr><td>Bio-Kontrollstelle</td><td>{kontrolle.name ?? ''}{kontrolle.nr ? ` · ${kontrolle.nr}` : ''}</td></tr>{/if}
        <tr><td>Erstellt am</td><td>{new Date().toLocaleDateString('de-AT')} mit AgrarOpen</td></tr>
      </tbody></table></div>
      <h2 class="cap">Inhalt</h2>
      <ol class="toc">{#each teile as t (t.id)}<li>{t.titel}</li>{/each}</ol>
      <p class="muted" style="font-size:12px">Zusammengestellt aus den Aufzeichnungen der App, ohne Gewähr. Maßgeblich sind die Vorschriften und die Unterlagen des Betriebs.</p>
    </section>
{/snippet}

{#snippet napv8Part()}
    <!-- NAPV § 8: gesamtbetriebliche Aufzeichnung je Kalenderjahr (Bilanz in core/napvbilanz.ts) -->
    {@const b = napvJahr(year)}
    {@const A = LAND.duengeRecht?.aufzeichnung}
    <section class="napv8"><div class="shead"><h2 class="cap">Stickstoff-Aufzeichnung {LAND.duengeRecht?.titel} § 8 · {year}</h2>
      <button class="why noprint" onclick={() => warum('napv-aufzeichnung')}>ⓘ Warum?</button></div>
      {#if b.befreit}
        <div class="note"><Icon name="info" cls="s" /><span>Nicht aufzeichnungspflichtig, weil {b.befreit}.</span></div>
      {:else}
        {#if A}<p class="muted" style="font-size:12.5px">Abschließen bis {A.frist.split('-').reverse().join('.')}.{year + 1}, aufbewahren {A.aufbewahrungJahre} Jahre ab Ende {year}.</p>{/if}
        <div class="tblw"><table class="kv"><tbody>
          <tr><td>Landwirtschaftliche Nutzfläche gesamt</td><td class="r">{fmt(b.ln, 2)} ha</td></tr>
          <tr><td>davon mit stickstoffhältigen Düngemitteln gedüngt</td><td class="r">{fmt(b.lnGeduengt, 2)} ha</td></tr>
          <tr><td>N aus Wirtschaftsdünger (nach Stall-/Lagerverlust): am Betrieb angefallen</td><td class="r">{#if tierBestandFehlt(year)}<span class="neg">{bestandFehltText(year)}</span>{:else}{fmt(b.wd.anfall, 1)} kg{/if}</td></tr>
          <tr><td>… an andere Betriebe abgegeben</td><td class="r">{fmt(b.wd.abgabe, 1)} kg</td></tr>
          <tr><td>… von anderen Betrieben übernommen{#if !tj}<div class="muted" style="font-size:11.5px">ohne Tierhaltung: aller ausgebrachte Wirtschaftsdünger stammt von anderen Betrieben</div>{/if}</td><td class="r">{fmt(b.wd.uebernahme, 1)} kg</td></tr>
          <tr><td>… auf der eigenen Nutzfläche ausgebracht</td><td class="r">{fmt(b.wd.ausgebracht, 1)} kg</td></tr>
          <!-- § 8 Abs. 1 Z 3: getrennt nach Wirtschaftsdünger, organischem Dünger und Mineraldünger -->
          <tr><td>Ausgebrachter N aus Wirtschaftsdünger</td><td class="r">{fmt(b.ausgebracht.wd, 1)} kg</td></tr>
          <tr><td>Ausgebrachter N aus organischem Dünger (Kompost, Klärschlamm, Handelsdünger …)</td><td class="r">{fmt(b.ausgebracht.org, 1)} kg</td></tr>
          <tr><td>Ausgebrachter N aus Mineraldünger</td><td class="r">{fmt(b.ausgebracht.min, 1)} kg</td></tr>
          <tr class="sum"><td>Ausgebrachter N gesamt</td><td class="r">{fmt(b.ausgebracht.gesamt, 1)} kg</td></tr>
          <tr><td>davon jahreswirksam</td><td class="r">{fmt(b.jahreswirksam, 1)} kg</td></tr>
          <!-- organische Dünger ohne Art: zählen vorsichtig als Wirtschaftsdünger, jahreswirksamer Anteil ist nur eine Annahme -->
          {#each wdOhneArt(year) as p (p.id)}<tr><td colspan="2"><span class="neg">{p.name}: als Wirtschaftsdünger gezählt, jahreswirksamer N ist eine Annahme ({fmt((p.nEff ?? N_EFF_ORGANIC) * 100)} %). {ART_FESTLEGEN}.</span>
            {#if can.setup()}<button class="chip noprint" style="margin-left:6px" onclick={() => go('setup', 'prodedit:' + p.id)}>Art festlegen</button>{/if}</td></tr>{/each}
          <tr><td>Bewässerung und N aus Bewässerungswasser</td><td class="r muted">nicht erfasst – falls bewässert, ergänzen</td></tr>
          <tr><td>Bodenbearbeitung zur Erneuerung des Pflanzenbewuchses (§ 5 Abs. 2)</td><td class="r muted">nicht erfasst – falls durchgeführt, Schlag und Datum ergänzen</td></tr>
        </tbody></table></div>
        <h3 class="cap">Stickstoffbedarf der Kulturen (Ertragslage, Vorfrucht berücksichtigt)</h3>
        <div class="tblw"><table><thead><tr><th>Kultur</th><th class="r">Anbaufläche</th><th class="r">N-Bedarf</th></tr></thead>
          <tbody>{#each b.bedarf as x}<tr><td>{x.kultur}{#if x.vereinfacht}<div class="muted" style="font-size:11.5px">vereinfacht, nicht NAPV Abschnitt VI</div>{/if}</td><td class="r">{fmt(x.ha, 2)} ha</td><td class="r">{fmt(x.kg)} kg</td></tr>{/each}
          <!-- Kulturen ohne Richtwert nicht still weglassen: sonst fehlt Fläche, ohne dass man es merkt -->
          {#each b.ohneWert as x}<tr><td>{x.kultur}</td><td class="r">{fmt(x.ha, 2)} ha</td><td class="r muted">{x.kultur === 'nicht eingetragen' ? 'Kultur eintragen'
            : LAND.nRegeln ? 'nicht in NAPV Anlage 3 Tab. 1 – aus Fachliteratur ableiten' : 'kein Richtwert in der App – ergänzen'}</td></tr>{/each}
          {#if !b.bedarf.length && !b.ohneWert.length}<tr><td colspan="3" class="muted">Keine Kulturen für {year}.</td></tr>{/if}
          {#if b.bedarf.length}<tr class="sum"><td>Summe{b.ohneWert.length ? ' (Kulturen mit Richtwert)' : ''}</td><td></td><td class="r">{fmt(b.bedarfSumme)} kg</td></tr>{/if}</tbody></table></div>
        {#if LAND.nRegeln}<p class="muted" style="font-size:12px">Obergrenze nach NAPV Anlage 3 Tab. 1, Ertragslage je Schlag wie unten (Plan); abzüglich Vorfrucht nach Abschnitt III. Jahreswirksamer N aus Wirtschaftsdünger nach § 1 Abs. 2 Z 12.</p>{/if}
        <!-- Plan (Ertragslage, nach der gedüngt wurde) und Ist (Ernte) nebeneinander; die Ernte überschreibt den Plan nie -->
        <h3 class="cap">Ertragslage je Schlag: Plan und Ernte</h3>
        <div class="tblw"><table><thead><tr><th>Schlag</th><th>Kultur</th><th class="r">ha</th><th>Plan-Ertragslage</th><th class="r">Ernte</th><th>Beleg</th></tr></thead>
          <tbody>{#each b.ertrag as x}<tr><td>{x.feld}</td><td>{x.kultur}</td><td class="r">{fmt(x.ha, 2)}</td><td>{x.plan} <span class="muted">({x.bereich})</span></td>
            <td class="r">{x.tHa != null ? fmt(x.tHa, 1) + ' t/ha' : x.mengeFehlt ? '' : '–'}{#if x.t != null}<div class="muted" style="font-size:11.5px">{fmt(x.t, 1)} t</div>{/if}{#if x.mengeFehlt}<div class="neg" style="font-size:11.5px">Menge fehlt</div>{/if}</td>
            <td>{x.beleg ? (x.belegText || 'ja') : x.ueberMittel ? '' : '–'}{#if x.belegFehlt}<span class="neg">{LAND.nRegeln?.ernteBeleg}</span>{/if}{#if x.grund}<div class="muted" style="font-size:11.5px">{x.grund}</div>{/if}{#if x.unterPlan}<div class="muted" style="font-size:11.5px">Ernte unter dem Plan-Bereich (Info)</div>{/if}</td></tr>
          {:else}<tr><td colspan="6" class="muted">Keine Ackerschläge mit Ertragslage für {year}.</td></tr>{/each}</tbody></table></div>
        <p class="muted" style="font-size:12px">{tj ? 'Wirtschaftsdünger: Anfall aus dem Tierbestand (durchschnittliche Tierplätze × Anlage 4), Abgaben wie eingetragen, Übernahmen = Zukauf von Wirtschaftsdünger anderer Betriebe (Menge × N-Gehalt); ausgebracht = Düngungen mit Wirtschaftsdünger.' : 'Wirtschaftsdünger: ohne Tierhaltung in der App ist alles Ausgebrachte „übernommen“; der N-Gehalt beim Betriebsmittel gilt als Wert nach Stall- und Lagerverlust.'} Ohne Gewähr.</p>
      {/if}
    </section>
{/snippet}

{#snippet tierePart()}
    <!-- Tierhaltung: Bestand (Anlage 4), Lagerraum-Nachweis (§ 6, Anlage 1), Abgaben und Übernahmen (§ 8 Abs. 1 Z 2 lit. b) -->
    {@const T = LAND.tierhaltung!}
    {@const wd = wirtschaftsduengerN(year)}
    <section class="tiere"><h2 class="cap">Tierhaltung und Wirtschaftsdünger · {year}</h2>
      <h3 class="cap">Bestand (durchschnittliche Tierplätze) und Stickstoff-Anfall nach Stall- und Lagerverlust</h3>
      <div class="tblw"><table><thead><tr><th>Tierart</th><th>Entmistung</th><th class="r">Ø Plätze</th><th class="r">ohne Stall Okt.–Apr.</th><th class="r">kg N je Platz</th><th class="r">kg N</th>{#if tj!.rgve != null}<th class="r">RGVE</th>{/if}</tr></thead>
        <tbody>{#each tj!.rows as r (r.b.id)}<tr><td>{r.art.gruppe} – {r.art.name}</td><td>{r.art.haltung}</td><td class="r">{fmt(r.plaetze, r.plaetze % 1 ? 1 : 0)}</td>
          <td class="r">{r.weideMonate ? fmt(r.weideMonate, 1) + ' Mon.' : '–'}</td><td class="r">{fmt(r.art.nJahr, 2)}</td><td class="r">{fmt(r.n, 1)}</td>{#if tj!.rgve != null}<td class="r">{r.rgve != null ? fmt(r.rgve, 2) : '–'}</td>{/if}</tr>
        {:else}<tr><td colspan="6" class="muted">Für {year} ist kein Bestand eingetragen.</td></tr>{/each}
        <tr class="sum"><td>Stickstoff-Anfall am Betrieb</td><td></td><td></td><td></td><td></td><td class="r">{fmt(tj!.anfall, 1)} kg</td>{#if tj!.rgve != null}<td class="r">{fmt(tj!.rgve, 2)}</td>{/if}</tr></tbody></table></div>
      <h3 class="cap">Lagerraum für Wirtschaftsdünger (Bemessung nach Anlage 1)</h3>
      <div class="tblw"><table><thead><tr><th>Lagerart</th><th>Lager</th><th class="r">vorhanden m³</th><th class="r">Bedarf 6 Monate m³</th><th class="r">reicht</th><th class="r">nötig</th><th>Ergebnis</th></tr></thead>
        <tbody>{#each tj!.lager as l (l.art)}{@const ls = data.wdLager.filter(x => x.art === l.art)}
          <tr><td>{WD_NAME[l.art]}</td><td>{ls.map(x => `${x.name} (${x.art === 'festmist' ? `${fmt(x.flaeche ?? 0)} m² × ${fmt(x.hoehe ?? 0, 1)} m` : fmt(lagerM3(x)) + ' m³'})`).join(', ') || '–'}</td>
            <td class="r">{fmt(l.vorhandenM3, 1)}</td><td class="r">{fmt(l.m3, 1)}</td><td class="r">{l.monateVorhanden == null ? '–' : fmt(l.monateVorhanden, 1) + ' Mon.'}</td><td class="r">{l.monateNoetig} Mon.</td>
            <td>{#if l.ok === false}<b class="warnc">reicht nicht</b>{:else if l.ok}ausreichend{:else}–{/if}</td></tr>
        {:else}<tr><td colspan="7" class="muted">Kein Lager und kein Bedarf eingetragen.</td></tr>{/each}</tbody></table></div>
      <p class="muted" style="font-size:12px">{data.settings.wdNachweis === true ? 'Ausreichender Lagerraum über Kooperation, Güllebank oder Biogasanlage ist nachgewiesen (Vereinbarung 7 Jahre aufbewahren). ' : ''}{data.settings.wdFeldmiete === true ? 'Stallmist wird auf Feldmieten nach § 6 Abs. 7 zwischengelagert. ' : ''}Monate ohne Stallhaltung zwischen 1. Oktober und 1. April sind anteilig (je Monat ein Sechstel) abgezogen. Niederschlag und Reinigungswasser sind nicht enthalten.</p>
      <h3 class="cap">Abgaben von Wirtschaftsdünger</h3>
      <div class="tblw"><table><thead><tr><th>Datum</th><th>an Betrieb</th><th>Art</th><th class="r">Menge</th><th class="r">kg N</th><th>Beleg</th></tr></thead>
        <tbody>{#each abgabenJahr(year) as a (a.id)}<tr><td>{dmy(a.at)}</td><td>{a.an ?? '–'}</td><td>{a.art && a.art !== 'sonst' ? WD_NAME[a.art] : a.art ? 'Sonstiges' : '–'}</td>
          <td class="r">{a.menge != null ? fmt(a.menge) + ' ' + (a.einheit ?? '') : '–'}</td><td class="r">{fmt(a.nKg, 1)}</td><td>{belegText(a.beleg, anhangZahl('wd_abgabe', a.id)) || '–'}</td></tr>
        {:else}<tr><td colspan="6" class="muted">Keine Abgaben.</td></tr>{/each}</tbody></table></div>
      <h3 class="cap">Übernahmen von anderen Betrieben</h3>
      <div class="tblw"><table><thead><tr><th>Datum</th><th>von</th><th>Wirtschaftsdünger</th><th class="r">Menge</th><th class="r">kg N</th><th>Beleg</th></tr></thead>
        <tbody>{#each uebernahmenJahr(year) as u (u.z.id)}<tr><td>{dmy(u.z.at)}</td><td>{u.z.lieferant ?? '–'}</td><td>{u.p.name}</td><td class="r">{fmt(u.z.menge)} {u.p.unit}</td><td class="r">{fmt(u.nKg, 1)}</td><td>{belegText(u.z.beleg, anhangZahl('zukauf', u.z.id)) || '–'}</td></tr>
        {:else}<tr><td colspan="6" class="muted">Keine Übernahmen.</td></tr>{/each}</tbody></table></div>
      {#if wd.max != null}
        <div class="tblw"><table class="kv"><tbody>
          <tr><td>Wirtschaftsdünger-Stickstoff: Anfall {fmt(wd.bilanz.anfall, 1)} − Abgabe {fmt(wd.bilanz.abgabe, 1)} + Übernahme {fmt(wd.bilanz.uebernahme, 1)}</td><td class="r">{fmt(wd.kg, 1)} kg</td></tr>
          <tr class="sum"><td>je ha landwirtschaftlich genutzte Fläche ({fmt(wd.ln, 2)} ha) – Grenze {wd.max} kg</td><td class="r">{fmt(wd.ha, 1)} kg N/ha{wd.ha > wd.max ? ' – überschritten' : ''}</td></tr>
        </tbody></table></div>
        {#if T.hoechstmenge.naeherung}{@const n = T.hoechstmenge.naeherung}
          <div class="note"><Icon name="info" cls="s" /><span>{n.text}. <button class="why noprint" onclick={() => warum(n.warum)}>ⓘ Warum?</button></span></div>
        {/if}
      {/if}
      <p class="muted" style="font-size:12px">Werte nach {T.quellen[0].titel} und {T.quellen[1].titel}; {T.hoechstmenge.text}. Vorschau, ohne Gewähr.</p>
    </section>
{/snippet}

{#snippet napvPart()}
    {@const rows = perField('dueng')}
    {#if LAND.duengeRecht}
      {@const R = LAND.duengeRecht}
      {@const wd = wirtschaftsduengerN(year)}
      {@const zuViel = wd.max != null && wd.ha > wd.max}
      {@const bad =rows.flatMap(({ m, mf }) => duengeHinweise(m.productId, m.rate, m.at, [mf.fieldId]).map(x => ({ m, ...x })))}
      <section><div class="shead"><h2 class="cap">{R.titel} · {year}</h2><button class="why noprint" onclick={() => warum('napv')}>ⓘ Warum?</button></div>
        <div class="list">
          <div class="row"><Icon name={zuViel || wd.bestandFehlt ? 'warn' : 'check'} cls="s" />
            <div class="main"><div class="t1">Stickstoff aus Wirtschaftsdünger</div>
              <div class="t2">{fmt(wd.kg)} kg N auf {fha(wd.ln)} = {fmt(wd.ha)} kg N je ha und Jahr{wd.max != null ? ` · Grenze ${wd.max} kg` : ''}. {tj ? `Gerechnet aus dem Tierbestand: Anfall ${fmt(wd.bilanz.anfall)} − Abgabe ${fmt(wd.bilanz.abgabe)} + Übernahme ${fmt(wd.bilanz.uebernahme)} kg N.` : 'Gerechnet mit dem Gesamt-N der ausgebrachten Wirtschaftsdünger.'}
                {#if tj && LAND.tierhaltung?.hoechstmenge.naeherung}{@const n = LAND.tierhaltung.hoechstmenge.naeherung}{n.text}. <button class="why noprint" onclick={() => warum(n.warum)}>ⓘ Warum?</button>{/if}</div></div>
            <!-- Tierhaltung ohne Bestand im Jahr: Anfall unbekannt – nie „passt“ -->
            <div class="end"><b class={zuViel ? 'neg' : wd.bestandFehlt ? 'warnc' : 'pos'}>{zuViel ? 'zu viel' : wd.bestandFehlt ? bestandFehltText(year) : 'passt'}</b></div></div>
          {#each bad as x}
            <div class="row"><Icon name="warn" cls="s" /><div class="main"><div class="t1">{fdt(x.m.at)} · {x.field} · {Pr(x.m.productId)?.name}</div><div class="t2">{x.text}</div></div></div>
          {:else}<div class="row"><Icon name="check" cls="s" /><div class="main"><div class="t1">Verbotszeiträume, Herbst-Höchstmenge und Gabenteilung eingehalten</div></div></div>{/each}
        </div>
        <p class="muted" style="font-size:12px">Nach {R.quelle.titel}, ohne Gewähr. Nicht geprüft: gefrorene, schneebedeckte oder wassergesättigte Böden und Abstände zu Gewässern.</p>
      </section>
    {/if}
{/snippet}

{#snippet psmPart()}
    {@const rows = psmZeilen(inYear, passt)}
    <h2 class="cap printonly">Pflanzenschutz-Aufzeichnung {year}</h2>
    <div class="tblw"><table><thead><tr><th>Datum, Uhrzeit</th><th>Schlag</th><th class="r">ha</th><th>Kultur</th><th>Mittel</th><th>Reg.-Nr.</th><th class="r">je ha</th><th class="r">gesamt</th><th class="r">Wasser/ha</th><th>BBCH</th><th>Anwender</th><th>Wetter</th></tr></thead>
      <tbody>{#each rows as { m, mf, p }}
        {@const f = F(mf.fieldId)}
        {#if m.rate}
          <tr><td>{fdt(m.at)}</td><td>{f?.name ?? '?'}</td><td class="r">{fmt(mf.ha, 2)}</td><td>{crop(mf.cropId).name}</td><td>{p.name}</td><td>{p.regNr ?? ''}</td><td class="r">{rateStr(m.rate, p.unit)} {p.unit}</td>
            <td class="r">{rateStr(m.rate * mf.ha, p.unit)} {p.unit}</td><td class="r">{m.water ? fmt(m.water) + ' l' : ''}</td><td>{m.bbch ?? ''}</td><td>{m.person ?? ''}</td>
            <td>{m.weather ? `${fmt(m.weather.wind, 1)} m/s, ${fmt(m.weather.temp)} °C, ${fmt(m.weather.rh)} %` : ''}</td></tr>
        {/if}
      {:else}<tr><td colspan="12" class="muted">Kein Pflanzenschutz in {year}.</td></tr>{/each}</tbody></table></div>
{/snippet}

{#snippet bioPart()}
    <!-- Bio-Aufzeichnung: Umstellungsstand je Schlag, eingesetzte Betriebsmittel mit Bio-Status, Saatgut-Herkunft, bestätigte Warnungen -->
    <h2 class="cap printonly">Bio-Aufzeichnung {year}</h2>
    {#if kontrolle?.name || kontrolle?.nr}<p>Kontrollstelle: <b>{kontrolle.name ?? ''}</b>{kontrolle.nr ? ` · Kontrollnummer ${kontrolle.nr}` : ''}</p>{/if}
    <div class="shead noprint"><h2 class="cap">Umstellungsstand je Schlag · Ende {year}</h2><button class="why" onclick={() => warum('umstellung')}>ⓘ Warum?</button></div>
    <div class="tblw"><table><thead><tr><th>Schlag</th><th class="r">ha</th><th>Stand</th><th>Umstellung seit</th><th>Bio ab</th></tr></thead>
      <tbody>{#each sj.filter(f => f.ww.some(e => e.art !== 'konv')) as f (f.id)}
        {@const s = bioStand(f, `${year}-12-31`)}{@const w = wwAm(f, year)}
        <tr><td>{f.name}</td><td class="r">{fmt(f.ha, 2)}</td><td>{standName(s.stand)}</td><td>{w.beginn ? w.beginn.split('-').reverse().join('.') : ''}</td><td>{s.bioAb ? s.bioAb.split('-').reverse().join('.') : ''}</td></tr>
      {/each}</tbody></table></div>
    <h2 class="cap">Eingesetzte Betriebsmittel auf Bio- und Umstellungsflächen · {year}</h2>
    <div class="tblw"><table><thead><tr><th>Datum</th><th>Schlag</th><th>Arbeit</th><th>Betriebsmittel</th><th class="r">je ha</th><th>für Bio zugelassen</th><th>Saatgut-Herkunft / Genehmigung</th><th>Begründung</th></tr></thead>
      <tbody>{#each bioRows as { m, f, p }}
        {@const lot = p?.lots.find(l => l.id === m.lot)}
        <tr><td>{fdt(m.at)}</td><td>{f.name}</td><td>{m.name}</td><td>{p?.name ?? ''}</td><td class="r">{p && m.rate ? `${rateStr(m.rate, p.unit)} ${p.unit}` : ''}</td>
          <td>{#if p && p.kind !== 'saat'}{p.bio ? 'ja' + (p.bioSrc ? ` (${p.bioSrc})` : '') : 'nein / nicht eingetragen'}{/if}</td>
          <td>{#if p?.kind === 'saat'}{lot?.herkunft === 'bio' ? 'Bio' : lot?.herkunft === 'umst' ? 'Umstellungsware' : lot?.herkunft === 'konv' ? 'konventionell' : 'nicht eingetragen'}{lot?.ausnahme?.nr ? ` · Genehmigung ${lot.ausnahme.nr}${lot.ausnahme.datum ? ' vom ' + lot.ausnahme.datum.split('-').reverse().join('.') : ''}` : ''}{/if}</td>
          <td>{(m.bioOk ?? []).map(x => `${x.text} – ${x.grund}`).join(' · ')}</td></tr>
      {:else}<tr><td colspan="8" class="muted">Keine Betriebsmittel auf Bio- oder Umstellungsflächen in {year}.</td></tr>{/each}</tbody></table></div>
    <p class="muted" style="font-size:12.5px">„Für Bio zugelassen“ ist, was beim Betriebsmittel eingetragen ist – die App prüft keine Listen. Maßgeblich sind Verordnung und Kontrollstelle. <button class="link noprint" onclick={() => warum('bio-kontrolle')}>ⓘ Warum?</button></p>

    <!-- Zukauf, Lager und Fruchtfolgeplan (Aufzeichnungen für die Bio-Kontrolle: Kauf, Lagerung, Art, Menge, Verwendung) -->
    <h2 class="cap">Zukauf von Betriebsmitteln · {year}</h2>
    <div class="tblw"><table><thead><tr><th>Datum</th><th>Betriebsmittel</th><th class="r">Menge</th><th>Lieferant</th><th>Beleg</th><th>Bio-Zertifikat</th><th>Notiz</th></tr></thead>
      <tbody>{#each zukaufJahr as z (z.id)}
        {@const p = Pr(z.productId)}
        <tr><td>{dmy(z.at)}</td><td>{p?.name ?? ''}{z.lotId ? ` (Partie ${p?.lots.find(l => l.id === z.lotId)?.name ?? ''})` : ''}</td><td class="r">{fmt(z.menge, z.menge % 1 ? 2 : 0)} {p?.unit ?? ''}</td>
          <td>{z.lieferant ?? ''}</td><td>{belegText(z.beleg, anhangZahl('zukauf', z.id))}</td><td>{z.bioZert === true ? 'liegt vor' : z.bioZert === false ? 'nein' : ''}</td><td>{z.note ?? ''}</td></tr>
      {:else}<tr><td colspan="7" class="muted">Keine Zukäufe in {year} eingetragen.</td></tr>{/each}</tbody></table></div>
    <h2 class="cap">Lagerstand je Betriebsmittel · Beginn und Ende {year}</h2>
    <div class="tblw"><table><thead><tr><th>Betriebsmittel</th><th class="r">1.1.{year}</th><th class="r">Zukauf</th><th class="r">Verbrauch</th><th class="r">31.12.{year}</th></tr></thead>
      <tbody>{#each lagerJahr as l (l.p.id)}
        <tr><td>{l.p.name}</td><td class="r">{fmt(l.anfang)} {l.p.unit}</td><td class="r">{fmt(l.zu)}</td><td class="r">{fmt(l.ab)}</td><td class="r">{fmt(l.ende)} {l.p.unit}</td></tr>
      {:else}<tr><td colspan="5" class="muted">Kein Betriebsmittel mit Lager.</td></tr>{/each}</tbody></table></div>
    <p class="muted" style="font-size:12px">Zurückgerechnet vom heutigen Lagerstand mit Zukäufen und Arbeiten – Inventur und Abweichungen selbst ergänzen.</p>
    <h2 class="cap">Fruchtfolgeplan · Bio- und Umstellungsschläge</h2>
    <div class="tblw"><table><thead><tr><th>Schlag</th>{#each ffJahre as y}<th>{y}</th>{/each}</tr></thead>
      <tbody>{#each sj.filter(f => f.ww.some(e => e.art !== 'konv')) as f (f.id)}
        <tr><td>{f.name}</td>{#each ffJahre as y}{@const s = bioStand(f, `${y}-12-31`).stand}<td>{f.rot[y] ? crop(f.rot[y]).short : '–'}<br><small class="muted">{s === 'konv' ? 'konv.' : s === 'bio' ? 'Bio' : 'Umst.'}</small></td>{/each}</tr>
      {/each}</tbody></table></div>
    <p class="muted" style="font-size:12px">Die Vorsorge-Checkliste und die Formulare der Kontrollstelle gehören zur Bio-Kontrolle dazu – bitte die aktuellen Unterlagen der eigenen Kontrollstelle verwenden.</p>
{/snippet}

{#snippet tagPart()}
    <h2 class="cap printonly">Arbeitstagebuch {year}</h2>
    <div class="tblw"><table><thead><tr><th>Datum</th><th>Arbeit</th><th>Schläge</th><th class="r">ha</th><th>Traktor</th><th>Gerät</th><th class="r">Std.</th><th>Person</th><th class="r">Kosten</th><th>Notiz</th></tr></thead>
      <tbody>{#each [...inYearW].reverse() as m (m.id)}
        {@const k = measureCost(m)}
        <tr><td>{fdt(m.at)}</td><td>{m.name || TYPES[m.type as TypeKey]?.n}</td><td>{m.fields.map(x => F(x.fieldId)?.name).filter(Boolean).join(', ')}</td><td class="r">{fmt(k.ha, 2)}</td>
          <td>{M(m.machineId)?.name ?? ''}</td><td>{G(m.toolId)?.name ?? ''}</td><td class="r">{fmt(k.std, 1)}</td><td>{m.person ?? ''}</td><td class="r">{feur(k.mach + k.mat)}</td><td>{m.note ?? ''}</td></tr>
      {:else}<tr><td colspan="10" class="muted">Keine Arbeiten in {year}.</td></tr>{/each}</tbody></table></div>
{/snippet}

{#snippet pachtPart()}
    {@const a = abrechnung(data.pacht, year, haOf, data.pachtZahlung)}
    <h2 class="cap printonly">Pachtabrechnung {year}</h2>
    <!-- Handy (bis 600 px): je Vertrag eine Karte, kein seitliches Wischen. PC und Druck: Tabelle -->
    <div class="handy">
      {#each a.gruppen as g (g.verpaechter)}
        {#each g.vertraege as v (v.p.id)}
          <div class="card pk">
            <div class="pkk"><b>{g.verpaechter}</b><span class="num pkb">{feur(v.betrag)}</span></div>
            <div class="muted pks">{v.p.fields.map(id => F(id)?.name).filter(Boolean).join(', ') || '–'}{v.p.grundstuecke ? ' · ' + v.p.grundstuecke : ''}</div>
            {#if v.hinweis}<div class="muted pks">{v.hinweis}</div>{/if}
            <div class="pks">{fmt(v.ha, 2)} ha · {v.p.zins == null ? 'Pachtzins fehlt' : feur(v.p.zins) + (v.p.zinsArt === 'ha' ? '/ha' : ' pauschal')}{v.monate < 12 ? ` · ${v.monate} von 12 Monaten` : ''}{v.p.faellig ? ' · fällig ' + v.p.faellig : ''}</div>
            <div class="btnrow">{#if v.zahlung?.bezahltAm}<span class="ok pks">bezahlt am {dmy(v.zahlung.bezahltAm)}</span><button class="link" onclick={() => setBezahlt(v.p.id, year, v.betrag, null)}>zurücknehmen</button>
              {:else}<button class="chip" onclick={() => setBezahlt(v.p.id, year, v.betrag, new Date().toLocaleDateString('sv-SE'))}>bezahlt</button>{/if}</div>
          </div>
        {/each}
        {#if g.vertraege.length > 1}<div class="pksum"><span>Summe {g.verpaechter}</span><b class="num">{feur(g.summe)}</b></div>{/if}
      {:else}<p class="muted">Keine Pachtverträge für {year}.</p>{/each}
      {#if a.gruppen.length}<div class="pksum gesamt"><span>Summe {year} · {fmt(a.ha, 2)} ha</span><b class="num">{feur(a.summe)}</b></div>{/if}
    </div>
    <div class="tblw pc"><table><thead><tr><th>Verpächter</th><th>Schläge / Grundstücke</th><th class="r">Fläche</th><th class="r">Pachtzins</th><th class="r">Monate</th><th class="r">Betrag {year}</th><th>fällig</th><th>bezahlt</th></tr></thead>
      <tbody>
        {#each a.gruppen as g (g.verpaechter)}
          {#each g.vertraege as v, i (v.p.id)}
            <tr><td>{i === 0 ? g.verpaechter : ''}</td>
              <td>{v.p.fields.map(id => F(id)?.name).filter(Boolean).join(', ') || '–'}{#if v.p.grundstuecke}<div class="muted" style="font-size:11.5px">{v.p.grundstuecke}</div>{/if}{#if v.hinweis}<div class="muted" style="font-size:11.5px">{v.hinweis}</div>{/if}</td>
              <td class="r">{fmt(v.ha, 2)} ha</td><td class="r">{v.p.zins == null ? '–' : feur(v.p.zins) + (v.p.zinsArt === 'ha' ? '/ha' : ' pausch.')}</td>
              <td class="r">{v.monate}</td><td class="r">{feur(v.betrag)}</td><td>{v.p.faellig ?? ''}</td>
              <td>{#if v.zahlung?.bezahltAm}{dmy(v.zahlung.bezahltAm)}{#if v.zahlung.betrag != null && Math.abs(v.zahlung.betrag - v.betrag) > .005}<div class="muted" style="font-size:11.5px">{feur(v.zahlung.betrag)}</div>{/if}
                  <button class="link noprint" onclick={() => setBezahlt(v.p.id, year, v.betrag, null)}>zurücknehmen</button>
                {:else}<button class="chip noprint" onclick={() => setBezahlt(v.p.id, year, v.betrag, new Date().toLocaleDateString('sv-SE'))}>bezahlt</button>{/if}</td></tr>
          {/each}
          {#if g.vertraege.length > 1}<tr class="sum"><td></td><td>Summe {g.verpaechter}</td><td class="r">{fmt(g.ha, 2)} ha</td><td></td><td></td><td class="r">{feur(g.summe)}</td><td></td><td></td></tr>{/if}
        {:else}<tr><td colspan="8" class="muted">Keine Pachtverträge für {year}.</td></tr>{/each}
        {#if a.gruppen.length}<tr class="sum"><td>Summe</td><td></td><td class="r">{fmt(a.ha, 2)} ha</td><td></td><td></td><td class="r">{feur(a.summe)}</td><td></td><td></td></tr>{/if}
      </tbody></table></div>
    <p class="muted" style="font-size:12.5px">Betrag = Pachtzins je ha × Vertragsfläche (ohne Vertragsfläche: Summe der Schläge) oder pauschal. Beginnt oder endet ein Vertrag im Jahr, zählt er anteilig nach Monaten: Beginn- und Endmonat zählen voll. Ohne Gewähr – maßgeblich ist der Vertrag.</p>
{/snippet}

{#snippet kostPart()}
    <h2 class="cap printonly">Kosten und Deckungsbeitrag · Ernte {ky}</h2>
    <!-- Pacht (nur Betriebsführer): Fixkosten rechts vom DB – zählt nicht in den Deckungsbeitrag -->
    <!-- Handy: je Schlag eine Karte wie in der Schlagkartei (Anbau, Kosten und DB), Pacht und „nach Pacht“ unter dem DB -->
    <div class="handy">
      {#each krows as { f, s } (f.id)}
        {@const pa = mitPacht ? feldPacht(f.id, ky, data.pacht, haOf).eur : 0}
        <button class="card kk" onclick={() => go('kartei', f.id)}>
          <div class="pkk"><b>{f.name}</b><span class="muted">{crop(s.c).name} · {fmt(f.ha, 2)} ha</span></div>
          <div class="kv">
            <div><small>Maschinen</small><b>{feur(s.mach / f.ha)}</b><span class="muted"> /ha</span></div>
            <div><small>Mittel</small><b>{feur(s.mat / f.ha)}</b><span class="muted"> /ha</span></div>
            {#if s.yld}<div><small>Erlös</small><b>{feur(s.rev / f.ha)}</b><span class="muted"> /ha</span></div>
              <div><small>DB</small><b class={s.db >= 0 ? 'pos' : 'neg'}>{feur(s.db / f.ha)}</b><span class="muted"> /ha</span></div>
            {:else}<div><small>DB</small><b class="muted">läuft</b></div>{/if}
          </div>
          {#if pa}<div class="pks kp">Pacht <b class="num">{feur(pa / f.ha)}</b>/ha{#if s.yld} · nach Pacht <b class="num {s.db - pa >= 0 ? 'pos' : 'neg'}">{feur((s.db - pa) / f.ha)}</b>/ha{/if}</div>{/if}
        </button>
      {:else}<p class="muted">Keine Arbeiten für die Ernte {ky}.</p>{/each}
      {#if ksum.ha}<div class="card kk"><div class="pkk"><b>Summe, in € gesamt</b><span class="muted">{fmt(ksum.ha, 2)} ha</span></div>
        <div class="kv"><div><small>Maschinen</small><b>{feur(ksum.mach)}</b></div><div><small>Mittel</small><b>{feur(ksum.mat)}</b></div>
          {#if ksum.rev}<div><small>Erlös</small><b>{feur(ksum.rev)}</b></div><div><small>DB</small><b>{feur(ksum.rev - ksum.mach - ksum.mat)}</b></div>{/if}</div>
        {#if mitPacht && kpacht}<div class="pks kp">Pacht <b class="num">{feur(kpacht)}</b>{#if ksum.rev} · nach Pacht <b class="num">{feur(ksum.rev - ksum.mach - ksum.mat - kpacht)}</b>{/if}</div>{/if}</div>{/if}
    </div>
    <div class="tblw pc"><table><thead><tr><th>Schlag</th><th>Kultur</th><th class="r">ha</th><th class="r">Maschinen €/ha</th><th class="r">Mittel €/ha</th><th class="r">Erlös €/ha</th><th class="r">DB €/ha</th>
        {#if mitPacht}<th class="r">Pacht €/ha</th><th class="r">nach Pacht €/ha</th>{/if}</tr></thead>
      <tbody>
        {#each krows as { f, s } (f.id)}
          {@const pa = mitPacht ? feldPacht(f.id, ky, data.pacht, haOf).eur : 0}
          <tr onclick={() => go('kartei', f.id)} style="cursor:pointer"><td>{f.name}</td><td>{crop(s.c).name}</td><td class="r">{fmt(f.ha, 2)}</td><td class="r">{feur(s.mach / f.ha)}</td><td class="r">{feur(s.mat / f.ha)}</td>
            <td class="r">{s.yld ? feur(s.rev / f.ha) : '–'}</td><td class="r">{s.yld ? feur(s.db / f.ha) : 'läuft'}</td>
            {#if mitPacht}<td class="r">{pa ? feur(pa / f.ha) : '–'}</td><td class="r">{s.yld ? feur((s.db - pa) / f.ha) : ''}</td>{/if}</tr>
        {:else}<tr><td colspan={mitPacht ? 9 : 7} class="muted">Keine Arbeiten für die Ernte {ky}.</td></tr>{/each}
        {#if ksum.ha}<tr class="sum"><td>Summe</td><td></td><td class="r">{fmt(ksum.ha, 2)}</td><td class="r">{feur(ksum.mach)}</td><td class="r">{feur(ksum.mat)}</td><td class="r">{ksum.rev ? feur(ksum.rev) : '–'}</td><td class="r">{ksum.rev ? feur(ksum.rev - ksum.mach - ksum.mat) : ''}</td>
          {#if mitPacht}<td class="r">{kpacht ? feur(kpacht) : '–'}</td><td class="r">{ksum.rev ? feur(ksum.rev - ksum.mach - ksum.mat - kpacht) : ''}</td>{/if}</tr>{/if}
      </tbody></table></div>
    {#if mitPacht && kpacht}<p class="muted" style="font-size:12.5px">Pacht als Fixkosten neben dem DB (zählt nicht in den Deckungsbeitrag): Jahr {ky}, je Vertrag nach Schlagfläche verteilt. Abrechnung je Verpächter unter „Pacht“.</p>{/if}
    <h2 class="cap">Geräteeinsatz {year}</h2>
    <div class="tblw"><table><thead><tr><th>Gerät</th><th class="r">Einsätze</th><th class="r">ha</th><th class="r">Stunden</th><th class="r">Kosten inkl. Traktor</th></tr></thead>
      <tbody>{#each use as [id, u] (id)}<tr><td>{G(id)?.name}</td><td class="r">{u.n}</td><td class="r">{fmt(u.ha, 2)}</td><td class="r">{fmt(u.h, 1)}</td><td class="r">{feur(u.eur)}</td></tr>
      {:else}<tr><td colspan="5" class="muted">Keine Geräteeinsätze in {year}.</td></tr>{/each}</tbody></table></div>
    <p class="muted" style="font-size:12.5px">Es zählen nur die erfassten Arbeiten. Summen in €, gesamt. Kostensätze aus Einrichten → Maschinen, Preise aus Betriebsmittel und Kulturen.</p>
{/snippet}

<style>
  /* drei Gruppen nebeneinander (PC), am Handy untereinander */
  .rgroups { display:flex; flex-wrap:wrap; gap:10px 14px; }
  .rg { flex:var(--n) 1 calc(var(--n) * 110px); display:flex; flex-direction:column; gap:6px; min-width:0; }
  .deck { gap:14px; }
  .deck h1 { font-size:28px; }
  .toc { margin:0; padding-left:1.4em; display:flex; flex-direction:column; gap:4px; }
  @media (max-width:899px) { .rg { flex-basis:100%; } .rg .stabs { grid-template-columns:repeat(3, minmax(0, 1fr)); } }
  /* Pacht und Kosten: am Handy Karten (kein seitliches Wischen), am PC und im Druck die Tabelle */
  .handy { display:none; flex-direction:column; gap:8px; }
  @media (max-width:600px) { .handy { display:flex; } .pc { display:none; } }
  @media print { .handy { display:none !important; } .pc { display:block !important; } }
  .pk, .kk { gap:6px; padding:12px; }
  .kk { text-align:left; color:inherit; font:inherit; }
  .pkk { display:flex; justify-content:space-between; align-items:baseline; gap:8px; flex-wrap:wrap; }
  .pkb { font-size:20px; font-weight:700; }
  .pks { font-size:13px; }
  .kp { border-top:1px dashed var(--line); padding-top:6px; }
  .ok { color:var(--ok); }
  .pksum { display:flex; justify-content:space-between; padding:4px 12px; font-size:14px; }
  .pksum.gesamt { font-size:16px; border-top:2px solid var(--line); padding-top:8px; }
</style>
