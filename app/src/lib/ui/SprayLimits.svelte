<script lang="ts">
  // Grenzen der Spritzwetter-Ampel (Zahnrad auf der Wetter-Seite) – Setting „spray“
  import NumRow from './NumRow.svelte';
  import { data } from '../data.svelte';
  import { setSetting } from '../actions';
  import { limits } from '../wetter.svelte';
  import type { Limits } from '../core/spritzen';

  const L = $derived(limits());
  /** eine Spritzgrenze setzen; bei Paaren [gelb, rot] einen der beiden Werte */
  const setL = (k: keyof Limits, i?: number) => (v: number | null) => {
    if (v === null) return;
    const cur = L[k], val = Array.isArray(cur) ? cur.map((x, j) => j === i ? v : x) : v;
    setSetting('spray', { ...(data.settings.spray ?? {}), [k]:val });
  };
</script>

<section><h2 class="cap">Spritzwetter: Grenzen der Ampel</h2>
  <div class="panel">
    <div class="lbl">Wind (m/s)</div>
    <NumRow label="gelb ab" value={L.wind[0]} unit="m/s" step={.5} onSet={setL('wind', 0)} />
    <NumRow label="rot ab" value={L.wind[1]} unit="m/s" step={.5} onSet={setL('wind', 1)} />
    <div class="lbl">Böen (m/s)</div>
    <NumRow label="gelb ab" value={L.gust[0]} unit="m/s" step={.5} onSet={setL('gust', 0)} />
    <NumRow label="rot ab" value={L.gust[1]} unit="m/s" step={.5} onSet={setL('gust', 1)} />
    <div class="lbl">Temperatur (°C)</div>
    <NumRow label="gelb unter" value={L.tempLo} unit="°C" min={-20} onSet={setL('tempLo')} />
    <NumRow label="gelb über" value={L.tempHi[0]} unit="°C" onSet={setL('tempHi', 0)} />
    <NumRow label="rot über" value={L.tempHi[1]} unit="°C" onSet={setL('tempHi', 1)} />
    <div class="lbl">Luftfeuchte (%)</div>
    <NumRow label="gelb unter" value={L.rh[0]} unit="%" step={5} onSet={setL('rh', 0)} />
    <NumRow label="rot unter" value={L.rh[1]} unit="%" step={5} onSet={setL('rh', 1)} />
    <div class="lbl">Regen</div>
    <NumRow label="rot ab (in der Stunde)" value={L.rainNow} unit="mm" step={.1} onSet={setL('rainNow')} />
    <NumRow label="gelb ab (nächste 3 Std.)" value={L.rainSoon} unit="mm" step={.5} onSet={setL('rainSoon')} />
  </div>
  <p class="muted" style="font-size:12.5px">Orientierungswerte – die Auflagen des Mittels gehen immer vor.</p>
  {#if data.settings.spray}<div class="btnrow"><button onclick={() => setSetting('spray', null)}>Vorgabewerte zurückholen</button></div>{/if}
</section>
