<script lang="ts">
  // Auf einen anderen Hof-Server umziehen (z. B. vom Windows-PC auf Proxmox): erst mit dem alten fertig abgleichen,
  // dann den ganzen Betrieb von diesem Gerät auf den neuen, leeren Hof-Server schicken. Der alte bleibt unverändert.
  import Icon from './Icon.svelte';
  import { sync, syncNow, serverInfo, connect, codeWhere, setupServer, type Info } from '../sync/sync.svelte';
  import { hasPin, trustAddress } from '../native';
  import { say } from '../nav.svelte';

  let open = $state(false), url = $state(''), code = $state(''), info = $state<Info | null>(null), err = $state(''), busy = $state('');
  const old = $derived(sync.conf);
  const empty = $derived(!!info && !info.fields && !info.measures && !info.name);
  const full = (u: string) => (/^https?:\/\//.test(u.trim()) ? u.trim() : 'https://' + u.trim()).replace(/\/+$/, '');
  // Schlüssel nach dem Einrichten des neuen Servers merken (scheitert danach das Schicken, nimmt der nächste Versuch ihn wieder)
  let eingerichtet: Awaited<ReturnType<typeof setupServer>> | null = null;
  const same = $derived(!!old && !!url.trim() && (full(url) === old.url.replace(/\/+$/, '') || info?.id === old.server));

  async function check() {
    err = ''; info = null; busy = 'check';
    try {
      if (hasPin) await trustAddress(full(url));
      info = await serverInfo(full(url));
    } catch (e: any) {
      err = e.message + (hasPin ? '' : ` Im Browser die Adresse ${full(url)} einmal in einem eigenen Tab öffnen und die Zertifikatswarnung bestätigen, dann nochmal.`);
    }
    busy = '';
  }
  async function move() {
    if (!old || !info) return;
    err = ''; busy = 'sync';
    try {
      // 1. alles vom alten Hof-Server holen und Eigenes hinschicken – nur mit vollständigem Stand umziehen
      await syncNow();
      if (sync.error || sync.away) throw new Error('Mit dem bisherigen Hof-Server ging der Abgleich nicht. Er muss für den Umzug noch erreichbar sein.');
      if (sync.open) throw new Error(`${sync.open} Änderungen sind noch nicht am bisherigen Hof-Server – bitte „Jetzt abgleichen“ und nochmal.`);
      // 2. den ganzen Betrieb auf den neuen Hof-Server
      busy = 'give';
      // neuer Hof-Server ohne Gerät: dieses Gerät richtet ihn ein (Betriebsführer) – sonst mit Code
      if (info.einrichten && !eingerichtet) eingerichtet = await setupServer(full(url), old.me ?? '');
      await connect(full(url), eingerichtet ? '' : code, 'give', old.me ?? '', eingerichtet ?? undefined);
      eingerichtet = null;
      if (sync.error) throw new Error(sync.error);
      say('Umgezogen – der Betrieb liegt jetzt am neuen Hof-Server');
      open = false; url = ''; code = ''; info = null;
    } catch (e: any) { err = e.message; }
    busy = '';
  }
</script>

<div class="panel">
  {#if !open}
    <div class="crow"><span>Auf einen anderen Hof-Server umziehen (z. B. vom PC auf Proxmox)</span>
      <button onclick={() => open = true}><Icon name="cloud" cls="s" /> Umziehen …</button></div>
  {:else}
    <p style="margin:0">Der ganze Betrieb kommt von diesem Gerät auf den neuen Hof-Server – Schläge, Arbeiten, Fotos, Einstellungen. Der bisherige Hof-Server ({old?.name || old?.url}) bleibt unverändert und kann danach abgeschaltet werden.</p>
    <div class="crow"><label for="mv-url">Adresse des neuen Hof-Servers</label>
      <input id="mv-url" bind:value={url} placeholder="z. B. 192.168.1.21:8443" onchange={() => info = null} disabled={!!busy}></div>
    {#if !info?.einrichten}
      <div class="crow"><label for="mv-code">Code des neuen Hof-Servers</label>
        <input id="mv-code" bind:value={code} placeholder="Code vom Hof-Server" autocapitalize="characters" autocomplete="off" style="max-width:180px" disabled={!!busy}></div>
      <p class="muted" style="font-size:12.5px">{info ? 'Dieser Hof-Server ist schon eingerichtet. Am Gerät dort unter Geräte & Hof-Server „Gerät hinzufügen“ (Betriebsführer) wählen und den Code hier eintragen – oder den Hof-Code als Notweg: er steht ' + codeWhere(info) + '.'
        : 'Ein neuer Hof-Server braucht keinen Code – dieses Gerät richtet ihn ein.'}</p>
    {/if}
    {#if same}
      <div class="note w"><Icon name="warn" cls="s" /><span>Das ist der Hof-Server, mit dem dieses Gerät schon verbunden ist.</span></div>
    {:else if info && !empty}
      <div class="note w"><Icon name="warn" cls="s" /><span>Auf <b>{info.name || 'diesem Hof-Server'}</b> liegt schon ein Betrieb ({info.fields} Schläge, {info.measures} Arbeiten). Umziehen geht nur auf einen leeren Hof-Server – sonst würden zwei Betriebe vermischt.</span></div>
    {:else if info}
      <div class="note"><Icon name="check" cls="s" /><span>Neuer Hof-Server gefunden, noch leer{info.release ? ` · Version ${info.release}` : ''}.{info.einrichten ? ' Dieses Gerät richtet ihn ein und wird dort Betriebsführer.' : ''}</span></div>
    {/if}
    <div class="btnrow">
      {#if !info}<button class="cta sm" onclick={check} disabled={!url.trim() || !!busy}><Icon name="cloud" /> {busy ? 'Sucht …' : 'Neuen Hof-Server prüfen'}</button>
      {:else}<button class="cta sm" onclick={move} disabled={!empty || same || (!info.einrichten && !code.trim()) || !!busy}><Icon name="import" /> {busy === 'sync' ? 'Gleicht mit dem bisherigen ab …' : busy === 'give' ? 'Schickt den Betrieb …' : 'Jetzt umziehen'}</button>{/if}
      <button onclick={() => { open = false; err = ''; info = null; }} disabled={!!busy}>Abbrechen</button>
    </div>
    {#if busy === 'give' && sync.open}<p class="muted">Noch {sync.open} Einträge …</p>{/if}
    {#if err}<div class="note w"><Icon name="warn" cls="s" /><span>{err}</span></div>{/if}
    <p class="muted" style="font-size:12.5px">Danach die anderen Handys und PCs mit dem neuen Hof-Server verbinden (Einladung, „Mit Code verbinden“). Mitarbeiter-Geräte neu einladen – die Geräteliste gehört zum Server und zieht nicht mit.</p>
  {/if}
</div>
