<script lang="ts">
  // Abgabe von Wirtschaftsdünger an einen anderen Betrieb – am PC im Reiter Tiere, am Handy schnell auf „Heute“.
  // Mit eigenem Wirtschaftsdünger (Betriebsmittel) rechnet die App kg N = Menge × N-Gehalt vor; sonst kg N selbst eintragen.
  import Icon from './Icon.svelte';
  import { data, Pr, type WdArt } from '../data.svelte';
  import { addAbgabe } from '../tiere';
  import { addBelege } from '../belege';
  import BelegAnhaenge from './BelegAnhaenge.svelte';
  import { can } from '../sync/sync.svelte';
  import { say } from '../nav.svelte';
  import { fmt, isoDate } from '../fmt';

  let { onDone }: { onDone?: () => void } = $props();
  const ART: [WdArt | 'sonst', string][] = [['guelle', 'Gülle'], ['jauche', 'Jauche'], ['festmist', 'Festmist'], ['sonst', 'Sonstiges']];
  let at = $state(isoDate(0)), an = $state(''), art = $state<WdArt | 'sonst' | null>(null), pid = $state<string | null>(null);
  let menge = $state<string | number>(''), nKg = $state<string | number>(''), beleg = $state(''), note = $state(''), busy = $state(false);
  let dateien = $state<File[]>([]);
  import { nArt } from '../logic';
  /** eigene Wirtschaftsdünger (nicht von einem anderen Betrieb; Kompost, Klärschlamm, Handelsdünger sind keine) */
  const eigene = $derived(data.products.filter(p => p.kind === 'dueng' && nArt(p) === 'wd' && !p.wdFremd && !p.hidden && p.n > 0));
  const p = $derived(Pr(pid));
  const num = (v: unknown) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(x) ? x : NaN; };
  const vorschlag = $derived(p && num(menge) > 0 ? Math.round(num(menge) * p.n * 10) / 10 : null);
  const artAus = (name: string): WdArt | 'sonst' => /gülle|guelle/i.test(name) ? 'guelle' : /jauche/i.test(name) ? 'jauche' : /mist/i.test(name) ? 'festmist' : 'sonst';
  function waehle(id: string) {
    if (pid === id) { pid = null; return; }
    pid = id; const x = Pr(id); if (x) art = artAus(x.name);
  }

  async function speichern() {
    const n = num(nKg) > 0 ? num(nKg) : vorschlag ?? NaN;
    if (!(n > 0)) { say('Bitte die Stickstoffmenge (kg N) eintragen'); return; }
    busy = true;
    try {
      const id = await addAbgabe({ at, an:an || null, art, menge:num(menge) > 0 ? num(menge) : null, einheit:p?.unit ?? (art === 'festmist' ? 't' : 'm³'), nKg:n, beleg:beleg || null, note:note || null });
      // vorgemerkte Belege (Foto/PDF) mit der Abgabe speichern
      if (dateien.length) { const f = await addBelege('wd_abgabe', id, dateien); dateien = []; if (f.length) say(f.join(' ')); }
      menge = ''; nKg = ''; beleg = ''; note = '';
      onDone?.();
    } catch (e: any) { say(e?.message ?? String(e)); }
    busy = false;
  }
</script>

<div class="panel ab">
  <h2 class="cap">Abgabe von Wirtschaftsdünger</h2>
  <div class="frow">
    <label for="ab-an">an Betrieb<input id="ab-an" bind:value={an} placeholder="z. B. Nachbar, Biogasanlage"></label>
    <label for="ab-at">Datum<input id="ab-at" type="date" bind:value={at}></label>
  </div>
  {#if eigene.length}
    <div class="lbl">Eigener Wirtschaftsdünger (rechnet kg N vor)</div>
    <div class="chips">{#each eigene as x (x.id)}<button class="chip" class:on={pid === x.id} onclick={() => waehle(x.id)}>{x.name}</button>{/each}</div>
  {/if}
  <div class="lbl">Art</div>
  <div class="chips">{#each ART as [k, t]}<button class="chip" class:on={art === k} onclick={() => art = art === k ? null : k}>{t}</button>{/each}</div>
  <div class="frow">
    <label for="ab-menge">Menge ({p?.unit ?? (art === 'festmist' ? 't' : 'm³')})<input id="ab-menge" type="number" inputmode="decimal" min="0" step="any" bind:value={menge} placeholder="optional"></label>
    <label for="ab-n">Stickstoff (kg N)<input id="ab-n" type="number" inputmode="decimal" min="0" step="any" bind:value={nKg} placeholder={vorschlag != null ? fmt(vorschlag, 1) : 'z. B. 350'}></label>
  </div>
  {#if vorschlag != null && !(num(nKg) > 0)}<p class="muted" style="font-size:12.5px">{fmt(num(menge), 1)} {p!.unit} × {fmt(p!.n, 2)} kg N je {p!.unit} = {fmt(vorschlag, 1)} kg N (N-Gehalt nach Stall- und Lagerverlust, wie beim Betriebsmittel eingetragen)</p>{/if}
  <div class="frow">
    <label for="ab-beleg">Beleg / Lieferschein Nr.<input id="ab-beleg" bind:value={beleg} placeholder="optional"></label>
    <label for="ab-note">Notiz<input id="ab-note" bind:value={note} placeholder="optional"></label>
  </div>
  <div class="lbl">Beleg als Foto oder PDF (optional)</div>
  <BelegAnhaenge tbl="wd_abgabe" refId={null} bind:pending={dateien} darf={can.setup()} />
  <div class="btnrow"><button class="cta sm" onclick={speichern} disabled={busy || !(num(nKg) > 0 || vorschlag)}><Icon name="plus" /> Abgabe eintragen</button>
    {#if onDone}<button onclick={onDone}>Schließen</button>{/if}</div>
</div>
