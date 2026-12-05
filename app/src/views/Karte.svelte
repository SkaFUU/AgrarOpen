<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte';
  import Erkl from '../lib/ui/Erkl.svelte';
  import FieldMap from '../lib/ui/FieldMap.svelte';
  import Photos from '../lib/ui/Photos.svelte';
  import FieldShape from '../lib/ui/FieldShape.svelte';
  import { data, F, crop, visibleFields, isDemo, type Field } from '../lib/data.svelte';
  import { LAND } from '../lib/laender/index';
  import { STUFEN, STUFE_FARBE } from '../lib/laender/farben';
  import type { Stufe } from '../lib/laender/types';
  import { nav, go } from '../lib/nav.svelte';
  import { openWizard } from '../lib/wizard.svelte';
  import { can } from '../lib/sync/sync.svelte';
  import { fdate, fha } from '../lib/fmt';
  import { planungsjahr } from '../lib/core/duengung';
  import { ANSICHTEN, ansichtName, ansichtJahr, kartenKultur, istPlanText, naechsterOhneKultur, rotationAenderung, ueberschreibt, umkehren,
    type Ansicht, type RotAenderung } from '../lib/core/karte';
  import KulturWahl from '../lib/ui/KulturWahl.svelte';
  import { setRotation, setRotationMany } from '../lib/actions';
  import { ffListe } from '../lib/logic';
  import { say } from '../lib/nav.svelte';
  import { fmt } from '../lib/fmt';
  import { satAn, satTage, satTag, satDatum, satKarte, satBild, type SatBild } from '../lib/satellit.svelte';
  import { satHinweis, FARBEN } from '../lib/core/satellit';

  const f = $derived(nav.field ? F(nav.field) : undefined);
  const mitGrenze = $derived(visibleFields().filter(x => x.geom));
  const withGeom = $derived(mitGrenze.length);
  const last = $derived(f ? data.measures.find(m => m.fields.some(x => x.fieldId === f.id)) : undefined);
  // Mehrfachauswahl (nur wer einrichten darf): Antippen fügt Schläge hinzu bzw. nimmt sie heraus
  let multi = $state(false), mehr = $state<string[]>([]);
  let frage = $state<{ c: string | null; a: RotAenderung[] } | null>(null);
  const tap = (id: string) => {
    if (multi) { frage = null; mehr = mehr.includes(id) ? mehr.filter(x => x !== id) : [...mehr, id]; return; }
    nav.field = nav.field === id ? null : id;
  };
  function mehrStart() { mehr = f ? [f.id] : []; frage = null; multi = true; }
  function mehrEnde() { multi = false; mehr = []; frage = null; }
  const mehrF = $derived(mehr.map(id => F(id)).filter((x): x is Field => !!x));

  // Karte einfärben: nach Kultur (Ansicht unten) oder nach Bodenwerten
  const LAYERS = { p:'Phosphor', k:'Kalium', mg:'Magnesium', ph:'pH' } as const;
  type LayerKey = 'kultur' | 'bestand' | keyof typeof LAYERS;
  // vom Cockpit („Satellit … deutlich unter …“): gleich mit Ebene „Bestand“ öffnen
  let layerKey = $state<LayerKey>(satKarte.offen && satAn() ? 'bestand' : 'kultur');
  satKarte.offen = false;

  // Satellit, Ebene „Bestand“: Aufnahmetag wählen (Standard: neuester), Bild je Schlag relativ zu seiner Kultur an diesem Tag
  const tage = $derived(satAn() ? satTage() : []);
  const satD = $derived(satKarte.datum && tage.includes(satKarte.datum) ? satKarte.datum : tage[0] ?? null);
  const tag = $derived(layerKey === 'bestand' && satD ? satTag(satD) : null);
  const satBilder = $derived.by(() => {
    if (!tag) return undefined;
    const out: SatBild[] = [];
    for (const z of tag.zeilen) { const c = tag.kultur.get(z.fieldId), s = c ? tag.skalen.get(c) : undefined; const b = s ? satBild(z, s) : null; if (b) out.push(b); }
    return out;
  });
  const ohneKultur = $derived(tag ? tag.zeilen.filter(z => !tag.kultur.get(z.fieldId)).length : 0);
  const ohneAufnahme = $derived(tag ? mitGrenze.filter(x => !tag.zeilen.some(z => z.fieldId === x.id)).length : 0);
  const balken = (s: { p5: number; mittel: number; p95: number }) => {
    const m = s.p95 > s.p5 ? Math.round((s.mittel - s.p5) / (s.p95 - s.p5) * 100) : 50, c = (x: number[]) => `rgb(${x.join(',')})`;
    return `linear-gradient(to right, ${c(FARBEN.rot)} 0%, ${c(FARBEN.gelbgruen)} ${m}%, ${c(FARBEN.dunkelgruen)} 100%)`;
  };
  const satZeile = (id: string) => tag?.zeilen.find(z => z.fieldId === id);
  // am Handy ist die Ebenen-Zeile zum Wischen: gewählten Chip ins Bild holen (z. B. „Bestand“ ganz rechts, vom Cockpit aus)
  let layRow = $state<HTMLDivElement>();
  $effect(() => { layerKey; ansicht; const r = layRow; if (r) queueMicrotask(() => r.querySelector<HTMLElement>('.chip.on')?.scrollIntoView({ block:'nearest', inline:'nearest' })); });
  // Kultur-Ansicht: Plan im Planungsjahr (Standard), Fruchtfolge im Vorjahr oder was jetzt am Feld steht – je Gerät gemerkt
  const PJ = planungsjahr();
  function leseAnsicht(): Ansicht { try { const a = localStorage.getItem('agraropenKarte') as Ansicht; return ANSICHTEN.includes(a) ? a : 'plan'; } catch { return 'plan'; } }
  let ansicht = $state<Ansicht>(leseAnsicht());
  function setAnsicht(a: Ansicht) { ansicht = a; layerKey = 'kultur'; try { localStorage.setItem('agraropenKarte', a); } catch { } }
  const kk = (x: Field) => kartenKultur(x, ansicht, PJ);
  const kulturFarbe = (x: Field) => { const c = kk(x).c; return c ? crop(c).color : null; };
  const keineFarbe = () => null;
  const kulturName = (x: Field) => { const k = kk(x); return k.c ? crop(k.c).name : ansicht === 'plan' ? 'nicht eingeplant' : 'nicht eingetragen'; };
  const hell = (x: Field) => layerKey === 'kultur' && kk(x).hell;
  const used = $derived([...new Set(mitGrenze.map(x => kk(x).c))].sort((a, b) => +!a - +!b));   // „nicht eingeplant“ zuletzt
  // Schnellwahl: Kultur für das gewählte Plan-Jahr (bei „Jetzt am Feld“ und Bodenwerten das Planungsjahr) – schreibt nur den Plan
  const jahr = $derived(layerKey === 'kultur' ? ansichtJahr(ansicht, PJ) : PJ);
  let karte = $state<ReturnType<typeof FieldMap>>();
  function naechster() {
    const id = naechsterOhneKultur(mitGrenze, jahr, nav.field);
    if (!id) { say(`Alle Schläge haben eine Kultur für ${jahr}`); return; }
    nav.field = id; karte?.zeige(id);
  }
  // eine Kultur für alle gewählten Schläge: steht bei manchen schon eine andere, zuerst fragen; danach „Rückgängig“
  async function mehrWahl(c: string | null, ok = false) {
    const a = rotationAenderung(mehrF, jahr, c);
    if (!a.length) return;
    if (!ok && ueberschreibt(a)) { frage = { c, a }; return; }
    frage = null;
    const y = jahr;
    await setRotationMany(y, a);
    say(`Ernte ${y}: ${c ? crop(c).name : 'Kultur entfernt'} für ${a.length} ${a.length === 1 ? 'Schlag' : 'Schläge'}`,
      { label:'Rückgängig', run:() => setRotationMany(y, umkehren(a)) });
  }
  const gemeinsam = $derived(mehrF.length && mehrF.every(x => x.rot[jahr] === mehrF[0].rot[jahr]) ? mehrF[0].rot[jahr] : undefined);
  const vorjahre = (x: Field) => [1, 2, 3].map(i => jahr - i).filter(y => x.rot[y]).map(y => `${y} ${crop(x.rot[y]).short}`).join(' · ');
  const legTitel = $derived(ansicht === 'plan' ? `Plan · Ernte ${PJ}` : ansicht === 'vorjahr' ? `Plan · Ernte ${PJ - 1}` : 'Ist · jetzt am Feld');

  // Einfärben nach Bodenprobe (neueste je Schlag): Gehaltsklasse bzw. pH gegenüber dem Zielwert
  const PH_TXT: Record<string, string> = { A:'deutlich unter Ziel', B:'unter Ziel', C:'passt', D:'über 7,2', E:'über 8' };
  function soilColor(x: Field): string | null {
    const s = data.soils.find(p => p.fields.includes(x.id)), R = LAND.boden; if (!s || !R) return null;
    const { stufeP, stufeK, stufeMg, phZiel, schwereAusTon } = R;
    const sw = s.schwere ?? (s.ton != null ? schwereAusTon(s.ton) : 'mittel');
    if (layerKey === 'p') return s.p != null ? STUFE_FARBE[stufeP(s.p)] : null;
    if (layerKey === 'k') return s.k != null ? STUFE_FARBE[stufeK(s.k, sw)] : null;
    if (layerKey === 'mg') return s.mg != null ? STUFE_FARBE[stufeMg(s.mg, sw)] : null;
    if (s.ph == null) return null;
    const z = phZiel(sw);
    return STUFE_FARBE[s.ph < z - .5 ? 'A' : s.ph < z ? 'B' : s.ph <= 7.2 ? 'C' : s.ph <= 8 ? 'D' : 'E'];
  }
</script>

{#if withGeom}
  <div class="view mapview">
    <div class="mapbox"><FieldMap bind:this={karte} selected={multi ? mehr : f ? [f.id] : []} onTap={tap}
      colorOf={layerKey === 'kultur' ? kulturFarbe : layerKey === 'bestand' ? keineFarbe : soilColor} hellOf={hell} kraeftig={layerKey !== 'kultur' && layerKey !== 'bestand'}
      bilder={satBilder} hinweis={tag ? satHinweis(tag.datum.slice(0, 4)) : ''} /></div>
    <aside class="mside">
      <!-- Karte einfärben: Kultur je Erntejahr oder jetzt, bzw. Bodenwerte (immer sichtbar, auch mit gewähltem Schlag) -->
      <!-- am Handy eine Zeile zum Wischen, damit die Schnellwahl darunter gleich zu sehen ist -->
      <div class="chips lay" bind:this={layRow}>{#each ANSICHTEN as a}<button class="chip" class:on={layerKey === 'kultur' && ansicht === a} onclick={() => setAnsicht(a)}>{ansichtName(a, PJ)}</button>{/each}
        {#if data.soils.length && LAND.boden}<span class="muted lyl">Boden</span>{#each Object.entries(LAYERS) as [k, n]}<button class="chip" class:on={layerKey === k} onclick={() => layerKey = k as LayerKey}>{n}</button>{/each}{/if}
        {#if satAn()}<button class="chip" class:on={layerKey === 'bestand'} onclick={() => layerKey = 'bestand'}><Icon name="sat" cls="s" /> Bestand</button>{/if}</div>
      {#if layerKey === 'bestand'}
        <!-- Satellit: Aufnahmetage zur Wahl, Legende je Kultur mit echten NDRE-Werten, Pflicht-Hinweis -->
        {#if !tage.length}
          <div class="note"><Icon name="sat" cls="s" /><span>Noch keine wolkenfreie Aufnahme. Der Hof-Server sieht einmal am Tag nach{can.setup() ? ' – oder unter Einrichten → Betrieb → Module „Jetzt nachsehen“' : ''}.</span></div>
        {:else}
          <div class="chips lay"><span class="muted lyl">Aufnahme</span>{#each tage as d (d)}<button class="chip" class:on={d === satD} onclick={() => satKarte.datum = d}>{satDatum(d)}</button>{/each}</div>
          {#if tag}
            <div class="satleg">
              {#each [...tag.skalen.values()] as s (s.kultur)}
                <div class="skr"><span class="skn"><b>{crop(s.kultur).name}</b> <span class="muted">· {s.schlaege} {s.schlaege === 1 ? 'Schlag' : 'Schläge'}</span></span>
                  <span class="bar" style="background:{balken(s)}"></span>
                  <span class="num skw"><span>{fmt(s.p5, 2)}</span><span>Ø {fmt(s.mittel, 2)}</span><span>{fmt(s.p95, 2)}</span></span></div>
              {/each}
              <p class="muted">NDRE vom {satDatum(tag.datum)}, je Kultur eingefärbt: rot = schwächer, gelbgrün = Mittel der Kultur, dunkelgrün = stärker als die übrigen Schläge dieser Kultur an diesem Tag.
                Saattermin, Sorte und Stadium beeinflussen das Bild.</p>
              {#if ohneKultur}<p class="muted">{ohneKultur} {ohneKultur === 1 ? 'Schlag' : 'Schläge'} ohne Kultur an diesem Tag – nicht eingefärbt.</p>{/if}
              {#if ohneAufnahme}<p class="muted">{ohneAufnahme} {ohneAufnahme === 1 ? 'Schlag' : 'Schläge'} an diesem Tag unter Wolken oder außerhalb der Aufnahme (grau).</p>{/if}
              <p class="muted cop">{satHinweis(tag.datum.slice(0, 4))}</p>
            </div>
          {/if}
        {/if}
      {/if}
      {#if data.soils.length && LAND.boden}
        {#if layerKey !== 'kultur'}
          <div class="legend">{#each Object.entries(STUFEN) as [k, n]}<span><i class="sw" style="--c:{STUFE_FARBE[k as Stufe]}"></i>{layerKey === 'ph' ? PH_TXT[k] : `${k} · ${n}`}</span>{/each}<span><i class="sw" style="--c:#8b939c"></i>keine Probe</span></div>
        {/if}
      {/if}
      {#if multi}
        <!-- mehrere Schläge: dieselben Kultur-Chips, ein Paket, danach „Rückgängig“ -->
        <div class="card">
          <div class="sh"><span><b>{mehrF.length} {mehrF.length === 1 ? 'Schlag' : 'Schläge'}</b> · {fha(mehrF.reduce((s, x) => s + x.ha, 0))}</span><span class="grow"></span>
            <button onclick={mehrEnde}><Icon name="check" cls="s" /> Fertig</button></div>
          {#if !mehrF.length}<p class="muted">Schläge auf der Karte oder in der Liste antippen.</p>
          {:else if frage}
            {@const n = ueberschreibt(frage.a)}
            <div class="note w"><Icon name="warn" cls="s" /><span>{n} {n === 1 ? 'Schlag hat' : 'Schläge haben'} für {jahr} schon eine Kultur – überschreiben?</span></div>
            <div class="btnrow"><button class="cta sm" onclick={() => mehrWahl(frage!.c, true)}>Ja, überschreiben</button><button onclick={() => frage = null}>Abbrechen</button></div>
          {:else}
            <KulturWahl titel="Kultur Ernte {jahr} für alle gewählten" jetzt={gemeinsam} leeren={mehrF.some(x => x.rot[jahr])} onWahl={c => mehrWahl(c)} />
          {/if}
        </div>
        {@render liste()}
      {:else if f}
        {@const k = kk(f)}
        <!-- Kopf wie in der Schlagkartei: Ist und Plan des gewählten Erntejahrs getrennt (weicht das Ist ab, steht es hier) -->
        {@const ip = istPlanText(f, ansichtJahr(ansicht, PJ), c => crop(c).name)}
        <div class="card">
          <div class="fhead"><FieldShape geom={f.geom} color={crop(layerKey === 'kultur' ? k.c : f.cur).color} size={48} />
            <div class="main"><h1>{f.name}</h1><div class="muted">{fha(f.ha)} · jetzt: {ip.ist}{ip.plan ? ' · ' + ip.plan : ''}</div></div></div>
          {#if layerKey === 'bestand' && tag}
            {@const z = satZeile(f.id)}
            {@const c = tag.kultur.get(f.id)}
            {@const s = c ? tag.skalen.get(c) : undefined}
            <div class="muted satf">{#if !z}Satellit {satDatum(tag.datum)}: unter Wolken oder außerhalb der Aufnahme
              {:else}Satellit {satDatum(tag.datum)}: NDRE Median <b class="num">{fmt(z.median, 2)}</b>{#if s}{' · '}{crop(s.kultur).name} Ø <span class="num">{fmt(s.mittel, 2)}</span>{/if}
                {#if tag.unter.includes(f.id)}<span class="warnc">{' · '}deutlich unter dem Mittel der Kultur</span>{:else if s && s.schlaege < 2}{' · '}einziger Schlag dieser Kultur, kein Vergleich{/if}{/if}</div>
          {/if}
          {#if can.setup()}
            <KulturWahl titel="Kultur Ernte {jahr}" jetzt={f.rot[jahr]} leeren={!!f.rot[jahr]} onWahl={c => setRotation(f.id, jahr, c)}
              hinweise={ffListe(f).filter(h => h.jahr === jahr || h.bezugJahr === jahr)} />
          {/if}
          {#if vorjahre(f)}<div class="muted" style="font-size:12.5px">Davor: {vorjahre(f)}</div>{/if}
          {#if can.setup()}<div class="btnrow"><button onclick={naechster}><Icon name="map" cls="s" /> Nächster Schlag ohne Kultur</button><button onclick={mehrStart}><Icon name="list" cls="s" /> Mehrere wählen</button></div>{/if}
          {#if last}<div class="muted">Zuletzt: <span style="color:var(--fg)">{last.name}</span> am {fdate(last.at)}</div>{/if}
          <div class="btnrow">
            {#if can.enter()}<button class="cta sm" onclick={() => openWizard({ field:f.id })}><Icon name="plus" /> Neue Arbeit hier</button>{/if}
            <button onclick={() => go('kartei', f.id)}><Icon name="book" cls="s" /> Schlagkartei</button>
          </div>
        </div>
        {#key f.id}<Photos fieldId={f.id} />{/key}
      {:else}
        <div class="card"><Erkl kurz={can.setup() ? 'Schlag antippen: Details und Kultur.' : 'Schlag antippen für Details.'}>Oben rechts zwischen Luftbild und einfacher Ansicht wechseln. Die einfache Ansicht ist bei Sonne besser lesbar und braucht kaum Daten.{isDemo() ? ' Die Musterhof-Felder sind erfunden und passen nicht zum Luftbild.' : ''}</Erkl>
          {#if can.setup()}<div class="btnrow"><button onclick={naechster}><Icon name="map" cls="s" /> Nächster Schlag ohne Kultur ({jahr})</button><button onclick={mehrStart}><Icon name="list" cls="s" /> Mehrere wählen</button></div>{/if}
          {#if layerKey === 'kultur'}
            <div class="lbl">{legTitel}</div>
            <div class="legend">{#each used as c}<span><i class="sw" style="--c:{c ? crop(c).color : '#8b939c'}"></i>{c ? crop(c).name : ansicht === 'plan' ? 'nicht eingeplant' : 'nicht eingetragen'}</span>{/each}
              {#if mitGrenze.some(hell)}<span><i class="sw hellsw"></i>heller, gestrichelt: Plan, noch nichts gesät</span>{/if}</div>
          {/if}
        </div>
        {@render liste()}
      {/if}
    </aside>
  </div>
{:else}
  <div class="view">
    <div class="vhead"><h1>Karte</h1></div>
    <div class="note"><Icon name="map" cls="s" /><span>Noch keine Schläge mit Feldgrenze. Unter <b>Einrichten → Schläge</b> kannst du deine Felder aus einer KML-Datei oder dem eAMA übernehmen.</span></div>
    <div class="btnrow"><button class="cta sm" onclick={() => go('setup', 'schlag')}><Icon name="import" /> Schläge übernehmen</button></div>
  </div>
{/if}

{#snippet liste()}
        <!-- alle Schläge zum Antippen, auch ohne die Karte abzusuchen (bei „Mehrere wählen“ zum Hinzufügen/Herausnehmen) -->
        <div class="list">
          {#each mitGrenze as x (x.id)}
            {@const k = kk(x)}
            <button class="row" class:msel={multi && mehr.includes(x.id)} onclick={() => tap(x.id)}>{#if multi}<Icon name={mehr.includes(x.id) ? 'check' : 'plus'} cls="s" />{/if}<FieldShape geom={x.geom} color={crop(k.c).color} size={30} />
              <div class="main"><div class="t1">{x.name}</div><div class="t2">{ansicht === 'ist' ? 'Ist: ' : 'Plan: '}{kulturName(x)}{k.hell ? ' · noch nichts gesät' : ''}{k.abw ? ` · jetzt am Feld: ${crop(k.abw).name}` : ''}</div></div><div class="end">{fha(x.ha)}</div></button>
          {/each}
        </div>
{/snippet}

<style>
  .row.msel { box-shadow:inset 3px 0 0 #ffd400; }
  .lyl { align-self:center; font-size:12.5px; margin:0 2px 0 6px; }
  .lay .chip { flex:none; }
  @media (max-width:899px) { .lay { flex-wrap:nowrap; overflow-x:auto; scrollbar-width:none; margin:0 -16px; padding:0 16px; } }
  /* Muster für „Plan ohne Ist“: blasse Fläche, gestrichelter Rand wie auf der Karte */
  .hellsw { background:color-mix(in srgb, var(--fg) 15%, transparent) !important; outline:1.5px dashed var(--muted); outline-offset:-1.5px; }
  /* Satellit: Legende je Kultur – Name, Farbverlauf P5 → Mittel → P95, die echten Werte darunter */
  .satleg { display:flex; flex-direction:column; gap:6px; }
  .satleg p { margin:0; font-size:12.5px; }
  .skr { display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1.3fr); grid-template-areas:'n b' 'n w'; column-gap:10px; align-items:center; }
  .skn { grid-area:n; font-size:13px; overflow:hidden; text-overflow:ellipsis; }
  .bar { grid-area:b; height:10px; border-radius:3px; }
  .skw { grid-area:w; display:flex; justify-content:space-between; font-size:11.5px; color:var(--muted); }
  .cop { font-size:11.5px !important; }
  .satf { font-size:12.5px; }
</style>
