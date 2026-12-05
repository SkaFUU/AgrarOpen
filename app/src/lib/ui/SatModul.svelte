<script lang="ts">
  // Satellit (A11) in Einrichten → Betrieb → Module, unter dem Schalter (nur wenn an): Stand des Hof-Servers, „Jetzt nachsehen“, Quelle
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import { data } from '../data.svelte';
  import { setSetting } from '../actions';
  import { say } from '../nav.svelte';
  import { satStand, satTage, satJetzt, satGesperrt } from '../satellit.svelte';
  import { SAT_QUELLE, satQuelle } from '../core/satellit';
  import { ADRESS_FELD } from '../sync/adresse';

  let laeuft = $state(false);
  const zeit = (t?: string) => t ? new Date(t).toLocaleString('de-AT', { dateStyle:'short', timeStyle:'short' }) : '';
  const st = $derived(satStand());
  const tage = $derived(satTage().length);
  const quelle = $derived(satQuelle(data.settings.satQuelle));
  const eigen = $derived(quelle.stac !== SAT_QUELLE.stac || quelle.sammlung !== SAT_QUELLE.sammlung);
  let stac = $state(''), sammlung = $state('');
  $effect(() => { stac = quelle.stac; sammlung = quelle.sammlung; });

  async function jetzt() {
    laeuft = true;
    try { await satJetzt(); const s = satStand(); say(s && !s.ok ? 'Nachsehen fehlgeschlagen – siehe Meldung' : `Nachgesehen: ${s?.neu ?? 0} neue Auswertung(en)`); }
    catch (e: any) { say('Nachsehen geht gerade nicht: ' + (e?.message ?? e)); }
    laeuft = false;
  }
  function quelleSpeichern() {
    const q = satQuelle({ stac, sammlung });
    if (q.stac !== stac.trim().replace(/\/+$/, '') || q.sammlung !== sammlung.trim()) { say('Adresse oder Sammlung ungültig – Standard bleibt'); stac = quelle.stac; sammlung = quelle.sammlung; return; }
    setSetting('satQuelle', q).then(() => say('Quelle gespeichert – gilt beim nächsten Nachsehen'));
  }
</script>

{#if !satGesperrt()}
<div class="sat">
  {#if !st}
    <Erkl kurz="Erste Aufnahme in 30 Minuten.">Oder gleich mit „Jetzt nachsehen“ (30 Tage zurück). Danach sieht der Hof-Server einmal am Tag nach.</Erkl>
  {:else if st.ok}
    <p class="muted">Zuletzt nachgesehen {zeit(st.lauf)} · {st.neu === 1 ? '1 neue Auswertung' : `${st.neu} neue Auswertungen`} · {tage === 1 ? '1 Aufnahmetag' : `${tage} Aufnahmetage`} gespeichert{st.weitere ? ' · weitere folgen' : ''}</p>
  {:else}
    <div class="note w"><Icon name="warn" cls="s" /><span>Letzter Versuch {zeit(st.lauf)} fehlgeschlagen: {st.fehler}.
      {st.zuletztOk ? `Zuletzt erfolgreich ${zeit(st.zuletztOk)}.` : ''} Die App funktioniert normal weiter.</span></div>
  {/if}
  <div class="btnrow">
    <button onclick={jetzt} disabled={laeuft}><Icon name="sat" cls="s" /> {laeuft ? 'Sieht nach …' : 'Jetzt nachsehen'}</button>
  </div>
  <details>
    <summary class="muted">Quelle der Bilder{eigen ? ' (geändert)' : ''}</summary>
    <Erkl kurz="Nur ändern, wenn der Dienst umzieht.">Standard: Earth Search (Element 84, Amazon Web Services), Sammlung sentinel-2-c1-l2a – ohne Konto.</Erkl>
    <label class="lbl" for="sat-stac">STAC-Adresse</label>
    <input id="sat-stac" bind:value={stac} {...ADRESS_FELD}>
    <label class="lbl" for="sat-coll">Sammlung</label>
    <input id="sat-coll" bind:value={sammlung} autocomplete="off" spellcheck="false">
    <div class="btnrow">
      <button onclick={quelleSpeichern}>Speichern</button>
      {#if eigen}<button onclick={() => setSetting('satQuelle', null).then(() => say('Standard-Quelle'))}>Standard</button>{/if}
    </div>
  </details>
</div>
{/if}

<style>
  .sat { display:flex; flex-direction:column; gap:6px; padding:0 0 10px 32px; }
  .sat p { margin:0; font-size:12.5px; }
  .sat details summary { cursor:pointer; font-size:12.5px; }
  .sat details[open] { display:flex; flex-direction:column; gap:4px; }
  .sat input { width:100%; }
</style>
