<script lang="ts">
  // Zuklappbarer Abschnitt (Schlagkartei); offen/zu wird pro Abschnitt im Browser gemerkt (gilt für alle Schläge)
  import { untrack, type Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  let { id, title, info = '', open: dflt = true, children }: { id: string; title: string; info?: string; open?: boolean; children: Snippet } = $props();

  const KEY = 'agraropenFold';
  const read = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
  let open = $state(untrack(() => read()[id] ?? dflt));
  function toggle() {
    open = !open;
    try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]:open })); } catch { }
  }
</script>

<section class="fold">
  <button class="fhd" aria-expanded={open} onclick={toggle}>
    <h2 class="cap">{title}</h2>
    {#if !open && info}<span class="fin">{info}</span>{/if}
    <span class="grow"></span>
    <span class="chev" class:open><Icon name="back" cls="s" /></span>
  </button>
  {#if open}{@render children()}{/if}
</section>

<style>
  .fhd { display:flex; align-items:center; gap:10px; width:100%; min-height:44px; background:transparent; padding:6px 2px; border-radius:6px; text-align:left; min-width:0; }
  .fhd:hover { background:var(--hover); }
  .fin { font-size:13px; color:var(--fg); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }
  .grow { flex:1; }
  .chev { display:flex; color:var(--muted); transform:rotate(-90deg); transition:transform .15s; }
  .chev.open { transform:rotate(90deg); }
  @media (prefers-reduced-motion:reduce) { .chev { transition:none; } }
</style>
