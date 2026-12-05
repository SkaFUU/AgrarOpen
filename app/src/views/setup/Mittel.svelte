<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import Erkl from '../../lib/ui/Erkl.svelte';
  import NumRow from '../../lib/ui/NumRow.svelte';
  import ListEd from '../../lib/ui/ListEd.svelte';
  import Partien from './Partien.svelte';
  import MixEditor from '../../lib/ui/MixEditor.svelte';
  import { LAND } from '../../lib/laender/index';
  import { data, Pr, anhangZahl } from '../../lib/data.svelte';
  import BelegAnhaenge from '../../lib/ui/BelegAnhaenge.svelte';
  import RegSearch from '../../lib/ui/RegSearch.svelte';
  import RegCard from '../../lib/ui/RegCard.svelte';
  import { saveFromRegister, setSetting, update } from '../../lib/actions';
  import { stammAendern } from '../../lib/korrektur.svelte';
  import { fetchRegister } from '../../lib/register';
  import { say } from '../../lib/nav.svelte';
  import { bioVorhanden } from '../../lib/bio.svelte';
  import { warum } from '../../lib/auflagen';
  import { zukaufMoeglich, zukaufServerAlt, deleteZukauf } from '../../lib/zukauf';
  import ZukaufForm from '../../lib/ui/ZukaufForm.svelte';
  import { tierhaltung, tiereMoeglich } from '../../lib/tiere';
  import { PKIND } from '../../lib/forms';
  import { orgArt, nArt, ART_FESTLEGEN } from '../../lib/logic';
  /** organischer Dünger ohne eindeutige Art (zählt vorsichtig als Wirtschaftsdünger) */
  const artOffen = (x: { id: string; kind: string; organic: boolean }) => !!LAND.nRegeln && x.kind === 'dueng' && x.organic && (!orgArt(x.id) || !!orgArt(x.id)!.alt);
  import { TYPES, type TypeKey } from '../../lib/laender/at';
  import { fmt, rateStr } from '../../lib/fmt';
  import { keinPsm, keinPsmMoeglich } from '../../lib/cockpit';
  /** als „kein Pflanzenschutzmittel“ markieren bzw. zurücknehmen (Einstellung psmFrei) */
  const setKeinPsm = (id: string, an: boolean) => {
    const l: string[] = Array.isArray(data.settings.psmFrei) ? data.settings.psmFrei : [];
    if (an && !keinPsmMoeglich(id)) return;   // mit Reg.-Nr.: nie markieren
    return setSetting('psmFrei', an ? [...new Set([...l, id])] : l.filter(x => x !== id));
  };

  let { edit, open = $bindable(null) }: { edit: (kind: 'prod', id?: string, arg?: string) => void; open?: string | null } = $props();
  const p = $derived(Pr(open));
  const GRP = { dueng:'Dünger', saat:'Saatgut', psm:'Pflanzenschutz' } as const;
  let search = $state(false), busy = $state(''), belegOffen = $state<string | null>(null);
  async function refresh(id: string, nr: string) {
    try { await saveFromRegister(await fetchRegister(nr, s => busy = s), id); say('Register-Angaben aktualisiert'); }
    catch (e: any) { say(navigator.onLine ? e.message : 'Kein Netz'); }
    busy = '';
  }
</script>

{#if p}
  <div class="vhead"><button class="back" onclick={() => open = null}><Icon name="back" cls="s" /> Alle Betriebsmittel</button>
    <div class="btnrow"><button onclick={() => edit('prod', p.id)}><Icon name="wrench" cls="s" /> Bearbeiten</button></div></div>
  <h1>{p.name}{#if p.hidden} <span class="pill">ausgeblendet</span>{/if}</h1>
  <div class="panel">
    <NumRow label="Preis" value={p.price} unit="€ je {p.unit}" step={p.price < 2 ? .01 : .5} onSet={v => stammAendern('p', p.id, { price:v ?? 0 })} />
    <NumRow label="Lagerbestand" value={p.stock} unit={p.unit} step={p.unit === 'l' || p.unit === 'Einh.' ? 1 : 10} min={-1e9} empty onSet={v => update('product', p.id, { stock:v })} />
    <NumRow label="Hinweis, wenn Lager unter" value={p.low} unit={p.unit} step={p.unit === 'l' || p.unit === 'Einh.' ? 1 : 10} empty onSet={v => update('product', p.id, { low:v })} />
    <div class="lbl">Mengen-Vorschläge je ha (erscheinen im Assistenten)</div>
    <ListEd values={p.presets} unit={p.unit} onChange={v => update('product', p.id, { presets:v })} />
  </div>
  <!-- Zukauf: Buchungen erhöhen das Lager; Liste mit Löschen (Rückgängig) -->
  {#if zukaufMoeglich()}
    {@const zs = data.zukauf.filter(z => z.productId === p.id)}
    <section><h2 class="cap">Zukäufe</h2>
      {#if zs.length}<div class="list">{#each zs as z (z.id)}
        <div class="row"><div class="main"><div class="t1">{z.at.split('-').reverse().join('.')} · {fmt(z.menge, z.menge % 1 ? 2 : 0)} {p.unit}</div>
          <div class="t2">{[z.lieferant, z.beleg ? 'Beleg ' + z.beleg : null, z.lotId ? 'Partie ' + (p.lots.find(l => l.id === z.lotId)?.name ?? '') : null,
            z.bioZert === true ? 'Bio-Zertifikat liegt vor' : z.bioZert === false ? 'kein Bio-Zertifikat' : null, z.note].filter(Boolean).join(' · ')}</div></div>
          <!-- Belege (Foto/PDF): Büroklammer mit Anzahl, antippen zeigt sie an -->
          <button class="chip clipb" class:on={belegOffen === z.id} onclick={() => belegOffen = belegOffen === z.id ? null : z.id} aria-label="Belege ({anhangZahl('zukauf', z.id)})"><Icon name="clip" cls="s" />{anhangZahl('zukauf', z.id) || ''}</button>
          <button class="del" onclick={() => deleteZukauf(z.id)} aria-label="Zukauf löschen"><Icon name="trash" cls="s" /></button></div>
        {#if belegOffen === z.id}<div class="bel"><BelegAnhaenge tbl="zukauf" refId={z.id} /></div>{/if}
      {/each}</div>{:else}<p class="muted">Noch keine Zukäufe eingetragen.</p>{/if}
    </section>
    <ZukaufForm productId={p.id} />
  {:else if zukaufServerAlt()}
    <div class="note"><Icon name="info" cls="s" /><span>Zukäufe aufzeichnen geht, sobald der Hof-Server aktualisiert ist (Geräte & Hof-Server).</span></div>
  {/if}
  {#if tierhaltung() && tiereMoeglich() && p.kind === 'dueng' && nArt(p) === 'wd'}
    <!-- Tierhaltung: Zukauf dieses Mittels zählt als Übernahme von Wirtschaftsdünger (NAPV-Bilanz, 170 kg) -->
    <div class="panel">
      <div class="crow"><span>Wirtschaftsdünger von anderem Betrieb</span>
        <div class="chips"><button class="chip" class:on={p.wdFremd} onclick={() => update('product', p.id, { wd_fremd:p.wdFremd ? 0 : 1 })}>{p.wdFremd ? 'ja' : 'nein, eigener'}</button></div></div>
      <p class="muted" style="font-size:12.5px">{p.wdFremd ? 'Jeder Zukauf zählt als Übernahme: Menge × N-Gehalt kommt in die Stickstoff-Bilanz und zum Wirtschaftsdünger-Stickstoff des Betriebs.' : 'Eigener Wirtschaftsdünger: der Stickstoff kommt aus dem Tierbestand (Reiter Tiere), nicht aus dem Zukauf.'}</p>
    </div>
  {/if}
  {#if bioVorhanden() && p.kind !== 'saat'}
    <!-- Bio: Zulassung setzt der Nutzer selbst (keine kopierte Liste), mit Quelle zum Nachweis -->
    <div class="panel">
      <div class="crow"><span>Für Bio zugelassen</span>
        <div class="chips"><button class="chip" class:on={p.bio} onclick={() => update('product', p.id, { bio:p.bio ? 0 : 1 })}>{p.bio ? 'ja' : 'nein / unbekannt'}</button></div></div>
      {#if p.bio}<div class="crow"><label for="bio-src">Quelle (z. B. Betriebsmittelkatalog, Eintrag oder Link)</label>
        <input id="bio-src" value={p.bioSrc ?? ''} placeholder="z. B. Betriebsmittelkatalog 2026, Nr. …" onchange={e => update('product', p.id, { bio_src:e.currentTarget.value.trim() || null })}></div>{/if}
      {#if p.kind === 'dueng' && p.organic}
        <div class="crow"><span>Herkunft (Wirtschaftsdünger)</span>
          <div class="chips">{#each [['bio', 'aus Bio-Tierhaltung'], ['konv', 'konventionell']] as [k, t]}<button class="chip" class:on={p.herkunft === k} onclick={() => update('product', p.id, { herkunft:p.herkunft === k ? null : k })}>{t}</button>{/each}</div></div>
      {/if}
      <p class="muted" style="font-size:12.5px">Welche Dünger und Pflanzenschutzmittel in Bio erlaubt sind, regelt die EU-Bio-Verordnung (Durchführungsverordnung 2021/1165). Ob ein Handelsprodukt passt, zeigt der Betriebsmittelkatalog für die biologische Landwirtschaft bzw. die Kontrollstelle. <button class="link" onclick={() => warum('bio-dvo')}>ⓘ Warum?</button></p>
    </div>
  {/if}
  {#if p.kind === 'dueng' && (p.n || p.p || p.k)}
    {@const a = orgArt(p.id)}
    <div class="note"><Icon name="spreader" cls="s" /><span>Je {p.unit}: {fmt(p.n, 2)} kg N · {fmt(p.p, 2)} kg P₂O₅ · {fmt(p.k, 2)} kg K₂O{p.organic ? ` · ${nArt(p) === 'wd' ? 'Wirtschaftsdünger' : 'organischer Dünger, kein Wirtschaftsdünger'}${a && !a.alt ? ` (${a.name})` : LAND.nRegeln ? ' – Art fehlt' : ''}, ${(Math.round((p.nEff ?? .7) * 10000) / 100).toLocaleString('de-AT')} % N jahreswirksam${a?.annahme ? ` (Annahme: ${a.annahme})` : ''}` : ''}</span></div>
    {#if artOffen(p)}<div class="note w"><Icon name="warn" cls="s" /><span>Zählt vorsichtig als Wirtschaftsdünger. {ART_FESTLEGEN}.
      <button class="chip" style="margin-left:4px" onclick={() => edit('prod', p.id)}>Art festlegen</button></span></div>{/if}
  {/if}
  {#if p.kind === 'saat' && !p.cropId && LAND.begruenung}{#key p.id}<MixEditor {p} />{/key}{/if}
  {#if p.kind === 'saat'}{#key p.id}<Partien {p} />{/key}{/if}
  {#if p.kind === 'psm'}
    {@const frei = keinPsm(p.id)}
    <!-- Zulassung: Pflanzenschutzmittel brauchen die Reg.-Nr. in der Aufzeichnung; Netzmittel u. Ä. nicht (Ausweg aus der Doku-Ampel) -->
    <div class="panel" id="psm-art">
      <div class="crow"><span>Art</span>
        <!-- mit Registernummer (Register) ist es ein zugelassenes Pflanzenschutzmittel: nicht als „kein PSM“ markierbar -->
        {#if keinPsmMoeglich(p.id)}<div class="chips"><button class="chip" class:on={!frei} onclick={() => frei && setKeinPsm(p.id, false)}>Pflanzenschutzmittel</button>
          <button class="chip" class:on={frei} onclick={() => !frei && setKeinPsm(p.id, true)}>kein Pflanzenschutzmittel</button></div>
        {:else}<b>Pflanzenschutzmittel (Reg.-Nr. {p.regNr})</b>{/if}</div>
      {#if frei}<Erkl kurz="Keine Registernummer nötig." klein>Netzmittel, Zusatzstoff oder Pflanzenstärkungsmittel: Die Doku-Ampel fragt nicht nach der Registernummer. Jede Anwendung steht weiter mit Mittel und Menge in der Pflanzenschutz-Aufzeichnung.</Erkl>
      {:else}<Erkl kurz="Steht mit Reg.-Nr. in der Aufzeichnung." klein>Zugelassene Pflanzenschutzmittel stehen mit Registernummer in der Pflanzenschutz-Aufzeichnung.</Erkl>{/if}
      {#if !frei && !p.regNr}<div class="note w"><Icon name="warn" cls="s" /><span>Registernummer fehlt. Im Register suchen oder unter „Bearbeiten“ eintragen.</span></div>{/if}
    </div>
    <div class="note"><Icon name="doc" cls="s" /><span>Reg.-Nr. {p.regNr ?? '–'} · Wartezeit {p.waiting ?? '–'} · {p.conditions ?? 'keine Auflagen eingetragen'}</span></div>
    {#if search}<RegSearch start={p.regNr ?? p.name} onDone={async r => { await saveFromRegister(r, p.id); search = false; say('Aus dem Register übernommen'); }} onCancel={() => search = false} />
    {:else if p.regNr && !p.reg}<div class="btnrow"><button onclick={() => refresh(p.id, p.regNr!)} disabled={!!busy}><Icon name="import" cls="s" /> {busy ? busy + ' …' : 'Angaben aus dem Register holen'}</button></div>
    {:else}<div class="btnrow">
      {#if p.reg}<button onclick={() => refresh(p.id, p.reg!.nr)} disabled={!!busy}><Icon name="import" cls="s" /> {busy ? busy + ' …' : 'Register neu abfragen'}</button>{/if}
      {#if !p.regNr}<button onclick={() => search = true}><Icon name="import" cls="s" /> Im Register suchen</button>{/if}</div>{/if}
    {#if p.reg}<RegCard reg={p.reg} />{/if}
  {/if}
{:else}
  <div class="btnrow">{#each Object.entries(PKIND) as [k, n]}<button class="cta sm" onclick={() => edit('prod', undefined, k)}><Icon name="plus" /> {n}</button>{/each}
    <button class="cta sm" onclick={() => search = !search}><Icon name="import" /> Pflanzenschutzmittel aus dem Register</button></div>
  {#if search}<RegSearch onDone={async r => { const id = await saveFromRegister(r, data.products.find(x => x.regNr === r.nr)?.id); search = false; open = id; say(r.name + ' übernommen'); }} onCancel={() => search = false} />{/if}
  {#each Object.entries(GRP) as [TypeKey, string][] as [k, n]}
    <section><h2 class="cap">{n}</h2><div class="list">
      {#each data.products.filter(x => x.kind === k) as x (x.id)}
        <button class="row" style:opacity={x.hidden ? .5 : null} onclick={() => open = x.id}><span class="tico" style="--c:{TYPES[k].c}"><Icon name={TYPES[k].i} /></span>
          <div class="main"><div class="t1">{x.name}</div><div class="t2">Vorschläge {x.presets.map(v => rateStr(v, x.unit)).join(' · ')} {x.unit}/ha{x.regNr ? ' · Reg.-Nr. ' + x.regNr : ''}{x.hidden ? ' · ausgeblendet' : ''}</div>
            {#if artOffen(x)}<div class="t2 neg">Art festlegen – zählt sonst zu den 170 kg</div>{/if}</div>
          <div class="end">{fmt(x.price, 2)} €/{x.unit}<div class="muted" style="font-size:11.5px">{x.stock == null ? 'kein Lager' : 'Lager ' + fmt(Math.max(0, x.stock)) + ' ' + x.unit}</div></div></button>
      {:else}<div class="row muted">Noch keine.</div>{/each}
    </div></section>
    {#if k === 'psm'}
      <!-- Vorschläge im Assistenten beim Pflanzenschutz (früher unter „Vorschläge“) -->
      <div class="panel">
        <div class="lbl">Pflanzenschutz: Wassermengen (l/ha)</div>
        <ListEd values={data.settings.water ?? []} unit="l" placeholder="z. B. 150" onChange={v => setSetting('water', v)} />
        <div class="lbl">Pflanzenschutz: BBCH-Stadien</div>
        <ListEd values={data.settings.bbch ?? []} numeric={false} sortText placeholder="z. B. 31" onChange={v => setSetting('bbch', v)} />
      </div>
    {/if}
  {/each}
  <Erkl kurz="Lager wird beim Eintragen abgebucht." klein>Das Lager wird bei jeder Eintragung automatisch abgebucht. Pflanzenschutzmittel holst du mit Anwendungen, Wartezeit und Gewässerabständen direkt aus dem Register.</Erkl>
{/if}
