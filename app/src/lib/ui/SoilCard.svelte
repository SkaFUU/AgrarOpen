<script lang="ts">
  // Bodenprobe eines Schlags: Gehaltsklassen A–E, pH mit Zielwert, Humus, P/K-Empfehlung für die kommende Kultur – eintragen und ändern
  import Icon from './Icon.svelte';
  import { data, crop, visibleFields, type Field, type Soil } from '../data.svelte';
  import { saveSoil, deleteSoil } from '../actions';
  import { LAND } from '../laender/index';
  import { STUFEN, STUFE_FARBE } from '../laender/farben';
  import type { Schwere, Stufe } from '../laender/types';
  // Regeln des Landes (die Ansicht wird nur gezeigt, wenn das Land Bodenregeln hat)
  const R = LAND.boden!, { stufeP, stufeK, stufeMg, stufeHumus, humusZiel, phZiel, phText, schwereAusTon, pkEmpfehlung } = R;
  import { planungsjahr } from '../core/duengung';
  import { can } from '../sync/sync.svelte';
  import { fmt } from '../fmt';

  let { f, head = true }: { f: Field; head?: boolean } = $props();
  const list = $derived(data.soils.filter(s => s.fields.includes(f.id)));
  const s = $derived(list[0]);
  const Y = planungsjahr(), cr = $derived(f.rot[Y] ? crop(f.rot[Y]) : null);
  const sw = (x: Soil): Schwere => x.schwere ?? (x.ton != null ? schwereAusTon(x.ton) : 'mittel');
  const age = (x: Soil) => Math.floor((Date.now() - Date.parse(x.at)) / (365.25 * 864e5));
  const d = (iso: string) => iso.split('-').reverse().join('.');
  const tol = (id: string | undefined) => id === 'HA' || id === 'RO';   // Tabelle 8: Hafer, Roggen (Kartoffel) vertragen niedrigeren pH
  const emp = $derived(s && cr ? pkEmpfehlung(s, cr.id, cr.grp, Math.max(0, Math.min(2, f.lvl[Y] ?? 1)) as 0 | 1 | 2) : null);

  // Formular
  type Ed = { id: string | null; at: string; lab: string; fields: string[]; schwere: Schwere | null; vals: Record<string, string> };
  let ed = $state<Ed | null>(null);
  const NUMS: [string, string, string][] = [['ph', 'pH (CaCl₂)', ''], ['p', 'Phosphor P (CAL)', 'mg/1.000 g'], ['k', 'Kalium K (CAL)', 'mg/1.000 g'],
    ['mg', 'Magnesium Mg', 'mg/1.000 g'], ['humus', 'Humus', '%'], ['ton', 'Tongehalt', '%'], ['kalk', 'Kalkbedarf', 't CaO/ha'], ['pw', 'wasserlösliches P', 'mg/1.000 g']];
  function open(x?: Soil) {
    const v = (n: number | null | undefined) => n == null ? '' : String(n).replace('.', ',');
    ed = x ? { id:x.id, at:x.at, lab:x.lab ?? '', fields:[...x.fields], schwere:x.schwere, vals:Object.fromEntries(NUMS.map(([k]) => [k, v((x as any)[k])])) }
      : { id:null, at:new Date().toISOString().slice(0, 10), lab:'', fields:[f.id], schwere:null, vals:Object.fromEntries(NUMS.map(([k]) => [k, ''])) };
  }
  const num = (t: string) => { const x = parseFloat(t.replace(',', '.')); return isFinite(x) ? x : null; };
  async function save() {
    if (!ed || !ed.fields.length) return;
    const n = Object.fromEntries(NUMS.map(([k]) => [k, num(ed!.vals[k])])) as Record<string, number | null>;
    await saveSoil({ id:ed.id, at:ed.at, fields:ed.fields, lab:ed.lab.trim() || null, schwere:ed.schwere, note:null,
      ph:n.ph, p:n.p, k:n.k, mg:n.mg, humus:n.humus, ton:n.ton, kalk:n.kalk, pw:n.pw });
    ed = null;
  }
  const tog = (id: string) => { if (!ed) return; ed.fields = ed.fields.includes(id) ? ed.fields.filter(x => x !== id) : [...ed.fields, id]; };
</script>

{#snippet badge(st: Stufe | null, label: string, value: string)}
  <div class="sb"><small>{label}</small><b>{value}</b>{#if st}<span class="st" style="--c:{STUFE_FARBE[st]}">{st} · {STUFEN[st]}</span>{/if}</div>
{/snippet}

<section>{#if head}<h2 class="cap">Boden</h2>{/if}
  {#if s && !ed}
    {@const x = sw(s)}
    <div class="card">
      <div class="muted" style="font-size:13px">Probe vom {d(s.at)}{s.lab ? ' · ' + s.lab : ''} · Boden {x}{s.ton != null ? ` (${fmt(s.ton)} % Ton)` : ''}{s.fields.length > 1 ? ` · gilt für ${s.fields.length} Schläge` : ''}</div>
      {#if age(s) >= 5}<div class="note w"><Icon name="warn" cls="s" /><span>Die Probe ist {age(s)} Jahre alt. Für die Düngung ist eine neue Untersuchung sinnvoll.</span></div>{/if}
      <div class="sgrid">
        {#if s.ph != null}
          {@const z = phZiel(x, tol(cr?.id) ? 'tolerant' : 'uebrige')}
          <div class="sb"><small>pH</small><b>{fmt(s.ph, 1)}</b><span class="st" style="--c:{s.ph < z ? STUFE_FARBE.B : STUFE_FARBE.C}">{phText(s.ph)} · Ziel über {fmt(z, 1)}</span></div>
        {/if}
        {#if s.p != null}{@render badge(stufeP(s.p), 'Phosphor P', fmt(s.p))}{/if}
        {#if s.k != null}{@render badge(stufeK(s.k, x), 'Kalium K', fmt(s.k))}{/if}
        {#if s.mg != null}{@render badge(stufeMg(s.mg, x), 'Magnesium Mg', fmt(s.mg))}{/if}
        {#if s.humus != null}
          {@const h = stufeHumus(s.humus)}
          <div class="sb"><small>Humus</small><b>{fmt(s.humus, 1)} %</b><span class="st" style="--c:{s.humus < humusZiel(x) ? STUFE_FARBE.B : STUFE_FARBE.C}">{h === 'A' ? 'niedrig' : h === 'C' ? 'mittel' : 'hoch'} · Ziel über {fmt(humusZiel(x), 1)} %</span></div>
        {/if}
      </div>
      {#if s.ph != null && s.ph < phZiel(x, tol(cr?.id) ? 'tolerant' : 'uebrige')}
        <div class="note w"><Icon name="warn" cls="s" /><span>pH unter dem Zielwert: zusätzlich zur Erhaltungskalkung eine Verbesserungskalkung{s.kalk ? ` – laut Labor ${fmt(s.kalk, 1)} t CaO/ha` : ' (Kalkbedarf laut Labor)'}.</span></div>
      {/if}
      {#if cr && emp}
        <div class="note"><Icon name="spreader" cls="s" /><span>Empfehlung für <b>{cr.name} {Y}</b>:
          {#if emp.p}<b>{emp.p.kg} kg P₂O₅</b> ({emp.p.why}){/if}{#if emp.p && emp.k} · {/if}{#if emp.k}<b>{emp.k.kg} kg K₂O</b> ({emp.k.why}){/if} je ha und Jahr – im Mittel von 5 Jahren, Wirtschaftsdünger angerechnet.</span></div>
      {:else if cr}
        <p class="muted" style="font-size:12.5px">Für {cr.name} gibt es in der Richtlinie keinen Richtwert für P und K.</p>
      {:else}
        <p class="muted" style="font-size:12.5px">Für die Empfehlung oben in der Fruchtfolge die Kultur {Y} eintragen.</p>
      {/if}
      <p class="muted" style="font-size:12px">Einstufung nach {R.quelle.titel} ({R.quelle.stand}), ohne Gewähr.</p>
      {#if can.setup()}<div class="btnrow"><button onclick={() => open(s)}><Icon name="wrench" cls="s" /> Ändern</button><button onclick={() => open()}><Icon name="plus" cls="s" /> Neue Probe</button></div>{/if}
    </div>
    {#if list.length > 1}<p class="muted" style="font-size:12.5px">Frühere Proben: {list.slice(1).map(x => `${d(x.at)} (P ${x.p != null ? fmt(x.p) : '–'}, K ${x.k != null ? fmt(x.k) : '–'}, pH ${x.ph != null ? fmt(x.ph, 1) : '–'})`).join(' · ')}</p>{/if}
  {:else if !ed}
    <p class="muted" style="font-size:13px">Noch keine Bodenprobe.</p>
    {#if can.setup()}<div class="btnrow"><button onclick={() => open()}><Icon name="plus" cls="s" /> Bodenprobe eintragen</button></div>{/if}
  {/if}

  {#if ed}
    <div class="panel">
      <div class="frow">
        <label for="sp-at">Probenahme<input id="sp-at" type="date" bind:value={ed.at}></label>
        <label for="sp-lab">Labor<input id="sp-lab" bind:value={ed.lab} placeholder="z. B. AGES, LK-Labor"></label>
      </div>
      <div class="lbl">Bodenschwere (wenn kein Tongehalt bekannt)</div>
      <div class="chips">{#each ['leicht', 'mittel', 'schwer'] as k}<button class="chip" class:on={ed.schwere === k} onclick={() => ed!.schwere = ed!.schwere === k ? null : k as Schwere}>{k}</button>{/each}</div>
      <div class="frow">
        {#each NUMS as [k, l, u]}<label for="sp-{k}">{l}{u ? ` (${u})` : ''}<input id="sp-{k}" inputmode="decimal" bind:value={ed.vals[k]}></label>{/each}
      </div>
      <div class="lbl">Gilt für (Mischprobe über mehrere Schläge)</div>
      <div class="chips">{#each visibleFields() as x (x.id)}<button class="chip" class:on={ed.fields.includes(x.id)} onclick={() => tog(x.id)}>{x.name}</button>{/each}</div>
      <div class="btnrow"><button class="cta sm" onclick={save} disabled={!ed.fields.length || !ed.at}><Icon name="check" /> Speichern</button><button onclick={() => ed = null}>Abbrechen</button>
        {#if ed.id}<button onclick={async () => { await deleteSoil(ed!.id!); ed = null; }}><Icon name="trash" cls="s" /> Löschen</button>{/if}</div>
    </div>
  {/if}
</section>

<style>
  .sgrid { display:grid; grid-template-columns:repeat(auto-fill, minmax(140px, 1fr)); gap:8px; margin:8px 0; }
  .sb { background:var(--sunk); border-radius:8px; padding:8px 10px; display:flex; flex-direction:column; gap:2px; }
  .sb small { color:var(--muted); font-size:11.5px; }
  .sb b { font-size:17px; font-variant-numeric:tabular-nums; }
  .st { font-size:11.5px; font-weight:600; color:var(--c); }
</style>
