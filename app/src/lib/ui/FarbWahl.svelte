<script lang="ts">
  // Farbauswahl für Kulturen: 24 Farben (bricht um) und „Eigene Farbe“ (Farbwähler des Systems).
  // Eine Farbe außerhalb der Palette gilt als eigene und ist dort ausgewählt.
  import { PALETTE } from '../core/farbe';
  let { value, onWahl }: { value: string; onWahl: (c: string) => void } = $props();
  const v = $derived(String(value ?? '').toLowerCase());
  const eigen = $derived(!!v && !PALETTE.includes(v));
</script>

<div class="chips farben">
  {#each PALETTE as c}<button class="chip" class:on={v === c} onclick={() => onWahl(c)} aria-label="Farbe {c}"><i class="sw lg" style="--c:{c}"></i></button>{/each}
  <label class="chip eigen" class:on={eigen}><i class="sw lg" style="--c:{eigen ? v : 'transparent'}"></i>Eigene Farbe
    <input type="color" value={eigen ? v : '#888888'} onchange={e => onWahl(e.currentTarget.value.toLowerCase())} aria-label="Eigene Farbe wählen"></label>
</div>

<style>
  /* freie Farbe: der Knopf selbst öffnet die Farbauswahl des Systems (Feld unsichtbar darüber) */
  .eigen { position:relative; cursor:pointer; }
  .eigen .sw { box-shadow:inset 0 0 0 1px var(--line); }
  .eigen input { position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:pointer; border:0; padding:0; }
</style>
