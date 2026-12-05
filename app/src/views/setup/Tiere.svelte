<script lang="ts">
  // Reiter „Tiere“ (nur mit Tierhaltung): Bestand je Jahr (durchschnittliche Tierplätze), Lager für Wirtschaftsdünger,
  // Ergebnis (N-Anfall, Lagerraum, 170 kg, RGVE), Abgaben und Übernahmen. Rechenregeln aus dem Länderpaket (LAND.tierhaltung).
  import Icon from '../../lib/ui/Icon.svelte';
  import AbgabeForm from '../../lib/ui/AbgabeForm.svelte';
  import { data, anhangZahl, type WdArt } from '../../lib/data.svelte';
  import BelegAnhaenge from '../../lib/ui/BelegAnhaenge.svelte';
  import { LAND } from '../../lib/laender/index';
  import { can } from '../../lib/sync/sync.svelte';
  import { setSetting } from '../../lib/actions';
  import { warum } from '../../lib/auflagen';
  import { go } from '../../lib/nav.svelte';
  import { fmt } from '../../lib/fmt';
  import { tierJahr, wirtschaftsduengerN, abgabenJahr, uebernahmenJahr, WD_NAME, bestandFehltText } from '../../lib/logic';
  import { tiereMoeglich, tiereServerAlt, saveBestand, deleteBestand, vorjahrUebernehmen, saveLager, deleteLager, deleteAbgabe, lagerM3 } from '../../lib/tiere';

  const T = LAND.tierhaltung!;
  let year = $state(new Date().getFullYear());
  const t = $derived(tierJahr(year));
  const wd = $derived(wirtschaftsduengerN(year));
  const darf = $derived(can.setup() && tiereMoeglich());
  const gruppen = [...new Set(T.arten.map(a => a.gruppe))];
  // neue Tierart: Gruppe → Tierart (Zeile) → Entmistungssystem
  let gruppe = $state(gruppen[0]), zeile = $state(''), sys = $state(''), plaetze = $state<string | number>(''), weide = $state<string | number>('');
  const zeilen = $derived([...new Map(T.arten.filter(a => a.gruppe === gruppe).map(a => [a.id.split(':')[0], a.name])).entries()]);
  const systeme = $derived(T.arten.filter(a => a.id.split(':')[0] === zeile));
  const neuArt = $derived(T.arten.find(a => a.id === `${zeile}:${sys}`) ?? (systeme.length === 1 ? systeme[0] : undefined));
  let lagerNeu = $state<{ name: string; art: WdArt; volumen: string | number; flaeche: string | number; hoehe: string | number } | null>(null);
  let abgabeOffen = $state(false), belegOffen = $state<string | null>(null);
  const num = (v: unknown) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(x) ? x : NaN; };
  const ampel = (ok: boolean | null) => ok == null ? '' : ok ? 'gruen' : 'rot';

  async function neuBestand() {
    if (!neuArt || !(num(plaetze) >= 0)) return;
    await saveBestand({ year, art:neuArt.id, plaetze:num(plaetze), weideMonate:num(weide) > 0 ? num(weide) : null });
    plaetze = ''; weide = ''; zeile = ''; sys = '';
  }
  async function neuLager() {
    const l = lagerNeu!; if (!l.name.trim()) return;
    await saveLager({ name:l.name, art:l.art, volumen:num(l.volumen) || null, flaeche:num(l.flaeche) || null, hoehe:num(l.hoehe) || null });
    lagerNeu = null;
  }
</script>

<div class="note"><Icon name="info" cls="s" /><span><b>Vorschau – Rückmeldung erwünscht.</b> Bestand, Lager und Wirtschaftsdünger als Grundlage für Stickstoff-Bilanz, Lagerraum und 170-kg-Grenze. Kein Herdenmanagement.</span></div>
{#if tiereServerAlt()}
  <div class="note w"><Icon name="warn" cls="s" /><span>Tiere eintragen geht, sobald der Hof-Server aktualisiert ist (Geräte & Hof-Server).</span></div>
{/if}

<div class="yrow"><button onclick={() => year--} aria-label="Jahr zurück"><Icon name="back" cls="s" /></button><b class="num">{year}</b>
  <button onclick={() => year++} aria-label="Jahr vor" style="transform:scaleX(-1)"><Icon name="back" cls="s" /></button></div>

<!-- Ergebnis zuerst: das will man sehen -->
{#if t}
<section class="panel erg"><h2 class="cap">Ergebnis {year}</h2>
  <div class="crow"><span>Stickstoff-Anfall (nach Stall- und Lagerverlust)</span><b class="num">{fmt(t.anfall)} kg N</b></div>
  {#each t.lager as l (l.art)}
    <div class="crow"><span>Lager {WD_NAME[l.art]}: Bedarf 6 Monate {fmt(l.m3)} m³, vorhanden {fmt(l.vorhandenM3)} m³</span>
      <b class="amp {ampel(l.ok)}">{l.monateVorhanden == null ? '–' : fmt(l.monateVorhanden, 1) + ' Monate'}{l.ok != null ? ` (nötig ${l.monateNoetig})` : ''}</b></div>
  {:else}<div class="crow"><span>Lagerraum</span><span class="muted">kein Bestand oder Lager eingetragen</span></div>{/each}
  {#if wd.max != null}
    <div class="crow"><span>Wirtschaftsdünger-N je ha ({fmt(wd.kg)} kg ÷ {fmt(wd.ln, 2)} ha)</span>
      <b class="amp {ampel(wd.bestandFehlt ? null : wd.ha <= wd.max)}">{wd.bestandFehlt ? bestandFehltText(year) : `${fmt(wd.ha)} kg N/ha (Grenze ${wd.max})`}</b></div>
    {#if T.hoechstmenge.naeherung}{@const n = T.hoechstmenge.naeherung}
      <p class="naeh"><Icon name="info" cls="s" /><span>{n.text}. <button class="link" onclick={() => warum(n.warum)}>ⓘ Warum?</button></span></p>
    {/if}
  {/if}
  {#if t.rgve != null}<div class="crow"><span>RGVE (Rinder, Schafe, Ziegen)</span><b class="num">{fmt(t.rgve, 2)}</b></div>{/if}
  <p class="muted" style="font-size:12.5px">{T.hoechstmenge.text}. Lagerraum: {T.lagerMonate.regel} Monate, mit Nachweis mindestens {T.lagerMonate.mitNachweis}.
    <button class="link" onclick={() => warum('wd-lager')}>ⓘ Lagerraum</button> <button class="link" onclick={() => warum('wd-170')}>ⓘ 170 kg</button>{#if t.rgve != null} <button class="link" onclick={() => warum('rgve')}>ⓘ RGVE</button>{/if}</p>
</section>
{/if}

<section><h2 class="cap">Bestand {year} · durchschnittliche Tierplätze</h2>
  {#if t?.rows.length}<div class="list">{#each t.rows as r (r.b.id)}
    <div class="row brow"><div class="main"><div class="t1">{r.art.name}</div><div class="t2">{r.art.gruppe} · {r.art.haltung} · {fmt(r.art.nJahr, 2)} kg N je Platz → <b>{fmt(r.n)} kg N</b></div>
      <div class="frow mini">
        <label>Ø Plätze<input type="number" inputmode="decimal" min="0" step="any" value={r.plaetze} disabled={!darf} onchange={e => saveBestand({ ...r.b, plaetze:num(e.currentTarget.value) || 0 })}></label>
        <label title="Monate ohne Stallhaltung zwischen 1. Oktober und 1. April">ohne Stall Okt.–Apr. (Mon.)<input type="number" inputmode="decimal" min="0" max="6" step="0.5" value={r.weideMonate || ''} placeholder="0" disabled={!darf} onchange={e => saveBestand({ ...r.b, weideMonate:num(e.currentTarget.value) || null })}></label>
      </div></div>
      {#if darf}<button class="del" onclick={() => deleteBestand(r.b.id)} aria-label="Tierart löschen"><Icon name="trash" cls="s" /></button>{/if}</div>
  {/each}</div>{:else}<p class="muted">Für {year} ist noch kein Bestand eingetragen.</p>{/if}
  {#if darf}
    <div class="btnrow"><button onclick={() => vorjahrUebernehmen(year)}><Icon name="import" cls="s" /> Vorjahr übernehmen</button></div>
    <div class="panel">
      <div class="lbl">Tierart dazu</div>
      <div class="chips">{#each gruppen as g}<button class="chip" class:on={gruppe === g} onclick={() => { gruppe = g; zeile = ''; sys = ''; }}>{g}</button>{/each}</div>
      <select bind:value={zeile} onchange={() => sys = ''} aria-label="Tierart"><option value="">– Tierart wählen –</option>{#each zeilen as [id, n]}<option value={id}>{n}</option>{/each}</select>
      {#if systeme.length > 1}<div class="lbl">Entmistung</div>
        <div class="chips">{#each systeme as s (s.id)}<button class="chip" class:on={sys === s.id.split(':')[1]} onclick={() => sys = s.id.split(':')[1]}>{s.haltung}</button>{/each}</div>{/if}
      {#if neuArt}
        <p class="muted" style="font-size:12.5px">{fmt(neuArt.nJahr, 2)} kg N je Platz und Jahr · {neuArt.zeile}</p>
        <div class="frow">
          <label for="ti-pl">Ø Tierplätze im Jahr<input id="ti-pl" type="number" inputmode="decimal" min="0" step="any" bind:value={plaetze} placeholder="z. B. 30"></label>
          <label for="ti-we">Monate ohne Stall (1.10.–1.4.)<input id="ti-we" type="number" inputmode="decimal" min="0" max="6" step="0.5" bind:value={weide} placeholder="0"></label>
        </div>
        <div class="btnrow"><button class="cta sm" onclick={neuBestand} disabled={!(num(plaetze) >= 0)}><Icon name="plus" /> Zum Bestand</button></div>
      {/if}
    </div>
  {/if}
</section>

<section><h2 class="cap">Lager für Wirtschaftsdünger</h2>
  {#if data.wdLager.length}<div class="list">{#each data.wdLager as l (l.id)}
    <div class="row"><div class="main"><div class="t1">{l.name}</div>
      <div class="t2">{WD_NAME[l.art]} · {l.art === 'festmist' ? `${fmt(l.flaeche ?? 0)} m² × ${fmt(l.hoehe ?? 0, 1)} m = ` : ''}{fmt(lagerM3(l))} m³{l.note ? ' · ' + l.note : ''}</div>
      {#if darf}<div class="frow mini">{#if l.art === 'festmist'}
        <label>Fläche m²<input type="number" inputmode="decimal" min="0" step="any" value={l.flaeche ?? ''} onchange={e => saveLager({ ...l, flaeche:num(e.currentTarget.value) || null })}></label>
        <label>Stapelhöhe m<input type="number" inputmode="decimal" min="0" step="0.1" value={l.hoehe ?? ''} onchange={e => saveLager({ ...l, hoehe:num(e.currentTarget.value) || null })}></label>
      {:else}<label>nutzbares Volumen m³<input type="number" inputmode="decimal" min="0" step="any" value={l.volumen ?? ''} onchange={e => saveLager({ ...l, volumen:num(e.currentTarget.value) || null })}></label>{/if}</div>{/if}</div>
      {#if darf}<button class="del" onclick={() => deleteLager(l.id)} aria-label="Lager löschen"><Icon name="trash" cls="s" /></button>{/if}</div>
  {/each}</div>{:else}<p class="muted">Noch kein Lager eingetragen.</p>{/if}
  {#if darf}
    {#if lagerNeu}
      <div class="panel">
        <label class="lbl" for="la-name">Name</label><input id="la-name" bind:value={lagerNeu.name} placeholder="z. B. Güllegrube Hof">
        <div class="chips">{#each Object.entries(WD_NAME) as [k, n]}<button class="chip" class:on={lagerNeu.art === k} onclick={() => lagerNeu!.art = k as WdArt}>{n}</button>{/each}</div>
        {#if lagerNeu.art === 'festmist'}<div class="frow">
          <label for="la-fl">Fläche m²<input id="la-fl" type="number" inputmode="decimal" min="0" step="any" bind:value={lagerNeu.flaeche}></label>
          <label for="la-h">Stapelhöhe m<input id="la-h" type="number" inputmode="decimal" min="0" step="0.1" bind:value={lagerNeu.hoehe} placeholder="z. B. 2"></label></div>
        {:else}<label class="lbl" for="la-v">nutzbares Volumen m³</label><input id="la-v" type="number" inputmode="decimal" min="0" step="any" bind:value={lagerNeu.volumen}>{/if}
        <div class="btnrow"><button class="cta sm" onclick={neuLager} disabled={!lagerNeu.name.trim()}><Icon name="plus" /> Lager speichern</button><button onclick={() => lagerNeu = null}>Abbrechen</button></div>
      </div>
    {:else}<div class="btnrow"><button onclick={() => lagerNeu = { name:'', art:'guelle', volumen:'', flaeche:'', hoehe:'' }}><Icon name="plus" cls="s" /> Lager dazu</button></div>{/if}
    <div class="chips">
      <button class="chip" class:on={data.settings.wdNachweis === true} onclick={() => setSetting('wdNachweis', data.settings.wdNachweis !== true)}>Lagerraum über Kooperation/Güllebank/Biogas nachgewiesen</button>
      <button class="chip" class:on={data.settings.wdFeldmiete === true} onclick={() => setSetting('wdFeldmiete', data.settings.wdFeldmiete !== true)}>Stallmist auf Feldmieten (§ 6 Abs. 7)</button>
    </div>
  {/if}
</section>

<section><h2 class="cap">Abgaben {year}</h2>
  {#if abgabenJahr(year).length}<div class="list">{#each abgabenJahr(year) as a (a.id)}
    <div class="row"><div class="main"><div class="t1">{a.at.split('-').reverse().join('.')} · {fmt(a.nKg)} kg N{a.an ? ' an ' + a.an : ''}</div>
      <div class="t2">{[a.art && a.art !== 'sonst' ? WD_NAME[a.art] : a.art ? 'Sonstiges' : null, a.menge != null ? fmt(a.menge) + ' ' + (a.einheit ?? '') : null, a.beleg ? 'Beleg ' + a.beleg : null, a.note].filter(Boolean).join(' · ')}</div></div>
      <!-- Belege (Foto/PDF): Büroklammer mit Anzahl -->
      <button class="chip clipb" class:on={belegOffen === a.id} onclick={() => belegOffen = belegOffen === a.id ? null : a.id} aria-label="Belege ({anhangZahl('wd_abgabe', a.id)})"><Icon name="clip" cls="s" />{anhangZahl('wd_abgabe', a.id) || ''}</button>
      {#if darf}<button class="del" onclick={() => deleteAbgabe(a.id)} aria-label="Abgabe löschen"><Icon name="trash" cls="s" /></button>{/if}</div>
    {#if belegOffen === a.id}<div class="bel"><BelegAnhaenge tbl="wd_abgabe" refId={a.id} {darf} /></div>{/if}
  {/each}</div>{:else}<p class="muted">Keine Abgaben in {year}.</p>{/if}
  {#if darf}{#if abgabeOffen}<AbgabeForm onDone={() => abgabeOffen = false} />{:else}<div class="btnrow"><button onclick={() => abgabeOffen = true}><Icon name="plus" cls="s" /> Abgabe eintragen</button></div>{/if}{/if}
</section>

<section><h2 class="cap">Übernahmen {year}</h2>
  {#if uebernahmenJahr(year).length}<div class="list">{#each uebernahmenJahr(year) as u (u.z.id)}
    <div class="row"><div class="main"><div class="t1">{u.z.at.split('-').reverse().join('.')} · {fmt(u.nKg)} kg N · {u.p.name}</div>
      <div class="t2">{fmt(u.z.menge)} {u.p.unit} × {fmt(u.p.n, 2)} kg N{u.z.lieferant ? ' · von ' + u.z.lieferant : ''}{u.z.beleg ? ' · Beleg ' + u.z.beleg : ''}</div></div></div>
  {/each}</div>{:else}<p class="muted">Keine Übernahmen in {year}.</p>{/if}
  <p class="muted" style="font-size:12.5px">Übernahme = Zukauf eines Wirtschaftsdüngers, der beim Betriebsmittel als „von anderem Betrieb“ markiert ist.
    <button class="link" onclick={() => go('setup', 'mittel')}>Betriebsmittel öffnen</button></p>
</section>

<style>
  .yrow { display:flex; align-items:center; gap:12px; margin:6px 0 12px; }
  .yrow b { font-size:18px; }
  .erg .crow b { text-align:right; }
  .amp { white-space:nowrap; }
  .naeh { display:flex; gap:6px; align-items:flex-start; margin:2px 0 8px; font-size:12.5px; color:var(--muted); }
  .naeh :global(.ic) { flex:none; margin-top:2px; }
  .amp.gruen { color:var(--ok); }
  .amp.rot { color:var(--acc); }
  .amp.gruen::before, .amp.rot::before { content:''; display:inline-block; width:9px; height:9px; border-radius:50%; background:currentColor; margin-right:6px; vertical-align:1px; }
  .brow .main { min-width:0; }
  /* zwei kleine Eingaben nebeneinander, auch am Handy */
  .mini { margin-top:6px; display:grid; grid-template-columns:1fr 1fr; gap:8px; }
  .mini label { font-size:12px; min-width:0; }
  .mini input { width:100%; }
  select { width:100%; margin:8px 0; }
</style>
