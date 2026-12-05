<script lang="ts">
  // Zwischenfrucht-Mischung: Komponenten mit Anteil (Gewichts-%), Prüfung für die ÖPUL-Begrünungsvarianten,
  // Aufteilung der Menge je ha auf die Komponenten (was in den Sack kommt)
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { update } from '../actions';
  import { LAND } from '../laender/index';
  import type { Komp } from '../laender/types';
  const B = LAND.begruenung!, ARTEN = B.arten, FAMILIEN = B.familien, art = B.art, pruefeMischung = B.pruefeMischung, VARIANTEN = B.varianten;
  import type { Product } from '../data.svelte';
  import { fmt } from '../fmt';

  let { p }: { p: Product } = $props();
  // eigene Arbeitskopie (die Ansicht wird je Mittel neu erzeugt, {#key p.id})
  let list = $state<Komp[]>(untrack(() => p.mix.map(k => ({ ...k })))), adding = $state(false), own = $state('');
  const sum = $derived(list.reduce((s, k) => s + (k.share || 0), 0));
  const r = $derived(pruefeMischung(list));
  const save = () => update('product', p.id, { mix:list.filter(k => k.art.trim()) });
  function add(name: string) {
    if (!name.trim() || list.some(k => k.art.toLowerCase() === name.toLowerCase())) return;
    // neuer Partner bekommt den Rest auf 100 % (oder einen gleichen Teil)
    const rest = Math.max(0, 100 - sum);
    list.push({ art:name.trim(), share:rest || Math.round(100 / (list.length + 1)) });
    own = ''; save();
  }
  const set = (i: number, v: number) => { list[i].share = Math.max(0, Math.min(100, Math.round(v * 10) / 10)); save(); };
  const del = (i: number) => { list.splice(i, 1); save(); };
  const rate = $derived(p.presets[Math.min(1, p.presets.length - 1)] ?? 25);
</script>

<section><h2 class="cap">Mischung (Zwischenfrucht / Begrünung)</h2>
  <div class="panel">
    {#each list as k, i (k.art)}
      {@const a = art(k.art)}
      <div class="crow"><span>{k.art} <span class="muted" style="font-size:12px">· {a ? FAMILIEN[a.fam] : 'Familie unbekannt'}{a?.ins ? ' · insektenblütig' : ''}{a ? (a.wh ? ' · winterhart' : ' · abfrostend') : ''}</span></span>
        <span class="mstep"><button onclick={() => set(i, k.share - 5)} aria-label="weniger">−</button>
          <input type="number" inputmode="decimal" step="any" value={k.share} onchange={e => set(i, parseFloat(e.currentTarget.value.replace(',', '.')) || 0)} aria-label="Anteil {k.art}">
          <button onclick={() => set(i, k.share + 5)} aria-label="mehr">+</button><small>%</small>
          <button class="del" onclick={() => del(i)} aria-label="{k.art} entfernen"><Icon name="trash" cls="s" /></button></span></div>
    {:else}<p class="muted">Noch keine Komponenten. Unten Arten antippen.</p>{/each}
    {#if list.length}
      <div class="crow"><span>Summe</span><b class:warnc={Math.abs(sum - 100) > .5}>{fmt(sum, 1)} %{Math.abs(sum - 100) > .5 ? ' – sollte 100 % sein' : ''}</b></div>
    {/if}
    <div class="btnrow"><button onclick={() => adding = !adding}><Icon name="plus" cls="s" /> Art dazunehmen</button></div>
    {#if adding}
      <div class="chips">{#each ARTEN.filter(a => !list.some(k => k.art === a.name)) as a}<button class="chip" onclick={() => add(a.name)}>{a.name}</button>{/each}</div>
      <div class="crow"><input bind:value={own} placeholder="andere Art, z. B. Rauhafer" style="max-width:240px"><button onclick={() => add(own)} disabled={!own.trim()}>Dazu</button></div>
    {/if}
  </div>

  {#if list.length}
    <div class="note"><Icon name="seed" cls="s" /><span>{r.partners} Mischungspartner aus {r.families} Pflanzenfamilien{r.ins ? `, davon ${r.ins} insektenblütig` : ''}.
      {#if r.ok.length}Reicht für {B.programm}-Begrünung <b>Variante {r.ok.join(', ')}</b>.{:else}<b>Reicht für keine {B.programm}-Variante.</b>{/if}</span></div>
    {#if Object.keys(r.why).length}
      <details><summary class="muted" style="font-size:12.5px">Warum nicht die anderen Varianten?</summary>
        <ul class="muted" style="font-size:12.5px;margin:6px 0">{#each VARIANTEN.filter(v => r.why[v.v]) as v}<li>Variante {v.v}: {r.why[v.v]}</li>{/each}</ul></details>
    {/if}
    <p class="muted num" style="font-size:12.5px">Bei {fmt(rate)} {p.unit}/ha in den Sack: {list.map(k => `${k.art} ${fmt(rate * k.share / 100, 1)} ${p.unit}`).join(' · ')}</p>
    <p class="muted" style="font-size:12.5px">Prüfung nach {B.quelle.titel} (Stand {B.quelle.stand}), ohne Gewähr. Saatgutnachweis (Rechnung/Etikett) aufheben.</p>
  {/if}
</section>
