<script lang="ts">
  // Wetter am Hof: jetzt, Regen der nächsten 3 Stunden (Radar), Stunden mit Spritz- bzw. Streu-Ampel, 9 Tage, Regen-Verlauf, Radarkarte
  import Icon from '../lib/ui/Icon.svelte';
  import RainChart from '../lib/ui/RainChart.svelte';
  import RadarMap from '../lib/ui/RadarMap.svelte';
  import { wetter, loadWetter, upcoming, placeOf, forecastDays, nextRain, type Mode } from '../lib/wetter.svelte';
  import { SYM_TXT, dayKey } from '../lib/core/wetter';
  import { visibleFields } from '../lib/data.svelte';
  import { go, nav } from '../lib/nav.svelte';
  import { can } from '../lib/sync/sync.svelte';
  import SprayLimits from '../lib/ui/SprayLimits.svelte';
  // Zahnrad: Grenzen der Spritzwetter-Ampel (früher Einrichten → Vorschläge)
  let einst = $state(nav.field === 'ampel');
  import { fmt } from '../lib/fmt';
  import { GEOSPHERE_URL, MET_TEXT } from '../lib/quellen';

  const pos = $derived(placeOf());
  $effect(() => { if (pos) loadWetter(pos); });
  const KEYM = 'agraropenAmpel';
  let mode = $state<Mode>((() => { try { return (localStorage.getItem(KEYM) as Mode) || 'spritzen'; } catch { return 'spritzen'; } })());
  $effect(() => { try { localStorage.setItem(KEYM, mode); } catch { } });

  const hs = $derived(upcoming(72, mode));
  let sel = $state(0);
  const h = $derived(hs[Math.min(sel, hs.length - 1)]);
  const ds = $derived(forecastDays());
  const nr = $derived(nextRain());
  let back = $state(30), radar = $state(false);

  const LV = [['gut', 'check', 'ok'], ['bedingt', 'warn', 'mid'], ['nicht', 'close', 'no']] as const;
  const MODES: [Mode, string, string][] = [['spritzen', 'sprayer', 'Spritzen'], ['streuen', 'spreader', 'Düngerstreuen']];
  const hour = (t: string) => String(new Date(t).getHours()).padStart(2, '0');
  const wd = (k: string) => k === dayKey(Date.now()) ? 'Heute' : new Date(k + 'T12:00').toLocaleDateString('de-AT', { weekday:'short', day:'numeric', month:'numeric' });
  const clock = (ms: number) => new Date(ms).toLocaleTimeString('de-AT', { hour:'2-digit', minute:'2-digit' });

  /** gute Zeitfenster eines Tages (5–21 Uhr), z. B. "6–10, 15–18 Uhr" */
  function windows(day: string) {
    const xs = hs.filter(x => dayKey(Date.parse(x.t) - 1800_000) === day);
    if (!xs.length) return null;
    const out: string[] = []; let a: number | null = null, b = 0;
    for (const x of xs) {
      const H = new Date(x.t).getHours(), ok = x.r.level === 0 && H >= 6 && H <= 21;
      if (ok) { if (a == null) a = H - 1; b = H; }
      else if (a != null) { out.push(`${a}–${b}`); a = null; }
    }
    if (a != null) out.push(`${a}–${b}`);
    const mid = xs.filter(x => x.r.level === 1).length;
    return { txt:out.length ? out.join(', ') + ' Uhr' : '', mid };
  }
  const age = $derived(wetter.at ? Math.round((Date.now() - wetter.at) / 60000) : null);
  const maxRain15 = $derived(Math.max(.5, ...nr.steps.map(s => s.rain)));
</script>

<div class="view">
  <div class="vhead"><button class="back" onclick={() => go('heute')}><Icon name="back" cls="s" /> Heute</button>
    <div class="btnrow"><button onclick={() => pos && loadWetter(pos, true)} disabled={wetter.loading}>{wetter.loading ? 'Lädt …' : 'Neu laden'}</button>
      {#if can.setup()}<button class:on={einst} onclick={() => einst = !einst} aria-label="Grenzen der Spritzwetter-Ampel einstellen" title="Grenzen der Ampel"><Icon name="gear" cls="s" /> Ampel</button>{/if}</div></div>
  {#if einst}<SprayLimits />{/if}

  {#if !pos}
    <p class="muted">Für das Wetter braucht es mindestens einen Schlag mit Feldgrenze.</p>
  {:else}
  <div class="cols wcols"><div class="col">
    <!-- Jetzt -->
    {#if hs.length}
      <section class="card">
        <div class="wbig">
          <svg class="wsym xl" aria-hidden="true"><use href="#i-w-{hs[0].sym}" /></svg>
          <div><div class="bignum">{fmt(hs[0].temp)} <small>°C</small></div><div>{SYM_TXT[hs[0].sym]}</div></div>
          <div class="wmeta muted">
            <span><Icon name="wind" cls="s" /> {fmt(hs[0].wind, 1)} m/s, Böen {fmt(hs[0].gust, 1)}</span>
            <span><Icon name="drop" cls="s" /> Luftfeuchte {fmt(hs[0].rh)} %</span>
          </div>
        </div>
        <!-- Regen in den nächsten 3 Stunden (Radar) -->
        {#if nr.steps.length}
          <div>
            <p style="margin:0 0 6px"><b>{nr.first == null ? 'Kein Regen in den nächsten 3 Stunden' : nr.first <= Date.now() ? `Es regnet – ${fmt(nr.sum, 1)} mm in den nächsten 3 Stunden` : `Regen ab etwa ${clock(nr.first)} Uhr`}</b>
              <span class="muted" style="font-size:12px"> · aus dem Radar</span></p>
            {#if nr.sum >= .05}
              <div class="r15" role="img" aria-label="Regen je Viertelstunde, nächste 3 Stunden">
                {#each nr.steps as s}<div title="{clock(Date.parse(s.t) - 900_000)}: {fmt(s.rain, 1)} mm"><i style="height:{Math.max(s.rain > 0 ? 8 : 2, s.rain / maxRain15 * 100)}%" class:dry={s.rain < .05}></i></div>{/each}
              </div>
              <div class="r15x muted"><span>jetzt</span><span>+1 Std.</span><span>+2 Std.</span><span>+3 Std.</span></div>
            {/if}
          </div>
        {/if}
      </section>
    {/if}

    <!-- Stunden mit Ampel -->
    <section><h2 class="cap">Stunden · Ampel für</h2>
      <div class="chips" style="margin:8px 0">
        {#each MODES as [m, ic, n]}<button class="chip" class:on={mode === m} onclick={() => mode = m}><Icon name={ic} cls="s" /> {n}</button>{/each}
      </div>
      {#if hs.length}
        <div class="card">
          <div class="hstrip" role="group" aria-label="Stunden">
            {#each hs as x, i}
              <button class="hcol" class:on={i === sel} onclick={() => sel = i} aria-label="{wd(dayKey(Date.parse(x.t) - 1800_000))} {hour(x.t)} Uhr: {SYM_TXT[x.sym]}, {fmt(x.temp)} Grad, {LV[x.r.level][0]}">
                <span class="hd">{i === 0 || hour(x.t) === '01' ? wd(dayKey(Date.parse(x.t) - 1800_000)).split(',')[0] : ''}</span>
                <span>{hour(x.t)}</span>
                <svg class="wsym" aria-hidden="true"><use href="#i-w-{x.sym}" /></svg>
                <b>{fmt(x.temp)}°</b>
                <span class="rn" class:z={x.rain < .1}>{x.rain >= .1 ? fmt(x.rain, 1) : '·'}</span>
                <span class="wn">{fmt(x.wind)}<small>/{fmt(x.gust)}</small></span>
                <i class="dot {LV[x.r.level][2]}"></i>
              </button>
            {/each}
          </div>
          <div class="hleg muted"><span>Regen mm</span><span>Wind/Böen m/s</span></div>
          {#if h}
            <div class="wnow">
              <span class="wl {LV[h.r.level][2]}"><Icon name={LV[h.r.level][1]} cls="s" /> {mode === 'streuen' ? 'Streuen' : 'Spritzen'}: {LV[h.r.level][0]}</span>
              <span class="muted">{wd(dayKey(Date.parse(h.t) - 1800_000))}, {hour(h.t)} Uhr</span>
            </div>
            {#if h.r.why.length}<p class="muted" style="font-size:13px;margin:0">{h.r.why.join(' · ')}</p>{/if}
          {/if}
          <p class="muted" style="font-size:11.5px;margin:0">Orientierung – {mode === 'streuen' ? 'Streutabelle und Nitrat-Aktionsprogramm' : 'die Auflagen des Mittels'} gehen vor.</p>
        </div>
      {:else}<p class="muted">{wetter.loading ? 'Wetter wird geladen …' : wetter.error || 'Keine Vorhersage da.'}</p>{/if}
    </section>

    <!-- Tage -->
    {#if ds.length}
      <section><h2 class="cap">Die nächsten Tage</h2>
        <div class="list">
          {#each ds as d (d.date)}
            {@const w = d.src === 'geo' ? windows(d.date) : null}
            <div class="row drow">
              <div class="dd">{wd(d.date)}</div>
              <svg class="wsym" aria-hidden="true"><use href="#i-w-{d.sym}" /></svg>
              <div class="main">
                <div class="t1 num">{fmt(d.tmax)}° <span class="muted" style="font-weight:400">/ {fmt(d.tmin)}°</span></div>
                <div class="t2">
                  {#if w}{#if w.txt}<span class="pos">{mode === 'streuen' ? 'Streuen' : 'Spritzen'} gut: {w.txt}</span>{:else}<span>{mode === 'streuen' ? 'Streuen' : 'Spritzen'}: {w.mid ? 'nur bedingt' : 'kein gutes Fenster'}</span>{/if}
                  {:else}Wind bis {fmt(d.wind)} m/s{d.gust > d.wind + 1 ? `, Böen ${fmt(d.gust)}` : ''}{/if}
                </div>
              </div>
              <div class="end"><b class="rainc">{d.rain >= .1 ? fmt(d.rain, 1) + ' mm' : '–'}</b>{#if d.prob != null && d.rain >= .1}<div class="muted" style="font-size:11.5px">{Math.round(d.prob)} %</div>{/if}</div>
            </div>
          {/each}
        </div>
        <p class="muted" style="font-size:11.5px">Bis übermorgen stündlich und auf 1 km genau (GeoSphere Austria), danach Tendenz (MET Norway, Modell des ECMWF).</p>
      </section>
    {/if}
  </div><div class="col">
    <!-- Regen gefallen und vorhergesagt -->
    <section><h2 class="cap">Niederschlag</h2>
      <div class="chips" style="margin:8px 0">{#each [14, 30, 60] as n}<button class="chip" class:on={back === n} onclick={() => back = n}>{n} Tage zurück</button>{/each}</div>
      <div class="card">
        {#if wetter.past.length || ds.length}<RainChart {back} />{:else}<p class="muted">{wetter.loading ? 'Wird geladen …' : 'Noch keine Werte.'}</p>{/if}
        <p class="muted" style="font-size:11.5px;margin:0">Gefallen: INCA-Analyse von GeoSphere Austria (Radar und Messstationen, 1 km).</p>
      </div>
    </section>

    <!-- Radar -->
    <section><h2 class="cap">Regenradar · nächste 3 Stunden</h2>
      {#if radar}<RadarMap {pos} />
      {:else}<button class="cta sm" onclick={() => radar = true}><Icon name="radar" /> Regenradar zeigen</button>{/if}
    </section>

    <p class="muted" style="font-size:11.5px">Datenquelle: GeoSphere Austria – <a href={GEOSPHERE_URL} target="_blank" rel="noopener">{GEOSPHERE_URL}</a> · Tage 3–9: {MET_TEXT}{age != null ? ` · vor ${age} Min. geladen` : ''}{wetter.error ? ' · ' + wetter.error : ''}{visibleFields().length > 1 ? ' · Mitte aller Schläge' : ''}</p>
  </div></div>
  {/if}
</div>

<style>
  .wbig { display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
  .wmeta { display:flex; flex-direction:column; gap:4px; font-size:13.5px; margin-left:auto; }
  .wmeta span { display:flex; align-items:center; gap:6px; }
  .wsym { width:30px; height:30px; flex:none; fill:none; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round; }
  .wsym.xl { width:64px; height:64px; }
  .r15 { display:grid; grid-template-columns:repeat(12, 1fr); gap:2px; height:44px; align-items:end; }
  .r15 div { height:100%; display:flex; align-items:flex-end; }
  .r15 i { display:block; width:100%; background:var(--rain); border-radius:3px 3px 0 0; }
  .r15 i.dry { background:var(--line); }
  .r15x { display:flex; justify-content:space-between; font-size:11px; margin-top:2px; }
  .hstrip { display:flex; gap:2px; overflow-x:auto; scrollbar-width:thin; padding-bottom:4px; }
  .hcol { flex:none; width:46px; display:flex; flex-direction:column; align-items:center; gap:3px; padding:4px 0 8px; border-radius:8px; font-size:12px; background:transparent; font-variant-numeric:tabular-nums; }
  .hcol .wsym { width:26px; height:26px; }
  .hcol.on { background:var(--sunk); box-shadow:inset 0 0 0 2px var(--fg); }
  .hcol .hd { height:14px; color:var(--muted); font-size:11px; white-space:nowrap; }
  .hcol .rn { color:var(--rain); font-weight:600; }
  .hcol .rn.z { color:var(--muted); }
  .hcol .wn small { color:var(--muted); }
  .dot { width:12px; height:12px; border-radius:50%; display:block; }
  .dot.ok { background:var(--ok); } .dot.mid { background:var(--warn); } .dot.no { background:var(--acc); }
  .hleg { display:flex; gap:16px; font-size:11.5px; }
  .drow { gap:10px; }
  .dd { width:84px; flex:none; font-weight:600; font-size:14px; }
  .rainc { color:var(--rain); }
  .pos { color:var(--ok); }
</style>
