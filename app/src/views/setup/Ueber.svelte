<script lang="ts">
  // „Über AgrarOpen“: Version, Rechteinhaber, Namensnennung (LICENSE § 7, A1 – muss hier stehen), Lizenzbedingungen
  // (GNU AGPL-3.0 mit Zusatzbedingungen) und Lizenzen der Bibliotheken.
  // Für alle Rollen sichtbar und auch über die Web-App am Hof-Server erreichbar. Die Texte liegen der App bei
  // (LICENSE.txt, THIRD-PARTY-NOTICES.txt) und werden hier angezeigt – das geht auch offline und in der Handy-App.
  import { tick } from 'svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { APP_VERSION } from '../../lib/native';
  import { COPYRIGHT, NAMENSNENNUNG, LIZENZ_DATEI, HINWEISE_DATEI, NUTZUNGSBEDINGUNGEN_URL, DATENSCHUTZ_URL, ANLEITUNG_URL, LIZENZ_URL, QUELLCODE_URL } from '../../lib/lizenz';
  /** Adresse ohne https:// – offline als Text lesbar */
  const kurz = (u: string) => u.replace(/^https:\/\//, '');

  let offen = $state<string | null>(null), text = $state(''), fehler = $state(false), box = $state<HTMLElement>();
  async function zeigen(datei: string) {
    if (offen === datei) { offen = null; return; }
    offen = datei; text = ''; fehler = false;
    await tick(); box?.scrollIntoView({ block:'start' });   // der Text steht unter den Knöpfen – gleich hinspringen
    try { const r = await fetch('./' + datei); if (!r.ok) throw new Error(String(r.status)); text = await r.text(); }
    catch { fehler = true; }
    await tick(); box?.scrollIntoView({ block:'start' });
  }
</script>

<div class="panel">
  <div class="crow"><span>Programm</span><b>AgrarOpen</b></div>
  <div class="crow"><span>Version</span><b class="num">{APP_VERSION}</b></div>
  <div class="crow"><span>Rechteinhaber</span><span>{COPYRIGHT}</span></div>
  <div class="crow"><span>Lizenz</span><span>GNU AGPL-3.0 mit Zusatzbedingungen</span></div>
  <p class="nn">{NAMENSNENNUNG}</p>
  <p class="muted lic">AgrarOpen ist freie Software: Du darfst es kostenlos nutzen, ändern und weitergeben – unter der
    GNU Affero General Public License Version 3 mit Zusatzbedingungen nach § 7: Diese Namensnennung muss erhalten bleiben,
    geänderte Versionen tragen einen anderen Namen, Name und Logo sind nicht mitlizenziert. Den vollen Text zeigt
    „Lizenzbedingungen“ (Datei LICENSE).</p>
  <!-- Anleitung, Nutzungsbedingungen, Datenschutz, Lizenz und Quellcode liegen online (feste Adressen, lib/lizenz.ts); die Adresse steht als Text daneben (offline lesbar).
       Quellcode: AGPL § 13 – muss hier stehen, auch in der Web-App am Hof-Server -->
  <div class="crow"><span>Quellcode</span><span class="url"><a href={QUELLCODE_URL} target="_blank" rel="noopener">{kurz(QUELLCODE_URL)}</a></span></div>
  <div class="crow"><span>Anleitung</span><span class="url"><a href={ANLEITUNG_URL} target="_blank" rel="noopener">{kurz(ANLEITUNG_URL)}</a></span></div>
  <div class="crow"><span>Nutzungsbedingungen</span><span class="url"><a href={NUTZUNGSBEDINGUNGEN_URL} target="_blank" rel="noopener">{kurz(NUTZUNGSBEDINGUNGEN_URL)}</a></span></div>
  <div class="crow"><span>Datenschutz</span><span class="url"><a href={DATENSCHUTZ_URL} target="_blank" rel="noopener">{kurz(DATENSCHUTZ_URL)}</a></span></div>
  <div class="crow"><span>Lizenz online</span><span class="url"><a href={LIZENZ_URL} target="_blank" rel="noopener">{kurz(LIZENZ_URL)}</a></span></div>
  <div class="btnrow">
    <button class="btn" class:on={offen === LIZENZ_DATEI} onclick={() => zeigen(LIZENZ_DATEI)}><Icon name="doc" cls="s" /> Lizenzbedingungen</button>
    <button class="btn" class:on={offen === HINWEISE_DATEI} onclick={() => zeigen(HINWEISE_DATEI)}><Icon name="doc" cls="s" /> Lizenzen der verwendeten Bibliotheken</button>
  </div>
</div>

{#if offen}
  <div class="panel" bind:this={box}>
    <div class="ahd"><h2>{offen === LIZENZ_DATEI ? 'Lizenzbedingungen' : 'Lizenzen der verwendeten Bibliotheken'}</h2>
      <a class="muted dl" href={'./' + offen} target="_blank" rel="noopener">als Datei öffnen</a></div>
    {#if fehler}<p class="muted">Die Datei ist in dieser Fassung nicht enthalten (nur im Testbetrieb).</p>
    {:else if !text}<p class="muted">Wird geladen …</p>
    {:else}<pre class="txt">{text}</pre>{/if}
  </div>
{/if}

<style>
  .nn { font-size:13.5px; margin:10px 0 0; }
  .lic { font-size:13px; margin:6px 0 0; max-width:75ch; }
  .url { overflow-wrap:anywhere; text-align:right; font-size:13.5px; }
  .btnrow { margin-top:12px; }
  .ahd { display:flex; align-items:baseline; justify-content:space-between; gap:10px; flex-wrap:wrap; }
  .ahd h2 { font-size:16px; margin:0 0 8px; }
  .dl { font-size:13px; }
  .txt { white-space:pre-wrap; overflow-wrap:anywhere; font-size:12px; line-height:1.45; max-height:70vh; overflow:auto; margin:0;
    padding:10px; border-radius:8px; background:var(--bg); border:1px solid var(--line); }
  /* Handy: Zeilen fließen lassen (die Texte sind für 80 Zeichen eingerückt) */
  @media (max-width: 600px) { .txt { white-space:pre-line; } }
</style>
