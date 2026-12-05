<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte';
  import EditForm from '../lib/ui/EditForm.svelte';
  import Erkl from '../lib/ui/Erkl.svelte';
  import Vorlagen from './setup/Vorlagen.svelte';
  import Kulturen from './setup/Kulturen.svelte';
  import Maschinen from './setup/Maschinen.svelte';
  import Mittel from './setup/Mittel.svelte';
  import Schlaege from './setup/Schlaege.svelte';
  import Betrieb from './setup/Betrieb.svelte';
  import Auflagen from './setup/Auflagen.svelte';
  import Ueber from './setup/Ueber.svelte';
  import { data } from '../lib/data.svelte';
  import { nav } from '../lib/nav.svelte';
  import { can } from '../lib/sync/sync.svelte';
  import type { FORMS } from '../lib/forms';
  import Tiere from './setup/Tiere.svelte';
  import Pacht from './setup/Pacht.svelte';
  import { tiereModul } from '../lib/tiere';
  import { pachtSicht } from '../lib/pacht';
  import { untrack } from 'svelte';
  import { ANLEITUNG_URL } from '../lib/lizenz';

  // Reihenfolge wie man einrichtet. Aufträge planen ist auf „Heute“; „Vorschläge“ ist aufgeteilt:
  // Kulturen hier, Arten von Arbeiten bei Vorlagen, Wassermengen/BBCH bei Betriebsmitteln, Personen bei Betrieb,
  // Spritzwetter-Grenzen auf der Wetter-Seite (Zahnrad)
  const TABS = [['schlag', 'Schläge', 'map'], ['pacht', 'Pacht', 'contract'], ['kult', 'Kulturen', 'seed'], ['masch', 'Maschinen und Geräte', 'tractor'],
    ['mittel', 'Betriebsmittel', 'box'], ['tiere', 'Tiere', 'cow'], ['vorl', 'Vorlagen', 'doc'],
    ['betrieb', 'Betrieb', 'barn'], ['server', 'Geräte & Hof-Server', 'cloud'], ['sicherung', 'Sicherung', 'import'], ['auflagen', 'Auflagen und Links', 'info'], ['ueber', 'Über AgrarOpen', 'logo']] as const;
  /** alte Sprungziele auf die neuen Reiter */
  const OLD: Record<string, string> = { vorschl:'kult' };
  /** auch Mitarbeiter und „Nur ansehen“: Darstellung, ihre Verbindung, Sicherung herunterladen, Nachschlagewerk, Über AgrarOpen (Lizenzen) */
  const ALL = ['betrieb', 'server', 'sicherung', 'auflagen', 'ueber'];
  /** Sprung über ⓘ „Warum?“: go('setup', 'auflagen:<id>') */
  let focus = $state<string | null>(null);
  type Tab = (typeof TABS)[number][0];
  let tab = $state<Tab>(data.fields.length ? 'vorl' : 'schlag');
  // Mitarbeiter und „Nur ansehen“: nur Verbindung und Daten – Einrichten ist Sache des Betriebsführers
  // „Tiere“ nur mit Tierhaltung (Länderpaket + Schalter unter Betrieb); Ackerbaubetriebe sehen den Reiter nicht
  // Module (Einrichten → Betrieb → Module): „Tiere“ und „Pacht“ nur, wenn eingeschaltet – ausgeblendet, Daten bleiben
  const aus = (k: string) => (k === 'tiere' && !tiereModul()) || (k === 'pacht' && !pachtSicht());
  const tabs = $derived((can.setup() ? TABS : TABS.filter(t => ALL.includes(t[0]))).filter(t => !aus(t[0])));
  $effect(() => { if (aus(tab)) untrack(() => tab = 'betrieb'); });
  $effect(() => { if (!can.setup() && !ALL.includes(tab)) tab = 'server'; });
  let editing = $state<{ kind: keyof typeof FORMS; id: string | null; arg?: string } | null>(null);
  let machOpen = $state<string | null>(null), prodOpen = $state<string | null>(null);

  // Sprung von anderer Stelle, z. B. go('setup', 'mittel')
  $effect(() => {
    if (nav.field?.startsWith('auflagen:')) { focus = nav.field.slice(9); tab = 'auflagen'; editing = null; nav.field = null; return; }
    // Kostenrechner eines Geräts, z. B. aus dem Assistenten („Kostensatz fehlt“)
    if (nav.field?.startsWith('masch:')) { machOpen = nav.field.slice(6); tab = 'masch'; editing = null; nav.field = null; return; }
    // Formular eines Betriebsmittels, z. B. von „Heute“ (Wirtschaftsdünger ohne Art); nur wer einrichten darf
    if (nav.field?.startsWith('prodedit:')) { const id = nav.field.slice(9); nav.field = null; tab = 'mittel'; if (can.setup()) untrack(() => edit('prod', id)); return; }
    // Betriebsmittel öffnen (Ansicht, nicht Formular), z. B. aus der Doku-Ampel „Registernummer fehlt“
    if (nav.field?.startsWith('prod:')) { const id = nav.field.slice(5); nav.field = null; tab = 'mittel'; editing = null; prodOpen = id;
      setTimeout(() => document.getElementById('psm-art')?.scrollIntoView({ block:'center' }), 150); return; }
    // Formular einer eigenen Kultur, z. B. aus der Düngekarte (keiner NAPV-Zeile zugeordnet); nur wer einrichten darf
    if (nav.field?.startsWith('cropedit:')) { const id = nav.field.slice(9); nav.field = null; tab = 'kult'; if (can.setup()) untrack(() => edit('crop', id)); return; }
    const t = nav.field && (OLD[nav.field] ?? nav.field);
    if (t && TABS.some(x => x[0] === t)) { tab = t as Tab; editing = null; machOpen = prodOpen = null; nav.field = null; }
  });
  const choose = (t: Tab) => { tab = t; editing = null; machOpen = prodOpen = null; focus = null; };
  const edit = (kind: keyof typeof FORMS, id?: string, arg?: string) => { editing = { kind, id:id ?? null, arg }; document.getElementById('main')?.scrollTo(0, 0); };
  function done(saved?: string) {
    const e = editing!; editing = null;
    if (!saved) { if (e.kind === 'tr' || e.kind === 'tool') machOpen = null; if (e.kind === 'prod') prodOpen = null; return; }
    if (e.kind === 'prod') { tab = 'mittel'; prodOpen = saved; }
    if (e.kind === 'tr' || e.kind === 'tool') { tab = 'masch'; machOpen = saved; }
    if (e.kind === 'crop') tab = 'kult';
  }
</script>

<div class="view">
  <!-- „Anleitung“ für alle Rollen: Online-Anleitung im Browser des Geräts (Adresse in lib/lizenz.ts) -->
  <div class="vhead"><h1>Einrichten</h1><a class="btn sm" href={ANLEITUNG_URL} target="_blank" rel="noopener"><Icon name="book" cls="s" /> Anleitung</a></div>
  {#if can.setup()}<div class="lead"><Erkl kurz="Am PC einrichten, am Handy nur auswählen.">Am PC richtest du hier einmal alles ein. Am Handy wählst du dann nur noch aus, statt zu tippen.</Erkl></div>
  {:else}<div class="note"><Icon name="person" cls="s" /><span>Eingerichtet wird vom Betriebsführer. Hier siehst du die Verbindung zum Hof-Server und dein Gerät.</span></div>{/if}
  <!-- Bereiche als Raster mit Symbolen: am Handy zwei Reihen, nichts hinter dem Rand versteckt -->
  {#if tabs.length > 1}<div class="stabs" role="tablist">{#each tabs as [k, n, i]}<button role="tab" aria-selected={tab === k} class:on={tab === k} onclick={() => choose(k)}><Icon name={i} cls="s" /><span>{n}</span></button>{/each}</div>{/if}

  {#if editing}
    {#key editing}<EditForm kind={editing.kind} id={editing.id} arg={editing.arg} onDone={done} />{/key}
  {:else if tab === 'vorl'}<Vorlagen />
  {:else if tab === 'kult'}<Kulturen {edit} />
  {:else if tab === 'masch'}<Maschinen {edit} bind:open={machOpen} />
  {:else if tab === 'mittel'}<Mittel {edit} bind:open={prodOpen} />
  {:else if tab === 'schlag'}<Schlaege {edit} />
  {:else if tab === 'tiere'}<Tiere />
  {:else if tab === 'pacht'}<Pacht />
  {:else if tab === 'auflagen'}{#key focus}<Auflagen {focus} />{/key}
  {:else if tab === 'ueber'}<Ueber />
  {:else}<Betrieb part={tab} />{/if}
</div>

<style>
  .lead { margin-top:-10px; }
</style>
