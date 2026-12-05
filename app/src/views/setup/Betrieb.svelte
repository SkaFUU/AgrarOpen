<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import Erkl from '../../lib/ui/Erkl.svelte';
  import { data, load, startFresh } from '../../lib/data.svelte';
  import { db } from '../../lib/db/client';
  import { setFarmName, setFarmField, setSetting, setModul } from '../../lib/actions';
  import ListEd from '../../lib/ui/ListEd.svelte';
  import WwEditor from '../../lib/ui/WwEditor.svelte';
  import { theme, setTheme, THEMES, type ThemeKey } from '../../lib/theme.svelte';
  import { say, go } from '../../lib/nav.svelte';

  import ServerConnect from '../../lib/ui/ServerConnect.svelte';
  import ServerUpdate from '../../lib/ui/ServerUpdate.svelte';
  import ServerDevices from '../../lib/ui/ServerDevices.svelte';
  import ServerMove from '../../lib/ui/ServerMove.svelte';
  import DesktopServer from '../../lib/ui/DesktopServer.svelte';
  import DesktopUpdate from '../../lib/ui/DesktopUpdate.svelte';
  import { isDesktop } from '../../lib/native';
  import { MODULE, MODUL_TEXT, modul } from '../../lib/module';
  import { bioModul } from '../../lib/bio.svelte';
  import { satGesperrt } from '../../lib/satellit.svelte';
  import SatModul from '../../lib/ui/SatModul.svelte';
  import { LAND } from '../../lib/laender/index';
  import { sync, syncNow, disconnect, adresseAendern, can, role, ROLE_NAMES, serverAelter } from '../../lib/sync/sync.svelte';
  import { sperrKlammer } from '../../lib/sperrBeispiele';
  import { ADRESS_FELD } from '../../lib/sync/adresse';
  // drei Reiter in Einrichten: Betrieb (Name, Personen, Darstellung) · Geräte & Hof-Server · Sicherung (+ Erweitert)
  let { part }: { part: 'betrieb' | 'server' | 'sicherung' } = $props();
  let askOff = $state(false), online = $state(navigator.onLine);
  // „Adresse ändern“ (A16): null = zu; jedes Gerät für sich, auch Mitarbeiter
  let neueAdr = $state<string | null>(null), adrErr = $state(''), adrBusy = $state(false);
  async function adresseUebernehmen() {
    adrErr = ''; adrBusy = true;
    try { await adresseAendern(neueAdr ?? ''); neueAdr = null; say('Neue Adresse übernommen'); }
    catch (e: any) { adrErr = e?.message ?? String(e); }
    adrBusy = false;
  }
  $effect(() => { const f = () => online = navigator.onLine; addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; });
  let ask = $state<'' | 'demo' | 'tiere' | 'leer'>('');
  let farmName = $state(data.settings.farm?.name ?? '');
  let fileInput = $state<HTMLInputElement>();

  async function backup() {
    const bytes = await db.exportFile();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type:'application/vnd.sqlite3' }));
    a.download = `agraropen-${new Date().toISOString().slice(0, 10)}.sqlite3`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    say('Sicherung gespeichert');
  }
  async function restore(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0]; if (!file) return;
    try { await db.importFile(await file.arrayBuffer()); await load(); say('Sicherung wiederhergestellt'); }
    catch (err: any) { say('Wiederherstellen fehlgeschlagen: ' + (err?.message ?? err)); }
    if (fileInput) fileInput.value = '';
  }
  async function fresh(demo: boolean | 'tiere') { ask = ''; await startFresh(demo); farmName = data.settings.farm?.name ?? ''; say(demo === 'tiere' ? 'Musterhof mit Tieren geladen' : demo ? 'Musterhof geladen' : 'Neuer Betrieb angelegt'); }
</script>

{#if part === 'betrieb'}
{#if can.setup()}
<section><h2 class="cap">Betrieb</h2>
  <div class="panel"><label class="lbl" for="farm">Name des Betriebs</label>
    <input id="farm" bind:value={farmName} onchange={() => setFarmName(farmName.trim() || 'Mein Betrieb')} placeholder="z. B. Hof Muster">
    <!-- für Deckblatt und Kopfzeile der Kontrollmappe (optional) -->
    <div class="frow">
      <label for="farm-nr">Betriebsnummer (LFBIS)<input id="farm-nr" inputmode="numeric" value={data.settings.farm?.nr ?? ''} placeholder="7-stellig, optional" onchange={e => setFarmField('nr', e.currentTarget.value.trim())}></label>
      <label for="farm-adr">Adresse<input id="farm-adr" value={data.settings.farm?.adresse ?? ''} placeholder="optional, z. B. Hauptstraße 1, 2273 Ort" onchange={e => setFarmField('adresse', e.currentTarget.value.trim())}></label>
    </div>
    <div class="lbl">Personen (zur Auswahl beim Eintragen, „Wer“)</div>
    <ListEd values={data.settings.persons ?? []} numeric={false} keepOne placeholder="Name" onChange={v => setSetting('persons', v)} />
    {#if modul('wetter')}
      <div class="btnrow"><button onclick={() => go('wetter', 'ampel')}><Icon name="radar" cls="s" /> Wetter: Grenzen der Spritz-Ampel</button></div>
    {/if}</div>
</section>
<!-- Module: je Betrieb (gleicht ab), nur der Betriebsführer schaltet. Aus = ausgeblendet, die Daten bleiben. -->
<section><h2 class="cap">Module</h2>
  <div class="panel mods">
    <Erkl kurz="Ausschalten blendet nur aus, Daten bleiben." klein>Was dein Betrieb braucht, schaltest du hier dazu. Ausschalten blendet nur aus – eingetragene Daten bleiben und sind beim Einschalten wieder da. Düngung, Stickstoff-Bilanz und Pflanzenschutz sind immer dabei.</Erkl>
    {#each MODULE.filter(n => n !== 'tiere' || LAND.tierhaltung) as n (n)}
      {@const an = modul(n)}
      <!-- Satellit: nur mit Hof-Server (er holt und rechnet); ausschalten geht immer -->
      {@const sperre = n === 'satellit' ? satGesperrt() : undefined}
      <div class="mrow"><Icon name={MODUL_TEXT[n].icon} cls="s" />
        <div class="mt"><b>{MODUL_TEXT[n].name}</b><span class="muted">{MODUL_TEXT[n].text}</span>
          {#if sperre}<span class="warnc sperre">{sperre[0].toUpperCase() + sperre.slice(1)}</span>{/if}</div>
        <button class="chip" class:on={an} role="switch" aria-checked={an} aria-label={MODUL_TEXT[n].name} disabled={!!sperre && !an}
          onclick={() => setModul(n, !an).catch(e => say('Speichern fehlgeschlagen: ' + (e?.message ?? e)))}>{an ? 'ein' : 'aus'}</button></div>
      {#if n === 'satellit' && an}<SatModul />{/if}
    {/each}
  </div>
</section>
{/if}

<section><h2 class="cap">Darstellung</h2>
  <div class="chips">
    {#each Object.entries(THEMES) as [k, [n, i]]}
      <button class="chip" class:on={theme.key === k} onclick={() => setTheme(k as ThemeKey)}><Icon name={i} cls="s" /> {n}</button>
    {/each}
  </div>
</section>
{#if can.setup() && bioModul()}<WwEditor />{/if}
{#if can.setup()}
<!-- Karte auf „Heute“ ausblenden (für alle Geräte des Betriebs; ohne Eintrag = sichtbar). -->
<section><h2 class="cap">Auf Heute zeigen</h2>
  <div class="chips">
    <button class="chip" class:on={data.settings.homeMap !== false} onclick={() => setSetting('homeMap', data.settings.homeMap === false)}><Icon name="map" cls="s" /> Karte bei „Felder“</button>
  </div>
</section>
{/if}
{/if}

{#if part === 'server'}
<section><h2 class="cap">Hof-Server</h2>
  {#if sync.conf}
    {#if serverAelter(data.info.schema)}
      <!-- falsche Reihenfolge: App neuer als der Hof-Server → neue Funktionen gesperrt, bis er aktualisiert ist -->
      <div class="note w alt"><Icon name="warn" cls="s" /><span><b>Hof-Server ist älter als diese App – bitte zuerst den Hof-Server aktualisieren.</b>
        <span class="muted">So geht’s: unten bei „Version des Hof-Servers“ auf „Nach Updates suchen“ und dann „Jetzt aktualisieren“ (nur Betriebsführer).
        Docker: am Server <code>docker compose pull && docker compose up -d</code>; aus dem Quellcode: am Server selbst aktualisieren. Bis dahin sind neuere Funktionen gesperrt{sperrKlammer(sync.schema)};
        was dieses Gerät einträgt, bleibt hier gespeichert und wird danach nachgeholt.</span></span></div>
    {/if}
    <div class="panel">
      <div class="crow"><span>Verbunden mit</span><b>{sync.conf.name || 'Hof-Server'} <span class="muted num" style="font-weight:400">· {sync.conf.url}</span></b></div>
      {#if sync.conf.me}<div class="crow"><span>Dieses Gerät</span><b>{sync.conf.me} <span class="muted" style="font-weight:400">· {ROLE_NAMES[role()]}</span></b></div>{/if}
      <div class="crow"><span>Zuletzt abgeglichen</span><span class="num">{sync.last ? new Date(sync.last).toLocaleString('de-AT', { dateStyle:'short', timeStyle:'short' }) : 'noch nie'}</span></div>
      <div class="crow"><span>Noch nicht am Server</span><b class={sync.open ? 'warnc' : 'pos'}>{sync.open ? sync.open + (sync.open === 1 ? ' Änderung' : ' Änderungen') : 'nichts – alles abgeglichen'}</b></div>
      {#if sync.away}<p class="muted" style="font-size:12.5px">{online ? 'Hof-Server gerade nicht erreichbar' : 'Gerade kein Netz'} – {sync.open ? 'die Änderungen werden geschickt' : 'abgeglichen wird'}, sobald du wieder im WLAN daheim bist.</p>{/if}
      {#if sync.error}<div class="note w"><Icon name="warn" cls="s" /><span>{sync.error}</span></div>{/if}
      <div class="btnrow">
        <button class="cta sm" onclick={syncNow} disabled={sync.busy}><Icon name="cloud" /> {sync.busy ? 'Gleicht ab …' : 'Jetzt abgleichen'}</button>
        {#if askOff}<button onclick={() => { askOff = false; disconnect(); }}>Ja, Verbindung lösen</button><button onclick={() => askOff = false}>Abbrechen</button>
        {:else}<button onclick={() => askOff = true}>Verbindung lösen</button>
          {#if neueAdr === null}<button onclick={() => { neueAdr = ''; adrErr = ''; }}>Adresse ändern</button>{/if}{/if}
      </div>
      {#if neueAdr !== null}
        <!-- Hof-Server hat eine neue Adresse (Router, Port): nur derselbe Hof-Server wird übernommen, Daten und Verbindung bleiben -->
        <div class="crow"><label for="neue-adr">Neue Adresse</label>
          <input id="neue-adr" bind:value={neueAdr} {...ADRESS_FELD} placeholder="z. B. 192.168.1.21:8443" style="max-width:240px"></div>
        <div class="btnrow">
          <button class="cta sm" onclick={adresseUebernehmen} disabled={!neueAdr.trim() || adrBusy}><Icon name="check" /> {adrBusy ? 'Prüft …' : 'Übernehmen'}</button>
          <button onclick={() => neueAdr = null} disabled={adrBusy}>Abbrechen</button>
        </div>
        {#if adrErr}<div class="note w"><Icon name="warn" cls="s" /><span>{adrErr}</span></div>{/if}
      {/if}
      <Erkl kurz="Gleicht von selbst ab." klein>Nach jeder Änderung, beim Öffnen und jede Minute, sobald der Hof-Server erreichbar ist. Ohne Verbindung wird alles gemerkt und später geschickt.</Erkl>
    </div>
    {#if can.setup()}<ServerDevices />{/if}
    <ServerUpdate />
  {:else}
    <Erkl kurz="Hof-Server: alle Geräte mit demselben Stand.">Mit einem Hof-Server haben alle Handys und PCs denselben Stand. Am Feld arbeitest du offline, abgeglichen wird, sobald der Hof-Server wieder erreichbar ist – Fotos inklusive.</Erkl>
    <ServerConnect />
  {/if}
</section>

{#if isDesktop && can.setup()}
<section><h2 class="cap">Hof-Server auf diesem PC</h2><DesktopServer /></section>
{/if}
{#if isDesktop}
<section><h2 class="cap">Programm</h2><DesktopUpdate /></section>
{/if}
{/if}

{#if part === 'sicherung'}
<section><h2 class="cap">Daten und Sicherung</h2>
  <div class="panel">
    <div class="crow"><span>Speicher</span><b class={data.info.persistent ? 'pos' : 'warnc'}>{data.info.persistent ? 'dauerhaft auf diesem Gerät' : 'nur bis zum Neuladen (kein https)'}</b></div>
    <div class="crow"><span>Datenbank</span><span class="muted num">SQLite {data.info.sqlite} · Aufbau-Stufe {data.info.schema}</span></div>
    <div class="crow"><span>Inhalt</span><span class="muted num">{data.fields.length} Schläge · {data.measures.length} Arbeiten · {data.products.length} Betriebsmittel</span></div>
    <div class="btnrow">
      <button onclick={backup}><Icon name="import" cls="s" /> Sicherung herunterladen</button>
      {#if can.setup()}<button onclick={() => fileInput?.click()} disabled={!data.info.persistent}><Icon name="import" cls="s" /> Sicherung wiederherstellen</button>{/if}
      <input type="file" accept=".sqlite3,.sqlite,.db" bind:this={fileInput} onchange={restore} hidden>
    </div>
    {#if sync.conf}<Erkl kurz="Der Hof-Server hat ohnehin alles." klein>Eine Sicherung zusätzlich schadet aber nie.</Erkl>
    {:else}<Erkl kurz="Ab und zu eine Sicherung herunterladen." klein>Ohne Hof-Server: ab und zu eine Sicherung herunterladen und z. B. am PC aufheben.</Erkl>{/if}
  </div>
</section>

{#if can.setup()}
<!-- Selten gebraucht: Umziehen, Neu beginnen, Musterhof – zugeklappt -->
<details class="panel erw">
  <summary><b>Erweitert</b> <span class="muted">· auf anderen Hof-Server umziehen, neu beginnen, Musterhof</span></summary>
  {#if sync.conf}<ServerMove />{/if}
  <section><h2 class="cap">Neu beginnen</h2>
    {#if ask}
      <div class="btnrow"><span class="muted" style="align-self:center">Alle Daten auf diesem Gerät werden gelöscht.</span>
        <button class="cta sm" onclick={() => fresh(ask === 'tiere' ? 'tiere' : ask === 'demo')}>Ja, {ask === 'tiere' ? 'Musterhof mit Tieren laden' : ask === 'demo' ? 'Musterhof laden' : 'leer beginnen'}</button>
        <button onclick={() => ask = ''}>Abbrechen</button></div>
    {:else}
      <div class="btnrow"><button onclick={() => ask = 'demo'}>Musterhof laden</button>{#if LAND.tierhaltung}<button onclick={() => ask = 'tiere'}>Musterhof mit Tieren laden</button>{/if}<button onclick={() => ask = 'leer'}>Leer beginnen</button></div>
    {/if}
  </section>
</details>
{/if}
{/if}

<style>
  .alt > span { display:flex; flex-direction:column; gap:4px; }
  .alt .muted { font-size:13px; }
  .mods { gap:0; }
  .mrow { display:flex; align-items:center; gap:10px; padding:10px 0; border-top:1px solid var(--line); }
  .mrow:first-of-type { border-top:none; }
  .mrow > :global(.ic) { flex:none; color:var(--muted); }
  .mt { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
  .mt .muted, .mt .sperre { font-size:12.5px; }
  .mrow .chip { flex:none; min-width:52px; justify-content:center; }
  .erw summary { cursor:pointer; padding:2px 0; }
  .erw[open] summary { margin-bottom:6px; }
</style>
