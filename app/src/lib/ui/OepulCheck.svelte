<script lang="ts">
  // ÖPUL (UBB) und GLÖZ prüfen: je Antragsjahr aus Fruchtfolge, Codes (DIV), Feldstücken und Begrünungen
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import { F } from '../data.svelte';
  import { oepulSchlaege, warumFoerderung, schlaegeJahr } from '../logic';
  import { warum } from '../auflagen';
  import { LAND } from '../laender/index';
  // Regeln des Landes (der Reiter erscheint nur, wenn das Land eine Förderprüfung hat)
  const P = LAND.foerderung!, { pruefe, anteile, artName } = P;
  import { planungsjahr } from '../core/duengung';
  import { go } from '../nav.svelte';
  import { fha } from '../fmt';

  // jahr: fest (Kontrollmappe des Jahres, ohne Umschalter); sonst wählbar, anfangs der kommende Antrag
  let { jahr }: { jahr?: number } = $props();
  const NEXT = planungsjahr();
  let wahl = $state(NEXT);
  const y = $derived(jahr ?? wahl);
  // Schläge, die im Antragsjahr bewirtschaftet wurden (auch später ausgeblendete; ab dem laufenden Jahr die sichtbaren)
  const fs = $derived(schlaegeJahr(y));
  const sl = $derived(oepulSchlaege(fs));
  const ln = $derived(fs.reduce((a, f) => a + f.ha, 0));
  const res = $derived(pruefe(sl, y, ln));
  const an = $derived(anteile(sl, y));
  const nm = artName;
</script>

{#if jahr == null}<div class="chips">{#each [NEXT - 2, NEXT - 1, NEXT] as j}<button class="chip" class:on={y === j} onclick={() => wahl = j}>Antrag {j}</button>{/each}</div>{/if}
<Erkl kurz="Gerechnet aus Fruchtfolge und Begrünungen." klein>Gerechnet mit der Fruchtfolge (Kultur je Erntejahr), den Codes aus dem Mehrfachantrag (DIV), den Feldstück-Nummern und den Begrünungen. Kulturen zählen als botanische Art: Körner- und Silomais sind eine Kultur, Winter- und Sommergerste auch.</Erkl>

<div class="list">
  {#each res as r (r.id)}
    <div class="row">
      <Icon name={r.ok === true ? 'check' : 'warn'} cls="s {r.ok === false ? 'bad' : r.ok === null ? 'warnc' : 'okc'}" />
      <div class="main"><div class="t1">{r.titel}{#if r.id !== 'fehlt'}<button class="why noprint" onclick={() => warum(warumFoerderung(r.id))} aria-label="Warum? {r.titel}">ⓘ</button>{/if}</div><div class="t2">{r.text}</div>
        {#if r.schlaege?.length}<div class="chips" style="margin-top:4px">{#each r.schlaege.slice(0, 12) as id}<button class="chip" onclick={() => go('kartei', id)}>{F(id)?.name}</button>{/each}{r.schlaege.length > 12 ? ` +${r.schlaege.length - 12}` : ''}</div>{/if}</div>
      <div class="end"><b class={r.ok === false ? 'neg' : r.ok === true ? 'pos' : 'warnc'}>{r.ok === true ? 'passt' : r.ok === false ? 'nicht erfüllt' : 'prüfen'}</b></div>
    </div>
  {/each}
</div>

{#if an.A}
  <section><h2 class="cap">Kulturen {y} · Ackerfläche {fha(an.A)}</h2>
    <div class="list">{#each an.sorted as [k, v]}
      <div class="row"><div class="main"><div class="t1">{nm(k)}</div></div><div class="end num">{fha(v)} · {(v / an.A * 100).toLocaleString('de-AT', { maximumFractionDigits:1 })} %</div></div>
    {/each}</div>
  </section>
{/if}
<p class="muted" style="font-size:12px">Nach {P.quellen.map(q => `${q.titel} (Stand ${q.stand})`).join(' und ')}, ohne Gewähr – maßgeblich sind Merkblätter und Mehrfachantrag. Biobetriebe sind von GLÖZ 4–7 ausgenommen.</p>

<style>
  :global(.ic.bad) { color:var(--acc); }
  :global(.ic.okc) { color:var(--ok); }
</style>
