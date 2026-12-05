<script lang="ts">
  // QR-Code als SVG – immer schwarz auf weiß mit Rand (sonst lesen ihn manche Handy-Kameras im dunklen Design nicht)
  import { qrRows, qrPath } from '../sync/pair';
  let { text, size = 220 }: { text: string; size?: number } = $props();
  const rows = $derived(qrRows(text));
  const n = $derived(rows.length);
</script>

<svg class="qr" width={size} height={size} viewBox="-3 -3 {n + 6} {n + 6}" role="img" aria-label="QR-Code" shape-rendering="crispEdges">
  <rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" />
  <path d={qrPath(rows)} fill="#000" />
</svg>

<style>
  .qr { display:block; border-radius:6px; max-width:100%; height:auto; }
</style>
