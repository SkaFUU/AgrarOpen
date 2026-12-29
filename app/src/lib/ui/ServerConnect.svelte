<script lang="ts">
  // Mit dem Hof-Server verbinden – auf der Willkommen-Seite und unter „Geräte & Hof-Server“
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import { data, startFresh, isDemo } from '../data.svelte';
  import { sync, serverInfo, connect, pairing, codeWhere, requestAccess, setupServer, wege, hauptWeg, sofortVerbinden, type Info } from '../sync/sync.svelte';
  import { serverHatDaten } from '../sync/anfrage';
  import { behaltenText } from '../sync/behalten';
  import { zugang, zugangLauf, TEXT_ABGELEHNT, TEXT_ABGELAUFEN } from '../sync/zugang.svelte';
  import { tick, untrack } from 'svelte';
  import { say } from '../nav.svelte';
  import { readPair } from '../sync/pair';
  import { hofAdresse, ADRESS_FELD } from '../sync/adresse';
  import { isNative, isDesktop, hasPin, trustPin, trustAddress, discover, type Found } from '../native';
  let { welcome = false }: { welcome?: boolean } = $props();
  let url = $state(''), code = $state(''), info = $state<Info | null>(null), err = $state(''), busy = $state('');
  // Name, unter dem der Betriebsführer das Gerät in der Liste sieht und der bei „eingetragen von“ steht (bei Einladungen gibt ihn der Betriebsführer vor)
  let who = $state('');
  const localData = $derived(!data.empty && (data.fields.length > 0 || data.measures.length > 0));
  // Ein Name heißt: ein Gerät hat dort schon einen Betrieb angelegt (auch wenn noch keine Schläge drin sind)
  const serverData = $derived(serverHatDaten(info));

  // Läuft die App direkt vom Hof-Server, steht die Adresse schon fest
  // Am Server-PC selbst kommt auch der Hof-Code mit – dann ist alles schon ausgefüllt
  // Mit dem QR-Code gekommen: Hof-Code steht im Link
  // here: diese Seite kommt direkt vom Hof-Server (dann braucht es keine Adresse und kein Suchen, nur den Hof-Code)
  let here = $state<Info | null>(null);
  $effect(() => { if (!hasPin) serverInfo(location.origin).then(i => {
    if (url) return;
    url = location.origin; here = i; info = i;
    if (i.code) code = i.code;
    else if (pairing.code) { code = pairing.code; nachQr(); }   // mit der Handy-Kamera gekommen: gleich verbinden
  }).catch(() => {}); });
  const onServer = $derived(!!here && url === location.origin);
  // in der App gescannt (Code aus dem QR-Code) – wie fromQr: Hinweis zeigen, Fehler beim Knopf
  let gescannt = $state('');
  const fromQr = $derived(!!pairing.code && code === pairing.code && !info?.local);
  const ausQr = $derived(fromQr || (!!gescannt && code === gescannt));
  // welche Wege dieser Hof-Server anbietet (neu: nur „Hof einrichten“)
  // nach einem Scan (auch in der App) gibt es nichts anzufragen – der Code ist schon da
  const w = $derived(info ? wege(info, ausQr) : null);
  // nur EIN roter Hauptknopf: mit Code (gescannt, eingetippt oder kein anderer Weg), sonst „Zugang anfragen“
  const codeHaupt = $derived(hauptWeg(!!w?.anfragen, ausQr, code) === 'code');

  // Android-App: Hof-Server im Heimnetz von selbst suchen – antippen setzt die Adresse, der Hof-Code fehlt dann noch
  let found = $state<Found[]>([]), looking = $state(false);
  async function look() {
    looking = true; found = await discover(); looking = false;
    if (found.length === 1 && !url.trim() && !busy) pick(found[0]);   // nur einer da: gleich nehmen
  }
  $effect(() => { if (hasPin && !sync.conf) look(); });
  const addrOf = (f: Found) => `https://${f.ip}:${f.port}`;
  function pick(f: Found) { url = addrOf(f); pinned = false; info = null; check(); setTimeout(() => document.getElementById('sc-who')?.focus(), 300); }

  // Android-App: QR-Code scannen → Adresse, Hof-Code und Fingerabdruck in einem
  // (Kamera-Ansicht QrScanner, liest mit zxing-wasm – ohne Google-Dienste)
  let pinned = false, scanning = $state(false);
  function scan() { err = ''; scanning = true; }
  // abgebrochen; „Adresse und Code eintippen“ (Kamera verweigert/keine): ins passende Feld
  async function scanAbbruch(tippen: boolean) {
    scanning = false; if (!tippen) return;
    await tick();
    const f = document.getElementById(info ? 'sc-code' : 'sc-url');
    f?.scrollIntoView({ behavior:'smooth', block:'center' }); f?.focus();
  }
  async function gescanntText(text: string) {
    scanning = false;
    let u: URL | null = null; try { u = new URL(text); } catch { }
    const p = u && /^https?:$/.test(u.protocol) ? readPair(u.hash) : null;
    if (!u || !p) { err = 'Das ist kein QR-Code von einem AgrarOpen Hof-Server.'; return; }
    url = u.origin; code = p.code; pinned = !!p.pin; gescannt = p.code;
    if (p.pin) await trustPin(p.pin);
    await check();
    if (info) await nachQr();
  }
  // Nach dem QR-Code: gibt es nichts zu entscheiden, gleich verbinden (Name aus der Einladung). Sonst und bei einem Fehler
  // das Formular zeigen – Knopf und Meldung ins Bild (nach dem Scan stand die Seite sonst oben, der Knopf weiter unten)
  async function nachQr() {
    const knopf = async () => { await tick(); document.getElementById('sc-go')?.scrollIntoView({ behavior:'smooth', block:'center' }); };
    if (info && !w?.einrichten && sofortVerbinden({ serverData, localData, demo:isDemo(), einrichten:!!info.einrichten })) {
      const p = go('take'); await knopf(); await p;   // während des Verbindens steht „Verbindet …“ im Bild
      if (err) await knopf();
    } else await knopf();
  }
  async function check() {
    err = ''; info = null; busy = 'check';
    try {
      // abgetippt statt gescannt: Fingerabdruck beim ersten Mal lesen und merken
      if (hasPin && !pinned) await trustAddress(hofAdresse(url));
      info = await serverInfo(url);
    } catch (e: any) { err = e.message; }
    busy = '';
  }
  /** take = Daten vom Hof-Server, give = eigene hinauf, new = neuer Betrieb – wie nach dem Code (siehe Knöpfe unten) */
  const howNow = (): 'take' | 'give' | 'new' => serverData ? 'take' : localData ? 'give' : 'new';
  async function go(how: 'take' | 'give' | 'new', joined?: Parameters<typeof connect>[4]) {
    err = ''; busy = how;
    try {
      if (how === 'new') await startFresh(false);
      const n = await connect(url, code, how === 'take' ? 'take' : 'give', who, joined);
      say(how === 'take' ? 'Verbunden – Daten vom Hof-Server übernommen' + behaltenText(n) : 'Verbunden – Daten liegen jetzt auch am Hof-Server');
    } catch (e: any) { err = e.message; }
    busy = '';
  }

  // Neuer Hof-Server: dieses Gerät richtet den Hof ein und wird Betriebsführer – danach weiter wie nach dem Verbinden mit Code
  // Schlüssel nach dem Einrichten merken: scheitert danach das Verbinden (Netz weg), nimmt der nächste Versuch denselben
  // (der Server ist dann schon eingerichtet – ein zweites /api/setup ginge nicht mehr)
  let eingerichtet: Awaited<ReturnType<typeof setupServer>> | null = null;
  async function einrichten() {
    err = ''; busy = 'setup';
    if (!eingerichtet) {
      try { eingerichtet = await setupServer(url, who); }
      catch (e: any) {
        err = e.message; busy = '';
        if (!e?.away) try { info = await serverInfo(url); } catch { }   // ein anderes Gerät war schneller: jetzt die normalen Wege zeigen
        return;
      }
    }
    busy = '';
    await go(howNow(), eingerichtet);
    if (!err) eingerichtet = null;
  }

  // Zugang anfragen (ohne Hof-Code): Prüfzahl zeigen, im Hintergrund nachfragen, bis ein Betriebsführer zulässt oder ablehnt.
  // Die Anfrage läuft für die ganze App (lib/sync/zugang.svelte.ts): weiter, wenn man die Seite verlässt; App geschlossen und
  // wieder geöffnet → App.svelte holt sie beim Start ab, auch auf einem Gerät mit Daten (A16-M1).
  const anfrage = $derived(zugang.offen), antwort = $derived(zugang.antwort);
  async function anfragen() {
    err = ''; busy = 'req';
    try {
      const a = await requestAccess(url, who);
      await zugangLauf.starten({ ...a, url, server:info?.id ?? '', name:info?.name ?? '', who });
    }
    catch (e: any) { err = e.message; }
    busy = '';
  }
  function abbrechen() { zugangLauf.abbrechen(); }
  // gespeicherte Anfrage von vorhin: Adresse und Name ins Formular (für „Abbrechen“ und neu anfragen)
  $effect(() => {
    const g = zugang.offen; if (!g) return;
    untrack(() => {
      if (url && url !== g.url) return;
      url = g.url; if (!who) who = g.who;
      if (!info) serverInfo(g.url).then(i => { if (!info && (!g.server || i.id === g.server)) info = i; }).catch(() => {});
    });
  });
  let notweg = $state(false);
  // Ausweg von der Prüfzahl-Seite: Anfrage abbrechen, Notweg aufklappen und hinscrollen
  async function zumNotweg() {
    abbrechen(); notweg = true;
    await tick();
    document.getElementById('sc-notweg')?.scrollIntoView({ behavior:'smooth', block:'center' });
  }
</script>

<!-- Scanner samt Leser (WASM) erst beim Antippen laden -->
{#if scanning}{#await import('./QrScanner.svelte') then { default: QrScanner }}<QrScanner onfertig={gescanntText} onabbruch={scanAbbruch} />{/await}{/if}
<div class="panel sc">
  {#if hasPin && !info}
    {#if isNative}<div class="btnrow"><button class="cta" onclick={scan} disabled={!!busy}><Icon name="camera" /> QR-Code scannen</button></div>
    <Erkl kurz="QR-Code am Betriebsführer-Gerät zeigen lassen." klein>Den QR-Code zeigt ein Betriebsführer-Gerät unter Einrichten → Geräte & Hof-Server → „Gerät hinzufügen“. Neuer Hof-Server oder ohne QR-Code: unten die Adresse eintragen.</Erkl>{/if}
    {#if found.length}
      <p class="muted" style="font-size:12.5px">Im Netz gefunden – antippen:</p>
      <div class="found">
        {#each found as f (f.id + f.ip)}
          <button class:on={url === addrOf(f)} onclick={() => pick(f)} disabled={!!busy}><Icon name="cloud" cls="s" /> <b>{f.name || 'Hof-Server'}</b> <span class="muted">{f.ip}{f.port === 8443 ? '' : ':' + f.port}</span></button>
        {/each}
      </div>
    {:else}
      <div class="btnrow"><button onclick={look} disabled={looking || !!busy}><Icon name="cloud" cls="s" /> {looking ? 'Sucht im Heimnetz …' : 'Im Heimnetz suchen'}</button></div>
    {/if}
  {/if}
  {#if onServer && !info?.local && !fromQr}
    {#if info?.einrichten}
      <div class="note"><Icon name="cloud" cls="s" /><span>Diese Seite kommt direkt vom Hof-Server ({url.replace(/^https:\/\//, '')}). Er ist neu – unten mit diesem Gerät den Hof einrichten.</span></div>
    {:else if here?.zugang}
      <div class="note"><Icon name="cloud" cls="s" /><span>Diese Seite kommt direkt vom Hof-Server{#if here.name}{' '}<b>{here.name}</b>{/if} ({url.replace(/^https:\/\//, '')}). Der Browser ist trotzdem ein eigenes Gerät mit eigener Kopie der Daten – darum einmal verbinden: mit dem Code aus einer Einladung oder mit „Zugang anfragen“.</span></div>
    {:else}
      <div class="note"><Icon name="cloud" cls="s" /><span>Diese Seite kommt direkt vom Hof-Server{#if here!.name}{' '}<b>{here!.name}</b>{/if} ({url.replace(/^https:\/\//, '')}). Der Browser ist trotzdem ein eigenes Gerät mit eigener Kopie der Daten – darum einmal mit dem Hof-Code anmelden.
        Der Hof-Code steht {codeWhere(here)}.</span></div>
    {/if}
  {:else if !onServer}
    <div class="crow"><label for="sc-url">Adresse des Hof-Servers</label>
      <input id="sc-url" bind:value={url} {...ADRESS_FELD} placeholder="z. B. 192.168.1.20:8443" onchange={() => { info = null; pinned = false; }}></div>
  {/if}
  {#if anfrage}
    <!-- Anfrage läuft: dieselbe Zahl steht am Betriebsführer-Gerät; erst nach dem Zulassen gibt es einen Schlüssel -->
    <div class="anfrage">
      <div class="lbl">Prüfzahl</div>
      <div class="pz num" aria-label="Prüfzahl {anfrage.check.split('').join(' ')}">{anfrage.check}</div>
      <p>Am Gerät des Betriebsführers bestätigen: Einrichten → Geräte & Hof-Server → Anfragen. Dort steht dieselbe Zahl.</p>
      <p class="muted" style="font-size:12.5px">Die Anfrage gilt 10 Minuten. Bis dahin hat dieses Gerät keine Rechte.</p>
      <div class="btnrow"><span class="muted wartet">Wartet auf Bestätigung …</span><button onclick={abbrechen}>Abbrechen</button></div>
      <p class="muted klein">Kein Betriebsführer-Gerät mehr? <button class="link" onclick={zumNotweg}>Notweg mit dem Hof-Code</button></p>
    </div>
  {:else if !info}
    <!-- zuerst den Hof-Server finden; welche Wege es gibt (Zugang anfragen / Hof-Code), sagt erst der Server -->
    {#if isDesktop || (!isNative && !onServer)}<Erkl kurz="Adresse steht bei der Einladung." klein>Die Adresse steht bei der Einladung am Betriebsführer-Gerät (Einrichten → Geräte & Hof-Server → „Gerät hinzufügen“), dort auch der Code.
      Ein neuer Hof-Server nennt seine Adresse nach der Installation.</Erkl>{/if}
    <div class="btnrow"><button class="cta sm" onclick={check} disabled={!url.trim() || !!busy}><Icon name="cloud" /> {busy ? 'Sucht …' : 'Hof-Server suchen'}</button></div>
  {:else}
    {#if info.verdeckt}
      <!-- Fremden Geräten nennt der Hof-Server weder Hofnamen noch Anzahlen – nur ob schon ein Betrieb da ist -->
      {#if !onServer || serverData}<div class="note"><Icon name="check" cls="s" /><span>{serverData ? 'Hof-Server mit Daten gefunden' : 'Hof-Server gefunden, noch leer'}</span></div>{/if}
    {:else if !onServer || info.fields || info.measures}<div class="note"><Icon name="check" cls="s" /><span>{onServer ? 'Am Hof-Server:' : 'Gefunden:'} <b>{info.name || 'Hof-Server'}</b> · {info.fields} Schläge · {info.measures} Arbeiten</span></div>{/if}
    <div class="crow"><label for="sc-who">Wer benutzt dieses Gerät?</label>
      <input id="sc-who" bind:value={who} placeholder="z. B. Andreas Handy" maxlength="40" style="max-width:220px"></div>
    {#if w?.einrichten}
      <!-- Neuer Hof-Server ohne ein einziges Gerät: hier gibt es niemanden, der eine Anfrage bestätigt – das erste Gerät richtet ein -->
      <div class="neu">
        <h3 class="weg">Hof einrichten</h3>
        <p style="margin:0 0 6px">Dieser Hof-Server ist neu. Mit diesem Gerät einrichten – es wird <b>Betriebsführer</b>.</p>
        <Erkl kurz="Name oben eintragen, dann „Hof einrichten“." klein>Weitere Geräte holst du danach unter Einrichten → Geräte & Hof-Server → „Gerät hinzufügen“ dazu.</Erkl>
        {#if localData}<p class="muted" style="font-size:12.5px">Die Daten auf diesem Gerät kommen auf den Hof-Server.</p>{/if}
        <div class="btnrow">
          <button class="cta sm" onclick={einrichten} disabled={!!busy}><Icon name="check" /> {busy ? 'Richtet ein …' : 'Hof einrichten'}</button>
          <button onclick={() => { info = null; if (onServer) url = ''; }} disabled={!!busy}>Anderer Hof-Server</button>
        </div>
      </div>
    {:else}
    {#if !info.local && !fromQr}
      <!-- Weg 1: Einladung (QR-Code oder Code, Rolle legt der Betriebsführer beim Erstellen fest) -->
      <h3 class="weg">Mit Einladung verbinden</h3>
      <Erkl kurz={isNative ? 'QR-Code scannen oder Code eintippen.' : 'Code aus der Einladung eintippen.'} klein mehr="geraete-verbinden.html#weg-1-mit-einladung">Am Betriebsführer-Gerät unter Einrichten → Geräte & Hof-Server → „Gerät hinzufügen“ eine Einladung erstellen lassen{isNative ? ' und den QR-Code scannen' : ''} – oder den Code hier eintippen.</Erkl>
      {#if isNative}<div class="btnrow"><button onclick={scan} disabled={!!busy}><Icon name="camera" /> QR-Code scannen</button></div>{/if}
    {/if}
    <div class="crow"><label for="sc-code">Code</label>
      <input id="sc-code" bind:value={code} placeholder="Code aus der Einladung" {...ADRESS_FELD} style="max-width:180px"></div>
    {#if info.local}<p class="muted" style="font-size:12.5px">Das ist der Hof-Server auf diesem PC – Adresse und Hof-Code sind schon eingetragen.</p>
    {:else if ausQr}<p class="muted" style="font-size:12.5px">Adresse und Code kommen aus dem QR-Code{busy ? '.' : ' – nur noch unten tippen.'}</p>{/if}
    {#if err && ausQr}<div class="note w"><Icon name="warn" cls="s" /><span>{err}</span></div>{/if}
    <div class="btnrow" id="sc-go">
      {#if serverData}
        <button class:cta={codeHaupt} class:sm={codeHaupt} onclick={() => go('take')} disabled={!code.trim() || !!busy}><Icon name="link" /> {busy === 'take' ? 'Verbindet …' : 'Mit Code verbinden'}</button>
      {:else if localData}
        <button class:cta={codeHaupt} class:sm={codeHaupt} onclick={() => go('give')} disabled={!code.trim() || !!busy}><Icon name="cloud" /> {busy === 'give' ? 'Schickt …' : 'Meine Daten auf den Hof-Server'}</button>
      {:else}
        <button class:cta={codeHaupt} class:sm={codeHaupt} onclick={() => go('new')} disabled={!code.trim() || !!busy}><Icon name="plus" /> {busy === 'new' ? 'Legt an …' : 'Betrieb beginnen und am Hof-Server speichern'}</button>
      {/if}
      <button onclick={() => { info = null; if (onServer) url = ''; }} disabled={!!busy}>Anderer Hof-Server</button>
    </div>
    {#if serverData && localData}<p class="muted" style="font-size:12.5px">Was jetzt auf diesem Gerät ist, wird durch den Stand vom Hof-Server ersetzt. Ausnahme: War dieses Gerät schon mit diesem Hof verbunden, schickt es noch nicht abgeglichene Einträge nach. Vorher bei Bedarf eine Sicherung herunterladen.</p>{/if}
    {#if !serverData && localData && !welcome}<p class="muted" style="font-size:12.5px">Der Hof-Server ist noch leer. Deine Daten werden hinaufgeschickt, danach gleichen alle Geräte damit ab.</p>{/if}
    {#if w?.anfragen}
      <!-- Weg 2: ohne Code, ein Betriebsführer lässt das Gerät zu und wählt die Rolle (Prüfzahl wie beim Bluetooth-Koppeln) -->
      <h3 class="weg">Oder: Zugang anfragen</h3>
      <Erkl kurz="Ein Betriebsführer bestätigt mit Prüfzahl." klein mehr="geraete-verbinden.html#weg-2-zugang-anfragen">Name oben eintragen und „Zugang anfragen“ tippen. Es erscheint eine Prüfzahl. Ein Betriebsführer bestätigt an seinem Handy oder PC – dort steht dieselbe Zahl.
        Das Gerät hat keine Rechte, bis ein Betriebsführer es zulässt und die Rolle wählt.</Erkl>
      <div class="btnrow"><button class:cta={!codeHaupt} class:sm={!codeHaupt} onclick={anfragen} disabled={!!busy}><Icon name="person" /> {busy === 'req' ? 'Fragt an …' : 'Zugang anfragen'}</button></div>
    {:else if !info.local && !fromQr && !info.zugang}
      <p class="muted" style="font-size:12.5px">Ohne Code verbinden („Zugang anfragen“) geht, sobald der Hof-Server aktualisiert ist.</p>
    {/if}
    {#if !info.local && !fromQr}
      <!-- Notweg: Hof-Code (Betriebsführer) – nur, wenn kein Betriebsführer-Gerät mehr da ist; der Code steht nur am Server selbst -->
      <details class="notweg" id="sc-notweg" bind:open={notweg}>
        <summary>Kein Betriebsführer-Gerät mehr da? (Notweg)</summary>
        <p class="muted" style="font-size:12.5px">Mit dem Hof-Code meldet sich dieses Gerät als Betriebsführer an. Den Hof-Code zeigt der Hof-Server {codeWhere(info)}.
          Ihn oben im Feld „Code“ eintragen. Nicht weitergeben – wer ihn hat, sieht alle Daten des Betriebs.</p>
      </details>
    {/if}
    {/if}
  {/if}
  <!-- Ende einer Anfrage (auch nach einem Neustart der App, dann evtl. ohne Formular darüber) -->
  {#if antwort === 'denied'}<div class="note w"><Icon name="warn" cls="s" /><span>{TEXT_ABGELEHNT}</span></div>
  {:else if antwort === 'expired'}<div class="note w"><Icon name="warn" cls="s" /><span>{TEXT_ABGELAUFEN}</span></div>{/if}
  {#if zugang.verbindet}<p class="muted">Zugang bestätigt – verbindet …</p>{/if}
  {#if zugang.fehler && !err}<div class="note w"><Icon name="warn" cls="s" /><span>{zugang.fehler}</span></div>{/if}
  {#if err && !(info && ausQr)}<div class="note w"><Icon name="warn" cls="s" /><span>{err}</span></div>{/if}
  {#if (busy && busy !== 'check' || zugang.verbindet) && sync.open}<p class="muted">Noch {sync.open} Einträge …</p>{/if}
</div>

<style>
  .sc input { max-width:320px; }
  .found { display:flex; flex-direction:column; gap:6px; margin:4px 0 10px; }
  .found button { justify-content:flex-start; text-align:left; gap:6px; }
  .found button.on { outline:2px solid var(--tab); }
  .weg { font-size:14px; margin:14px 0 2px; display:flex; align-items:center; gap:8px; }
  .neu { border:2px solid var(--tab); border-radius:10px; padding:4px 12px 10px; margin:8px 0 4px; }
  .notweg { margin:14px 0 4px; }
  .notweg summary { cursor:pointer; font-size:13px; color:var(--muted); }
  .notweg p { margin:6px 0 0; }
  .klein { font-size:12.5px; margin-top:10px; }
  .link { background:none; border:none; padding:0; min-height:0; color:var(--tab); text-decoration:underline; font:inherit; cursor:pointer; }
  .neu .weg { margin-top:8px; }
  .anfrage { text-align:center; padding:6px 0; }
  .anfrage .btnrow { justify-content:center; align-items:center; }
  .pz { font-size:52px; font-weight:700; letter-spacing:.25em; line-height:1.1; margin:4px 0 8px; padding-left:.25em; }
  .wartet { animation:blink 1.6s ease-in-out infinite; }
  @keyframes blink { 50% { opacity:.4; } }
  @media (prefers-reduced-motion: reduce) { .wartet { animation:none; } }
</style>
