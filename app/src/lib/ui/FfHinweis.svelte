<script lang="ts">
  // Fruchtfolge-Empfehlung: offen (gelb, „Bewusst so“) oder quittiert (grau, „Rückgängig“) – Schlagkartei und Karte
  import Icon from './Icon.svelte';
  import { setFfOk } from '../actions';
  import { warum } from '../auflagen';
  import { can } from '../sync/sync.svelte';
  import type { FfEintrag } from '../logic';

  let { h }: { h: FfEintrag } = $props();
</script>

<div class="note ffr" class:w={!h.ok} class:ok={h.ok}><Icon name={h.ok ? 'check' : 'warn'} cls="s" />
  <span>{h.text}{#if h.ok} <i class="muted">· bewusst so</i>{/if}</span>
  <button class="why" onclick={() => warum(h.art === 'leguminosen' ? 'bio-vo' : 'fruchtfolge')} aria-label="Warum?">ⓘ</button>
  {#if can.setup()}<button class="chip" onclick={() => setFfOk(h.key, !h.ok)}>{h.ok ? 'Rückgängig' : 'Bewusst so'}</button>{/if}
</div>

<style>
  .ffr { align-items:center; }
  .ffr > span { flex:1; min-width:0; }
  .ffr .chip { flex:none; padding:8px 12px; font-size:13px; }
  .ffr.ok { color:var(--muted); }
  .ffr.ok :global(.ic) { color:var(--ok); }
</style>
