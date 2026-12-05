<script lang="ts">
  // Kultur auswählen: aktive Kulturen als Chips, dazu „Leeren“/„Fertig“ und die Fruchtfolge-Hinweise genau dieses Jahres.
  // Schlagkartei (Fruchtfolge, „Kultur jetzt“) und Karte (Schnellwahl, mehrere Schläge) nutzen dieselbe Auswahl.
  import { data, crop } from '../data.svelte';
  import type { FfEintrag } from '../logic';
  import FfHinweis from './FfHinweis.svelte';

  let { titel, jetzt, extra = [], leeren = false, onWahl, onFertig, hinweise = [] }: {
    titel: string; jetzt: string | null | undefined; extra?: string[]; leeren?: boolean;
    onWahl: (c: string | null) => void; onFertig?: () => void; hinweise?: FfEintrag[];
  } = $props();
  const angebot = $derived(Object.values(data.crops).filter(c => c.active).map(c => c.id).concat(extra));
</script>

<div class="lbl">{titel}</div>
<div class="cropgrid">
  {#each angebot as c (c)}
    <button class="chip" class:on={jetzt === c} onclick={() => onWahl(c)}><i class="sw" style="--c:{crop(c).color}"></i>{crop(c).name}</button>
  {/each}
  {#if leeren}<button class="chip" onclick={() => onWahl(null)}>Leeren</button>{/if}
  {#if onFertig}<button class="chip" onclick={onFertig}>Fertig</button>{/if}
</div>
<!-- der richtige Moment: Hinweise zu genau diesem Jahr (als Kultur oder als Vorfrucht) gleich hier -->
{#each hinweise as h (h.key)}<FfHinweis {h} />{/each}
