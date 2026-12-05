<script lang="ts">
  // Wetter und Ampel (Spritzen oder Streuen) für die nächsten 24 Stunden; mehr auf der Wetterseite
  import Icon from './Icon.svelte';
  import { wetter, loadWetter, upcoming, placeOf, nextRain, type Mode } from '../wetter.svelte';
  import { SYM_TXT } from '../core/wetter';
  import { go } from '../nav.svelte';
  import { fmt } from '../fmt';
  import { GEOSPHERE_URL } from '../quellen';

  const pos = $derived(placeOf());
  $effect(() => { if (pos) loadWetter(pos); });
  const KEYM = 'agraropenAmpel';
  let mode = $state<Mode>((() => { try { return (localStorage.getItem(KEYM) as Mode) || 'spritzen'; } catch { return 'spritzen'; } })());
  $effect(() => { try { localStorage.setItem(KEYM, mode); } catch { } });
  const hs = $derived(upcoming(24, mode));
  let sel = $state(0);
  const h = $derived(hs[Math.min(sel, hs.length - 1)]);
  const nr = $derived(nextRain());
  const LV = [['gut', 'check', 'ok'], ['bedingt', 'warn', 'mid'], ['nicht', 'close', 'no']] as const;
  const hour = (t: string) => String(new Date(t).getHours()).padStart(2, '0');
  const day = (t: string) => new Date(t).toLocaleDateString('de-AT', { weekday:'short' });
  const clock = (ms: number) => new Date(ms).toLocaleTimeString('de-AT', { hour:'2-digit', minute:'2-digit' });
  const age = $derived(wetter.at ? Math.round((Date.now() - wetter.at) / 60000) : null);
  const what = $derived(mode === 'streuen' ? 'Streuen' : 'Spritzen');
</script>

<section><h2 class="cap">Wetter · Ampel</h2>
  {#if !pos}
    <p class="muted">Für das Wetter braucht es mindestens einen Schlag mit Feldgrenze.</p>
  {:else if !hs.length}
    <div class="card"><p class="muted">{wetter.loading ? 'Wetter wird geladen …' : wetter.error || 'Keine Vorhersage da.'}</p>
      {#if !wetter.loading}<div class="btnrow"><button onclick={() => loadWetter(pos, true)}>Neu laden</button></div>{/if}</div>
  {:else}
    <div class="card wcard">
      <div class="wkopf">
        <svg class="wsym" aria-hidden="true"><use href="#i-w-{hs[0].sym}" /></svg>
        <b class="num" style="font-size:20px">{fmt(hs[0].temp)} °C</b><span class="muted">{SYM_TXT[hs[0].sym]}</span>
        <span class="grow"></span>
        <div class="seg" role="group" aria-label="Ampel für">
          <button class:on={mode === 'spritzen'} onclick={() => mode = 'spritzen'}><Icon name="sprayer" cls="s" /> Spritzen</button>
          <button class:on={mode === 'streuen'} onclick={() => mode = 'streuen'}><Icon name="spreader" cls="s" /> Streuen</button>
        </div>
      </div>
      {#if nr.steps.length}
        <p class="rainnote" class:wet={nr.first != null}><Icon name="drop" cls="s" />
          {nr.first == null ? 'Kein Regen in den nächsten 3 Stunden' : nr.first <= Date.now() ? `Es regnet – ${fmt(nr.sum, 1)} mm bis in 3 Std.` : `Regen ab etwa ${clock(nr.first)} Uhr`}</p>
      {/if}
      <div class="wnow">
        <span class="wl {LV[h.r.level][2]}"><Icon name={LV[h.r.level][1]} cls="s" /> {what}: {LV[h.r.level][0]}</span>
        <span class="muted">{sel ? day(h.t) + ' ' + hour(h.t) + ' Uhr' : 'jetzt'}</span>
      </div>
      <div class="kv">
        <div><small>Wind</small><b>{fmt(h.wind, 1)}</b> <span class="muted">m/s</span></div>
        <div><small>Böen</small><b>{fmt(h.gust, 1)}</b> <span class="muted">m/s</span></div>
        <div><small>Temperatur</small><b>{fmt(h.temp)}</b> <span class="muted">°C</span></div>
        <div><small>Luftfeuchte</small><b>{fmt(h.rh)}</b> <span class="muted">%</span></div>
        <div><small>Regen</small><b>{fmt(h.rain, 1)}</b> <span class="muted">mm</span></div>
      </div>
      {#if h.r.why.length}<p class="muted" style="font-size:13px">{h.r.why.join(' · ')}</p>{/if}
      <div class="wstrip" role="group" aria-label="{what}-Ampel je Stunde">
        {#each hs as x, i}
          <button class="wh {LV[x.r.level][2]}" class:on={i === sel} onclick={() => sel = i} aria-label="{day(x.t)} {hour(x.t)} Uhr: {LV[x.r.level][0]}">
            <span>{i === 0 || hour(x.t) === '00' ? day(x.t) : ''}</span><Icon name={LV[x.r.level][1]} cls="s" /><span>{hour(x.t)}</span>
          </button>
        {/each}
      </div>
      <div class="btnrow"><button onclick={() => go('wetter')}><Icon name="radar" cls="s" /> 9 Tage · Regen · Radar</button></div>
      <p class="muted" style="font-size:11.5px">Orientierung, {mode === 'streuen' ? 'Streutabelle und Nitrat-Aktionsprogramm' : 'die Auflagen des Mittels'} gehen vor. Datenquelle: GeoSphere Austria – <a href={GEOSPHERE_URL} target="_blank" rel="noopener">{GEOSPHERE_URL}</a>{age != null ? ` · vor ${age} Min. geladen` : ''}{wetter.error ? ' · ' + wetter.error : ''}</p>
    </div>
  {/if}
</section>

<style>
  /* nicht .wtop: so heißt die Kopfzeile des Eintragen-Assistenten (app.css) */
  .wkopf { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  .wkopf .grow { flex:1; }
  .wsym { width:34px; height:34px; fill:none; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round; }
  .seg { display:flex; background:var(--sunk); border-radius:999px; padding:2px; }
  .seg button { background:transparent; border-radius:999px; padding:9px 12px; font-size:13px; display:inline-flex; align-items:center; gap:5px; }
  .seg button.on { background:var(--warn); color:#000; font-weight:600; }
  .rainnote { display:flex; align-items:center; gap:6px; margin:0; font-size:14px; color:var(--muted); }
  .rainnote.wet { color:var(--rain); font-weight:600; }
</style>
