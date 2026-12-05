<script lang="ts">
  // Erklärung: sichtbar eine kurze Zeile (bei 360 px einzeilig), der Rest hinter „?“ zum Aufklappen (A13/3).
  // Pflicht-Hinweise (Quellen, Rechtliches, Warnungen der Doku-Ampel) nicht hier hinein – die bleiben immer sichtbar.
  import type { Snippet } from 'svelte';
  import { anleitung } from '../lizenz';
  // mehr = Kapitel der Online-Anleitung (z. B. 'heute.html#die-doku-ampel'): „Mehr in der Anleitung“ in der aufgeklappten Erklärung
  let { kurz, children, klein = false, mehr }: { kurz: string; children?: Snippet; klein?: boolean; mehr?: string } = $props();
  let offen = $state(false);
</script>

<div class="erkl" class:klein>
  <p class="muted ek1"><span>{kurz}</span>{#if children}<button type="button" class="ekq" class:on={offen} aria-expanded={offen}
    aria-label={offen ? 'Erklärung zuklappen' : 'Mehr dazu'} title={offen ? 'Zuklappen' : 'Mehr dazu'} onclick={() => offen = !offen}><span class="ekk">?</span></button>{/if}</p>
  {#if offen && children}<p class="muted ek2">{@render children()}{#if mehr} <a href={anleitung(mehr)} target="_blank" rel="noopener">Mehr in der Anleitung</a>{/if}</p>{/if}
</div>

<style>
  .erkl { margin:4px 0; }
  .erkl p { margin:0; font-size:13px; }
  .erkl.klein p { font-size:12.5px; }
  .ek1 { display:flex; align-items:center; gap:8px; min-height:26px; }
  .ek1 span { min-width:0; }
  /* Tippfläche 40 × 40 px (unsichtbar), sichtbar ein Kreis von 26 px; negativer Rand: die Zeile wird nicht höher */
  .ekq { flex:none; width:40px; height:40px; min-height:0; margin:-7px -7px -7px -7px; padding:0; border:0; border-radius:0;
    background:transparent; display:grid; place-items:center; cursor:pointer; }
  .ekk { width:26px; height:26px; border-radius:50%; font-size:13px; font-weight:700; line-height:1;
    display:grid; place-items:center; background:var(--btn); color:var(--fg); border:1px solid var(--line); box-sizing:border-box; }
  .ekq.on .ekk { background:var(--fg); color:var(--bg); }
  .ekq:focus-visible .ekk { outline:2px solid var(--acc); outline-offset:1px; }
  .ek2 { margin-top:4px !important; padding:8px 10px; border-left:3px solid var(--line); background:var(--sunk); border-radius:4px; }
</style>
