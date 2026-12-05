<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import Erkl from '../../lib/ui/Erkl.svelte';
  import AmaImport from '../../lib/ui/AmaImport.svelte';
  import FieldShape from '../../lib/ui/FieldShape.svelte';
  import { data, crop } from '../../lib/data.svelte';
  import { importFields, update } from '../../lib/actions';
  import { type ImportedField } from '../../lib/core/geo';
  import { kmlFields } from '../../lib/core/kml';
  import { unzip } from '../../lib/core/ama';
  import { say } from '../../lib/nav.svelte';
  import { fha } from '../../lib/fmt';

  let { edit }: { edit: (kind: 'field', id?: string) => void } = $props();
  let files: HTMLInputElement, folder: HTMLInputElement, busy = $state(false), result = $state(''), ama = $state(false);

  /** Name, wenn ein Placemark keinen hat: Dateiname – bei allgemeinen Namen (Field.kml, doc.kml) der Ordner */
  function fallback(f: File) {
    const parts = (f.webkitRelativePath || f.name).split('/'), base = f.name.replace(/\.km[lz]$/i, '');
    return /^(field|doc|feld|untitled)$/i.test(base) && parts.length > 1 ? parts.at(-2)! : base;
  }
  /** AgOpenGPS: Fields\<Feld>\Field.kml – der Ordner ist der Name des Felds */
  const aogFile = (f: File) => /^field\.kml$/i.test(f.name) && (f.webkitRelativePath || '').split('/').length > 2;
  async function read(f: File): Promise<ImportedField[]> {
    if (/\.kmz$/i.test(f.name)) {
      const z = await unzip(await f.arrayBuffer());
      const k = Object.keys(z).filter(n => /\.kml$/i.test(n)).sort((a, b) => Number(!/doc\.kml$/i.test(a)) - Number(!/doc\.kml$/i.test(b)));
      return k.flatMap(n => kmlFields(new TextDecoder().decode(z[n]), fallback(f)));
    }
    return kmlFields(await f.text(), fallback(f), aogFile(f));
  }

  // KML/KMZ-Dateien oder ein Ordner damit (z. B. Dokumente\AgOpenGPS\Fields: je Feld ein Unterordner mit Field.kml)
  async function load(e: Event) {
    const input = e.target as HTMLInputElement;
    // AgOpenGPS legt in jedem Feld Unterordner "Backup_…" mit alten Ständen an – die nicht
    const picked = [...(input.files ?? [])].filter(f => /\.km[lz]$/i.test(f.name) && !(f.webkitRelativePath || '').split('/').some(p => /^Backup_/i.test(p)));
    input.value = '';
    busy = true;
    try {
      const byName = new Map<string, ImportedField>(), bad: string[] = [];
      for (const f of picked) {
        try { for (const x of await read(f)) byName.set(x.name.toLowerCase(), x); } catch { bad.push(f.name); }
      }
      const list = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
      if (!list.length) { say(picked.length ? 'In den Dateien sind keine Flächen (Feldgrenzen).' : 'Keine KML- oder KMZ-Datei gewählt.'); return; }
      const r = await importFields(list, 'aus KML');
      result = `${list.length} ${list.length === 1 ? 'Schlag' : 'Schläge'} gelesen (${fha(list.reduce((s, f) => s + f.ha, 0))}): ${r.neu} neu, ${r.upd} aktualisiert${r.split ? `, ${r.split} ganze Felder ausgeblendet, weil es sie auch geteilt gibt` : ''}.${bad.length ? ` Nicht lesbar: ${bad.join(', ')}.` : ''}`;
      say('Schläge übernommen');
    } finally { busy = false; }
  }
</script>

<section><h2 class="cap">Schläge übernehmen</h2>
  <div class="btnrow">
    <button class="cta sm" onclick={() => files.click()} disabled={busy}><Icon name="import" /> Aus KML-Datei</button>
    <button onclick={() => folder.click()} disabled={busy}><Icon name="import" cls="s" /> Ordner mit KML-Dateien</button>
    <button onclick={() => ama = !ama}><Icon name="import" cls="s" /> Aus eAMA (Mehrfachantrag)</button>
    <button onclick={() => edit('field')}><Icon name="plus" cls="s" /> Schlag von Hand</button>
  </div>
  {#if ama}<AmaImport onClose={() => ama = false} />{/if}
  <input type="file" bind:this={files} onchange={load} accept=".kml,.kmz,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz" multiple hidden>
  <input type="file" bind:this={folder} onchange={load} webkitdirectory multiple hidden>
  {#if result}<div class="note"><Icon name="check" cls="s" /><span>{result}</span></div>{/if}
  <Erkl kurz="Nur Feldgrenzen, nichts wird hochgeladen." klein>KML bzw. KMZ kommt aus Google Earth, QGIS, vielen Traktor-Terminals und Lenksystemen. Ein Schlag je Fläche, der Name kommt aus der Datei. Bei einem Ordner werden alle KML-Dateien darin gelesen, auch in Unterordnern. Der Browser liest nur die Feldgrenzen, es wird nichts hochgeladen. Gleiche Namen werden aktualisiert, Kulturen und Arbeiten bleiben erhalten.</Erkl>
</section>

<section><h2 class="cap">Alle Schläge</h2>
  <div class="list">
    {#each data.fields as f (f.id)}
      <div class="row" style:opacity={f.hidden ? .55 : null}><FieldShape geom={f.geom} color={crop(f.cur).color} />
        <button class="main" style="background:none;padding:0;text-align:left" onclick={() => edit('field', f.id)}>
          <div class="t1">{f.name}</div><div class="t2">{f.hidden ? 'ausgeblendet' : crop(f.cur).name} · {f.nr ?? ''}{f.geom ? '' : ' · ohne Grenze'}</div></button>
        <div class="end">{fha(f.ha)}</div>
        <button class="chip" onclick={() => update('field', f.id, { hidden:f.hidden ? 0 : 1 })}>{f.hidden ? 'Einblenden' : 'Ausblenden'}</button></div>
    {:else}<div class="row muted">Noch keine Schläge.</div>{/each}
  </div>
  <Erkl kurz="Namen antippen zum Bearbeiten." klein>Ganze Felder, die es in der Datei auch geteilt gibt („… 1“, „… 2“), werden ausgeblendet, damit sich auf der Karte nichts überlappt.</Erkl>
</section>
