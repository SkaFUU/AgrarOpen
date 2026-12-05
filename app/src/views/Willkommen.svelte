<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte';
  import { data, startFresh } from '../lib/data.svelte';
  import { say } from '../lib/nav.svelte';
  import ServerConnect from '../lib/ui/ServerConnect.svelte';
  import { serverInfo, pairing } from '../lib/sync/sync.svelte';
  import DesktopServer from '../lib/ui/DesktopServer.svelte';
  import { isDesktop, localServer } from '../lib/native';
  import { LAND } from '../lib/laender/index';
  import { zugang } from '../lib/sync/zugang.svelte';
  import { ANLEITUNG_URL } from '../lib/lizenz';
  let busy = $state(false), join = $state(!!pairing.code), host = $state(false), neu = $state(false);
  // offene „Zugang anfragen“ von vorhin (App war zu, App.svelte holt sie beim Start ab): gleich wieder „Wartet auf Bestätigung“ zeigen
  $effect(() => { if (zugang.offen || zugang.antwort) join = true; });
  // App kommt direkt vom Hof-Server → gleich das Verbinden anbieten; ein neuer Hof-Server (noch kein Gerät) → „Hof einrichten“ ganz oben
  if (!isDesktop) serverInfo(location.origin).then(i => { join = true; neu = i.einrichten === true; }).catch(() => {});
  // Desktop-Programm: läuft auf diesem PC schon ein Hof-Server (Dienst), gleich das Verbinden damit zeigen
  else localServer.status().then(s => { if (s.installed) host = true; }).catch(() => {});
  async function start(demo: boolean | 'tiere') {
    busy = true; await startFresh(demo); busy = false;
    say(demo === 'tiere' ? 'Musterhof mit Tieren geladen' : demo ? 'Musterhof geladen' : 'Neuer Betrieb angelegt');
  }
</script>

<div class="view">
  <h1>Willkommen bei AgrarOpen</h1>
  <p>Aufzeichnungen, Planung und Kosten für deinen Betrieb – am PC einrichten, am Handy nur antippen. Größere Arbeiten startest du am Feld und hakst Schlag für Schlag ab, auch ohne Netz.</p>
  <p class="muted" style="font-size:13px">Neu hier? Die <a href={ANLEITUNG_URL} target="_blank" rel="noopener">Anleitung</a> zeigt Schritt für Schritt, wie es geht.</p>
  {#if !data.info.persistent}
    <div class="note w"><Icon name="warn" cls="s" /><span>Dieser Browser speichert hier nicht dauerhaft (nur über https oder localhost). Zum Ausprobieren reicht es, die Daten sind aber nach dem Neuladen weg.</span></div>
  {/if}
  {#if neu && join}
    <!-- Neuer Hof-Server: der erste Schritt steht ganz oben, nicht unter den Kacheln -->
    <section><h2 class="cap">Hof einrichten</h2><ServerConnect welcome /></section>
    <p class="muted" style="font-size:12.5px">Nur ausprobieren, ohne Hof-Server:</p>
  {/if}
  <div class="tiles">
    <button class="tile" style="--c:var(--tab)" disabled={busy} onclick={() => start(true)}>
      <Icon name="book" /><span class="tn">Musterhof laden</span><span class="td">Ackerbau-Beispielbetrieb mit Schlägen, Maschinen und Aufzeichnungen zum Ausprobieren, dazu Bio, Pacht und Wetter. Zum Feld-Modus: offener Spritz-Auftrag über 3 Schläge („Am Feld“)</span>
    </button>
    {#if LAND.tierhaltung}
      <button class="tile" style="--c:var(--ok)" disabled={busy} onclick={() => start('tiere')}>
        <Icon name="cow" /><span class="tn">Musterhof mit Tieren laden</span><span class="td">Beispiel mit Milchvieh, Jungvieh und Mastschweinen, Güllegrube und Mistplatte (erfunden)</span>
      </button>
    {/if}
    <button class="tile" style="--c:var(--acc)" disabled={busy} onclick={() => start(false)}>
      <Icon name="plus" /><span class="tn">Eigenen Betrieb beginnen</span><span class="td">Leer starten als Ackerbaubetrieb, Kulturen und Einstellungen für Österreich sind schon drin. Bio, Tiere, Pacht, Wetter und Satellit schaltest du unter Einrichten → Betrieb → Module dazu.</span>
    </button>
    {#if !neu}
      <button class="tile" style="--c:var(--gps)" class:on={join} disabled={busy} onclick={() => join = !join}>
        <Icon name="cloud" /><span class="tn">Mit dem Hof-Server verbinden</span><span class="td">Es gibt schon einen Hof-Server – dieses Gerät gleicht mit ihm ab</span>
      </button>
    {/if}
    {#if isDesktop}
      <button class="tile" style="--c:var(--ok)" class:on={host} disabled={busy} onclick={() => { host = !host; join = false; }}>
        <Icon name="cloud" /><span class="tn">Diesen PC zum Hof-Server machen</span><span class="td">Handys und andere PCs gleichen hier ab – läuft im Hintergrund und startet mit dem PC</span>
      </button>
    {/if}
  </div>
  {#if host}<section><h2 class="cap">Diesen PC zum Hof-Server machen</h2><DesktopServer welcome /></section>{/if}
  {#if join && !neu}<section><h2 class="cap">Mit dem Hof-Server verbinden</h2><ServerConnect welcome /></section>{/if}
</div>
