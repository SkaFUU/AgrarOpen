<script lang="ts">
  // Fotos eines Schlags: aufnehmen (am Handy öffnet sich die Kamera), ansehen, Notiz, löschen
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import { addPhotos, thumbs, image, deletePhoto, setNote, type Thumb } from '../photos';
  import { say } from '../nav.svelte';
  import { fdt } from '../fmt';
  import { can } from '../sync/sync.svelte';

  let { fieldId, head = true }: { fieldId: string; head?: boolean } = $props();
  let list = $state<Thumb[]>([]), busy = $state(false), input: HTMLInputElement;
  let big = $state<{ id: string; url: string; at: string; note: string } | null>(null), ask = $state(false);

  async function refresh() { const old = list; list = await thumbs(fieldId); old.forEach(t => URL.revokeObjectURL(t.url)); }
  // nur bei anderem Schlag neu laden – refresh liest list, das darf den Effekt nicht wieder auslösen (sonst Endlosschleife)
  $effect(() => { fieldId; untrack(refresh); return () => list.forEach(t => URL.revokeObjectURL(t.url)); });

  async function add(e: Event) {
    const files = (e.target as HTMLInputElement).files; if (!files?.length) return;
    busy = true;
    try { await addPhotos(fieldId, files); say(files.length === 1 ? 'Foto gespeichert' : `${files.length} Fotos gespeichert`); await refresh(); }
    catch (err: any) { say('Foto ging nicht: ' + (err?.message ?? err)); }
    finally { busy = false; input.value = ''; }
  }
  async function open(t: Thumb) { const u = await image(t.id); if (u) big = { id:t.id, url:u, at:t.at, note:t.note ?? '' }; ask = false; }
  function close() { if (big) URL.revokeObjectURL(big.url); big = null; }
  async function del() { if (!big) return; await deletePhoto(big.id); close(); await refresh(); say('Foto gelöscht'); }
  async function note() { if (big) { await setNote(big.id, big.note.trim()); await refresh(); } }
</script>

<section>{#if head}<h2 class="cap">Fotos</h2>{/if}
  {#if can.enter()}<div class="btnrow"><button onclick={() => input.click()} disabled={busy}><Icon name="camera" cls="s" /> {busy ? 'Wird gespeichert …' : 'Foto aufnehmen'}</button></div>{/if}
  <input type="file" accept="image/*" capture="environment" multiple bind:this={input} onchange={add} hidden>
  {#if list.length}
    <div class="pgrid">{#each list as t (t.id)}<button class="pth" onclick={() => open(t)} title={t.note ?? ''}><img src={t.url} alt="Foto vom {fdt(t.at)}"><span>{fdt(t.at)}</span></button>{/each}</div>
  {:else}<Erkl kurz="Noch keine Fotos.">Zum Beispiel Bestand, Schaderreger, Unkraut oder Schäden – mit Datum und Standort.</Erkl>{/if}
</section>

{#if big}
  <div id="scrim" onclick={close} role="presentation"></div>
  <div class="pbig" role="dialog" aria-modal="true" aria-label="Foto">
    <img src={big.url} alt="Foto vom {fdt(big.at)}">
    <div class="pbar">
      <span class="muted">{fdt(big.at)}</span>
      {#if can.setup()}
        <input bind:value={big.note} onchange={note} placeholder="Notiz, z. B. Blattläuse am Rand" aria-label="Notiz">
        {#if ask}<button class="cta sm" onclick={del}>Ja, löschen</button><button onclick={() => ask = false}>Nein</button>
        {:else}<button onclick={() => ask = true} aria-label="Foto löschen"><Icon name="trash" cls="s" /></button>{/if}
      {:else if big.note}<span>{big.note}</span>{/if}
      <button onclick={close}>Schließen</button>
    </div>
  </div>
{/if}
