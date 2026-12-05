<script lang="ts">
  // Belege als Foto oder PDF an einem Eintrag (Zukauf, Wirtschaftsdünger-Abgabe, Arbeit/Ernte).
  // refId = null: Eintrag ist noch nicht gespeichert – die Dateien warten in `pending` und werden mit dem Eintrag gespeichert (addBelege).
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { addBelege, anhaenge, oeffnen, loeschen, pruefen, istPdf, BELEG_SCHEMA, type BelegTbl, type Anhang } from '../belege';
  import { anhangZahl } from '../data.svelte';
  import { sperrText } from '../sync/sync.svelte';
  import { say } from '../nav.svelte';
  import { fdt } from '../fmt';

  let { tbl, refId, pending = $bindable([]), darf = true }: { tbl: BelegTbl; refId: string | null; pending?: File[]; darf?: boolean } = $props();
  let list = $state<Anhang[]>([]), busy = $state(false), fehler = $state<string[]>([]);
  let foto: HTMLInputElement, pdfIn: HTMLInputElement;
  let big = $state<{ id: string | null; url: string; pdf: boolean; name: string } | null>(null), ask = $state(false);
  // erst wenn der Hof-Server Stufe 18 kann (sonst gingen die Anhänge beim Abgleich verloren)
  const gesperrt = $derived(sperrText(BELEG_SCHEMA));

  async function refresh() {
    if (!refId) { list = []; return; }
    const old = list; list = await anhaenge(tbl, refId); old.forEach(a => a.url && URL.revokeObjectURL(a.url));
  }
  // neu laden bei anderem Eintrag oder wenn der Abgleich Anhänge gebracht/gelöscht hat (Anzahl ändert sich)
  $effect(() => { refId; if (refId) anhangZahl(tbl, refId); untrack(refresh); });
  $effect(() => () => list.forEach(a => a.url && URL.revokeObjectURL(a.url)));

  async function add(e: Event) {
    const input = e.target as HTMLInputElement, files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length) return;
    fehler = [];
    if (!refId) {   // noch nicht gespeichert: vormerken
      const ok = files.filter(f => !pruefen(f));
      fehler = files.map(pruefen).filter(Boolean);
      pending = [...pending, ...ok];
      return;
    }
    busy = true;
    try {
      fehler = await addBelege(tbl, refId, files);
      const n = files.length - fehler.length;
      if (n) say(n === 1 ? 'Beleg angehängt' : `${n} Belege angehängt`);
      await refresh();
    } catch (err: any) { say('Anhängen ging nicht: ' + (err?.message ?? err)); }
    finally { busy = false; }
  }
  async function open(a: Anhang) {
    try { const r = await oeffnen(a.id); if (r) big = { id:a.id, ...r }; ask = false; }
    catch (err: any) { say(String(err?.message ?? err)); }
  }
  function openPending(f: File) { big = { id:null, url:URL.createObjectURL(f), pdf:istPdf(f), name:f.name }; ask = false; }
  function close() { if (big) URL.revokeObjectURL(big.url); big = null; }
  async function del() { if (!big?.id) return; await loeschen(big.id); close(); await refresh(); say('Beleg gelöscht'); }
  const thumbOf = (f: File) => URL.createObjectURL(f);
</script>

<div class="belege">
  {#if darf}
    <div class="btnrow">
      <button onclick={() => foto.click()} disabled={busy || !!gesperrt}><Icon name="camera" cls="s" /> Foto</button>
      <button onclick={() => pdfIn.click()} disabled={busy || !!gesperrt}><Icon name="doc" cls="s" /> PDF</button>
      {#if busy}<span class="muted" style="font-size:12.5px;align-self:center">Wird gespeichert …</span>{/if}
    </div>
    {#if gesperrt}<p class="muted" style="font-size:12px">Belege anhängen {gesperrt}.</p>{/if}
  {/if}
  <!-- am Handy öffnet „Foto“ die Kamera, am PC die Dateiauswahl -->
  <input type="file" accept="image/*" capture="environment" multiple bind:this={foto} onchange={add} hidden>
  <input type="file" accept="application/pdf,.pdf" multiple bind:this={pdfIn} onchange={add} hidden>
  {#if list.length || pending.length}
    <div class="pgrid bgrid">
      {#each list as a (a.id)}
        <button class="pth" onclick={() => open(a)} title={a.name}>
          {#if a.url}<img src={a.url} alt="Beleg {a.name}">{:else}<span class="pdf"><Icon name="doc" /><b>PDF</b></span>{/if}
          <span>{a.name || fdt(a.at)}</span></button>
      {/each}
      {#each pending as f, i (f.name + i)}
        <div class="pth wait">
          <button class="pv" onclick={() => openPending(f)} title={f.name}>{#if istPdf(f)}<span class="pdf"><Icon name="doc" /><b>PDF</b></span>{:else}<img src={thumbOf(f)} alt="Beleg {f.name}">{/if}</button>
          <span>{f.name} · wird mit dem Eintrag gespeichert</span>
          <button class="x" onclick={() => pending = pending.filter((_, j) => j !== i)} aria-label="{f.name} entfernen">×</button>
        </div>
      {/each}
    </div>
  {/if}
  {#each fehler as m}<div class="note w"><Icon name="warn" cls="s" /><span>{m}</span></div>{/each}
</div>

{#if big}
  <div id="scrim" onclick={close} role="presentation"></div>
  <div class="pbig" role="dialog" aria-modal="true" aria-label="Beleg {big.name}">
    {#if big.pdf}<iframe src={big.url} title="Beleg {big.name}"></iframe>{:else}<img src={big.url} alt="Beleg {big.name}">{/if}
    <div class="pbar">
      <span class="muted grow">{big.name}</span>
      <a class="btn" href={big.url} download={big.name}>Speichern</a>
      {#if darf && big.id}
        {#if ask}<span>Beleg löschen?</span><button class="cta sm" onclick={del}>Ja, löschen</button><button onclick={() => ask = false}>Nein</button>
        {:else}<button onclick={() => ask = true} aria-label="Beleg löschen"><Icon name="trash" cls="s" /></button>{/if}
      {/if}
      <button onclick={close}>Schließen</button>
    </div>
  </div>
{/if}

<style>
  .belege { display:flex; flex-direction:column; gap:6px; }
  .bgrid { grid-template-columns:repeat(auto-fill, minmax(96px, 1fr)); }
  .pdf { aspect-ratio:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; color:var(--muted); font-size:13px; }
  .pdf :global(.ic) { width:34px; height:34px; }
  .pth span:last-child, .pth > span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .wait { position:relative; outline:1px dashed var(--line); }
  .wait .pv { padding:0; background:none; border:0; display:block; width:100%; }
  .wait img { width:100%; aspect-ratio:1; object-fit:cover; display:block; }
  .x { position:absolute; top:3px; right:3px; min-height:0; padding:0 7px; line-height:22px; border-radius:11px; }
  iframe { width:100%; height:100%; border:0; background:#fff; border-radius:6px; }
  .grow { flex:1 1 auto; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  a.btn { text-decoration:none; }
</style>
