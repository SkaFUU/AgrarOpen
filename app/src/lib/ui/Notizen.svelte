<script lang="ts">
  // Release-Notizen im Update-Fenster: gerendert (Überschrift, Liste, fett, Link) statt Roh-Markdown – lib/notizen.ts escaped zuerst
  import { notizenHtml } from '../notizen';
  let { text }: { text?: string | null } = $props();
  const html = $derived(notizenHtml(text));
</script>

{#if html}<details class="notizen" open><summary>Was ist neu?</summary><div class="nz">{@html html}</div></details>{/if}

<style>
  .notizen { margin:4px 0 8px; }
  .notizen summary { cursor:pointer; font-size:13px; color:var(--tab); }
  .nz { font-size:13px; max-height:320px; overflow:auto; padding:2px 10px 4px; border-left:3px solid var(--line); margin-top:6px; overflow-wrap:anywhere; }
  .nz :global(p) { margin:6px 0; }
  .nz :global(p.nh) { margin:10px 0 2px; }
  .nz :global(ul) { margin:2px 0 6px; padding-left:18px; }
  .nz :global(li) { margin:2px 0; }
</style>
