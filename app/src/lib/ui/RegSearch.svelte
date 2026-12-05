<script lang="ts">
  // Mittel im Pflanzenschutzmittelregister suchen und alle Angaben holen
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { fetchRegister, searchRegister, type RegData } from '../register';

  let { start = '', onDone, onCancel }: { start?: string; onDone: (r: RegData) => void; onCancel?: () => void } = $props();
  let q = $state(untrack(() => start)), hits = $state<{ name: string; nr: string }[]>([]), busy = $state(''), err = $state('');
  let timer: ReturnType<typeof setTimeout>;

  async function find() {
    clearTimeout(timer); err = '';
    if (q.trim().length < 3) { hits = []; return; }
    try { hits = await searchRegister(q.trim()); if (!hits.length) err = 'Nichts gefunden'; }
    catch (e: any) { err = navigator.onLine ? e.message : 'Kein Netz – das Register geht nur mit Internet'; }
  }
  const typed = () => { clearTimeout(timer); timer = setTimeout(find, 450); };
  async function take(nr: string) {
    err = '';
    try { onDone(await fetchRegister(nr, s => busy = s)); }
    catch (e: any) { err = navigator.onLine ? e.message : 'Kein Netz'; }
    busy = '';
  }
  $effect(() => untrack(() => { if (start) find(); }));
</script>

<div class="panel regs">
  <div class="srow"><input type="search" placeholder="Name oder Registernummer, z. B. Pixxaro" bind:value={q} oninput={typed} onkeydown={e => e.key === 'Enter' && find()} disabled={!!busy}>
    {#if onCancel}<button onclick={onCancel} aria-label="Schließen"><Icon name="close" cls="s" /></button>{/if}</div>
  {#if busy}<p class="muted">Hole aus dem Register: {busy} …</p>
  {:else}
    {#if err}<p class="warnc">{err}</p>{/if}
    <div class="list">{#each hits as h (h.nr)}<button class="row" onclick={() => take(h.nr)}><span class="tico" style="--c:#ff9500"><Icon name="sprayer" /></span>
      <div class="main"><div class="t1">{h.name}</div><div class="t2">Reg.-Nr. {h.nr}</div></div></button>{/each}</div>
  {/if}
  <p class="muted" style="font-size:12px">Daten: Pflanzenschutzmittelregister des BAES. Geholt wird nur, was du antippst; danach ist alles auch offline da.</p>
</div>

<style>
  .regs { display:flex; flex-direction:column; gap:8px; }
  .srow { display:flex; gap:6px; }
</style>
