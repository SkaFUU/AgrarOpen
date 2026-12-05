<script lang="ts">
  // eAMA-Export übernehmen: Vorschau je Schlag und Jahr, dann Fruchtfolge, AMA-Nummern und fehlende Schläge eintragen
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import { readAmaFiles, planAma, applyAma, fetchInvekos, preset, decide, sameCrop, coverOf, type Plan, type Row } from '../amaImport';
  import { cropOfSnar, noCrop, type AmaSchlag } from '../core/ama';
  import { crop } from '../data.svelte';
  import { say } from '../nav.svelte';
  import { fha } from '../fmt';
  import { AMA_TEXT } from '../quellen';

  let { onClose }: { onClose: () => void } = $props();
  let input = $state<HTMLInputElement>(), plan = $state<Plan | null>(null), err = $state(''), busy = $state(false);
  let rot = $state(true), nr = $state(true), cov = $state(true), done = $state('');
  const nCover = $derived(plan ? plan.rows.filter(r => coverOf(r)).length : 0);

  // alles Gelesene (eigener Export und offene Daten) – die Vorschau wird daraus neu berechnet
  let all: AmaSchlag[] = [], progress = $state('');
  const FIRST = 2015;
  async function pick(e: Event) {
    const fl = (e.target as HTMLInputElement).files; if (!fl?.length) return;
    err = ''; done = ''; busy = true;
    try {
      const sl = await readAmaFiles(fl), ys = new Set(sl.map(s => s.year));
      all = [...all.filter(s => !ys.has(s.year)), ...sl];   // eigener Export ersetzt offene Daten desselben Jahres
      plan = fresh(planAma(all));
    }
    catch (x: any) { err = String(x?.message ?? x); }
    finally { busy = false; if (input) input.value = ''; }
  }
  /** Ältere Jahre aus den offenen INVEKOS-Daten (alle, die noch fehlen, bis zum Vorjahr des eigenen Exports) */
  async function older() {
    err = ''; done = ''; busy = true;
    const have = new Set(all.map(s => s.year)), last = Math.max(new Date().getFullYear(), ...have) - (have.size ? 0 : 1);
    const years = Array.from({ length:last - FIRST + 1 }, (_, i) => FIRST + i).filter(y => !have.has(y));
    try {
      const sl = await fetchInvekos(years, (d, n) => progress = `Holt AMA-Daten … ${Math.round(d / n * 100)} %`);
      all = [...all, ...sl];
      plan = fresh(planAma(all));
    } catch (x: any) { err = String(x?.message ?? x); }
    finally { busy = false; progress = ''; }
  }
  async function apply() {
    if (!plan) return;
    busy = true;
    try {
      const r = await applyAma(plan, { rot, nr, cover:cov });
      const n = (z: number, e: string, m: string) => `${z} ${z === 1 ? e : m}`;
      done = `Übernommen: ${n(r.rot, 'Eintrag', 'Einträge')} in der Fruchtfolge${r.neu ? `, ${n(r.neu, 'neuer Schlag', 'neue Schläge')}` : ''}${r.crops ? `, ${n(r.crops, 'neue Kultur', 'neue Kulturen')}` : ''}${r.covers ? `, ${n(r.covers, 'Begrünung', 'Begrünungen')}` : ''}.`;
      say('eAMA-Daten übernommen'); plan = null;
    } catch (x: any) { err = String(x?.message ?? x); }
    finally { busy = false; }
  }
  // Anzeige einer Kultur: bekannte mit Farbe, sonst Name laut AMA
  const cname = (snar: string) => { const k = cropOfSnar(snar); return k ? crop(k).name : snar; };
  const ccol = (snar: string) => { const k = cropOfSnar(snar); return k ? crop(k).color : '#a0a890'; };
  const rowsOn = $derived(plan ? plan.rows.filter(r => !r.isNew || plan!.newFields.find(n => n.key === r.fieldId)?.on) : []);

  // Alles übernehmen oder auswählen (dann sind Felder mit anderer bisheriger Kultur zuerst abgehakt)
  let mode = $state<'all' | 'pick'>('pick');
  const setMode = (m: 'all' | 'pick') => { mode = m; if (plan) preset(plan, m); };
  const fresh = (p: Plan) => { preset(p, mode); return p; };
  const cellsOf = (y: number | null, r: Row | null) => (r ? [r] : rowsOn).flatMap(x => y == null ? Object.values(x.cells) : x.cells[y] ? [x.cells[y]] : []);
  /** ganze Spalte (Jahr) oder Zeile (Schlag): ist etwas angehakt → alles ab, sonst alles an */
  function toggle(y: number | null, r: Row | null) { const cs = cellsOf(y, r), on = !cs.some(c => c.on); cs.forEach(c => { c.on = on; c.decided = true; }); }   // bewusst gewählt = entschieden
  const chosen = $derived(rowsOn.reduce((n, r) => n + Object.values(r.cells).filter(c => c.on && c.pick >= 0).length, 0));
  const clashes = $derived(rowsOn.reduce((n, r) => n + Object.values(r.cells).filter(c => c.clash).length, 0));
  // noch nicht entschiedene Widersprüche: vorher wird nichts übernommen
  const open = $derived(rowsOn.reduce((n, r) => n + Object.values(r.cells).filter(c => c.clash && !c.decided).length, 0));
  const decideAll = (ama: boolean) => rowsOn.forEach(r => Object.values(r.cells).forEach(c => { if (c.clash && !c.decided) decide(c, ama); }));
  function firstOpen() { document.querySelector('.ama td.ask')?.scrollIntoView({ block:'center', inline:'center', behavior:'smooth' }); }
</script>

<div class="panel">
  <div class="crow"><span><b>Aus eAMA übernehmen</b></span><button onclick={onClose}>Schließen</button></div>
  <input type="file" bind:this={input} onchange={pick} accept=".zip,.shp,.dbf,.prj,.shx" multiple hidden>
  {#if !plan}
    <Erkl kurz="ZIP aus eAMA wählen – so kommt sie:" klein>In eAMA: <b>Flächen → INVEKOS-GIS → Extras → GIS-Datenexport</b>, Dateiformat <b>Shapefile</b>, Exporttyp <b>„beantragte Schläge (flächig)“</b> → Anfordern → Laden. Die ZIP-Datei hier wählen – gern mehrere Jahre auf einmal, dann kommt die ganze Fruchtfolge herein. Gelesen wird nur im Browser, hochgeladen wird nichts.</Erkl>
    <div class="btnrow"><button class="cta sm" onclick={() => input?.click()} disabled={busy}><Icon name="import" /> {busy && !progress ? 'Liest …' : 'Export wählen (ZIP oder .shp + .dbf)'}</button>
      <button onclick={older} disabled={busy}><Icon name="cloud" cls="s" /> {progress || `Fruchtfolge ab ${FIRST} aus offenen AMA-Daten`}</button></div>
    <Erkl kurz="Ältere Jahre: offene INVEKOS-Daten der AMA." klein>eAMA exportiert nur den aktuellen Antrag. Ältere Jahre holt die App aus den offenen INVEKOS-Daten der AMA – abgefragt wird nur das Gebiet rund um deine Schläge (braucht Schläge mit Grenze und Internet).</Erkl>
  {:else}
    <div class="note"><Icon name="check" cls="s" /><span>{#if plan.count}{plan.count} Schläge aus dem eigenen Export · {fha(plan.ha)}{/if}{plan.count && plan.open.length ? ' · ' : ''}{#if plan.open.length}offene AMA-Daten {plan.open[0]}–{plan.open[plan.open.length - 1]}{/if}</span></div>
    <div class="btnrow">
      {#if !plan.open.length}<button onclick={older} disabled={busy}><Icon name="cloud" cls="s" /> {progress || `Ältere Jahre ab ${FIRST} dazuholen`}</button>{/if}
      {#if !plan.count}<button onclick={() => input?.click()} disabled={busy}><Icon name="import" cls="s" /> Eigenen eAMA-Export dazunehmen</button>{/if}
    </div>

    <div class="chips">
      <button class="chip" class:on={mode === 'pick'} onclick={() => setMode('pick')}>Auswählen</button>
      <button class="chip" class:on={mode === 'all'} onclick={() => setMode('all')}>Alles übernehmen</button>
    </div>
    <p class="muted" style="font-size:12.5px">{mode === 'pick'
      ? 'Angehakt wird übernommen. Antippen hakt ein Feld an oder ab, der Name eine ganze Zeile, das Jahr eine ganze Spalte.'
      : 'Alles wird übernommen, auch wo schon eine andere Kultur eingetragen ist (laut AMA). Einzelne Felder lassen sich trotzdem abhaken.'}</p>
    {#if open}
      <div class="note w"><Icon name="warn" cls="s" /><span><b>{open} {open === 1 ? 'Widerspruch' : 'Widersprüche'}:</b> dort ist schon eine andere Kultur eingetragen als laut AMA. Bitte bei jedem (gelb markiert) wählen, was stimmt – oder für alle auf einmal:</span></div>
      <div class="btnrow"><button onclick={firstOpen}>Zum ersten</button><button onclick={() => decideAll(false)}>Alle bisherigen behalten</button><button onclick={() => decideAll(true)}>Alle laut AMA</button></div>
    {:else if clashes}
      <p class="muted" style="font-size:12.5px">{clashes} {clashes === 1 ? 'Widerspruch ist' : 'Widersprüche sind'} entschieden – lässt sich in der Tabelle noch ändern.</p>
    {/if}

    <div class="tw"><table class="ama">
      <thead><tr><th>Schlag</th>{#each plan.years as y}<th><button class="hd" onclick={() => toggle(y, null)} title="ganze Spalte an/ab">Ernte {y}</button></th>{/each}</tr></thead>
      <tbody>
        {#each rowsOn as r (r.fieldId)}
          <tr><td><button class="hd" onclick={() => toggle(null, r)} title="ganze Zeile an/ab">{r.name}</button>{#if r.isNew}<span class="neu">neu</span>{/if}</td>
            {#each plan.years as y}
              {@const c = r.cells[y]}
              <td class:off={c && (!c.on || c.pick < 0)} class:ask={c?.clash && !c.decided}>{#if c}
                {@const h = c.hits[c.pick]}
                {#if c.clash}
                  <!-- Widerspruch: ausdrücklich wählen, was stimmt -->
                  <div class="pickc">
                    <button class="chip" class:on={c.decided && !c.on} onclick={() => decide(c, false)}>Bisher: {crop(c.had!).name}</button>
                    <button class="chip" class:on={c.decided && c.on} onclick={() => decide(c, true)}>AMA: {h ? cname(h.s.snar) : cname(c.hits[0].s.snar)}</button>
                  </div>
                {:else}
                <button class="cell" onclick={() => c.on = !c.on} aria-pressed={c.on}>
                  <span class="box" class:on={c.on && c.pick >= 0}>{#if c.on && c.pick >= 0}<Icon name="check" cls="s" />{/if}</span>
                  {#if h}<span class="k"><i class="sw" style="--c:{ccol(h.s.snar)}"></i>{cname(h.s.snar)}</span>{:else}<span class="muted">nichts</span>{/if}
                </button>
                {/if}
                <!-- geteilt: Anteile zur Wahl (oder nichts übernehmen) -->
                {#if c.hits.length > 1 && c.hits[0].share < .9}
                  <div class="alt">{#each c.hits.slice(0, 3) as x, i}<button class="chip" class:on={c.pick === i} onclick={() => { c.pick = i; decide(c, true); }}>{Math.round(x.share * 100)} % {cname(x.s.snar)}</button>{/each}
                    <button class="chip" class:on={c.pick < 0} onclick={() => c.pick = -1}>nichts</button></div>
                {/if}
                {#if !c.clash && c.had && (!h || !sameCrop(c.had, h.s.snar))}<div class="was">bisher {crop(c.had).name}</div>{/if}
              {:else}<span class="muted">–</span>{/if}</td>
            {/each}</tr>
        {/each}
      </tbody>
    </table></div>
    <Erkl kurz="Zugeordnet nach Lage." klein>Ein Schlag bekommt die Kultur des AMA-Schlags, der ihn am meisten überdeckt. War er in einem Jahr geteilt, stehen die Anteile zur Wahl; war er mit anderen zusammengelegt, bekommen alle dieselbe Kultur.</Erkl>

    {#if plan.newFields.length}
      <section><h2 class="cap">In eAMA, aber noch nicht in AgrarOpen</h2>
        <div class="chips">{#each plan.newFields as n (n.key)}<button class="chip" class:on={n.on} onclick={() => n.on = !n.on}>{n.name} · {fha(n.s.ha)} · {noCrop(n.s) ? 'noch ohne Kultur' : cname(n.s.snar)}</button>{/each}</div>
        <Erkl kurz="Angetippte werden neue Schläge." klein>Angetippte (markierte) werden als neue Schläge mit Grenze angelegt – z. B. Brachestreifen und kleine Flächen, die in den bisherigen Grenzen fehlen.</Erkl>
      </section>
    {/if}

    <div class="chips">
      <button class="chip" class:on={rot} onclick={() => rot = !rot}><Icon name="check" cls="s" /> Fruchtfolge eintragen</button>
      {#if plan.count}<button class="chip" class:on={nr} onclick={() => nr = !nr}><Icon name="check" cls="s" /> AMA-Nummer (Feldstück/Schlag) eintragen</button>{/if}
      {#if nCover}<button class="chip" class:on={cov} onclick={() => cov = !cov}><Icon name="check" cls="s" /> {nCover} Begrünungen (ÖPUL-Variante) laut Antrag</button>{/if}
    </div>
    <div class="btnrow"><button class="cta sm" onclick={apply} disabled={busy || (rot && open > 0) || (!rot && !nr && !plan.newFields.some(n => n.on))}><Icon name="import" /> {busy ? 'Übernimmt …' : rot && open ? `Erst ${open} ${open === 1 ? 'Widerspruch' : 'Widersprüche'} entscheiden` : rot ? `Übernehmen (${chosen} ${chosen === 1 ? 'Eintrag' : 'Einträge'})` : 'Übernehmen'}</button>
      <button onclick={() => plan = null}>Andere Datei</button></div>
    <Erkl kurz="Angehakte ersetzen bisherige Einträge." klein>Angehakte Felder ersetzen, was dort bisher eingetragen ist. Grenzen und Namen deiner Schläge bleiben, wie sie sind.</Erkl>
    <!-- Quelle/Lizenz der offenen Daten: Pflicht-Hinweis, bleibt sichtbar -->
    {#if plan.open.length}<p class="muted" style="font-size:12.5px">Ältere Jahre: offene INVEKOS-Daten, {AMA_TEXT} – zugeordnet nur nach Lage; wo die Grenzen damals anders waren, bitte prüfen.</p>{/if}
  {/if}
  {#if done}<div class="note"><Icon name="check" cls="s" /><span>{done}</span></div>{/if}
  {#if err}<div class="note w"><Icon name="warn" cls="s" /><span>{err}</span></div>{/if}
</div>

<style>
  .tw { overflow-x:auto; max-height:60vh; overflow-y:auto; border:1px solid var(--line); border-radius:8px; }
  .ama { border-collapse:collapse; width:100%; font-size:13px; }
  .ama th, .ama td { text-align:left; padding:6px 8px; border-bottom:1px solid var(--line); vertical-align:top; }
  .ama th { position:sticky; top:0; background:var(--panel); font-weight:600; white-space:nowrap; }
  .ama td:first-child { min-width:150px; }
  /* Name bleibt beim seitlichen Scrollen stehen */
  .ama td:first-child, .ama th:first-child { position:sticky; left:0; background:var(--panel); z-index:1; }
  .ama th:first-child { z-index:2; }
  .k { display:inline-flex; gap:6px; align-items:center; white-space:nowrap; }
  .alt { display:flex; flex-wrap:wrap; gap:4px; margin-top:4px; }
  .alt .chip { font-size:11.5px; padding:3px 7px; }
  .was { font-size:11.5px; color:var(--warn-ink); margin-top:2px; }
  .hd { background:none; padding:0; font:inherit; font-weight:inherit; text-align:left; color:inherit; }
  .hd:hover { text-decoration:underline; background:none; }
  .cell { display:flex; align-items:center; gap:6px; background:none; padding:0; text-align:left; }
  .cell:hover { background:none; }
  .box { width:18px; height:18px; flex:none; border:1.5px solid var(--inputb); border-radius:4px; display:grid; place-items:center; }
  .box.on { background:var(--tab); border-color:var(--tab); color:#fff; }
  td.off .k { opacity:.45; text-decoration:line-through; }
  td.ask { background:color-mix(in srgb, var(--warn) 18%, transparent); box-shadow:inset 3px 0 0 var(--warn); }
  .pickc { display:flex; flex-direction:column; gap:4px; align-items:flex-start; }
  .pickc .chip { font-size:12px; padding:4px 8px; white-space:nowrap; }
  .neu { margin-left:6px; font-size:10.5px; background:var(--tab); color:#fff; border-radius:4px; padding:1px 5px; }
</style>
