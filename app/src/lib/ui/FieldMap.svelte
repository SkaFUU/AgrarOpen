<script lang="ts">
  // Karte mit Orthofoto (basemap.at) und den Schlägen. Antippen ruft onTap auf.
  import { onMount, untrack } from 'svelte';
  import L from 'leaflet';
  import 'leaflet/dist/leaflet.css';
  import { data, crop, isDemo, type Field } from '../data.svelte';
  import { gps, startGps, gpsMoeglich, startKompass, stopKompass } from '../gps.svelte';
  import { standortMeldung } from '../core/standort';
  import { randStil } from '../core/kartenRand';
  import { say, warne } from '../nav.svelte';
  import { fmt } from '../fmt';
  import { BASEMAP_HTML } from '../quellen';

  // colorOf: eigene Füllfarbe je Schlag (z. B. nach Bodenprobe oder Plan-Kultur); null = grau (keine Angabe). Ohne: Farbe der Kultur „jetzt“
  // hellOf: Schlag heller und gestrichelt umrandet (Plan ohne Ist – noch nichts gesät). kraeftig: deckender füllen (Bodenwerte)
  // bilder: Bild je Schlag unter dem Rand (Satellit, Ebene „Bestand“) – Schläge mit Bild werden nicht gefüllt; hinweis: Pflicht-Quellenangabe dazu
  let { selected = [], onTap, fit = '', colorOf, hellOf, kraeftig = false, bilder, hinweis = '' }: { selected?: string[]; onTap?: (id: string) => void; fit?: string;
    colorOf?: (f: Field) => string | null; hellOf?: (f: Field) => boolean; kraeftig?: boolean;
    bilder?: { fieldId: string; url: string; bounds: [[number, number], [number, number]] }[]; hinweis?: string } = $props();
  let hinweisDa = '';

  let el: HTMLDivElement, map: L.Map | undefined, layer: L.LayerGroup;
  // Mein Standort: Punkt mit Kegel (Blickrichtung, nur mit Kompass) + Kreis der Genauigkeit. Nur auf dem Gerät – nichts wird gespeichert oder geschickt.
  let punkt: L.Marker | undefined, genau: L.Circle | undefined, knopf: HTMLButtonElement | undefined;
  let gezeigt = $state(false), warten = false;
  let plain = $state(read());
  let fitted = '';
  function read() { try { return localStorage.getItem('agraropenPlain') === '1'; } catch { return false; } }
  const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' }[c]!));

  onMount(() => {
    map = L.map(el, { maxZoom:20, zoomSnap:.5 });
    L.tileLayer('https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg',
      { maxZoom:20, maxNativeZoom:19, attribution:BASEMAP_HTML, crossOrigin:true }).addTo(map);   // CORS: Kacheln lassen sich offline speichern
    const Toggle = L.Control.extend({ onAdd() {
      const b = L.DomUtil.create('button', 'lbtn'); b.type = 'button'; b.textContent = plain ? 'Luftbild' : 'Einfach';
      L.DomEvent.disableClickPropagation(b);
      b.onclick = () => { plain = !plain; try { localStorage.setItem('agraropenPlain', plain ? '1' : '0'); } catch { } b.textContent = plain ? 'Luftbild' : 'Einfach'; };
      return b;
    } });
    new Toggle({ position:'topright' }).addTo(map);
    // runder Knopf „Mein Standort“ unter den Zoom-Knöpfen
    const Hier = L.Control.extend({ onAdd() {
      const b = knopf = L.DomUtil.create('button', 'lbtn rund standort') as HTMLButtonElement; b.type = 'button';
      b.title = 'Mein Standort'; b.setAttribute('aria-label', 'Mein Standort');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 1v3.5M12 19.5V23M1 12h3.5M19.5 12H23" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
      L.DomEvent.disableClickPropagation(b);
      b.onclick = standort;
      return b;
    } });
    new Hier({ position:'topleft' }).addTo(map);
    map.createPane('standort').style.zIndex = '450';   // Genauigkeit über den Schlägen, unter den Namen
    map.createPane('standortPunkt').style.zIndex = '660';   // Punkt und Kegel über den Namen der Schläge (tooltipPane = 650)
    map.createPane('sat').style.zIndex = '350';   // Satellitenbilder unter den Schlag-Rändern (overlayPane = 400)
    layer = L.layerGroup().addTo(map);
    map.on('zoomend', () => el.classList.toggle('far', map!.getZoom() < 14.5));
    map.setView([47.6, 14.5], 7);
    draw(); quelle(hinweis);
    startGps();
    const ro = new ResizeObserver(() => map?.invalidateSize()); ro.observe(el);
    return () => { ro.disconnect(); stopKompass(); map?.remove(); map = undefined; punkt = genau = knopf = undefined; };
  });

  // neu zeichnen, wenn sich Schläge, Kulturen, Auswahl oder Darstellung ändern
  // (was colorOf/hellOf lesen – z. B. Ansicht und Erntejahr der Karte – zählt mit, weil draw() hier aufgerufen wird; draw() schreibt keinen Zustand)
  $effect(() => { data.fields; data.soils; data.crops; selected; plain; fit; colorOf; hellOf; kraeftig; bilder; draw(); });
  // Quellenangabe der Satellitenbilder unten rechts, solange die Ebene gezeigt wird
  $effect(() => { quelle(hinweis); });
  function quelle(h: string) {
    const a = map?.attributionControl; if (!a || h === hinweisDa) return;
    if (hinweisDa) a.removeAttribution(hinweisDa);
    if (h) a.addAttribution(h);
    hinweisDa = h;
  }
  // Standort zeichnen: von selbst nur am echten Betrieb (Musterhof: erfundene Felder), nach „Mein Standort“ immer
  $effect(() => {
    const p = gps.pos, acc = gps.acc, h = gps.heading, zeig = gezeigt;
    if (!map || !p || (isDemo() && !zeig)) return;
    untrack(() => {
      if (!genau) genau = L.circle(p, { radius:acc ?? 0, pane:'standort', color:'#4299ff', weight:1, opacity:.6, fillColor:'#4299ff', fillOpacity:.12, interactive:false }).addTo(map!);
      else genau.setLatLng(p).setRadius(acc ?? 0);
      if (!punkt) punkt = L.marker(p, { pane:'standortPunkt', interactive:false, keyboard:false, icon:L.divIcon({ className:'gpsmark', iconSize:[72, 72], iconAnchor:[36, 36],
        html:'<svg class="kegel" viewBox="-36 -36 72 72" aria-hidden="true"><path d="M0 0 L-17 -33 A37 37 0 0 1 17 -33 Z"/></svg><i class="gpsp"></i>' }) }).addTo(map!);
      else punkt.setLatLng(p);
      const k = punkt.getElement();
      if (k) { k.classList.toggle('mitkegel', h !== null); if (h !== null) k.style.setProperty('--r', `${h}deg`); }
      if (warten) { warten = false; hin(); }
    });
  });
  $effect(() => { knopf?.classList.toggle('on', gezeigt && !!gps.pos); });
  // noch gesucht, dann doch nicht erlaubt (Rückfrage abgelehnt) bzw. kein Signal: kurz sagen
  $effect(() => { const e = gps.err; if (e && warten) untrack(() => { warten = false; melde(standortMeldung({ moeglich:true, err:e, pos:null })); }); });
  const melde = (m: { text: string; warn: boolean } | null) => { if (m) (m.warn ? warne : say)(m.text); };

  function hin() { if (map && gps.pos) map.setView(gps.pos, Math.max(map.getZoom(), 17)); }
  /** „Mein Standort“: hinspringen; ohne Standort/Erlaubnis nur eine kurze Meldung (nichts blockiert) */
  function standort() {
    gezeigt = true;
    startKompass();
    if (gps.err) startGps(true);   // vielleicht inzwischen erlaubt / wieder Signal
    else startGps();
    const m = standortMeldung({ moeglich:gpsMoeglich(), err:gps.err, pos:gps.pos });
    if (m) { warten = !!gpsMoeglich() && gps.err !== 'verweigert'; melde(m); return; }
    hin();
  }

  function draw() {
    if (!map) return;
    layer.clearLayers();
    el.classList.toggle('plain', plain);
    const shown = data.fields.filter(f => !f.hidden && f.geom);
    const mitBild = new Set<string>();
    for (const b of bilder ?? []) {
      L.imageOverlay(b.url, b.bounds, { interactive:false, className:'satimg', pane:'sat' }).addTo(layer);
      mitBild.add(b.fieldId);
    }
    for (const f of shown) {
      const on = selected.includes(f.id), hell = !!hellOf?.(f);
      const fo = mitBild.has(f.id) ? 0 : on ? .7 : (plain ? .75 : kraeftig ? .55 : .35);
      const fill = colorOf ? (colorOf(f) ?? '#8b939c') : crop(f.cur).color;
      const rand = randStil({ gewaehlt:on, hell, einfach:plain, farbe:fill });   // Luftbild: Rand kräftig in der Kulturfarbe
      const p = L.polygon(f.geom!, { ...rand, dashArray:hell && !on ? '5 4' : undefined, fillColor:fill, fillOpacity:hell ? fo * .45 : fo });
      p.bindTooltip(`${esc(f.name)}<br><small>${fmt(f.ha, 2)} ha</small>`, { permanent:true, direction:'center', className:'flabel', interactive:false });
      if (onTap) p.on('click', () => onTap!(f.id));
      p.addTo(layer);
    }
    // Ausschnitt nur beim ersten Mal bzw. wenn `fit` sich ändert, nicht bei jedem Antippen
    if (fitted !== fit + '|' + shown.length) {
      fitted = fit + '|' + shown.length;
      const fs = selected.length && fit ? shown.filter(f => selected.includes(f.id)) : shown;
      if (fs.length) map.fitBounds(L.latLngBounds(fs.flatMap(f => f.geom![0])), { padding:[24, 24], maxZoom:fs.length < shown.length ? 17 : 16 });
    }
  }

  /** Karte auf einen Schlag zentrieren; herauszoomen nur, wenn er sonst nicht ganz zu sehen ist */
  export function zeige(id: string) {
    const f = data.fields.find(x => x.id === id);
    if (!map || !f?.geom) return;
    const b = L.latLngBounds(f.geom[0]);
    map.setView(b.getCenter(), Math.min(map.getZoom(), map.getBoundsZoom(b, false, L.point(48, 48))));
  }
</script>

<div class="lslot"><div class="lmap" bind:this={el}></div></div>

<style>
  /* Satellit: 20-m-Pixel als scharfe Kästchen, nicht verwaschen */
  .lmap :global(.satimg) { image-rendering:pixelated; image-rendering:crisp-edges; }
</style>
