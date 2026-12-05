<script lang="ts">
  // Gerät hinzufügen: Einladung als QR-Code mit Adresse, Einladungs-Code und Fingerabdruck – darunter der Code zum Eintippen.
  // Der Hof-Code kommt hier nicht mehr vor (nur noch Notweg am Server selbst).
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import Qr from './Qr.svelte';
  import { sync, serverInfo, ROLE_NAMES, type Role } from '../sync/sync.svelte';
  import { pairLink } from '../sync/pair';

  // invite: die Einladung (aus der Geräteverwaltung); onRenew: abgelaufen → neue mit gleichem Namen und gleicher Rolle
  let { invite, onClose, onRenew }: { invite: { code: string; name: string; role: Role; expires?: string }; onClose?: () => void; onRenew?: () => void } = $props();
  let addrs = $state<string[]>([]), pin = $state(''), pick = $state(0), err = $state('');
  const c = $derived(sync.conf);
  const loop = $derived(!!c && /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(c.url));
  const code = $derived(invite.code);
  $effect(() => { untrack(show); });
  const close = () => onClose?.();

  // Restzeit (Einladungen gelten 15 Minuten) – jede Sekunde neu
  let now = $state(Date.now());
  $effect(() => { const t = setInterval(() => now = Date.now(), 1000); return () => clearInterval(t); });
  const rest = $derived(invite.expires ? Date.parse(invite.expires) - now : null);
  const abgelaufen = $derived(rest !== null && rest <= 0);
  const restText = (ms: number) => ms >= 3600_000 ? 'bis ' + new Date(Date.now() + ms).toLocaleString('de-AT', { dateStyle:'short', timeStyle:'short' })
    : `noch ${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')} Minuten`;

  async function show() {
    err = ''; pick = 0;
    try {
      const i = await serverInfo(c!.url);
      pin = i.pin ?? '';
      // Am Server-PC (App über 127.0.0.1) kennt nur der Server seine Adressen im Heimnetz
      addrs = loop ? (i.addrs ?? []) : [c!.url];
      if (!addrs.length) err = 'Der Hof-Server hat keine Adresse im Heimnetz gefunden – ist der PC mit WLAN oder LAN verbunden?';
    } catch (e: any) { err = e.message; addrs = []; }
  }
  const link = $derived(c && addrs[pick] && code ? pairLink(addrs[pick], code, pin) : '');
</script>

{#if c}
  <div class="panel">
    <div class="crow"><span>Einladung für</span><b>{invite.name} <span class="muted" style="font-weight:400">· {ROLE_NAMES[invite.role]}</span></b></div>
    {#if abgelaufen}
      <div class="note w"><Icon name="clock" cls="s" /><span>Diese Einladung ist abgelaufen und gilt nicht mehr.</span></div>
      <div class="btnrow">{#if onRenew}<button class="cta sm" onclick={onRenew}><Icon name="plus" /> Neu erstellen</button>{/if}<button onclick={close}>Schließen</button></div>
    {:else}
      {#if link}
        <div class="pair">
          <Qr text={link} />
          <div class="steps">
            <p><b>1.</b> Am neuen Handy in der AgrarOpen-App „QR-Code scannen“ – oder mit der Handy-Kamera scannen und den Link im Browser öffnen.</p>
            <p><b>2.</b> Im Browser beim ersten Mal die Zertifikatswarnung bestätigen (<i>Erweitert → Weiter zu …</i>) – das ist der eigene Hof-Server.</p>
            <p><b>3.</b> „Mit Code verbinden“ tippen. Fertig.</p>
            <div class="code"><span class="muted">Code zum Eintippen (PC, Browser)</span><b class="num">{code}</b></div>
            <p class="muted" style="font-size:12.5px">Adresse: <span class="num">{addrs[pick]}</span></p>
            {#if addrs.length > 1}
              <div class="chips">{#each addrs as a, i}<button class="chip" class:on={pick === i} onclick={() => pick = i}>{a.replace(/^https:\/\//, '')}</button>{/each}</div>
              <p class="muted" style="font-size:12.5px">Mehrere Netzwerke – klappt es nicht, die andere Adresse versuchen.</p>
            {/if}
          </div>
        </div>
        <p class="muted" style="font-size:12.5px">Gilt einmal{rest !== null ? ', ' + restText(rest) : ''}. Das Gerät meldet sich damit als „{invite.name}“ ({ROLE_NAMES[invite.role]}) an.</p>
      {:else if code}
        <!-- ohne Adresse im Heimnetz (z. B. Docker ohne AGRAROPEN_NAMES) gibt es keinen QR-Code – der Code zum Eintippen gilt trotzdem -->
        <div class="code"><span class="muted">Code zum Eintippen (am neuen Gerät unter „Mit dem Hof-Server verbinden“)</span><b class="num">{code}</b></div>
        <p class="muted" style="font-size:12.5px">Gilt einmal{rest !== null ? ', ' + restText(rest) : ''}. Das Gerät meldet sich damit als „{invite.name}“ ({ROLE_NAMES[invite.role]}) an.</p>
      {/if}
      {#if err}<div class="note w"><Icon name="warn" cls="s" /><span>{err}</span></div>{/if}
      <div class="btnrow"><button onclick={close}>Schließen</button></div>
    {/if}
  </div>
{/if}

<style>
  .pair { display:flex; gap:18px; align-items:flex-start; flex-wrap:wrap; }
  .steps { flex:1 1 240px; display:flex; flex-direction:column; gap:6px; }
  .steps p { margin:0; }
  .code { display:flex; flex-direction:column; gap:2px; margin:4px 0; }
  .code b { font-size:26px; letter-spacing:.08em; }
</style>
