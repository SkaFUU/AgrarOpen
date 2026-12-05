<script lang="ts">
  // Zwischenfrucht als Vorfrucht der nächsten Kultur (NAPV Anlage 3 Abschnitt III): Leguminosenanteil (steht bei der Saat fest)
  // und Nutzung (Ist – bis zur Düngung der Folgekultur änderbar). Begrünung (CoverCard) und Assistent (Säen einer Zwischenfrucht).
  import { LAND } from '../laender/index';
  import { fmt } from '../fmt';

  let { leg, genutzt, onSet }: { leg: boolean | null; genutzt: boolean | null; onSet: (leg: boolean | null, genutzt: boolean | null) => void } = $props();
  // Abzüge aus dem Länderpaket (nicht abtippen)
  const R = LAND.nRegeln?.zwischenfrucht;
  const g = R?.(true, true).kgN ?? 0, u = R?.(true, false).kgN ?? 0;
</script>

<div class="lbl">Leguminosenanteil über 60 %?</div>
<div class="chips"><button class="chip" class:on={leg === true} onclick={() => onSet(true, genutzt)}>ja</button>
  <button class="chip" class:on={leg === false} onclick={() => onSet(false, null)}>nein</button></div>
{#if leg}
  <div class="lbl">Wird sie genutzt (Futter, Ernte)?</div>
  <div class="chips">{#each [[true, 'ja'], [false, 'nein'], [null, 'noch offen']] as [v, t] (t)}<button class="chip" class:on={genutzt === v} onclick={() => onSet(true, v as boolean | null)}>{t}</button>{/each}</div>
{/if}
<p class="muted" style="font-size:12.5px">Für die Folgekultur: über 60 % Leguminosen genutzt −{fmt(g)} kg N, ungenutzt −{fmt(u)} kg N, sonst kein Abzug. Nutzung noch offen: vorsichtig −{fmt(u)} kg N.</p>
