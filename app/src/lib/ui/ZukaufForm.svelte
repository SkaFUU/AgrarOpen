<script lang="ts">
  // Zukauf buchen – am Betriebsmittel (Einrichten, festes Mittel) oder schnell am Handy (Heute, Mittel wählen)
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { data, Pr } from '../data.svelte';
  import { addZukauf } from '../zukauf';
  import { addBelege } from '../belege';
  import BelegAnhaenge from './BelegAnhaenge.svelte';
  import { can } from '../sync/sync.svelte';
  import { bioVorhanden } from '../bio.svelte';
  import { say } from '../nav.svelte';
  import { fmt, isoDate } from '../fmt';

  let { productId = null, onDone }: { productId?: string | null; onDone?: () => void } = $props();
  const fest = untrack(() => productId);
  let pid = $state<string | null>(untrack(() => productId));
  let at = $state(isoDate(0)), menge = $state<string | number>(''), lot = $state<string | null>(null);
  let lieferant = $state(''), beleg = $state(''), bioZert = $state<boolean | null>(null), note = $state('');
  let busy = $state(false), dateien = $state<File[]>([]);
  const p = $derived(Pr(pid));
  const KIND = { dueng:'Dünger', saat:'Saatgut', psm:'Pflanzenschutz' } as const;
  const liste = $derived(data.products.filter(x => !x.hidden));
  const num = (v: unknown) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(x) ? x : NaN; };

  async function buchen() {
    if (!p) { say('Bitte ein Betriebsmittel wählen'); return; }
    const m = num(menge);
    if (!(m > 0)) { say('Bitte die Menge eintragen'); return; }
    busy = true;
    try {
      const id = await addZukauf({ at, productId:p.id, lotId:lot, menge:m, lieferant, beleg, bioZert, note });
      // vorgemerkte Belege (Foto/PDF) mit dem Zukauf speichern
      if (dateien.length) { const f = await addBelege('zukauf', id, dateien); dateien = []; if (f.length) say(f.join(' ')); }
      menge = ''; beleg = ''; note = ''; lot = null; bioZert = null;
      if (!fest) pid = null;
      onDone?.();
    } catch (e: any) { say(e?.message ?? String(e)); }
    busy = false;
  }
</script>

<div class="panel zk">
  <h2 class="cap">Zukauf buchen</h2>
  {#if !fest}
    {#each Object.entries(KIND) as [k, n]}
      {@const xs = liste.filter(x => x.kind === k)}
      {#if xs.length}<div class="lbl">{n}</div>
        <div class="chips">{#each xs as x (x.id)}<button class="chip" class:on={pid === x.id} onclick={() => { pid = x.id; lot = null; }}>{x.name}</button>{/each}</div>{/if}
    {/each}
  {/if}
  {#if p}
    <div class="frow">
      <label for="zk-menge">Menge ({p.unit})<input id="zk-menge" type="number" inputmode="decimal" min="0" step="any" bind:value={menge} placeholder="z. B. {p.unit === 'kg' ? '1000' : '10'}"></label>
      <label for="zk-at">Datum<input id="zk-at" type="date" bind:value={at}></label>
    </div>
    {#if p.kind === 'saat' && p.lots.length}
      <div class="lbl">Partie (optional)</div>
      <div class="chips">{#each p.lots as l (l.id)}<button class="chip" class:on={lot === l.id} onclick={() => lot = lot === l.id ? null : l.id}>{l.name}</button>{/each}</div>
    {/if}
    <div class="frow">
      <label for="zk-lief">Lieferant<input id="zk-lief" bind:value={lieferant} placeholder="z. B. Lagerhaus"></label>
      <label for="zk-beleg">Rechnung / Lieferschein Nr.<input id="zk-beleg" bind:value={beleg} placeholder="optional"></label>
    </div>
    <div class="lbl">Beleg als Foto oder PDF (optional)</div>
    <BelegAnhaenge tbl="zukauf" refId={null} bind:pending={dateien} darf={can.setup()} />
    {#if bioVorhanden()}
      <div class="lbl">Bio-Zertifikat des Lieferanten liegt vor</div>
      <div class="chips"><button class="chip" class:on={bioZert === true} onclick={() => bioZert = bioZert === true ? null : true}>ja</button>
        <button class="chip" class:on={bioZert === false} onclick={() => bioZert = bioZert === false ? null : false}>nein</button></div>
    {/if}
    <label class="lbl" for="zk-note">Notiz</label><input id="zk-note" bind:value={note} placeholder="optional">
    <div class="btnrow"><button class="cta sm" onclick={buchen} disabled={busy || !(num(menge) > 0)}><Icon name="plus" /> Zukauf buchen</button>
      {#if onDone && !fest}<button onclick={onDone}>Schließen</button>{/if}</div>
    {#if p.stock != null}<p class="muted" style="font-size:12.5px">Lager jetzt {fmt(p.stock)} {p.unit} – nach der Buchung {fmt(p.stock + (num(menge) > 0 ? num(menge) : 0))} {p.unit}.</p>
    {:else}<p class="muted" style="font-size:12.5px">Für {p.name} wird kein Lager geführt – der Zukauf wird nur aufgezeichnet.</p>{/if}
  {:else if !fest}
    <div class="btnrow">{#if onDone}<button onclick={onDone}>Schließen</button>{/if}</div>
  {/if}
</div>
