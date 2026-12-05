<script lang="ts">
  // Regenradar: Niederschlag jetzt und in den nächsten 3 Stunden (GeoSphere Nowcast aus Radar, 1 km, alle 15 Minuten)
  // als Bild über einer grauen Karte mit den eigenen Schlägen. Etwa 120 × 130 km rund um den Hof.
  import { onMount } from 'svelte';
  import L from 'leaflet';
  import 'leaflet/dist/leaflet.css';
  import { data } from '../data.svelte';
  import type { LatLon } from '../core/geo';
  import { BASEMAP_HTML, GEOSPHERE_HTML } from '../quellen';

  let { pos }: { pos: LatLon } = $props();
  const URL0 = 'https://dataset.api.hub.geosphere.at/v1/grid/forecast/nowcast-v1-15min-1km';
  const AT = [45.51, 8.1, 49.47, 17.74];   // Gebiet des Datensatzes
  const DLAT = .009, DLON = .0135;          // etwa 1 km
  // mm je Stunde → Farbe (ein Farbton, hell = wenig, dunkel = viel)
  const STEPS: [number, string][] = [[.1, '#cde2fb'], [.5, '#9ec5f4'], [1, '#6da7ec'], [2, '#3987e5'], [5, '#256abf'], [10, '#184f95'], [20, '#0d366b']];

  let el: HTMLDivElement, map: L.Map | undefined, overlay: L.ImageOverlay | undefined;
  let frames = $state<{ t: string; url: string; max: number }[]>([]), idx = $state(0), phase = $state<'load' | 'ok' | 'err'>('load'), err = $state('');
  let play = $state(false), timer: ReturnType<typeof setInterval> | undefined, bounds: L.LatLngBounds;

  const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const COLORS = STEPS.map(([v, c]) => [v, ...rgb(c)] as number[]);

  async function load() {
    phase = 'load';
    const b = [Math.max(AT[0], pos[0] - .45), Math.max(AT[1], pos[1] - .65), Math.min(AT[2], pos[0] + .45), Math.min(AT[3], pos[1] + .65)];
    try {
      const r = await fetch(`${URL0}?parameters=rr&bbox=${b.map(x => x.toFixed(3)).join(',')}&output_format=geojson`, { signal:AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error('Radar antwortet nicht (' + r.status + ')');
      const j = await r.json();
      const W = Math.ceil((b[3] - b[1]) / DLON), H = Math.ceil((b[2] - b[0]) / DLAT), n = j.timestamps.length;
      const grids = Array.from({ length:n }, () => new Float32Array(W * H).fill(-1));
      for (const f of j.features) {
        const [lon, lat] = f.geometry.coordinates, x = Math.floor((lon - b[1]) / DLON), y = Math.floor((b[2] - lat) / DLAT);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const d = f.properties.parameters.rr.data as number[];
        for (let k = 0; k < n; k++) grids[k][y * W + x] = (d[k] ?? 0) * 4;   // mm in 15 Min. → mm/Std.
      }
      bounds = L.latLngBounds([b[0], b[1]], [b[2], b[3]]);
      frames = grids.map((g, k) => image(g, W, H, j.timestamps[k]));
      idx = 0; phase = 'ok'; show();
    } catch (e: any) { err = navigator.onLine ? String(e?.message ?? e) : 'Kein Netz'; phase = 'err'; }
  }
  function image(g: Float32Array, W: number, H: number, t: string) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d')!, img = ctx.createImageData(W, H);
    let max = 0;
    for (let i = 0; i < g.length; i++) {
      let v = g[i];
      if (v < 0) {   // Lücke im Raster: Nachbarn nehmen
        const x = i % W; v = Math.max(x > 0 ? g[i - 1] : -1, x < W - 1 ? g[i + 1] : -1, i >= W ? g[i - W] : -1, i + W < g.length ? g[i + W] : -1);
      }
      if (v > max) max = v;
      let c0: number[] | null = null;
      for (const s of COLORS) if (v >= s[0]) c0 = s;
      if (!c0) continue;
      img.data.set([c0[1], c0[2], c0[3], 205], i * 4);
    }
    ctx.putImageData(img, 0, 0);
    return { t, url:c.toDataURL(), max };
  }
  function show() {
    if (!map || !frames.length) return;
    const f = frames[idx];
    if (!overlay) overlay = L.imageOverlay(f.url, bounds, { opacity:.9, interactive:false }).addTo(map);
    else overlay.setUrl(f.url);
  }
  $effect(() => { idx; show(); });
  $effect(() => {
    clearInterval(timer);
    if (play) timer = setInterval(() => { idx = (idx + 1) % Math.max(1, frames.length); }, 700);
    return () => clearInterval(timer);
  });

  onMount(() => {
    map = L.map(el, { zoomSnap:.5, maxZoom:13 });
    L.tileLayer('https://mapsneu.wien.gv.at/basemap/bmapgrau/normal/google3857/{z}/{y}/{x}.png', { maxZoom:19, attribution:`${BASEMAP_HTML} · Radar: ${GEOSPHERE_HTML}` }).addTo(map);
    for (const f of data.fields) if (!f.hidden && f.geom) L.polygon(f.geom, { weight:1.5, color:'#c0392b', fillOpacity:.15, interactive:false }).addTo(map);
    L.circleMarker(pos, { radius:5, color:'#fff', weight:2, fillColor:'#c0392b', fillOpacity:1, interactive:false }).addTo(map);
    map.setView(pos, 9);
    load();
    const ro = new ResizeObserver(() => map?.invalidateSize()); ro.observe(el);
    return () => { ro.disconnect(); clearInterval(timer); map?.remove(); map = undefined; };
  });
  const clock = (t: string) => new Date(Date.parse(t) - 15 * 60_000).toLocaleTimeString('de-AT', { hour:'2-digit', minute:'2-digit' });
</script>

<div class="radar">
  <div class="lslot"><div class="lmap" bind:this={el}></div></div>
  {#if phase === 'load'}<p class="muted">Regenradar wird geladen (etwa 2 MB) …</p>
  {:else if phase === 'err'}<p class="muted">{err} <button onclick={load}>Nochmal</button></p>
  {:else}
    <div class="rbar">
      <button class="pp" onclick={() => play = !play} aria-label={play ? 'Anhalten' : 'Abspielen'}>{play ? '❚❚' : '▶'}</button>
      <input type="range" min="0" max={frames.length - 1} bind:value={idx} aria-label="Zeitpunkt" oninput={() => play = false}>
      <b class="num">{clock(frames[idx].t)}</b>
    </div>
    <div class="nleg"><span class="muted">mm/Std.</span>{#each STEPS as [v, c]}<span><i style="background:{c}"></i>{String(v).replace('.', ',')}</span>{/each}</div>
    {#if !frames.some(f => f.max >= .1)}<p class="muted" style="font-size:13px">Im ganzen Ausschnitt kein Regen in den nächsten 3 Stunden.</p>{/if}
  {/if}
</div>

<style>
  .radar .lslot { height:min(60vh, 420px); border-radius:10px; overflow:hidden; }
  .rbar { display:flex; align-items:center; gap:10px; margin:8px 0 4px; }
  .rbar input { flex:1; padding:0; }
  .pp { width:44px; flex:none; }
</style>
