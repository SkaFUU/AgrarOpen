<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import NumRow from './NumRow.svelte';
  import FarbWahl from './FarbWahl.svelte';
  import { FORMS, fval, type D } from '../forms';
  import { say } from '../nav.svelte';
  import { K } from '../korrektur.svelte';
  import { fmt } from '../fmt';
  import { flaechenleistung } from '../core/maschinen';

  let { kind, id = null, arg, onDone }: { kind: keyof typeof FORMS; id?: string | null; arg?: string; onDone: (savedId?: string) => void } = $props();
  const FM = $derived(FORMS[kind]);
  // Startwerte einmal übernehmen; für einen anderen Eintrag wird das Formular neu aufgebaut ({#key})
  let d = $state<D>(untrack(() => id ? FORMS[kind].from(id) : FORMS[kind].blank(arg)));
  let ask = $state<'' | 'used' | 'del'>('');
  let busy = $state(false);
  const title = $derived(fval(FM.title, d));

  async function save() {
    if (!String(d.n ?? '').trim()) { say('Bitte einen Namen eingeben'); return; }
    d.n = String(d.n).trim(); busy = true;
    // fragt der Korrektur-Dialog nach (Stammdaten geändert), sagt er selbst „gilt ab heute“ – keine Meldung über seinen Knöpfen
    try { const sid = await FM.save($state.snapshot(d), id); if (!K.open) say(`${title} „${d.n}“ gespeichert`); onDone(sid); }
    finally { busy = false; }
  }
  const toggleMulti = (k: string, x: string) => {
    const l: string[] = d[k];
    d[k] = l.includes(x) ? (l.length > 1 ? l.filter(y => y !== x) : l) : [...l, x];
  };
  async function hide() { await FM.hide(id!); say(FM.isOff(id!) ? 'Ausgeblendet' : 'Wieder eingeblendet'); ask = ''; }
  async function del() { await FM.del(id!); say('Gelöscht'); onDone(); }
</script>

<div><button class="back" onclick={() => onDone(id ?? undefined)}><Icon name="back" cls="s" /> Zurück</button></div>
<h1>{id ? title + ' bearbeiten' : 'Neu: ' + title}</h1>
<div class="panel">
  {#each FM.fields.filter(f => !f.show || f.show(d)) as f (f.k + f.t)}
    {@const l = fval(f.l, d)}
    {#if f.t === 'text'}
      <div><label class="lbl" for="fe-{f.k}">{l}</label><input id="fe-{f.k}" bind:value={d[f.k]} placeholder={f.ph ?? ''}></div>
    {:else if f.t === 'num'}
      <NumRow label={l} value={d[f.k] === '' ? null : +d[f.k]} unit={fval(f.u ?? '', d)} step={fval(f.st ?? 1, d)} empty={f.empty} onSet={v => d[f.k] = v ?? ''} />
    {:else if f.t === 'chips' || f.t === 'multi'}
      <div><div class="lbl">{l}</div><div class="chips">
        {#each Object.entries(fval(f.o ?? {}, d)) as [k, n]}
          <button class="chip" class:on={f.t === 'multi' ? d[f.k].includes(k) : d[f.k] === k} onclick={() => f.t === 'multi' ? toggleMulti(f.k, k) : d[f.k] = k}>{n}</button>
        {/each}
      </div>{#if f.hilfe && fval(f.hilfe, d)}<p class="muted" style="font-size:12.5px;margin:6px 0 0">{fval(f.hilfe, d)}</p>{/if}</div>
    {:else if f.t === 'leistung'}
      {@const v = flaechenleistung(+d.br || 0, +d.kmh || 0)}
      <div class="leist"><div class="lbl">{l}</div>
        <NumRow label="Arbeitsbreite" value={d.br === '' ? null : +d.br} unit="m" step={.5} empty onSet={x => d.br = x ?? ''} />
        <NumRow label="Geschwindigkeit bei der Arbeit" value={d.kmh === '' ? null : +d.kmh} unit="km/h" step={1} empty onSet={x => d.kmh = x ?? ''} />
        {#if v}
          <div class="chips"><button class="chip" class:on={+d[f.k] === v} onclick={() => d[f.k] = v}>{#if +d[f.k] === v}<Icon name="check" cls="s" />{/if} {fmt(v, 2).replace(/,?0+$/, '')} ha je Std. übernehmen</button></div>
          <Erkl kurz="Breite × km/h ÷ 10 = theoretische Leistung." klein>Durch Wenden, Befüllen und Überlappen meist weniger – Wert anpassen.</Erkl>
        {/if}
      </div>
    {:else if f.t === 'toggle'}
      <div class="chips"><button class="chip" class:on={!!d[f.k]} onclick={() => { d[f.k] = !d[f.k]; f.on?.(d); }}>{#if d[f.k]}<Icon name="check" cls="s" />{/if} {l}</button></div>
    {:else if f.t === 'select'}
      <!-- lange Auswahl (z. B. NAPV-Zeilen); vorschlag: nur anbieten, nie selbst setzen -->
      {@const vs = f.vorschlag?.(d)}
      <div><label class="lbl" for="fe-{f.k}">{l}</label>
        <select id="fe-{f.k}" bind:value={d[f.k]}>{#each Object.entries(fval(f.o ?? {}, d)) as [k, n]}<option value={k}>{n}</option>{/each}</select>
        {#if vs && d[f.k] !== vs.id}<div class="chips" style="margin-top:6px"><button class="chip" onclick={() => d[f.k] = vs.id}>Vorschlag: {vs.text} übernehmen</button></div>{/if}
        {#if f.hilfe}<p class="muted" style="font-size:12.5px;margin:6px 0 0">{fval(f.hilfe, d)}</p>{/if}</div>
    {:else if f.t === 'color'}
      <div><div class="lbl">{l}</div><FarbWahl value={d[f.k]} onWahl={c => d[f.k] = c} /></div>
    {/if}
  {/each}
  <div class="btnrow"><button class="cta sm" onclick={save} disabled={busy}><Icon name="check" /> Speichern</button><button onclick={() => onDone(id ?? undefined)}>Abbrechen</button></div>
</div>

{#if id}
  {@const off = FM.isOff(id)}
  {#if ask === 'used'}
    <div class="note w"><Icon name="warn" cls="s" /><span>Wird schon in Aufzeichnungen, Vorlagen oder Aufträgen verwendet und kann deshalb nicht gelöscht werden. Ausblenden geht: Dann steht es nicht mehr zur Auswahl, alte Einträge bleiben richtig.</span></div>
    <div class="btnrow"><button onclick={hide}>{off ? 'Wieder einblenden' : 'Ausblenden'}</button><button onclick={() => ask = ''}>Abbrechen</button></div>
  {:else if ask === 'del'}
    <div class="btnrow"><span class="muted" style="align-self:center">Wirklich löschen?</span><button class="cta sm" onclick={del}>Ja, löschen</button><button onclick={() => ask = ''}>Abbrechen</button></div>
  {:else}
    <div class="btnrow">{#if off}<button onclick={hide}>Wieder einblenden</button>{/if}<button onclick={() => ask = FM.used(id) ? 'used' : 'del'}><Icon name="trash" cls="s" /> Löschen</button></div>
  {/if}
{/if}

<style>
  .leist { display:flex; flex-direction:column; gap:8px; padding:10px 12px; border-radius:10px; box-shadow:inset 0 0 0 1px var(--line); }
</style>
