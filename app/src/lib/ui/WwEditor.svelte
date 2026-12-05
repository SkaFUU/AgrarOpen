<script lang="ts">
  // Einrichten → Betrieb → Wirtschaftsweise: alles konventionell, alles Bio oder gemischt (je Schlag), ab einem Erntejahr.
  // Gespeichert wird nur je Schlag (Tabelle ww); die Betriebsart leitet die App daraus ab.
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import { data, visibleFields } from '../data.svelte';
  import { setWw, setSetting } from '../actions';
  import { betriebsart, bioStand, standName, wwAm, serverZuAlt, bioMoeglich } from '../bio.svelte';
  import { LAND } from '../laender/index';
  import { say } from '../nav.svelte';
  const dmy = (s: string) => s.split('-').reverse().join('.');

  const jetzt = new Date().getFullYear();
  let modus = $state<'konv' | 'bio' | 'gemischt'>(untrack(() => betriebsart()));
  let art = $state<'bio' | 'umst'>('umst'), ab = $state(jetzt), beginn = $state(new Date().toISOString().slice(0, 10));
  let wahl = $state<string[]>([]);
  const fs = $derived(visibleFields());
  const ziel = $derived(modus === 'gemischt' ? wahl : fs.map(f => f.id));
  const k = $derived(data.settings.kontrolle ?? { name:'', nr:'' });

  async function uebernehmen() {
    if (!ziel.length) { say('Bitte Schläge wählen'); return; }
    const a = modus === 'konv' ? 'konv' : art;
    await setWw(ziel, ab, a, a === 'umst' ? beginn : null);
    say(`${ziel.length} ${ziel.length === 1 ? 'Schlag' : 'Schläge'} ab ${ab}: ${a === 'konv' ? 'konventionell' : a === 'bio' ? 'Bio' : 'Umstellung'}`);
    wahl = [];
  }
  const toggle = (id: string) => wahl = wahl.includes(id) ? wahl.filter(x => x !== id) : [...wahl, id];
  const stand = (id: string) => { const f = fs.find(x => x.id === id)!; const s = bioStand(f); return s; };
</script>

{#if LAND.bio}
<section><h2 class="cap">Wirtschaftsweise</h2>
  {#if serverZuAlt()}
    <div class="note w"><Icon name="warn" cls="s" /><span>Der Hof-Server hat eine ältere Version und würde Bio-Angaben beim Abgleich nicht speichern. Bitte zuerst unter <b>Geräte & Hof-Server</b> den Hof-Server aktualisieren.</span></div>
  {:else if bioMoeglich()}
  <div class="panel">
    <div class="chips">
      <button class="chip" class:on={modus === 'konv'} onclick={() => modus = 'konv'}>Alles konventionell</button>
      <button class="chip" class:on={modus === 'bio'} onclick={() => modus = 'bio'}>Alles Bio</button>
      <button class="chip" class:on={modus === 'gemischt'} onclick={() => modus = 'gemischt'}>Gemischt</button>
    </div>
    {#if modus === 'gemischt'}
      <div class="lbl">Schläge wählen (mehrere möglich)</div>
      <div class="chips">{#each fs as f (f.id)}{@const s = stand(f.id)}<button class="chip" class:on={wahl.includes(f.id)} onclick={() => toggle(f.id)}>{f.name}<span class="num">{s.stand === 'konv' ? 'konv.' : s.stand === 'bio' ? 'Bio' : 'Umst.'}</span></button>{/each}</div>
    {/if}
    {#if modus !== 'konv'}
      <div class="chips">
        <button class="chip" class:on={art === 'umst'} onclick={() => art = 'umst'}>Umstellung beginnt</button>
        <button class="chip" class:on={art === 'bio'} onclick={() => art = 'bio'}>schon Bio</button>
      </div>
    {/if}
    <!-- konventioneller Betrieb: nur die Auswahl oben, sonst nichts -->
    {#if modus !== 'konv' || betriebsart() !== 'konv'}
    <div class="frow">
      <label for="ww-ab">ab Erntejahr<input id="ww-ab" type="number" min="2000" max="2100" bind:value={ab}></label>
      {#if modus !== 'konv' && art === 'umst'}<label for="ww-beginn">Umstellungsbeginn<input id="ww-beginn" type="date" bind:value={beginn}></label>{/if}
    </div>
    {#if modus !== 'konv' && art === 'umst'}
      <Erkl kurz="Stufe und Bio-Datum rechnet die App." klein>Die Umstellung dauert auf Acker und Grünland {LAND.bio.umstellungJahre('acker')} Jahre, bei Dauerkulturen {LAND.bio.umstellungJahre('dauer')} – die App rechnet die Stufe und das Bio-Datum selbst aus.</Erkl>
    {/if}
    <div class="btnrow"><button class="cta sm" onclick={uebernehmen} disabled={modus === 'gemischt' && !wahl.length}><Icon name="check" />
      {modus === 'gemischt' ? `Für ${wahl.length} ${wahl.length === 1 ? 'Schlag' : 'Schläge'} übernehmen` : modus === 'bio' ? 'Für alle Schläge übernehmen' : 'Alle Schläge konventionell'}</button></div>
    {/if}
  </div>

  {#if betriebsart() !== 'konv'}
    <div class="list">
      {#each fs.filter(f => f.ww.some(e => e.art !== 'konv')) as f (f.id)}
        {@const s = bioStand(f)}
        <div class="row"><div class="main"><div class="t1">{f.name}</div>
          <div class="t2">{standName(s.stand)}{s.bioAb && s.stand !== 'bio' ? ` · Bio ab ${dmy(s.bioAb)}` : ''}{wwAm(f, jetzt).beginn ? ` · Umstellung seit ${wwAm(f, jetzt).beginn!.split('-').reverse().join('.')}` : ''}</div></div></div>
      {/each}
    </div>
  {/if}

  {#if betriebsart() !== 'konv'}
    <div class="panel">
      <div class="lbl">Bio-Kontrollstelle (für die Bio-Aufzeichnung)</div>
      <div class="frow">
        <label for="ks-name">Name<input id="ks-name" value={k.name ?? ''} placeholder="z. B. Kontrollstelle" onchange={e => setSetting('kontrolle', { ...k, name:e.currentTarget.value.trim() })}></label>
        <label for="ks-nr">Kontrollnummer<input id="ks-nr" value={k.nr ?? ''} placeholder="z. B. AT-BIO-…" onchange={e => setSetting('kontrolle', { ...k, nr:e.currentTarget.value.trim() })}></label>
      </div>
    </div>
  {/if}
  {/if}
</section>
{/if}
