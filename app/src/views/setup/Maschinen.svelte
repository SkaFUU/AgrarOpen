<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import Erkl from '../../lib/ui/Erkl.svelte';
  import MaschineDetail from './MaschineDetail.svelte';
  import { data } from '../../lib/data.svelte';
  import { TYPES, type TypeKey } from '../../lib/laender/at';
  import { fmt } from '../../lib/fmt';
  import { LAND } from '../../lib/laender/index';
  import { kostensatzFehlt } from '../../lib/core/maschinen';

  let { edit, open = $bindable(null) }: { edit: (kind: 'tr' | 'tool', id?: string, arg?: string) => void; open?: string | null } = $props();

  // Neues Gerät: zuerst den Typ wählen (Vorlagen des Länderpakets, nach Arbeitsart), „Anderes“ = leeres Formular
  const VL = LAND.geraete?.vorlagen ?? [];
  let pick = $state(false);
  const gruppen = (['boden', 'saat', 'dueng', 'psm', 'ernte', 'sonst'] as TypeKey[]).map(k => [k, VL.filter(v => v.arten[0] === k)] as const).filter(([, l]) => l.length);
  const neu = () => VL.length ? pick = true : edit('tool');
</script>

{#if pick}
  <div><button class="back" onclick={() => pick = false}><Icon name="back" cls="s" /> Zurück</button></div>
  <h1>Welches Gerät, welche Maschine?</h1>
  <Erkl kurz="Typ antippen – Werte sind vorausgefüllt.">Name, Arbeitsart und ÖKL-Vergleichswert sind dann schon eingetragen und lassen sich ändern.</Erkl>
  {#each gruppen as [k, l] (k)}
    <section><h2 class="cap">{TYPES[k].n}</h2><div class="chips">
      {#each l as v (v.id)}<button class="chip vl" onclick={() => { pick = false; edit('tool', undefined, v.id); }}><span class="tico" style="--c:{TYPES[k].c}"><Icon name={v.symbol} cls="s" /></span>{v.name}{#if v.lohn}<small class="muted">Lohn</small>{/if}</button>{/each}
    </div></section>
  {/each}
  <section><h2 class="cap">Nicht dabei?</h2><div class="chips">
    <button class="chip vl" onclick={() => { pick = false; edit('tool'); }}><span class="tico" style="--c:var(--fg)"><Icon name="implement" cls="s" /></span>Anderes (leeres Formular)</button></div></section>
  <p class="muted" style="font-size:12px">Vergleichswerte: {LAND.geraete?.quelle.titel}, ohne Gewähr.</p>
{:else if open && (data.machines.some(m => m.id === open) || data.tools.some(g => g.id === open))}
  {#key open}<MaschineDetail id={open} onBack={() => open = null} {edit} />{/key}
{:else}
  <div class="btnrow"><button class="cta sm" onclick={() => edit('tr')}><Icon name="plus" /> Traktor</button><button class="cta sm" onclick={neu}><Icon name="plus" /> Gerät / Maschine</button></div>
  <Erkl kurz="Antippen: Kosten, Einstellungen, Bearbeiten." />
  <section><h2 class="cap">Traktoren</h2><div class="list">
    {#each data.machines as m (m.id)}
      <button class="row" style:opacity={m.hidden ? .5 : null} onclick={() => open = m.id}><span class="tico" style="--c:var(--fg)"><Icon name="tractor" /></span>
        <div class="main"><div class="t1">{m.name}</div><div class="t2">{m.note ?? ''}{m.hidden ? ' · ausgeblendet' : ''}</div></div>
        <div class="end">{m.costH ? fmt(m.costH, 2) + ' €/Std.' : '–'}</div></button>
    {:else}<div class="row muted">Noch keine Traktoren.</div>{/each}
  </div></section>
  <section><h2 class="cap">Geräte und Erntemaschinen</h2><div class="list">
    {#each data.tools as g (g.id)}
      <button class="row" style:opacity={g.hidden ? .5 : null} onclick={() => open = g.id}><span class="tico" style="--c:{TYPES[g.types[0] as TypeKey]?.c ?? 'var(--fg)'}"><Icon name={TYPES[g.types[0] as TypeKey]?.i ?? 'implement'} /></span>
        <div class="main"><div class="t1">{g.name}</div><div class="t2">{g.types.map(t => TYPES[t as TypeKey]?.n).join(', ')} · {fmt(g.haH, 1)} ha/Std.{g.contractor ? ' · Lohn' : ''}{g.hidden ? ' · ausgeblendet' : ''}</div></div>
        <div class="end">{#if kostensatzFehlt(g)}<span class="warnc">Kostensatz fehlt</span>{:else}{fmt(g.costHa, 2)} €/ha{/if}</div></button>
    {:else}<div class="row muted">Noch keine Geräte oder Erntemaschinen.</div>{/each}
  </div></section>
{/if}

<style>
  .vl { gap:8px; padding-left:6px; }
  .vl .tico { width:26px; height:26px; border-radius:999px; }
  .vl .tico :global(.ic) { width:16px; height:16px; }
  .vl small { margin-left:2px; }
</style>
