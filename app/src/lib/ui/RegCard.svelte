<script lang="ts">
  // Alles, was das Register zu einem Mittel sagt – auf dem Gerät gespeichert, also auch am Feld ohne Netz lesbar
  import Icon from './Icon.svelte';
  import { data } from '../data.svelte';
  import { cropMatches, pdfLink, regLink, DRIFT_LIST, type RegData } from '../register';

  let { reg }: { reg: RegData } = $props();
  const plain = (s: string) => s.replace(/\s*\([^)]*\)\s*$/, '');
  const dt = (s: string | null) => s ? s.split('-').reverse().join('.') : '';
  const mine = $derived(Object.values(data.crops).filter(c => c.active));
  let onlyMine = $state(true), open = $state<string | null>(null);
  const fits = (crops: string[]) => crops.some(r => mine.some(c => cropMatches(c.id, c.grp, c.winter, r)));
  const inds = $derived(reg.ind.filter(i => i.active && (!onlyMine || fits(i.crops))));
  const expired = $derived(!!reg.expiry && reg.expiry < new Date().toISOString().slice(0, 10));
</script>

<section><h2 class="cap">Aus dem Register</h2>
  <div class="notes">
    {#if expired || reg.sellOff || reg.useBy || !/^zugelassen/i.test(reg.state)}
      <div class="note w"><Icon name="warn" cls="s ic" /><span><b>{reg.state}</b>{reg.expiry ? ' · Zulassung bis ' + dt(reg.expiry) : ''}{reg.sellOff ? ' · Abverkauf bis ' + dt(reg.sellOff) : ''}{reg.useBy ? ' · Aufbrauchen bis ' + dt(reg.useBy) : ''}</span></div>
    {/if}
  </div>
  <div class="kv">
    <div><small>Status</small><b style="font-size:14px">{reg.state}</b>{#if reg.expiry}<div class="muted" style="font-size:12px">bis {dt(reg.expiry)}</div>{/if}</div>
    <div><small>Wirkung</small><b style="font-size:14px">{reg.func.join(', ') || '–'}</b></div>
    <div><small>Wirkstoffe</small>{#each reg.actives as a}<div style="font-size:13.5px"><b style="font-size:13.5px">{a.n}</b> {a.c} {a.u}</div>{/each}</div>
    <div><small>Kennzeichnung</small><b style="font-size:14px">{reg.signal || '–'}</b><div class="muted" style="font-size:12px">{reg.ghs.join(' · ')}</div></div>
  </div>

  {#if reg.buffers.length}
    <div class="lbl">Abstand zu Gewässern je Abdriftminderung des Geräts</div>
    {#each reg.buffers as b}
      <div class="panel buf"><p class="muted" style="font-size:12px">{b.text}</p>
        <div class="chips">{#each b.zones as z}<span class="chip" style="cursor:default"><b>{z.m} m</b>&nbsp;bei {z.drift || 'Standardgerät'} Abdriftminderung{z.use ? ' · ' + z.use : ''}</span>{/each}</div></div>
    {/each}
  {/if}

  <div class="vhead" style="margin-top:6px"><div class="lbl">Zugelassene Anwendungen ({inds.length})</div>
    <div class="chips"><button class="chip" class:on={onlyMine} onclick={() => onlyMine = !onlyMine}>nur meine Kulturen</button></div></div>
  <div class="list">
    {#each inds as i (i.nr)}
      <button class="row" onclick={() => open = open === i.nr ? null : i.nr}>
        <div class="main"><div class="t1">{i.pests.map(plain).join(', ')}</div><div class="t2">{i.crops.map(plain).join(', ')}</div>
          {#if open === i.nr}
            <div class="t2 det">
              {#if i.water}<div>Wasser {i.water[0]}{i.water[1] !== i.water[0] ? '–' + i.water[1] : ''} l/ha</div>{/if}
              {#if i.bbch}<div>BBCH {i.bbch[0]}{i.bbch[1] ? '–' + i.bbch[1] : ''}</div>{/if}
              {#if i.when.length}<div>{i.when.join(', ')}</div>{/if}
              <div>höchstens {i.max || '–'}× {i.interval ? '· Abstand ' + i.interval + ' Tage' : ''}</div>
              <div>Wartezeit {i.phi.join(', ') || '–'}{i.phi.every(p => /^\d+$/.test(p)) && i.phi.length ? ' Tage' : ''} · {i.kind.join(', ')} · {i.use.join(', ')}</div>
              {#each i.notes as n}<div>{n}</div>{/each}
            </div>
          {/if}
        </div>
        <div class="end"><b>{i.rateTxt}</b>{#if i.phi.length}<div class="muted" style="font-size:11.5px">WZ {i.phi.join(', ')}</div>{/if}</div>
      </button>
    {:else}<div class="row muted">{onlyMine ? 'Keine Anwendung für deine Kulturen – „nur meine Kulturen“ ausschalten zeigt alle.' : 'Keine Anwendungen.'}</div>{/each}
  </div>

  {#if reg.notes.length || reg.h.length}
    <details class="panel" style="margin-top:8px"><summary>Auflagen und Gefahrenhinweise ({reg.notes.length + reg.h.length})</summary>
      <ul class="small">{#each reg.notes as n}<li>{n}</li>{/each}{#each reg.h as h}<li>{h}</li>{/each}</ul></details>
  {/if}

  <div class="btnrow" style="margin-top:8px">
    {#if reg.pdf}<a class="btn" href={pdfLink(reg.pdf)} target="_blank" rel="noopener"><Icon name="doc" cls="s" /> Registerauszug (PDF)</a>{/if}
    <a class="btn" href={regLink(reg.nr)} target="_blank" rel="noopener"><Icon name="import" cls="s" /> Im Register öffnen</a>
    <a class="btn" href={DRIFT_LIST} target="_blank" rel="noopener"><Icon name="sprayer" cls="s" /> Abdriftmindernde Geräte</a>
  </div>
  <p class="muted" style="font-size:12px">Stand {dt(reg.at)} · Quelle: Pflanzenschutzmittelregister BAES. Verbindlich ist die Gebrauchsanweisung auf der Packung.</p>
</section>

<style>
  .buf { display:flex; flex-direction:column; gap:8px; }
  .det { display:flex; flex-direction:column; gap:3px; margin-top:6px; white-space:normal; }
  .small { font-size:12.5px; padding-left:18px; margin:8px 0 0; display:flex; flex-direction:column; gap:4px; }
  .row .end b { white-space:nowrap; }
</style>
