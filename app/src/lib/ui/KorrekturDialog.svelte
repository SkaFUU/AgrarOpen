<script lang="ts">
  // Nach einer Stammdaten-Änderung: „Gilt ab heute. Waren frühere Einträge falsch?“ – Korrektur nur ausdrücklich, Eintrag für Eintrag
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import { F } from '../data.svelte';
  import { K, betroffen, abweichend, schonAbgegeben, korrigieren, schliessen, type KFeld } from '../korrektur.svelte';
  import { stufe16 } from '../logic';
  import { can, sperrText } from '../sync/sync.svelte';
  import { WERTE_SCHEMA } from '../core/werte';
  import { fdate, fmt } from '../fmt';

  const NAME: Record<string, string> = { n:'N', p:'P₂O₅', k:'K₂O', n_eff:'jahreswirksam', price:'Preis', cost_ha:'Kostensatz', ha_h:'Flächenleistung', cost_h:'Kostensatz' };
  /** Wert wie im Formular: Nährstoffe in % (bei m³ kg je m³), jahreswirksam in %, Preise in € */
  function wert(f: { k: string }, v: number | null) {
    if (v == null) return '–';
    const u = K.unit;
    if (['n', 'p', 'k'].includes(f.k)) return u === 'm³' ? `${fmt(v, 2)} kg je m³` : `${fmt(u === 't' ? v / 10 : v * 100, 2)} %`;
    if (f.k === 'n_eff') return `${fmt(v * 100, 2)} %`;
    if (f.k === 'price') return `${fmt(v, 2)} € je ${u}`;
    if (f.k === 'ha_h') return `${fmt(v, 2)} ha je Std.`;
    return `${fmt(v, 2)} € je ${f.k === 'cost_h' ? 'Std.' : 'ha'}`;
  }
  const aend = (fs: KFeld[]) => fs.map(f => `${NAME[f.k]} ${wert(f, f.alt)} → ${wert(f, f.neu)}`).join(' · ');
  /** gespeicherter Wert der Arbeit (abweichend() liefert ihn als alt) */
  const bisher = (fs: KFeld[]) => fs.map(f => `${NAME[f.k]} ${wert(f, f.alt)}`).join(' · ');
  const liste = $derived(K.open ? betroffen() : []);
  const toggle = (id: string) => { K.wahl = K.wahl.includes(id) ? K.wahl.filter(x => x !== id) : [...K.wahl, id]; };
  let busy = $state(false);
  async function los() { busy = true; try { await korrigieren(K.wahl); } finally { busy = false; } }
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') schliessen(); };
</script>

<svelte:window onkeydown={onKey} />
<button class="kscrim" onclick={schliessen} aria-label="Schließen"></button>
<div class="kdlg" role="dialog" aria-modal="true" aria-labelledby="ktitel">
  <div class="khead"><h2 id="ktitel">{K.name}: gilt ab heute</h2><button class="x" onclick={schliessen} aria-label="Schließen"><Icon name="close" /></button></div>
  <div class="kbody">
    <p class="num">{aend(K.felder)}</p>
    <Erkl kurz="Gilt für neue Arbeiten, alte bleiben.">Neue Arbeiten rechnen damit. Gespeicherte Arbeiten behalten den Wert vom Tag der Arbeit – die Aufzeichnung ändert sich nicht.</Erkl>
    {#if !K.liste}
      <p><b>Waren frühere Einträge falsch?</b> (Tippfehler, Laborwert nachgereicht) – {liste.length} {liste.length === 1 ? 'Arbeit verwendet' : 'Arbeiten verwenden'} noch den bisherigen Wert.</p>
      <div class="btnrow"><button class="cta sm" onclick={schliessen}>Nein, nur ab heute</button>{#if can.setup()}<button onclick={() => K.liste = true}>Ja, Einträge auswählen</button>{/if}</div>
    {:else}
      {#if !stufe16()}<div class="note w"><Icon name="warn" cls="s" /><span>Korrigieren {sperrText(WERTE_SCHEMA) ?? 'geht nach dem Update der App'} – sonst ginge die Korrektur beim Abgleich verloren.</span></div>{/if}
      <p style="font-size:13.5px">Nur die angekreuzten Einträge bekommen den neuen Wert:</p>
      <div class="list kl">
        {#each liste as m (m.id)}
          {@const ab = schonAbgegeben(m)}
          <label class="row" class:on={K.wahl.includes(m.id)}><input type="checkbox" checked={K.wahl.includes(m.id)} disabled={!stufe16()} onchange={() => toggle(m.id)}>
            <div class="main"><div class="t1">{fdate(m.at)} {m.at.slice(0, 4)} · {m.name}</div>
              <div class="t2">{m.fields.map(x => F(x.fieldId)?.name ?? '?').join(', ')} · gespeichert {bisher(abweichend(m))}</div>
              {#if ab}<div class="t2 warnc"><Icon name="warn" cls="s" /> Aufzeichnung {m.at.slice(0, 4)} ist schon abgegeben</div>{/if}</div></label>
        {/each}
      </div>
    {/if}
  </div>
  {#if K.liste}
    <div class="kfoot">
      <button onclick={() => K.wahl = K.wahl.length === liste.length ? [] : liste.map(m => m.id)} disabled={!stufe16()}>{K.wahl.length === liste.length ? 'Keine' : 'Alle'} wählen</button>
      <button onclick={schliessen}>Abbrechen</button>
      <button class="go" onclick={los} disabled={!K.wahl.length || busy || !stufe16()}><Icon name="check" /> {K.wahl.length} korrigieren</button>
    </div>
  {/if}
</div>

<style>
  .kscrim { position:fixed; inset:0; z-index:59; background:rgba(0,0,0,.6); border:0; padding:0; border-radius:0; }
  .kscrim:hover { background:rgba(0,0,0,.6); }
  .kdlg { position:fixed; z-index:60; left:0; right:0; bottom:0; max-height:88vh; display:grid; grid-template-rows:auto minmax(0,1fr) auto; background:var(--bg);
    border-radius:14px 14px 0 0; border:1px solid var(--line); padding-bottom:var(--sa-bottom); box-shadow:0 -10px 40px rgba(0,0,0,.4); }
  @media (min-width:900px) { .kdlg { left:50%; right:auto; bottom:auto; top:8vh; transform:translateX(-50%); width:min(640px, 94vw); max-height:84vh; border-radius:14px; } }
  .khead { display:flex; align-items:center; gap:8px; padding:12px 12px 4px 16px; }
  .khead h2 { flex:1; margin:0; font-size:18px; }
  .khead .x { background:transparent; padding:8px; }
  .kbody { overflow-y:auto; padding:4px 16px 16px; display:flex; flex-direction:column; gap:10px; min-height:0; }
  .kbody p { margin:0; }
  .kl .row { cursor:pointer; align-items:flex-start; }
  .kl .row.on { box-shadow:inset 3px 0 0 var(--acc); }
  .kl input { width:22px; height:22px; margin-top:2px; flex:none; accent-color:var(--acc); }
  .kfoot { display:flex; gap:8px; padding:12px 16px; border-top:1px solid var(--edge); background:var(--top); flex-wrap:wrap; }
  .kfoot button { flex:1 1 auto; }
  .kfoot .go { background:var(--acc); color:#fff; flex:2 1 auto; display:flex; align-items:center; justify-content:center; gap:6px; font-weight:600; }
</style>
