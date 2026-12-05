<script lang="ts">
  // Begrünung / Zwischenfrucht eines Schlags: je Antragsjahr Variante, Anbau, frühester Umbruch – eintragen und ändern
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import { data, Pr, type Field, type Cover } from '../data.svelte';
  import { saveCover, deleteCover, zfAngaben } from '../actions';
  import { LAND } from '../laender/index';
  import ZfFragen from './ZfFragen.svelte';
  const B = LAND.begruenung!, VARIANTEN = B.varianten, zeitraum = B.zeitraum;
  import { can } from '../sync/sync.svelte';

  let { f, head = true }: { f: Field; head?: boolean } = $props();
  const list = $derived(data.covers.filter(c => c.fieldId === f.id).sort((a, b) => b.year - a.year));
  const Y = new Date().getFullYear();
  let ed = $state<{ id: string | null; year: number; variant: number | null; sown: string; ended: string; leg: boolean | null; genutzt: boolean | null } | null>(null);
  const open = (c?: Cover) => { ed = c ? { id:c.id, year:c.year, variant:c.variant, sown:c.sown ?? '', ended:c.ended ?? '', ...zfAngaben(c.id) }
    : { id:null, year:Y, variant:4, sown:'', ended:'', leg:null, genutzt:null }; };
  async function save() { if (!ed) return; const { leg, genutzt, ...c } = ed; await saveCover({ ...c, fieldId:f.id }, LAND.nRegeln?.zwischenfrucht ? { leg, genutzt } : undefined); ed = null; }
  /** Text der Angaben für die Liste */
  const zfText = (id: string) => { const a = zfAngaben(id); return a.leg == null ? 'Leguminosenanteil offen' : !a.leg ? 'Leguminosen ≤ 60 %'
    : `Leguminosen > 60 % · ${a.genutzt == null ? 'Nutzung offen' : a.genutzt ? 'genutzt' : 'ungenutzt'}`; };
  // Datum mit Jahr: der früheste Umbruch liegt meist im Folgejahr
  const d = (s: string) => s.slice(0, 10).split('-').reverse().join('.');
  const today = new Date().toISOString().slice(0, 10);
</script>

<section>{#if head}<h2 class="cap">Begrünung / Zwischenfrucht</h2>{/if}
  {#if list.length}
    <div class="list">
      {#each list as c (c.id)}
        {@const z = c.variant ? zeitraum(c.variant, c.year, c.sown) : null}
        {@const run = !!z && !!c.sown && !c.ended && today < z.end}
        <button class="row" class:ro={!can.setup()} onclick={() => can.setup() && open(c)}>
          <Icon name="seed" cls="s" />
          <div class="main"><div class="t1">Nach Ernte {c.year}{c.variant ? ` · ${B.programm} Var. ${c.variant}` : ` · ohne ${B.programm}`}{run ? ' · läuft' : ''}</div>
            <div class="t2">{c.sown ? `angebaut ${d(c.sown)}` : z ? `Anbau bis ${d(z.sowBy)}` : 'noch nicht angebaut'}{z ? ` · Umbruch frühestens ${d(z.end)}` : ''}{c.ended ? ` · umgebrochen ${d(c.ended)}` : ''}{Pr(c.productId) ? ` · ${Pr(c.productId)!.name}` : ''}{LAND.nRegeln?.zwischenfrucht ? ` · ${zfText(c.id)}` : ''}</div></div>
        </button>
      {/each}
    </div>
  {:else}<Erkl kurz="Noch keine – kommt beim Säen von selbst.">Beim Säen einer Zwischenfrucht-Mischung wird sie von selbst eingetragen, ältere Jahre kommen aus dem eAMA-Import oder hier von Hand.</Erkl>{/if}

  {#if ed}
    <div class="panel">
      <div class="lbl">Anlage im Jahr (nach der Ernte {ed.year}, vor der nächsten Hauptfrucht)</div>
      <div class="chips">{#each [Y - 2, Y - 1, Y, Y + 1] as y}<button class="chip" class:on={ed.year === y} onclick={() => ed!.year = y}>{y}</button>{/each}</div>
      <div class="lbl">{B.programm}-Variante</div>
      <div class="chips">{#each VARIANTEN as v}<button class="chip" class:on={ed.variant === v.v} title={v.text} onclick={() => ed!.variant = v.v}>Var. {v.v}</button>{/each}
        <button class="chip" class:on={ed.variant == null} onclick={() => ed!.variant = null}>ohne {B.programm}</button></div>
      {#if ed.variant}
        {@const z = zeitraum(ed.variant, ed.year, ed.sown || null)!}
        <p class="muted" style="font-size:12.5px">{VARIANTEN.find(v => v.v === ed!.variant)!.text}. Anbau bis {d(z.sowBy)}, Umbruch frühestens {d(z.end)}.</p>
      {/if}
      <div class="frow">
        <label for="cv-s">Angebaut am<input id="cv-s" type="date" bind:value={ed.sown}></label>
        <label for="cv-e">Umgebrochen am<input id="cv-e" type="date" bind:value={ed.ended}></label>
      </div>
      {#if LAND.nRegeln?.zwischenfrucht}<ZfFragen leg={ed.leg} genutzt={ed.genutzt} onSet={(l, g) => { ed!.leg = l; ed!.genutzt = g; }} />{/if}
      <div class="btnrow"><button class="cta sm" onclick={save}><Icon name="check" /> Speichern</button><button onclick={() => ed = null}>Abbrechen</button>
        {#if ed.id}<button onclick={async () => { await deleteCover(ed!.id!); ed = null; }}><Icon name="trash" cls="s" /> Löschen</button>{/if}</div>
    </div>
  {:else if can.setup()}
    <div class="btnrow"><button onclick={() => open()}><Icon name="plus" cls="s" /> Begrünung eintragen</button></div>
  {/if}
</section>
