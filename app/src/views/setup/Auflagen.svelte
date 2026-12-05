<script lang="ts">
  // Nachschlagewerk „Auflagen und Links“: eigene Kurzfassungen mit Quelle, Stand und offiziellem Link (Länderpaket).
  // Aufgerufen auch über ⓘ „Warum?“ an Hinweisen – dann ist der passende Eintrag oben und hervorgehoben.
  import { untrack } from 'svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { auflagen } from '../../lib/auflagen';
  import { betriebsart, bioMoeglich } from '../../lib/bio.svelte';

  let { focus = null }: { focus?: string | null } = $props();
  let q = $state(''), meins = $state(true);
  const art = $derived(bioMoeglich() ? betriebsart() : 'konv');
  const passt = (g: string) => !meins || g === 'alle' || art === 'gemischt' || g === art;
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const liste = $derived.by(() => {
    const w = norm(q.trim()).split(/\s+/).filter(Boolean);
    const xs = auflagen().filter(a => (a.id === focus || passt(a.gilt)) && w.every(x => norm(`${a.thema} ${a.text} ${a.stichworte ?? ''} ${a.quelle}`).includes(x)));
    return focus ? [...xs.filter(a => a.id === focus), ...xs.filter(a => a.id !== focus)] : xs;
  });
  const GILT = { alle:'alle Betriebe', bio:'Bio', konv:'konventionell' } as const;
  // beim Sprung über „Warum?“ an den Anfang
  $effect(() => { if (focus) untrack(() => document.getElementById('main')?.scrollTo(0, 0)); });
</script>

<div class="note"><Icon name="info" cls="s" /><span><b>Ohne Gewähr – maßgeblich sind die verlinkten Originale.</b> Die Texte hier sind eigene Kurzfassungen, damit man weiß, worum es geht und wo es steht.</span></div>
<div class="frow">
  <label for="af-q">Suchen<input id="af-q" type="search" bind:value={q} placeholder="z. B. Saatgut, Sperrfrist, UBB"></label>
</div>
<div class="chips">
  <button class="chip" class:on={meins} onclick={() => meins = true}>Für meinen Betrieb</button>
  <button class="chip" class:on={!meins} onclick={() => meins = false}>Alle Themen</button>
</div>

<div class="alist">
  {#each liste as a (a.id)}
    <article class="panel" class:hl={a.id === focus} id="auflage-{a.id}">
      <div class="ahd"><h2>{a.thema}</h2><span class="pill">{GILT[a.gilt]}</span></div>
      <p>{a.text}</p>
      <p class="muted" style="font-size:12.5px">Quelle: {a.quelle} · Stand: {a.stand}</p>
      <div class="btnrow"><a class="btn" href={a.url} target="_blank" rel="noopener"><span aria-hidden="true">🌐</span> Original öffnen</a></div>
    </article>
  {:else}<p class="muted">Nichts gefunden.</p>{/each}
</div>

<style>
  .alist { display:flex; flex-direction:column; gap:10px; }
  .ahd { display:flex; align-items:flex-start; justify-content:space-between; gap:10px; }
  .ahd h2 { font-size:16px; margin:0; line-height:1.3; }
  .hl { box-shadow:inset 0 0 0 2px var(--warn); }
  article p { max-width:75ch; }
</style>
