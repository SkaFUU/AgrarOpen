<script lang="ts">
  // Zahl mit − / Eingabe / +. onSet bekommt den neuen Wert (null = leer, nur wenn empty erlaubt).
  let { label, value, unit = '', step = 1, min = 0, empty = false, onSet }:
    { label: string; value: number | null | undefined; unit?: string; step?: number; min?: number; empty?: boolean; onSet: (v: number | null) => void } = $props();
  const id = 'n' + Math.random().toString(36).slice(2, 8);
  const r = (v: number) => Math.round(v * 1000) / 1000;
  const bump = (d: number) => onSet(Math.max(min, r((value ?? 0) + d * step)));
  function typed(s: string) {
    if (s.trim() === '') { if (empty) onSet(null); return; }
    const v = parseFloat(s.replace(',', '.'));
    if (isFinite(v) && v >= min) onSet(v);
  }
</script>

<div class="crow"><label for={id}>{label}</label>
  <div class="mstep">
    <button onclick={() => bump(-1)} aria-label="{label} weniger">−</button>
    <input {id} type="number" inputmode="decimal" step="any" value={value ?? ''} onchange={e => typed(e.currentTarget.value)}>
    <button onclick={() => bump(1)} aria-label="{label} mehr">+</button><small>{unit}</small>
  </div>
</div>
