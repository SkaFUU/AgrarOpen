<script lang="ts">
  // Desktop-Programm: Hof-Server auf diesem PC ein- und ausschalten (Windows-Dienst, desktop/src-tauri/src/dienst.rs).
  // welcome: als Kachel-Inhalt auf der Willkommen-Seite (nur einschalten).
  import Icon from './Icon.svelte';
  import { data, startFresh } from '../data.svelte';
  import { sync, connect, disconnect, changeUrl, serverInfo, type Info } from '../sync/sync.svelte';
  import { localServer, onWindows, type LocalServer } from '../native';
  import { say } from '../nav.svelte';

  let { welcome = false }: { welcome?: boolean } = $props();
  let st = $state<LocalServer | null>(null), busy = $state(''), err = $state(''), ask = $state(false), who = $state('');
  let edit = $state(false), port = $state(8443), awake = $state(true);
  const sysAsk = onWindows ? 'Windows fragt nach …' : 'Linux fragt nach …';
  const refresh = async () => { try { st = await localServer.status(); } catch (e: any) { err = e.message; } };
  refresh();
  const local = (p: number) => `http://127.0.0.1:${p + 1}`;
  const here = $derived(!!st && !!sync.conf && sync.conf.url.startsWith('http://127.0.0.1:'));
  const hasData = $derived(!data.empty && (data.fields.length > 0 || data.measures.length > 0));

  /** bis der Server antwortet (der Dienst startet ein paar Sekunden) – über die lokale Adresse kommt der Hof-Code mit */
  async function waitInfo(port: number): Promise<Info> {
    for (let i = 0; i < 40; i++) {
      try { const x = await serverInfo(local(port)); if (x.code) return x; } catch { }
      await new Promise(r => setTimeout(r, 750));
    }
    throw new Error('Der Hof-Server antwortet nicht. Unter „Protokoll“ im Datenordner steht der Grund.');
  }

  async function on() {
    err = ''; busy = 'setup';
    try {
      const msg = await localServer.setup(true);
      await refresh();
      busy = 'connect';
      const i = await waitInfo(st!.port);
      // übernommener alter Server hat Daten → holen; sonst eigene Daten hinauf, oder neuen Betrieb anlegen
      const serverData = i.fields > 0 || i.measures > 0 || !!i.name;
      if (!serverData && !hasData) await startFresh(false);
      await connect(local(st!.port), i.code!, serverData ? 'take' : 'give', who || 'Server-PC');
      say(msg.includes('übernommen') ? 'Hof-Server läuft – der bisherige Server wurde übernommen' : 'Dieser PC ist jetzt der Hof-Server');
    } catch (e: any) { err = e.message; }
    busy = ''; refresh();
  }
  async function join() {
    err = ''; busy = 'connect';
    try {
      const i = await waitInfo(st!.port);
      const serverData = i.fields > 0 || i.measures > 0 || !!i.name;
      if (!serverData && !hasData) await startFresh(false);
      await connect(local(st!.port), i.code!, serverData ? 'take' : 'give', who || 'Server-PC');
      say('Verbunden mit dem Hof-Server auf diesem PC');
    } catch (e: any) { err = e.message; }
    busy = '';
  }
  async function off() {
    err = ''; busy = 'off'; ask = false;
    try {
      const msg = await localServer.setup(false);
      if (here) await disconnect();   // Daten bleiben auf diesem Gerät (dann „alleine“)
      say(msg);
    } catch (e: any) { err = e.message; }
    busy = ''; refresh();
  }
  function openEdit() { port = st!.port; awake = st!.keepAwake ?? true; edit = true; err = ''; }
  async function save() {
    err = ''; busy = 'save';
    try {
      const wasHere = here, msg = await localServer.configure(Number(port), awake);
      await refresh();
      if (st!.running || wasHere) await waitInfo(st!.port);
      if (wasHere) await changeUrl(local(st!.port));
      edit = false; say(msg);
    } catch (e: any) { err = e.message ?? String(e); }
    busy = '';
  }
</script>

{#if st && !st.unsupported}
  <div class="panel">
    {#if !st.installed}
      {#if welcome || !sync.conf}
        <p style="margin:0">Dieser PC wird der Hof-Server: Handys und andere PCs im Heimnetz gleichen hier ab. Er läuft als Dienst im Hintergrund und startet mit dem PC – auch ohne Anmeldung und ohne dass dieses Fenster offen ist. Wer nur den Server will, schließt danach einfach das Fenster.</p>
        <div class="crow"><label for="ds-who">Name dieses PCs</label><input id="ds-who" bind:value={who} placeholder="z. B. Büro-PC" maxlength="40" style="max-width:220px" disabled={!!busy}></div>
        <div class="btnrow"><button class="cta sm" onclick={on} disabled={!!busy}><Icon name="cloud" /> {busy === 'setup' ? sysAsk : busy === 'connect' ? 'Startet …' : 'Diesen PC zum Hof-Server machen'}</button></div>
        <p class="muted" style="font-size:12.5px">{onWindows ? 'Windows fragt dabei einmal nach Administrator-Rechten. Ein Hof-Server vom bisherigen AgrarOpen-Programm auf diesem PC wird übernommen – mit gleichem Hof-Code, verbundene Handys merken nichts.' : 'Linux fragt dabei einmal nach dem Passwort.'}</p>
      {:else}
        <div class="crow"><span>Hof-Server auf diesem PC</span><span class="muted">aus – dieses Gerät ist mit einem anderen Hof-Server verbunden</span></div>
      {/if}
    {:else if !sync.conf}
      <!-- Dienst läuft schon (z. B. nach dem Umstieg vom alten Programm übernommen), dieses Fenster ist noch leer -->
      <p style="margin:0">Auf diesem PC läuft {st.running ? 'schon ein' : 'ein angehaltener'} Hof-Server. Dieses Fenster damit verbinden:</p>
      <div class="crow"><label for="ds-who2">Name dieses PCs</label><input id="ds-who2" bind:value={who} placeholder="z. B. Büro-PC" maxlength="40" style="max-width:220px" disabled={!!busy}></div>
      <div class="btnrow"><button class="cta sm" onclick={join} disabled={!!busy || !st.running}><Icon name="import" /> {busy ? 'Verbindet …' : 'Daten vom Hof-Server übernehmen'}</button></div>
    {:else}
      <div class="crow"><span>Hof-Server auf diesem PC</span><b class={st.running ? 'pos' : 'warnc'}>{st.running ? 'läuft' : 'angehalten'} <span class="muted" style="font-weight:400">· Port {st.port}</span></b></div>
      {#if st.data}<div class="crow"><span>Daten</span><span class="muted num">{st.data}</span></div>{/if}
      {#if !here && !welcome}<p class="muted" style="font-size:12.5px">Dieses Fenster ist mit einem anderen Hof-Server verbunden.</p>{/if}
      {#if edit}
        <div class="crow"><label for="ds-port">Port</label><input id="ds-port" type="number" min="1024" max="65534" bind:value={port} style="max-width:120px" disabled={!!busy}></div>
        {#if st.keepAwake !== null && st.keepAwake !== undefined}<div class="crow"><label for="ds-awake">PC nicht einschlafen lassen</label><input id="ds-awake" type="checkbox" bind:checked={awake} disabled={!!busy} style="width:auto"></div>{/if}
        {#if Number(port) !== st.port}<div class="note w"><Icon name="warn" cls="s" /><span>Mit einem anderen Port ändert sich die Adresse: Handys und andere PCs müssen danach einmal neu verbinden. Nur ändern, wenn ein anderes Programm den Port schon belegt. Üblich ist 8443.</span></div>{/if}
        <div class="btnrow"><button class="cta sm" onclick={save} disabled={!!busy || !(Number(port) >= 1024 && Number(port) <= 65534)}>{busy === 'save' ? sysAsk : 'Speichern und neu starten'}</button><button onclick={() => edit = false} disabled={!!busy}>Abbrechen</button></div>
      {:else if ask}
        <div class="note w"><Icon name="warn" cls="s" /><span>Danach können Handys und andere PCs hier nicht mehr abgleichen. Die Daten des Hof-Servers bleiben im Ordner oben liegen{here ? ', und dieses Fenster arbeitet mit seiner Kopie alleine weiter' : ''}. Soll der Betrieb weiterlaufen, vorher unten „Umziehen …“ auf einen anderen Hof-Server.</span></div>
        <div class="btnrow"><button onclick={off} disabled={!!busy}>Ja, Hof-Server beenden</button><button onclick={() => ask = false}>Abbrechen</button></div>
      {:else}
        <div class="btnrow"><button onclick={openEdit} disabled={!!busy}>Einstellungen …</button><button onclick={() => ask = true} disabled={!!busy}>{busy === 'off' ? sysAsk : 'Hof-Server auf diesem PC beenden …'}</button></div>
      {/if}
    {/if}
    {#if err}<div class="note w"><Icon name="warn" cls="s" /><span>{err}</span></div>{/if}
  </div>
{/if}
