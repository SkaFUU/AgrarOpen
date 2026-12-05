<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte';
  import Erkl from '../lib/ui/Erkl.svelte';
  import TypeIcon from '../lib/ui/TypeIcon.svelte';
  import FieldMap from '../lib/ui/FieldMap.svelte';
  import WetterCard from '../lib/ui/WetterCard.svelte';
  import { data, F, T, crop, visibleFields, anhangZahl } from '../lib/data.svelte';
  import { hints, prodTxt, ffHeute, type Hint } from '../lib/logic';
  import { fristen, dokuPunkte, ampel, arbeiten, felder, feldHinweise, restHinweise, heuteIso, type Ziel, type Punkt } from '../lib/cockpit';
  import { loadWetter, placeOf, upcoming } from '../lib/wetter.svelte';
  import type { View } from '../lib/nav.svelte';
  import { setFfOk } from '../lib/actions';
  import { warum } from '../lib/auflagen';
  import { zukaufMoeglich } from '../lib/zukauf';
  import ZukaufForm from '../lib/ui/ZukaufForm.svelte';
  import AbgabeForm from '../lib/ui/AbgabeForm.svelte';
  import { tiereModul, tiereMoeglich } from '../lib/tiere';
  import { modul } from '../lib/module';
  import { go } from '../lib/nav.svelte';
  import { openWizard, openStart, editMeasure } from '../lib/wizard.svelte';
  import { feldOeffnen } from '../lib/feldmodus.svelte';
  import { can, sync, devicesApi, type RequestRow } from '../lib/sync/sync.svelte';
  import { zugang } from '../lib/sync/zugang.svelte';
  import { untrack } from 'svelte';
  import { fdate, fha, fmt } from '../lib/fmt';
  import Auftraege from './setup/Auftraege.svelte';
  import { satAn, satCockpit, zeigeBestand } from '../lib/satellit.svelte';

  const names = (ids: string[]) => ids.map(id => F(id)?.name).filter(Boolean).join(', ');
  const area = (ids: string[]) => ids.reduce((s, id) => s + (F(id)?.ha ?? 0), 0);
  const last = $derived(data.measures.slice(0, 5));
  // Cockpit (A6): vier Kacheln, darunter „Heute zu tun“ – alles aus bestehenden Prüfungen (lib/cockpit.ts)
  const heute = heuteIso();
  const h = $derived(hints());
  const fr = $derived(fristen(heute, h));
  const punkte = $derived(dokuPunkte(heute, h, fr));
  const amp = $derived(ampel(punkte));
  const rot = $derived(punkte.filter(p => p.stufe === 'rot'));
  const arb = $derived(arbeiten(heute, punkte));
  const fz = $derived(felder(heute));
  const fzHinw = $derived(feldHinweise(fz));
  const rest = $derived(restHinweise(h));
  const faellig = $derived(data.plans.filter(a => a.date <= heute));
  const ff = $derived(ffHeute());
  const ffJahre = $derived([...new Set(ff.map(x => x.h.jahr))].sort().join(' und '));
  let ffOpen = $state(false), zukaufOffen = $state(false), abgabeOffen = $state(false);
  /** offene Kachel (Details darunter) */
  let offen = $state<'' | 'arbeit' | 'wetter' | 'doku' | 'felder'>('');
  const kachel = (k: typeof offen) => offen = offen === k ? '' : k;
  // Wetter-Kachel: dieselben Daten wie die Wetterkarte (geladen wird nur mit Modul Wetter)
  const pos = $derived(modul('wetter') ? placeOf() : null);
  $effect(() => { if (pos) loadWetter(pos); });
  const jetzt = $derived(modul('wetter') ? upcoming(1, 'spritzen')[0] : undefined);
  const LV = ['gut', 'bedingt', 'nicht'] as const;
  // Satellit (Modul, nur mit Hof-Server): Zeile in der Kachel Felder, Details darunter
  const sat = $derived(satAn() ? satCockpit() : null);
  /** Sprung zu einem Punkt: Arbeit ändern (wenn das Gerät darf, sonst Schlagkartei), Assistent oder Ansicht */
  function spring(z: Ziel) {
    if ('measure' in z) { const m = data.measures.find(x => x.id === z.measure); if (m && can.editMeasure(m)) editMeasure(m.id); else go('kartei', z.field ?? null); return; }
    if (z.view === 'wizard') { if (can.enter()) openWizard({ field:z.field ?? undefined }); else go('kartei', z.field ?? null); return; }
    if (z.view !== 'heute') go(z.view as View, z.field ?? null);
  }
  // Zugang anfragen: offene Anfragen (Zahl kommt mit dem Abgleich) – Namen nur für Betriebsführer nachladen
  let anfragen = $state<RequestRow[]>([]);
  $effect(() => {
    const n = sync.requests, chef = can.setup() && !!sync.conf;
    untrack(() => { if (chef && n > 0) devicesApi().then(r => anfragen = r.requests ?? []).catch(() => {}); else anfragen = []; });
  });
  // Aufträge planen (früher Einrichten → Aufträge planen): gleich hier, nur für den Betriebsführer
  let planning = $state(false);
</script>

<!-- Cockpit: Neue Arbeit → 4 Kacheln (Handy 2×2, PC eine Reihe; Tippen öffnet die Details darunter) → „Heute zu tun“
     (Anfragen, Pflicht fehlt, Fristen, fällige Aufträge, Zukauf/Abgabe, Hinweise) → Zuletzt eingetragen (zu). Keine Beträge. -->
<div class="view heute">
  {@render neu()}
  <div class="kacheln" role="group" aria-label="Überblick">
    <button class="kach" class:on={offen === 'arbeit'} aria-expanded={offen === 'arbeit'} onclick={() => kachel('arbeit')}>
      <span class="kt"><Icon name="list" cls="s" /> Arbeiten</span>
      <b class="kz num">{arb.zahl}</b>
      <span class="ks">{arb.dringend ?? 'nichts offen'}</span></button>
    {#if modul('wetter')}
      <button class="kach" class:on={offen === 'wetter'} aria-expanded={offen === 'wetter'} onclick={() => kachel('wetter')}>
        <span class="kt"><Icon name="radar" cls="s" /> Wetter</span>
        {#if jetzt}<b class="kz num">{fmt(jetzt.temp)} °C</b><span class="ks"><span class="dot {['ok', 'mid', 'no'][jetzt.r.level]}"></span>Spritzen: {LV[jetzt.r.level]}</span>
        {:else}<b class="kz">–</b><span class="ks">{pos ? 'wird geladen …' : 'Schlag mit Feldgrenze fehlt'}</span>{/if}</button>
    {/if}
    <button class="kach doku {amp.farbe}" class:on={offen === 'doku'} aria-expanded={offen === 'doku'} onclick={() => kachel('doku')}>
      <span class="kt"><Icon name="doc" cls="s" /> Doku</span>
      <b class="kz"><span class="dot {amp.farbe}"></span>{amp.text}</b>
      <span class="ks">{amp.rot ? 'Pflicht-Angaben fehlen' : amp.gelb ? 'Fristen und Erinnerungen' : 'Aufzeichnungen vollständig'}</span></button>
    <button class="kach" class:on={offen === 'felder'} aria-expanded={offen === 'felder'} onclick={() => kachel('felder')}>
      <span class="kt"><Icon name="map" cls="s" /> Felder</span>
      <b class="kz num">{fz.length} <small>{fz.length === 1 ? 'Schlag' : 'Schläge'}</small></b>
      <span class="ks">{fzHinw ? `${fzHinw} ${fzHinw === 1 ? 'Hinweis' : 'Hinweise'}` : fha(fz.reduce((s, f) => s + f.ha, 0))}</span>
      {#if sat}<span class="ks satk" class:warnc={sat.unter.length > 0}><Icon name="sat" cls="s" />{sat.kurz}</span>{/if}</button>
  </div>
  {#if offen}<div class="kdetail">{@render detail()}</div>{/if}
  {@render todo()}
  {@render zuletzt()}
</div>

{#snippet detail()}
  {#if offen === 'wetter'}<WetterCard />
  {:else if offen === 'doku'}
    <section><h2 class="cap">Doku-Ampel</h2>
      {#if punkte.length}
        <div class="list">{#each punkte as p (p.id)}{@render punkt(p)}{/each}</div>
      {:else}<Erkl kurz="Alles da – die Aufzeichnung ist vollständig.">Erntemengen, Belege, Stickstoff-Grenzen und Pflanzenschutz-Angaben sind vollständig.</Erkl>{/if}
      <Erkl kurz="Rot: Pflicht fehlt · Gelb: Erinnerung" klein mehr="heute.html#die-doku-ampel">Rot: Pflicht-Angabe fehlt (Menge, Beleg, Stickstoff-Grenze, Pflanzenschutz). Gelb: Erinnerung (Frist in den nächsten 14 Tagen, Pacht, Lagerraum). Antippen führt zum Eintrag.</Erkl>
    </section>
  {:else if offen === 'felder'}
    <section><h2 class="cap">Felder</h2>
      {#if sat}
        <!-- Satellit (Modul): neueste wolkenfreie Aufnahme, Vergleich nur innerhalb derselben Kultur; Tippen → Karte, Ebene „Bestand“ -->
        <div class="list satl">
          <button class="row" onclick={() => zeigeBestand(sat.datum)}><span class="tico st"><Icon name="sat" cls="s" /></span>
            <div class="main"><div class="t1">{sat.text}</div><div class="t2">Karte, Ebene „Bestand“ · Saattermin, Sorte und Stadium beeinflussen das Bild</div></div>
            <Icon name="back" cls="s chev" /></button>
          {#each sat.unter as u (u.fieldId)}
            <button class="row" onclick={() => zeigeBestand(sat.datum, u.fieldId)}><span class="fdot" style="--c:{crop(F(u.fieldId)?.cur).color}"></span>
              <div class="main"><div class="t1">{u.name}</div><div class="t2">{u.kultur} · NDRE Median {fmt(u.median, 2)}, Mittel der Kultur {fmt(u.mittel, 2)}</div></div>
              <Icon name="back" cls="s chev" /></button>
          {/each}
        </div>
      {:else if satAn()}
        <p class="muted klein"><Icon name="sat" cls="s" /> Satellit: noch keine wolkenfreie Aufnahme – der Hof-Server sieht einmal am Tag nach.</p>
      {/if}
      <div class="list">
        {#each fz as f (f.id)}
          <button class="row" onclick={() => go('kartei', f.id)}>
            <span class="fdot" style="--c:{crop(F(f.id)?.cur).color}"></span>
            <div class="main"><div class="t1">{f.name} <span class="muted num" style="font-weight:400">· {fha(f.ha)}</span></div>
              <div class="t2">{f.kultur} · {f.letzte ? `${f.letzte.name}, ${f.letzte.tage === 0 ? 'heute' : f.letzte.tage === 1 ? 'gestern' : `vor ${f.letzte.tage} Tagen`}` : 'noch keine Arbeit'}</div></div>
            <div class="end num" class:warnc={f.nUeber > 0}>{f.nUeber > 0 ? `${fmt(f.nUeber)} kg N zu viel` : f.nRest != null ? `noch ${fmt(f.nRest)} kg N` : ''}
              {#if f.nKultur}<small class="fuer">für {f.nKultur} {f.nJahr}</small>{/if}</div>
          </button>
        {/each}
      </div>
      <p class="muted klein">„noch … kg N“: erlaubter Stickstoff für die Ernte {fz.find(x => x.nJahr)?.nJahr ?? ''} nach dem Düngebedarf (Ertragslage, Vorfrucht), abzüglich schon gedüngt.</p>
      {#if data.settings.homeMap !== false && visibleFields().some(f => f.geom)}
        <div class="mapbox mini"><FieldMap onTap={id => go('karte', id)} /></div>
      {/if}
    </section>
  {:else if offen === 'arbeit'}
    <section><div class="shead"><h2 class="cap">Aufträge</h2>
        <span class="shk">{#if can.enter()}<button class="chip" onclick={openStart}><Icon name="map" cls="s" /> Arbeit starten</button>{/if}
        {#if can.setup() && !planning}<button class="chip" onclick={() => planning = true}><Icon name="plus" cls="s" /> Auftrag planen</button>{/if}</span></div>
      {#if planning}<Auftraege onClose={() => planning = false} />{/if}
      {#if data.plans.length}<div class="list">{#each data.plans as a (a.id)}{@render auftrag(a)}{/each}</div>
      {:else}<p class="muted">Keine Aufträge geplant.</p>{/if}
      {#if rot.some(p => 'measure' in p.ziel)}
        <h3 class="cap">Fehlende Einträge</h3>
        <div class="list">{#each rot.filter(p => 'measure' in p.ziel) as p (p.id)}{@render punkt(p)}{/each}</div>
      {/if}
    </section>
  {/if}
{/snippet}

{#snippet punkt(p: Punkt)}
  <div class="row pz">
    <button class="pb" onclick={() => spring(p.ziel)}>
      <span class="tico st {p.stufe}"><Icon name={p.icon} cls="s" /></span>
      <div class="main"><div class="t1">{p.text}</div>{#if p.sub}<div class="t2">{p.sub}</div>{/if}</div></button>
    {#if p.why}<button class="why" onclick={() => warum(p.why!)} aria-label="Warum? Im Nachschlagewerk nachlesen">ⓘ</button>{/if}
  </div>
{/snippet}

{#snippet auftrag(a: (typeof data.plans)[number])}
  {@const t = T(a.templateId)}
  {#if t}
    <!-- Zeile: ganzen Auftrag „Erledigen“ (Assistent, nur offene Schläge); „Am Feld“: Feld-Modus mit Rest-ha, Füllungen, Schlag für Schlag -->
    {@const teil = a.fields.length < a.alle.length}
    <div class="row pz auf">
      <button class="pb" onclick={() => openWizard({ plan:a.id })} disabled={!can.enter()}><TypeIcon type={t.type} />
        <div class="main"><div class="t1">{t.name}</div><div class="t2">{names(a.fields)} · {fha(area(a.fields))}{teil ? ` offen (${a.alle.length - a.fields.length} von ${a.alle.length} erledigt)` : ''} · {fdate(a.date + 'T12:00')}{a.note ? ' · ' + a.note : ''}</div></div>
        <!-- immer „Erledigen“ (Tippen trägt die Arbeit vorausgefüllt ein); überfällig/heute als Zusatz darunter -->
        {#if can.enter()}<div class="end erl"><span class="erl-k">Erledigen</span>{#if a.date <= heute}<small class:warnc={a.date < heute} class:muted={a.date === heute}>{a.date < heute ? 'überfällig' : 'heute'}</small>{/if}</div>{/if}
      </button>
      <button class="amfeld" onclick={() => feldOeffnen(a.id)} aria-label="Am Feld: {t.name}"><Icon name="map" cls="s" /> Am Feld</button>
    </div>
  {/if}
{/snippet}

{#snippet todo()}
  {@const zukaufGeht = can.setup() && (zukaufMoeglich() || (tiereModul() && tiereMoeglich()))}
  <section class="todo"><h2 class="cap">Heute zu tun</h2>
    {#if zugang.offen}
      <!-- 0. dieses Gerät hat „Zugang anfragen“ gestellt (auch vor einem Neustart): wartet im Hintergrund, Tippen zeigt die Prüfzahl groß -->
      <button class="note anf eigen" onclick={() => go('setup', 'server')}><Icon name="cloud" cls="s" />
        <span class="et">Warte auf Bestätigung am Betriebsführer-Gerät · Prüfzahl <b class="num">{zugang.offen.check}</b></span><span class="chip">Ansehen</span></button>
    {:else if zugang.verbindet}
      <div class="note anf eigen"><Icon name="cloud" cls="s" /><span>Zugang bestätigt – verbindet …</span></div>
    {/if}
    {#if !zugang.offen && !zugang.verbindet && !(anfragen.length && can.setup()) && !rot.length && !fr.length && !faellig.length && !rest.length && !ff.length}
      <p class="muted">Heute ist nichts offen.{data.plans.length ? ` ${data.plans.length} ${data.plans.length === 1 ? 'Auftrag ist' : 'Aufträge sind'} für später geplant (Kachel Arbeiten).` : ''}</p>
    {/if}
    {#if anfragen.length && can.setup()}
      <!-- 1. neues Gerät fragt Zugang an: bestätigen unter Einrichten → Geräte & Hof-Server (Prüfzahl vergleichen) -->
      <div class="note w anf"><Icon name="person" cls="s" />
        <span><b>{anfragen.length === 1 ? anfragen[0].name : anfragen.map(a => a.name).join(', ')}</b> {anfragen.length === 1 ? 'möchte' : 'möchten'} sich mit dem Hof-Server verbinden.</span>
        <button class="chip" onclick={() => go('setup', 'server')}>Ansehen</button></div>
    {/if}
    {#if rot.length}
      <!-- 2. Pflicht fehlt (rot in der Doku-Ampel) -->
      <h3 class="grp">Pflicht fehlt</h3>
      <div class="list">{#each rot as p (p.id)}{@render punkt(p)}{/each}</div>
    {/if}
    {#if fr.length}
      <!-- 3. Fristen: Verbotszeiträume (nächste 14 Tage), Begrünung, NAPV-Aufzeichnung, Pacht – nur aus dem Länderpaket bzw. den Verträgen -->
      <h3 class="grp">Fristen</h3>
      <div class="list">
        {#each fr as f (f.id)}
          <div class="row pz">
            <button class="pb" onclick={() => spring(f.ziel)}>
              <span class="tico st" class:gelb={f.warn}><Icon name={f.icon} cls="s" /></span>
              <div class="main"><div class="t1">{f.text}</div>{#if f.sub}<div class="t2">{f.sub}</div>{/if}</div>
              {#if f.date}<div class="end" class:warnc={f.warn}>{f.tage < 0 ? `${-f.tage} Tage überfällig` : f.tage === 0 ? 'heute' : `in ${f.tage} ${f.tage === 1 ? 'Tag' : 'Tagen'}`}</div>{/if}</button>
            {#if f.why}<button class="why" onclick={() => warum(f.why!)} aria-label="Warum? Im Nachschlagewerk nachlesen">ⓘ</button>{/if}
          </div>
        {/each}
      </div>
    {/if}
    {#if faellig.length}
      <!-- 4. fällige Aufträge (alle geplanten: Kachel Arbeiten) -->
      <h3 class="grp">Fällige Aufträge</h3>
      <div class="list">{#each faellig as a (a.id)}{@render auftrag(a)}{/each}</div>
    {/if}
    {#if zukaufGeht}
      <!-- 5. Zukauf (z. B. beim Abladen am Hof) und Abgabe von Wirtschaftsdünger (Modul Tiere) – nur Betriebsführer -->
      {@render zukauf()}
    {/if}
    {#if rest.length || ff.length}
      <!-- 6. Hinweise (Warnungen zuerst), Fruchtfolge in einer Zeile -->
      <h3 class="grp">Hinweise</h3>
      {@render hinweise()}
    {/if}
  </section>
{/snippet}

{#snippet neu()}
  {#if can.enter()}
    <button class="cta" onclick={() => openWizard()}>
      <Icon name="plus" /><span><span class="cta-t">Neue Arbeit eintragen</span><span class="cta-s">Vorlage wählen · Feld antippen · Speichern</span></span>
    </button>
    <!-- Feld-Modus (A7): größere Arbeit über mehrere Schläge – Auftrag anlegen, dann Schlag für Schlag „Erledigt“ -->
    <button class="start2" onclick={openStart}><Icon name="map" /><span><span class="cta-t">Arbeit starten</span><span class="muted">Mehrere Schläge – am Feld Schlag für Schlag erledigen</span></span></button>
  {:else}
    <div class="note"><Icon name="person" cls="s" /><span>Dieses Gerät darf nur ansehen. Arbeiten eintragen kann es, wenn der Betriebsführer die Rolle ändert.</span></div>
  {/if}
{/snippet}

{#snippet zukauf()}
  <!-- schneller Eintrag „Zukauf“ (z. B. beim Abladen am Hof; Übernahme von Wirtschaftsdünger geht immer) – nur Betriebsführer -->
  <!-- … und „Abgabe von Wirtschaftsdünger“ (Modul Tiere, z. B. wenn der Nachbar Gülle holt) -->
  {@const abgabeGeht = tiereModul() && tiereMoeglich()}
  <h3 class="grp">Zukauf und Abgabe</h3>
  {#if zukaufOffen}<ZukaufForm onDone={() => zukaufOffen = false} />
  {:else if abgabeOffen}<AbgabeForm onDone={() => abgabeOffen = false} />
  {:else}<div class="btnrow">{#if zukaufMoeglich()}<button onclick={() => zukaufOffen = true}><Icon name="box" cls="s" /> Zukauf eintragen</button>{/if}
    {#if abgabeGeht}<button onclick={() => abgabeOffen = true}><Icon name="cow" cls="s" /> Abgabe Wirtschaftsdünger</button>{/if}</div>{/if}
{/snippet}

{#snippet hint(x: Hint)}
  <!-- antippen → zur Stelle; ⓘ → Nachschlagewerk „Auflagen“ -->
  <div class="note hn" class:w={x.warn}>
    <button class="hb" onclick={() => x.go && go(x.go.view as any, x.go.field ?? null)}><Icon name={x.icon} cls="s" /><span>{@html x.html}</span></button>
    {#if x.why}<button class="why" onclick={() => warum(x.why!)} aria-label="Warum? Im Nachschlagewerk nachlesen">ⓘ Warum?</button>{/if}
  </div>
{/snippet}

{#snippet zuletzt()}
  <!-- eingeklappt unter der Liste -->
  <details class="panel zul">
    <summary><b>Zuletzt eingetragen</b>{#if last.length}<span class="muted"> · {last[0].name}, {fdate(last[0].at)}</span>{/if}</summary>
    {#if last.length}
      <div class="list">
        {#each last as m (m.id)}
          <!-- antippen: ändern, wenn das Gerät darf, sonst zur Schlagkartei -->
          <button class="row" onclick={() => can.editMeasure(m) ? editMeasure(m.id) : go('kartei', m.fields[0]?.fieldId)}><TypeIcon type={m.type} />
            <div class="main"><div class="t1">{m.name}{#if anhangZahl('measure', m.id)}<span class="clip-i" title="Beleg angehängt"><Icon name="clip" cls="s" /></span>{/if}</div><div class="t2">{names(m.fields.map(f => f.fieldId))} · {fha(m.fields.reduce((s, f) => s + f.ha, 0))}{prodTxt(m)}{m.enteredBy ? ' · ' + m.enteredBy : ''}</div></div>
            <div class="end muted">{fdate(m.at)}</div>
          </button>
        {/each}
      </div>
    {:else}<p class="muted">Noch nichts eingetragen.</p>{/if}
  </details>
{/snippet}

{#snippet hinweise()}
    <div class="notes">
      {#if ff.length}
        <!-- Fruchtfolge-Empfehlungen: eine Zeile, antippen klappt auf; quittierte („bewusst so“) erscheinen hier nicht mehr -->
        <button class="note" aria-expanded={ffOpen} onclick={() => ffOpen = !ffOpen}><Icon name="info" cls="s" />
          <span>{ff.length} Fruchtfolge-Hinweis{ff.length > 1 ? 'e' : ''} für {ffJahre}</span><span class="ffchev" class:open={ffOpen}><Icon name="back" cls="s" /></span></button>
        {#if ffOpen}
          <div class="list">
            {#each ff as { f, h } (h.key)}
              <div class="row">
                <div class="main"><button class="fflink" onclick={() => go('kartei', f.id)}>{f.name}</button><div class="t2">{h.text}</div></div>
                <button class="why" onclick={() => warum(h.art === 'leguminosen' ? 'bio-vo' : 'fruchtfolge')} aria-label="Warum?">ⓘ</button>
                {#if can.setup()}<button class="chip" onclick={() => setFfOk(h.key, true)} title="Fruchtfolge ist so gewollt – Hinweis ausblenden, bis sich eine der Kulturen ändert">Bewusst so</button>{/if}
              </div>
            {/each}
          </div>
        {/if}
      {/if}
      {#each rest as x}{@render hint(x)}{/each}
    </div>
{/snippet}

<style>
  /* Kacheln: Handy 2×2, ab 900 px eine Reihe (3 ohne Wetter) */
  .kacheln { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:10px; }
  .kach:last-child:nth-child(odd) { grid-column:span 2; }
  @media (min-width:900px) { .kach:last-child:nth-child(odd) { grid-column:auto; } .kacheln { grid-template-columns:none; grid-auto-flow:column; grid-auto-columns:minmax(0, 1fr); } }
  .kach { display:flex; flex-direction:column; align-items:flex-start; gap:4px; min-width:0; min-height:104px; padding:12px; text-align:left;
    background:var(--panel); border:1px solid var(--line); border-radius:12px; }
  .kach:hover { background:var(--hover); }
  .kach.on { border-color:var(--fg); box-shadow:inset 0 0 0 1px var(--fg); }
  .kt { display:flex; align-items:center; gap:6px; font-size:13px; color:var(--muted); }
  .kz { font-size:22px; line-height:1.15; display:flex; align-items:center; gap:7px; }
  .kz small { font-size:14px; font-weight:400; color:var(--muted); }
  .ks { font-size:12.5px; color:var(--muted); overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; line-clamp:2; -webkit-box-orient:vertical; overflow-wrap:anywhere; }
  .doku .kz { font-size:18px; }
  .dot { width:12px; height:12px; border-radius:50%; flex:none; display:inline-block; background:var(--muted); }
  .ks .dot { width:9px; height:9px; margin-right:5px; }
  .dot.rot, .dot.no { background:var(--acc); }
  .dot.gelb, .dot.mid { background:var(--warn); }
  .dot.gruen, .dot.ok { background:var(--ok); }
  .doku.rot { border-left:4px solid var(--acc); }
  .doku.gelb { border-left:4px solid var(--warn); }
  .doku.gruen { border-left:4px solid var(--ok); }
  .kdetail { margin-top:-4px; }
  .klein { font-size:12.5px; }
  /* Felder: „für <Kultur> <Jahr>“ unter „noch … kg N“; Aufträge: „Erledigen“ als Knopf-Beschriftung, Zustand darunter */
  .fuer { display:block; font-size:11.5px; color:var(--muted); font-weight:400; white-space:normal; max-width:10em; margin-left:auto; }
  .erl { display:flex; flex-direction:column; align-items:flex-end; gap:2px; }
  .erl-k { border:1px solid var(--line); border-radius:6px; padding:3px 9px; font-weight:600; color:var(--fg); }
  .erl small { font-size:11.5px; }
  /* Feld-Modus: deutlicher Knopf neben dem Auftrag (Handy: groß genug für den Daumen) */
  .amfeld { flex:none; align-self:stretch; display:flex; align-items:center; gap:6px; margin:6px 6px 6px 0; padding:0 12px; min-height:44px;
    border-radius:10px; font-weight:700; background:var(--fg); color:var(--bg); border:none; white-space:nowrap; }
  .amfeld:hover { opacity:.9; background:var(--fg); }
  /* Handy: „Am Feld“ in voller Breite unter dem Auftrag, damit der Text Platz hat */
  @media (max-width:599px) {
    .auf { flex-wrap:wrap; }
    .auf .amfeld { flex:1 0 calc(100% - 24px); justify-content:center; margin:0 12px 10px; min-height:48px; }
  }
  .shk { display:flex; flex-wrap:wrap; gap:6px; justify-content:flex-end; }
  /* „Arbeit starten“ unter dem großen Knopf: zweite Wahl, aber gut zu treffen */
  .start2 { display:flex; align-items:center; gap:12px; width:100%; min-height:56px; padding:8px 16px; margin-top:8px; border-radius:12px; text-align:left; }
  .start2 > span { display:flex; flex-direction:column; gap:1px; min-width:0; }
  .start2 .cta-t { font-weight:700; font-size:16px; }
  .start2 .muted { font-size:13px; }
  .grp { font-size:13px; font-weight:600; margin:6px 0 0; color:var(--muted); }
  .todo .grp:first-of-type { margin-top:0; }
  .pz { padding:0; gap:0; }
  .pb { display:flex; align-items:center; gap:10px; flex:1; min-width:0; background:none; padding:10px 12px; text-align:left; border-radius:8px; }
  .pb:hover { background:var(--hover); }
  .pz .why { margin-right:6px; }
  .st { --c:var(--muted); }
  .st.rot { --c:var(--acc); }
  .st.gelb { --c:var(--warn-ink); }
  .fdot { width:12px; height:12px; border-radius:3px; background:var(--c); flex:none; }
  /* Satellit: Zeile in der Kachel Felder (Symbol + kurz), Liste über den Schlägen */
  /* schmale Kachel (320–360 px): darf umbrechen, nur zwischen Wörtern (A11-M1) */
  .ks.satk { overflow-wrap:normal; word-break:normal; }
  .ks.satk.warnc { color:var(--warn-ink); }
  .satk :global(.ic) { vertical-align:-3px; margin-right:3px; }
  .satl { margin-bottom:12px; }
  .satl :global(.chev) { transform:rotate(180deg); color:var(--muted); }
  .zul summary { cursor:pointer; padding:2px 0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .zul[open] summary { margin-bottom:8px; }
  .ffchev { margin-left:auto; display:flex; color:var(--muted); transform:rotate(-90deg); transition:transform .15s; }
  .ffchev.open { transform:rotate(90deg); }
  .whyrow { display:flex; justify-content:flex-end; margin-top:-4px; }
  .anf { align-items:center; flex-wrap:wrap; margin-bottom:12px; }
  .anf .chip { margin-left:auto; }
  .eigen { justify-content:flex-start; flex-wrap:nowrap; box-shadow:inset 0 0 0 1px var(--tab); }
  .eigen .et { flex:1; min-width:0; }
  .eigen b { letter-spacing:.1em; }
  .hn { padding:0; align-items:center; gap:0; }
  .hb { display:flex; align-items:flex-start; gap:10px; flex:1; min-width:0; background:none; padding:10px 12px; text-align:left; font-size:inherit; border-radius:8px; }
  .hb:hover { background:var(--hover); }
  .hb :global(.ic) { margin-top:1px; color:var(--muted); }
  .note.w .hb :global(.ic) { color:var(--warn-ink); }
  .hn .why { margin-right:6px; }
  .fflink { background:none; padding:4px 0; font-weight:600; text-align:left; }
  .fflink:hover { background:none; text-decoration:underline; }
  @media (prefers-reduced-motion:reduce) { .ffchev { transition:none; } }
</style>
