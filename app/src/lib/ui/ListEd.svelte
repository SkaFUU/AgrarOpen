<script lang="ts">
  // Vorschlagsliste: Chips mit × zum Entfernen, Feld + Knopf zum Hinzufügen
  import { fmt } from '../fmt';
  import { say } from '../nav.svelte';

  let { values, numeric = true, unit = '', placeholder = 'neu', keepOne = false, sortText = false, onChange }:
    { values: (number | string)[]; numeric?: boolean; unit?: string; placeholder?: string; keepOne?: boolean; sortText?: boolean; onChange: (v: (number | string)[]) => void } = $props();
  let neu = $state<string | number>('');
  const show = (v: number | string) => typeof v === 'number' ? fmt(v, v % 1 ? (Math.round(v * 100) % 10 ? 2 : 1) : 0) : v;

  function del(i: number) {
    if (keepOne && values.length < 2) { say('Mindestens ein Eintrag bleibt'); return; }
    onChange(values.filter((_, j) => j !== i));
  }
  function add() {
    const raw = String(neu ?? '').trim(); if (!raw) return;
    const x = numeric ? parseFloat(raw.replace(',', '.')) : raw;
    if (numeric && !((x as number) > 0)) { say('Bitte eine Zahl eingeben'); return; }
    if (values.includes(x)) { neu = ''; return; }
    const l = [...values, x];
    if (numeric) (l as number[]).sort((a, b) => a - b); else if (sortText) l.sort((a, b) => parseFloat(String(a)) - parseFloat(String(b)));
    onChange(l); neu = '';
  }
</script>

<div class="chips">
  {#each values as v, i}<button class="chip" onclick={() => del(i)} aria-label="{v} entfernen">{show(v)}{unit ? ' ' + unit : ''} <span class="muted">×</span></button>{/each}
  <span class="mstep">
    {#if numeric}<input type="number" inputmode="decimal" step="any" bind:value={neu} {placeholder} aria-label="Neuer Wert" onkeydown={e => e.key === 'Enter' && add()}>
    {:else}<input bind:value={neu} {placeholder} aria-label="Neuer Wert" onkeydown={e => e.key === 'Enter' && add()}>{/if}
    <button onclick={add} aria-label="Hinzufügen">+</button>
  </span>
</div>
