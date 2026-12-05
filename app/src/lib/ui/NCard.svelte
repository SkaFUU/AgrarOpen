<script lang="ts">
  // Düngebedarf Stickstoff eines Schlags mit Vorschlag und „Als Auftrag planen“
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import { data, crop, type Field } from '../data.svelte';
  import { nStatus, nProducts, nMenge, ohneZuordnung, ueberMittelGrund, UEBER_MITTEL_GRUND } from '../logic';
  import { istBio } from '../bio.svelte';
  import { LAND } from '../laender/index';
  import { addPlan, setYieldLevel } from '../actions';
  import { N_EFF_ORGANIC } from '../laender/at';
  import { fdate, fha, fmt, isoDate, rateStr, totStr } from '../fmt';
  import { say, go } from '../nav.svelte';
  import { warum } from '../auflagen';
  import { can } from '../sync/sync.svelte';

  let { f }: { f: Field } = $props();
  const n = $derived(nStatus(f));
  /** Beleg-Pflicht für die Erntemenge: Grund (Plan über mittel bzw. mehr gedüngt als mittel erlaubt) */
  const grund = $derived(ueberMittelGrund(n));
  let pid = $state<string | null>(null);
  // Bio/Umstellung: kein mineralischer Stickstoff – nur organische Dünger vorschlagen
  const prods = $derived(LAND.bio?.mineralNVerboten && istBio(f) ? nProducts().filter(p => p.organic) : nProducts());
  const p = $derived(prods.find(x => x.id === pid) ?? prods[0]);
  const w = (x: number) => (x / Math.max(n.erlaubt ?? 0, n.gedüngt ?? 0, 1) * 100).toFixed(1) + '%';
  const two = $derived(!!p && !p.organic && (n.offen ?? 0) > 80);
  /** Tonnen ohne erfundene Nachkommastellen: 7,8 · 7,35 */
  const tz = (v: number) => v.toLocaleString('de-AT', { maximumFractionDigits:2 });

  async function plan() {
    if (!p || !n.c) return;
    const t = data.templates.find(x => x.type === 'dueng' && x.productId === p.id) ?? data.templates.find(x => x.type === 'dueng');
    if (!t) { say('Bitte zuerst eine Vorlage zum Düngen anlegen'); return; }
    const rate = nMenge(p, two ? n.offen! / 2 : n.offen!), m = new Date().getMonth();
    const date = crop(n.c).winter && m >= 7 ? `${n.Y}-03-01` : isoDate(1);
    await addPlan({ templateId:t.id, fields:[f.id], date, note:`${p.name} ${rateStr(rate, p.unit)} ${p.unit}/ha${two ? ', 1. von 2 Gaben' : ''}`, productId:p.id, rate });
    say(`Auftrag angelegt: ${fdate(date + 'T12:00')}, steht auf „Heute“ unter Arbeiten`);
  }
</script>

{#if !n.c}
  <div class="card"><p class="muted">Für die Ernte {n.Y} ist noch keine Kultur gesetzt. Tippe oben in der Fruchtfolge auf {n.Y}.</p></div>
{:else}
  {@const cr = crop(n.c)}
  <div class="card"><div class="sh"><i class="sw" style="--c:{cr.color}"></i><span>Ernte {n.Y} · {cr.name}</span></div>
    {#if n.none && ohneZuordnung(n.c)}
      <!-- eigene Kultur ohne Zuordnung: nicht raten – der Betriebsführer wählt die Zeile in Einrichten → Kulturen -->
      <div class="note w"><Icon name="warn" cls="s" /><span>Kultur keiner NAPV-Zeile zugeordnet – in Einrichten → Kulturen festlegen.
        {#if can.setup()}<button class="chip" style="margin-left:4px" onclick={() => go('setup', 'cropedit:' + n.c)}>Festlegen</button>{/if}</span></div>
    {:else if n.none}
      <p class="muted">{LAND.nRegeln ? 'Nicht in NAPV Anlage 3 Tabelle 1 – die Obergrenze ist aus der Fachliteratur abzuleiten.' : 'Für diese Kultur ist kein Bedarfswert hinterlegt.'}</p>
    {:else}
      <!-- je Ertragslage: kg N und Ertragsbereich der Kultur (Weizen: beide Bereiche, gleiche kg N) -->
      <div><div class="lbl">{n.fest ? 'Anbau' : 'Ertragslage'} <span class="muted">· {n.zeile}</span></div><div class="chips">
        {#each n.opts! as o (o.i)}<button class="chip lvlc" class:on={n.lvl === o.i} disabled={n.lvl !== o.i && (!can.setup() || !!o.gesperrt)}
          onclick={() => can.setup() && !o.gesperrt && setYieldLevel(f.id, n.Y, n.c!, o.i)}><span><b>{o.name}</b>{` · ${fmt(o.kgN)} kg N`}{o.bereich ? ` · ${o.bereich}` : ''}{#if o.zweit}{' '}<span class="muted">({o.zweit})</span>{/if}{#if n.vorschlag?.stufe === o.i}{' '}<small>· Vorschlag</small>{/if}{#if o.gesperrt}{' '}<small class="muted">– {o.gesperrt}</small>{/if}</span></button>{/each}
      </div></div>
      <!-- Plan aus eigenen Ernten: NAPV verlangt die Einstufung nach den Aufzeichnungen; die Wahl bleibt beim Betriebsführer -->
      {#if n.vorschlag}
        {@const v = n.vorschlag}
        <div class="note"><Icon name="chart" cls="s" /><span>Deine Ernten: {v.jahre.map(j => `${j.jahr} ${tz(j.t)} t`).join(', ')} → Ø {tz(v.mittel)} t = <b>{v.name}</b>{#if !n.gewaehlt} (gilt, solange du nichts wählst){/if}
          {#if can.setup() && n.lvl !== v.stufe && !n.opts?.find(x => x.i === v.stufe)?.gesperrt}<button class="chip" style="margin-left:4px" onclick={() => setYieldLevel(f.id, n.Y, n.c!, v.stufe)}>{v.name} übernehmen</button>{/if}</span></div>
        {#if (n.lvl ?? 0) > v.stufe}<div class="note w"><Icon name="warn" cls="s" /><span>Höher als deine Ernten: laut NAPV nach deinen Aufzeichnungen einstufen.
          <button class="why" onclick={() => warum('napv-ertragslage')} aria-label="Warum?">ⓘ</button></span></div>{/if}
      {/if}
      {#if n.quelle === 'napv' && !n.fest}<Erkl kurz="Stufe bis zur letzten N-Gabe änderbar." klein>Bis zur letzten Stickstoffgabe darfst du die Stufe nach dem absehbaren Ertrag korrigieren. Die Ernte ändert den Plan nicht.</Erkl>{/if}
      {@const beide = !!n.vfHaupt && !!n.zf?.kgN}
      {@const zfZaehlt = !!n.zf && (n.zf.kgN > (n.vfHaupt ?? 0) || (!n.vfHaupt && !n.vfZeile))}
      <div class="nsum"><span>Bedarf <b>{fmt(n.bedarf)}</b></span>
        {#if n.vfZeile}<span class:nicht={beide && zfZaehlt} title="NAPV Anlage 3 Abschnitt III: {n.vfZeile}">− Vorfrucht {crop(n.prev).name} <b>{fmt(n.vfHaupt)}</b></span>{/if}
        {#if n.zf}<span class:nicht={beide && !zfZaehlt} title="NAPV Anlage 3 Abschnitt III: {n.zf.zeile}">− Zwischenfrucht <b>{fmt(n.zf.kgN)}</b></span>{/if}
        <span>= erlaubt <b>{fmt(n.erlaubt)} kg N/ha</b></span></div>
      {#if n.zf}
        <!-- Zwischenfrucht als Vorfrucht: Tabellenzeile wie bei den anderen Vorfrüchten; offene Angaben als Hinweis -->
        <p class="muted" style="font-size:12px">Zwischenfrucht: {n.zf.zeile}{n.vfZeile ? ` · Vorfrucht: ${n.vfZeile}` : ''}.{beide ? ' Beide zusammen: abgezogen wird der größere Wert (die NAPV regelt das Zusammenrechnen nicht eindeutig).' : ''}</p>
        {#if n.zf.offen === 'nutzung'}<div class="note w"><Icon name="warn" cls="s" /><span>Nutzung der Zwischenfrucht angeben (Begrünung / Zwischenfrucht) – bis dahin wird vorsichtig mit {fmt(n.zf.kgN)} kg gerechnet.</span></div>{/if}
        {#if n.zf.offen === 'leg'}<div class="note w"><Icon name="warn" cls="s" /><span>Leguminosenanteil der Zwischenfrucht angeben (Begrünung / Zwischenfrucht) – bis dahin kein Abzug.</span></div>{/if}
      {/if}
      {#if n.zfDuenger}
        <!-- Dünger auf die ungenutzte Zwischenfrucht davor zählt hier als gedüngt (in den Balken eingerechnet) -->
        <p class="zfd">Dünger auf Zwischenfrucht (NAPV Anlage 3 Fußnote 3): <b>{fmt(n.zfDuenger.kg)} kg N/ha</b> – zählt hier als gedüngt.</p>
        {#if n.zfDuenger.offen}<div class="note w"><Icon name="warn" cls="s" /><span>Nutzung der Zwischenfrucht angeben (Begrünung / Zwischenfrucht) – bis dahin wird der Dünger darauf vorsichtig hier angerechnet. Genutzte Zwischenfrucht: nicht anrechnen.</span></div>{/if}
      {/if}
      <div class="nbar" role="img" aria-label="Stickstoff: {fmt(n.organisch)} organisch, {fmt(n.mineralisch)} mineralisch, {fmt(n.offen)} noch offen von {fmt(n.erlaubt)} kg N je ha">
        {#if n.organisch}<i class="org" style="width:{w(n.organisch)}"></i>{/if}{#if n.mineralisch}<i class="min" style="width:{w(n.mineralisch)}"></i>{/if}{#if n.offen}<i class="rest"></i>{/if}
      </div>
      <div class="nleg"><span><i style="background:var(--c-org)"></i>organisch {fmt(n.organisch)}</span><span><i style="background:var(--c-min)"></i>mineralisch {fmt(n.mineralisch)}</span>
        <span><i style="background:var(--sunk);box-shadow:inset 0 0 0 1px var(--line)"></i>noch offen <b>{fmt(n.offen)} kg N/ha</b></span></div>
      {#if n.ueber}<div class="note w"><Icon name="warn" cls="s" /><span>Schon <b>{fmt(n.ueber)} kg N/ha über</b> dem erlaubten Wert.</span></div>{/if}
      {#if grund && LAND.nRegeln}<div class="note"><Icon name="doc" cls="s" /><span>{LAND.nRegeln.ernteBeleg} – {UEBER_MITTEL_GRUND[grund]}.</span></div>{/if}
      {#if n.offen && p}
        <div><div class="lbl">Womit düngen?</div><div class="chips">
          {#each prods as x (x.id)}<button class="chip" class:on={x.id === p.id} onclick={() => pid = x.id}>{x.name}</button>{/each}
        </div></div>
        {@const amt = nMenge(p, n.offen)}
        <p class="num">{#if two}2 Gaben zu je <b>{rateStr(nMenge(p, n.offen / 2), p.unit)} {p.unit}/ha</b>{:else}<b>{rateStr(amt, p.unit)} {p.unit}/ha</b>{/if} {p.name} · gesamt {totStr(amt * f.ha, p.unit)} {p.unit} für {fha(f.ha)}</p>
        {#if can.setup()}<div class="btnrow"><button class="cta sm" onclick={plan}><Icon name="plus" /> Als Auftrag planen</button></div>{/if}
      {/if}
      {@const o = n.opts!.find(x => x.i === n.lvl)}
      <p class="muted" style="font-size:12px">{#if n.quelle === 'napv'}Obergrenze nach NAPV Anlage 3 Tab. 1 ({n.zeile}){#if o && !n.fest}, Ertragslage {o.name}{/if}, in kg jahreswirksamem N je ha.
        {:else}Grünland vereinfacht: Beispielwerte, nicht nach NAPV Abschnitt VI – nicht für die Aufzeichnung verwenden.{/if}
        Organischer Dünger zählt jahreswirksam nach seiner Art{LAND.nRegeln ? ' (NAPV § 1 Abs. 2 Z 12)' : ''}; ohne Art mit der Annahme {fmt(N_EFF_ORGANIC * 100)} %.</p>
    {/if}
  </div>
{/if}

<style>
  /* lange Beschriftung (kg N, Bereich) darf am Handy umbrechen */
  .lvlc { white-space:normal; text-align:left; line-height:1.3; }
  /* gewählte Stufe (gelb): Zusatztext nicht grau, sondern in Schriftfarbe – sonst zu wenig Kontrast */
  .lvlc.on :global(.muted) { color:inherit; opacity:.8; }
  /* Vorfrucht, die nicht abgezogen wird (der kleinere von Hauptfrucht und Zwischenfrucht) */
  .nicht { text-decoration:line-through; opacity:.6; }
  .zfd { font-size:13px; margin:6px 0 0; }
</style>
