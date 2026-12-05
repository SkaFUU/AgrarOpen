<script lang="ts">
  // Feld-Modus (A7): ein Auftrag am Handy – oben groß, was noch zu tun ist (Rest-ha, Füllungen, Mittel je Füllung, Zeit),
  // darunter die Schläge (offen oben, erledigt unten) mit großem „Erledigt“, eine kleine Karte. Für Handschuhe und Sonne.
  import Icon from '../lib/ui/Icon.svelte';
  import TypeIcon from '../lib/ui/TypeIcon.svelte';
  import FieldMap from '../lib/ui/FieldMap.svelte';
  import { data, F, crop, type Field } from '../lib/data.svelte';
  import { feldAuftrag, feldZahlen, zuruecknehmen } from '../lib/feldmodus.svelte';
  import { schlagErledigen } from '../lib/wizard.svelte';
  import { nav, go } from '../lib/nav.svelte';
  import { can, sync } from '../lib/sync/sync.svelte';
  import { fdate, fdt, fha, rateStr } from '../lib/fmt';

  const a = $derived(feldAuftrag(nav.field));
  const zz = $derived(a ? feldZahlen(a) : null);
  const t = $derived(zz?.t), p = $derived(zz?.p), rate = $derived(zz?.rate ?? null), psm = $derived(!!zz?.psm), g = $derived(zz?.g);
  const restHa = $derived(zz?.restHa ?? 0), gesamtHa = $derived(zz?.gesamtHa ?? 0);
  const r = $derived(zz?.r ?? { restHa:0, bruehe:null, mittel:null, fuellungen:null, stunden:null });
  const erledigt = $derived(a ? a.alle.filter(id => a.erledigt[id]) : []);
  const arbeit = (id: string) => data.measures.find(m => m.id === id);

  /** Zahl ohne unnötige Stellen: ab 100 ganz, sonst bis 2 Nachkommastellen */
  const z = (x: number) => x.toLocaleString('de-AT', { maximumFractionDigits:x >= 100 ? 0 : 2 });
  function dauer(h: number) {
    const min = Math.round(h * 60);
    if (min < 60) return `${min} Min.`;
    return `${Math.floor(min / 60)} Std.${min % 60 ? ` ${min % 60} Min.` : ''}`;
  }
  const farbe = (f: Field) => !a?.alle.includes(f.id) ? null : a.erledigt[f.id] ? '#3f9a4f' : '#f0a030';
  const fremd = (f: Field) => !a?.alle.includes(f.id);
</script>

<div class="view feld">
  <div><button class="back" onclick={() => go('heute')}><Icon name="back" cls="s" /> Heute</button></div>
  {#if !a || !t}
    <p class="muted">Dieser Auftrag ist nicht mehr offen.</p>
  {:else}
    <header class="kopf">
      <TypeIcon type={t.type} />
      <div><h1>{t.name}</h1>
        <div class="muted">{[p && rate ? `${p.name} · ${rateStr(rate, p.unit)} ${p.unit}/ha` : '', p && rate && psm && t.water ? `Wasser ${t.water} l/ha` : '', fdate(a.date + 'T12:00'), a.note]
          .filter(Boolean).join(' · ')}</div></div>
    </header>

    {#if a.fertig}
      <div class="note fertig"><Icon name="check" cls="s" /><span><b>Auftrag fertig.</b> Alle Schläge sind eingetragen.</span></div>
    {/if}

    <!-- oben groß: was noch fehlt -->
    <div class="zahlen" role="group" aria-label="Noch zu tun">
      <div class="zahl"><span class="zk">Noch offen</span><b class="num">{z(restHa)} ha</b><span class="zs">von {z(gesamtHa)} ha · {a.fields.length} von {a.alle.length} {a.alle.length === 1 ? 'Schlag' : 'Schlägen'}</span></div>
      {#if r.fuellungen && r.fuellungen.anzahl}
        {@const f = r.fuellungen}
        <div class="zahl"><span class="zk">Füllungen</span><b class="num">{f.anzahl}</b>
          <span class="zs">{#if f.voll}{f.letzte ? `${f.anzahl - 1} volle` : 'alle voll'} à {z(f.voll.menge)} {f.einheit}{:else}weniger als ein voller Behälter ({z(g!.behaelter!.menge)} {f.einheit}){/if}</span></div>
        {#if f.voll}
          <div class="zahl"><span class="zk">{psm ? 'Mittel je volle Füllung' : 'je volle Füllung'}</span><b class="num">{z(f.voll.mittel)} {p?.unit}</b>
            <span class="zs">{psm ? `in ${z(f.voll.menge)} l Brühe` : `${p?.name ?? ''}`}</span></div>
        {/if}
        {#if f.letzte}
          <div class="zahl letzte"><span class="zk">{f.voll ? 'Letzte Füllung' : 'Füllung'}</span><b class="num">{z(f.letzte.menge)} {f.einheit}</b>
            <span class="zs">{psm ? `mit ${z(f.letzte.mittel)} ${p?.unit} Mittel` : 'Restmenge'} – damit nichts übrig bleibt</span></div>
        {/if}
      {:else if r.mittel != null && restHa > 0}
        <div class="zahl"><span class="zk">{p?.name ?? 'Mittel'} gesamt</span><b class="num">{z(r.mittel)} {p?.unit}</b>
          <span class="zs">{r.bruehe != null ? `in ${z(r.bruehe)} l Brühe` : ''}</span></div>
      {/if}
      {#if r.stunden != null && restHa > 0}
        <div class="zahl"><span class="zk">Zeit bis fertig</span><b class="num">{dauer(r.stunden)}</b><span class="zs">bei {z(g!.haH)} ha/Std., ohne Füllen und Fahrten</span></div>
      {/if}
    </div>
    {#if restHa > 0 && p && rate && !r.fuellungen}
      <p class="muted klein">{!g ? 'Kein Gerät beim Auftrag.' : !g.behaelter ? `Füllungen: beim Gerät „${g.name}“ den Behälter eintragen (Einrichten → Maschinen).`
        : psm && !t.water ? 'Füllungen: in der Vorlage die Wassermenge eintragen.'
        : `Füllungen: Behälter (${g.behaelter.einheit}) und Mittel (${p.unit}) passen nicht zusammen – nur die Gesamtmenge.`}</p>
    {/if}

    {#if sync.conf && sync.away}
      <!-- am Feld meist ohne Netz: alles geht weiter, eingetragen wird am Gerät, abgeglichen daheim -->
      <div class="note"><Icon name="cloud" cls="s" /><span><b>Ohne Verbindung zum Hof-Server.</b> „Erledigt“ geht trotzdem. Die Einträge bleiben auf diesem Gerät vorgemerkt{sync.open ? ` (${sync.open})` : ''} und gehen an den Hof-Server, sobald du wieder im WLAN daheim bist.</span></div>
    {/if}

    <section><h2 class="cap">Schläge</h2>
      <div class="list">
        {#each a.fields as id (id)}
          {@const f = F(id)}
          <div class="row schlag">
            <div class="main"><div class="t1">{f?.name ?? '?'}</div><div class="t2 num">{fha(f?.ha ?? 0)} · {crop(f?.cur).name}</div></div>
            {#if can.enter()}<button class="erledigt" onclick={() => schlagErledigen(a.id, id)}><Icon name="check" /> Erledigt</button>{/if}
          </div>
        {/each}
        {#each erledigt as id (id)}
          {@const f = F(id)}
          {@const m = arbeit(a.erledigt[id])}
          <div class="row schlag fertig-s">
            <div class="main"><div class="t1"><s>{f?.name ?? '?'}</s></div>
              <div class="t2">erledigt{m ? ` ${fdt(m.at)}` : ''}{m?.enteredBy ? ` · ${m.enteredBy}` : ''}{m?.weather ? ` · ${Math.round(m.weather.temp)} °C` : ''}</div></div>
            {#if m && can.editMeasure(m)}<button class="zurueck" onclick={() => zuruecknehmen(m.id)}>Rückgängig</button>{/if}
          </div>
        {/each}
      </div>
    </section>

    {#if a.alle.some(id => F(id)?.geom)}
      <div class="mapbox mini"><FieldMap selected={a.fields} fit={a.id} colorOf={farbe} hellOf={fremd} kraeftig /></div>
      <p class="muted klein legende"><span class="sw" style="--c:#f0a030"></span> offen <span class="sw" style="--c:#3f9a4f"></span> erledigt</p>
    {/if}
  {/if}
</div>

<style>
  .kopf { display:flex; align-items:center; gap:10px; }
  .kopf h1 { margin:0; font-size:22px; }
  .fertig { align-items:center; border-left:4px solid var(--ok); }
  /* große Zahlen: Handy 2 Spalten, PC eine Reihe */
  .zahlen { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px; }
  @media (min-width:900px) { .zahlen { grid-template-columns:none; grid-auto-flow:column; grid-auto-columns:minmax(0, 1fr); } }
  .zahl { display:flex; flex-direction:column; gap:2px; padding:12px; background:var(--panel); border:1px solid var(--line); border-radius:12px; min-width:0; }
  .zahl b { font-size:26px; line-height:1.15; color:var(--fg); }
  .zk { font-size:13px; color:var(--muted); }
  .zs { font-size:12.5px; color:var(--muted); overflow-wrap:anywhere; }
  .zahl:first-child { grid-column:span 2; }
  @media (min-width:900px) { .zahl:first-child { grid-column:auto; } }
  .letzte { border-left:4px solid var(--warn); }
  .klein { font-size:12.5px; }
  /* Schläge: großer Knopf für Handschuhe und Sonne (mind. 56 px hoch, kräftiger Kontrast) */
  .schlag { align-items:center; min-height:64px; }
  .schlag .t1 { font-size:17px; font-weight:600; }
  .erledigt { min-height:56px; min-width:132px; padding:0 18px; border-radius:12px; font-size:18px; font-weight:700;
    background:var(--fg); color:var(--bg); border:none; display:flex; align-items:center; justify-content:center; gap:8px; }
  .erledigt:hover { opacity:.9; background:var(--fg); }
  .fertig-s { opacity:.75; }
  .fertig-s s { text-decoration-thickness:2px; }
  .zurueck { min-height:48px; padding:0 14px; border-radius:10px; font-weight:600; }
  .legende { display:flex; align-items:center; gap:6px; }
  .sw { width:12px; height:12px; border-radius:3px; background:var(--c); display:inline-block; }
</style>
