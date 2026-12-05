<script lang="ts">
  import Sprite from './lib/ui/Sprite.svelte';
  import Icon from './lib/ui/Icon.svelte';
  import { data, load } from './lib/data.svelte';
  import { nav, go, say, toast, runToastAction, zurueck, type View } from './lib/nav.svelte';
  import Heute from './views/Heute.svelte';
  import Kartei from './views/Kartei.svelte';
  import Einrichten from './views/Einrichten.svelte';
  import Karte from './views/Karte.svelte';
  import Berichte from './views/Berichte.svelte';
  import Willkommen from './views/Willkommen.svelte';
  import Wizard from './views/Wizard.svelte';
  import KorrekturDialog from './lib/ui/KorrekturDialog.svelte';
  import { K } from './lib/korrektur.svelte';
  import Wetter from './views/Wetter.svelte';
  import Feld from './views/Feld.svelte';
  import { W, closeWizard } from './lib/wizard.svelte';
  import { modul } from './lib/module';
  import { extern } from './lib/auflagen';
  import { sync, initSync, takePair, serverUpdate, farbenNachziehen } from './lib/sync/sync.svelte';
  import { zugangLauf } from './lib/sync/zugang.svelte';
  import { isNative, isDesktop, appUpdate, newerApk } from './lib/native';

  // Mit dem QR-Code geöffnet: neues Gerät → Willkommen mit Verbinden; Gerät mit Daten → gleich zu „Geräte & Hof-Server“
  const paired = takePair();
  load().then(initSync).then(farbenNachziehen).then(() => {
    // offene „Zugang anfragen“ von vorhin: immer abholen, egal welche Ansicht und ob Daten da sind (A16-M1)
    zugangLauf.weiter();
    // Handy-App: gibt es eine neuere APK? (fragt den Hof-Server, der ohnehin nach Updates sieht)
    if (isNative && sync.conf && !paired) serverUpdate().then(st => {
      const a = newerApk(st);
      if (a) say(`Neue Handy-App ${a.version} – unter Einrichten → Geräte & Hof-Server`);
    }).catch(() => {});
    // Desktop-Programm: sieht selbst nach (geht auch ohne Hof-Server)
    if (isDesktop) appUpdate.status().then(u => { if (u.canInstall) say(`Neues Programm ${u.latest} – unter Einrichten → Geräte & Hof-Server`); }).catch(() => {});
    if (!paired || data.empty) return;
    if (sync.conf) say('Dieses Gerät ist schon mit dem Hof-Server verbunden.');
    else go('setup', 'server');
  });
  // Zurück-Taste von Android (MainActivity fragt hier nach): true = die App ist selbst zurück gegangen,
  // false = nichts mehr zurück, dann geht die App wie gewohnt in den Hintergrund. Vorher beendete „Zurück“ sofort die App.
  (window as any).agraropenBack = (): boolean => {
    if (document.querySelector('.pbig')) { (document.getElementById('scrim') as HTMLElement | null)?.click(); return true; }   // Foto groß
    if (W.open) { if (W.step > 0) W.step--; else closeWizard(); return true; }
    if (nav.view === 'kartei' && nav.field) { const z = zurueck(nav.from, nav.field); go(z.view, z.field); return true; }   // wie „Zurück“ in der Kartei
    if (nav.view === 'karte' && nav.field) { go(nav.view); return true; }
    if (nav.view === 'wetter' || nav.view === 'feld') { go('heute'); return true; }
    if (nav.view !== 'heute') { go('heute'); return true; }
    return false;
  };
  // Externe Links (target="_blank"): in der Handy-App und im Desktop-Programm über das System öffnen – dort gibt es keine neuen Tabs
  document.addEventListener('click', e => {
    const a = (e.target as Element | null)?.closest?.('a[target="_blank"]') as HTMLAnchorElement | null;
    if (a) extern(a.href, e);
  }, true);
  const syncTip = $derived(sync.busy ? 'Gleicht ab …' : sync.error ? sync.error : sync.away ? 'Hof-Server gerade nicht erreichbar – wird später abgeglichen' : sync.open ? `${sync.open} ${sync.open === 1 ? 'Änderung' : 'Änderungen'} noch nicht am Hof-Server` : 'Mit dem Hof-Server abgeglichen');

  const NAV: [View, string, string][] = [['heute', 'home', 'Heute'], ['karte', 'map', 'Karte'], ['kartei', 'book', 'Kartei'], ['ausw', 'chart', 'Berichte'], ['setup', 'gear', 'Einrichten']];
  const farm = $derived(data.settings.farm?.name ?? '');
</script>

<Sprite />
<header id="qat">
  <span class="logo"><Icon name="logo" cls="s" /></span>
  <span class="t">AgrarOpen</span>
  <span class="sub">{farm}{data.settings.farm?.demo ? ' · Beispieldaten' : ''}</span>
  <span class="grow"></span>
  {#if data.ready && !data.info.persistent}<span class="badge" title="Daten gehen beim Neuladen verloren">Nicht gespeichert</span>{/if}
  {#if sync.conf}
    <button class="qbtn sync" class:busy={sync.busy} class:err={!!sync.error} class:open={!sync.error && (sync.open > 0 || sync.away)}
      onclick={() => go('setup', 'server')} aria-label={syncTip} title={syncTip}>
      <Icon name="cloud" cls="s" />{#if sync.open && !sync.busy}<small>{sync.open}</small>{/if}
    </button>
  {/if}
</header>

<main id="main">
  {#if !data.ready}
    <div class="view"><p class="muted">Datenbank wird geöffnet …</p></div>
  {:else if data.error}
    <div class="view"><div class="note w"><Icon name="warn" cls="s" /><span>Fehler in der Datenbank: {data.error}</span></div></div>
  {:else if data.empty}
    <Willkommen />
  {:else if nav.view === 'heute' || (nav.view === 'wetter' && !modul('wetter'))}
    <!-- Wetter mit ausgeschaltetem Modul (z. B. alter Sprung): Heute -->
    <Heute />
  {:else if nav.view === 'kartei'}
    <Kartei />
  {:else if nav.view === 'setup'}
    <Einrichten />
  {:else if nav.view === 'karte'}
    <Karte />
  {:else if nav.view === 'wetter'}
    <Wetter />
  {:else if nav.view === 'feld'}
    <Feld />
  {:else}
    <Berichte />
  {/if}
</main>

<nav id="nav" aria-label="Hauptbereiche">
  {#each NAV as [v, icon, label]}
    <button class:on={nav.view === v || (v === 'heute' && (nav.view === 'wetter' || nav.view === 'feld'))} onclick={() => go(v)}><Icon name={icon} />{label}</button>
  {/each}
</nav>

{#if W.open && data.ready && !data.empty}<Wizard />{/if}
{#if K.open}<KorrekturDialog />{/if}
{#if toast.text}<div id="toast" role={toast.warn ? 'alert' : 'status'} class:act={!!toast.action} class:w={toast.warn}>{toast.text}{#if toast.action}<button onclick={runToastAction}>{toast.action.label}</button>{/if}</div>{/if}
