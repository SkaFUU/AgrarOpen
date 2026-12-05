<script lang="ts">
  // Umriss eines Schlags in der Farbe der Kultur (Listen: Kartei, Schläge); ohne Feldgrenze ein Farbkästchen
  import { toLocal, type LatLon } from '../core/geo';
  let { geom, color, size = 36 }: { geom: LatLon[][] | null; color: string; size?: number } = $props();

  const d = $derived.by(() => {
    if (!geom?.[0]?.length) return '';
    const [lat0, lon0] = geom[0][0];
    const rings = geom.map(r => r.map(p => toLocal(lat0, lon0, p)));
    const xs = rings[0].map(p => p[0]), ys = rings[0].map(p => p[1]);
    const x0 = Math.min(...xs), y1 = Math.max(...ys), w = Math.max(...xs) - x0, h = y1 - Math.min(...ys);
    const k = (size - 4) / Math.max(w, h, 1e-6), ox = (size - w * k) / 2, oy = (size - h * k) / 2;
    return rings.map(r => 'M' + r.map(([x, y]) => `${(ox + (x - x0) * k).toFixed(1)},${(oy + (y1 - y) * k).toFixed(1)}`).join('L') + 'Z').join('');
  });
</script>

{#if d}
  <svg class="fshape" width={size} height={size} viewBox="0 0 {size} {size}" aria-hidden="true"><path {d} fill={color} fill-rule="evenodd" /></svg>
{:else}
  <span class="sw lg" style="--c:{color}"></span>
{/if}

<style>
  .fshape { flex:none; overflow:visible; }
  .fshape path { stroke:var(--fg); stroke-opacity:.55; stroke-width:1.2; stroke-linejoin:round; }
</style>
