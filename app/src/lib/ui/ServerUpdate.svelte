<script lang="ts">
  // Version des Hof-Servers und Update auf Knopfdruck (Einrichten → Geräte & Hof-Server)
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import Notizen from './Notizen.svelte';
  import { sync, serverUpdate, serverInfo, can, type UpdateState } from '../sync/sync.svelte';
  import { isNative, APP_VERSION, apkUrl, openExternal, newerApk } from '../native';
  import { DOCKER_UPDATE, dockerVorImage } from '../dockerUpdate';

  let st = $state<UpdateState | null>(null), err = $state(''), wait = $state<'' | 'check' | 'install' | 'done' | 'slow'>('');
  // Handy-App: die App-Dateien stecken in der APK – ein Update des Hof-Servers ändert sie nicht
  const apk = $derived(st ? newerApk(st) : null);
  const load = async (action?: 'check' | 'install') => {
    err = '';
    try { st = await serverUpdate(action); } catch (e: any) { err = e?.away ? '' : String(e?.message ?? e); }
  };
  $effect(() => { if (sync.conf) load(); });

  async function check() { wait = 'check'; await load('check'); wait = ''; }

  async function install() {
    const from = st!.current, url = sync.conf!.url;
    wait = 'install';
    await load('install');
    if (st?.error || (st && !st.busy)) { wait = ''; return; }   // gleich gescheitert
    // warten, bis der Hof-Server mit der neuen Version wieder da ist
    const t0 = Date.now();
    while (Date.now() - t0 < 10 * 60_000) {
      await new Promise(r => setTimeout(r, 3000));
      try {
        const i = await serverInfo(url);
        if (i.release && i.release !== from) { wait = 'done'; await load(); setTimeout(() => location.reload(), 2500); return; }
        await load();
        if (st && !st.busy && st.last && !st.last.ok) { wait = ''; return; }   // abgelehnt / fehlgeschlagen
      } catch { /* startet gerade neu */ }
      if (Date.now() - t0 > 4 * 60_000) wait = 'slow';
    }
  }
  let kopiert = $state(false);
  async function kopieren() {
    try { await navigator.clipboard.writeText(DOCKER_UPDATE); }
    catch {   // ohne Zwischenablage-Schnittstelle (ältere Browser): über ein unsichtbares Textfeld
      const t = Object.assign(document.createElement('textarea'), { value:DOCKER_UPDATE });
      t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
      try { document.execCommand('copy'); } finally { t.remove(); }
    }
    kopiert = true; setTimeout(() => kopiert = false, 2500);
  }
  const when = (iso: string) => iso ? new Date(iso).toLocaleString('de-AT', { dateStyle:'short', timeStyle:'short' }) : 'noch nie';
</script>

{#if st}
  <div class="panel">
    {#if isNative}
      <div class="crow"><span>Version dieser Handy-App</span><b class="num">{APP_VERSION}</b></div>
      {#if apk}
        <div class="note"><Icon name="import" cls="s" /><span><b>Neue Handy-App {apk.version}</b> – herunterladen und öffnen, Android fragt „Aktualisieren?“. Die Daten auf dem Handy bleiben.</span></div>
        <div class="btnrow"><button class="cta sm" onclick={() => openExternal(apkUrl(apk.version, apk.name))}><Icon name="import" /> Handy-App herunterladen</button></div>
        <Erkl kurz="Braucht Internet am Handy." klein>Beim ersten Mal will Android die Erlaubnis „Unbekannte Apps installieren“ für den Browser.</Erkl>
      {/if}
    {/if}
    <div class="crow"><span>Version des Hof-Servers</span><b class="num">{st.current}</b></div>
    {#if wait === 'done'}
      <div class="note"><Icon name="check" cls="s" /><span>Aktualisiert – die App wird gleich neu geladen.</span></div>
    {:else if wait === 'install' || wait === 'slow' || st.busy === 'download' || st.busy === 'install'}
      <div class="note"><Icon name="cloud" cls="s" /><span>
        {st.busy === 'download' ? 'Update wird heruntergeladen und geprüft …' : 'Update wird installiert, der Hof-Server startet gleich neu …'}
        {#if st.service} Das AgrarOpen-Fenster am Server-PC schließt sich dabei.{:else if st.kind === 'windows'} Am Server-PC fragt Windows einmal nach – mit <b>Ja</b> bestätigen.{/if}
      </span></div>
      {#if wait === 'slow'}<p class="muted" style="font-size:12.5px">Dauert länger als üblich. Am Server-PC die Datei <code>server.log</code> im Datenordner ansehen{st.service ? ' (C:\\ProgramData\\AgrarOpen\\Server)' : ''} bzw. unter Linux <code>sudo agraropen log</code>.</p>{/if}
    {:else if st.available}
      <div class="note"><Icon name="import" cls="s" /><span><b>Neue Version {st.latest}</b>{st.date ? ` vom ${new Date(st.date).toLocaleDateString('de-AT')}` : ''}</span></div>
      <Notizen text={st.notes} />
      {#if !can.setup()}
        <p class="muted" style="font-size:12.5px">Aktualisiert wird vom Betriebsführer.</p>
      {:else if st.canInstall}
        <div class="btnrow"><button class="cta sm" onclick={install}><Icon name="import" /> Jetzt aktualisieren</button></div>
        <p class="muted" style="font-size:12.5px">Die Daten bleiben erhalten. Der Hof-Server ist dabei etwa eine Minute nicht erreichbar.{st.kind === 'windows' && !st.service ? ' Am Server-PC fragt Windows einmal nach (Administrator).' : ''}</p>
      {:else if st.kind === 'docker'}
        <!-- Docker: nie die Datei im Container tauschen (canInstall ist dort immer false) – neues Image holen, Daten bleiben im Volume -->
        {#if dockerVorImage(st.current)}
          <!-- bis 0.1.30 gab es kein fertiges Image: die alte docker-compose.yml baut mit „build: .“, pull holt dann nichts -->
          <p class="muted" style="font-size:12.5px"><b>Einmalig zuerst:</b> die neue <code>docker-compose.yml</code> aus dem Release {st.latest} herunterladen und die alte im <b>selben Ordner</b> damit ersetzen (der Ordner gehört zu den Daten). Eigene Änderungen (Port, <code>AGRAROPEN_NAMES</code>) vorher in eine Datei <code>.env</code> im selben Ordner übernehmen, z. B. <code>AGRAROPEN_PORT=9443</code>. Ab dann reicht der Befehl unten.</p>
        {/if}
        <p class="muted" style="font-size:12.5px">Docker: am Server im Ordner mit der <code>docker-compose.yml</code> ausführen – die Daten bleiben im Volume:</p>
        <div class="cmd"><code>{DOCKER_UPDATE}</code><button class="sm" onclick={kopieren}><Icon name="check" cls="s" /> {kopiert ? 'Kopiert' : 'Kopieren'}</button></div>
      {:else}
        <p class="muted" style="font-size:12.5px">Dieser Hof-Server läuft aus dem Quellcode (Entwicklung) und wird nicht über die App aktualisiert.</p>
      {/if}
    {:else}
      <div class="crow"><span>Updates</span><span class="muted">{st.error ? 'konnte nicht nachsehen' : st.latest ? 'aktuell' : st.kind === 'dev' ? 'Entwicklungsversion' : '–'} · zuletzt nachgesehen {when(st.checked)}</span></div>
      <div class="btnrow" hidden={!can.setup()}><button onclick={check} disabled={!!wait}><Icon name="cloud" cls="s" /> {wait === 'check' ? 'Sucht …' : 'Nach Updates suchen'}</button></div>
    {/if}
    {#if st.error && wait !== 'done'}<div class="note w"><Icon name="warn" cls="s" /><span>{st.error}</span></div>{/if}
    {#if st.last && !st.last.ok && !st.busy}<div class="note w"><Icon name="warn" cls="s" /><span>Letztes Update nicht geklappt: {st.last.error}</span></div>{/if}
  </div>
{:else if err}
  <p class="muted" style="font-size:12.5px">Update-Stand nicht abrufbar: {err}</p>
{/if}

<style>
  .cmd { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-top:6px; }
  .cmd code { font-size:12.5px; padding:6px 8px; border-radius:6px; background:var(--bg); border:1px solid var(--line); overflow-wrap:anywhere; }
</style>
