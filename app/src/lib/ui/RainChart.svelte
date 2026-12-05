<script lang="ts">
  // Niederschlag je Tag: gefallen (Radar + Messstationen) und vorhergesagt, heute geteilt
  import { rainSeries } from '../wetter.svelte';
  import { fmt } from '../fmt';

  let { back = 30 }: { back?: number } = $props();
  const Wd = 640, Ht = 220, L0 = 34, R0 = 8, T0 = 16, B0 = 30;
  const s = $derived(rainSeries(back));
  type Bar = { date: string; fell: number; fc: number; prob: number | null; kind: 'past' | 'today' | 'fut' };
  const bars = $derived<Bar[]>([
    ...s.past.map(p => ({ date:p.date, fell:p.rain, fc:0, prob:null, kind:'past' as const })),
    { date:s.today.date, fell:s.today.fell, fc:s.today.more, prob:null, kind:'today' as const },
    ...s.fut.map(f => ({ date:f.date, fell:0, fc:f.rain, prob:f.prob, kind:'fut' as const }))
  ]);
  const niceStep = (v: number) => { const e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; };
  const g = $derived.by(() => {
    const max = Math.max(5, ...bars.map(b => b.fell + b.fc)) * 1.1, ys = niceStep(max / 4), yMax = Math.ceil(max / ys) * ys;
    const n = bars.length, bw = (Wd - L0 - R0) / Math.max(1, n);
    const Y = (v: number) => T0 + (1 - v / yMax) * (Ht - T0 - B0), X = (i: number) => L0 + i * bw;
    const yt: number[] = []; for (let v = 0; v <= yMax + 1e-9; v += ys) yt.push(v);
    return { Y, X, bw, yt, yMax };
  });
  const d = (k: string) => new Date(k + 'T12:00');
  const lbl = (k: string) => d(k).toLocaleDateString('de-AT', { day:'numeric', month:'numeric' });
  const wd = (k: string) => d(k).toLocaleDateString('de-AT', { weekday:'short' });
  const ti = $derived(bars.findIndex(b => b.kind === 'today'));
  // Achsenbeschriftung: jeden n-ten Tag, Montag bevorzugt; heute immer
  const every = $derived(Math.max(1, Math.ceil(bars.length / 10)));
  const showX = (i: number) => i === ti || (Math.abs(i - ti) >= every * .7 && (i - ti) % every === 0);
  /** Balken mit gerundeter Oberkante, auf der Grundlinie aufsitzend */
  function bar(x: number, w: number, y0: number, y1: number, round: boolean) {
    const h = y0 - y1; if (h <= 0) return '';
    const r = round ? Math.min(3, w / 2, h) : 0;
    return `M${x} ${y0}V${y1 + r}${r ? `Q${x} ${y1} ${x + r} ${y1}` : ''}H${x + w - r}${r ? `Q${x + w} ${y1} ${x + w} ${y1 + r}` : ''}V${y0}Z`;
  }
  let hv = $state<number | null>(null), svg: SVGSVGElement, box = $state<HTMLDivElement>();
  function move(e: PointerEvent) {
    const r = svg.getBoundingClientRect(), sx = (e.clientX - r.left) / r.width * Wd;
    const i = Math.floor((sx - L0) / g.bw); hv = i >= 0 && i < bars.length ? i : null;
  }
  const tipLeft = $derived(hv == null || !box ? 0 : Math.min(box.clientWidth - 90, Math.max(90, (g.X(hv) + g.bw / 2) / Wd * box.clientWidth)));
  const tip = $derived.by(() => {
    if (hv == null) return '';
    const b = bars[hv], day = `${wd(b.date)} ${lbl(b.date)}`;
    if (b.kind === 'past') return `${day}: ${fmt(b.fell, 1)} mm gefallen`;
    if (b.kind === 'today') return `Heute: ${fmt(b.fell, 1)} mm gefallen, ${fmt(b.fc, 1)} mm erwartet`;
    return `${day}: ${fmt(b.fc, 1)} mm erwartet${b.prob != null ? ` · ${Math.round(b.prob)} % Regenwahrscheinlichkeit` : ''}`;
  });
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const s7 = $derived(sum(s.past.slice(-7).map(p => p.rain)) + s.today.fell);
  const s30 = $derived(sum(s.past.slice(-30).map(p => p.rain)) + s.today.fell);
  const n7 = $derived(s.today.more + sum(s.fut.slice(0, 7).map(f => f.rain)));
  let table = $state(false);
</script>

<div class="stats">
  <div><small>Letzte 7 Tage</small><span><b>{fmt(s7, 1)}</b> mm</span></div>
  <div><small>Letzte 30 Tage</small><span><b>{fmt(s30, 1)}</b> mm</span></div>
  <div><small>Nächste Tage</small><span><b>{fmt(n7, 1)}</b> mm</span></div>
</div>
<div class="chart" bind:this={box}>
  <svg bind:this={svg} viewBox="0 0 {Wd} {Ht}" role="img" aria-label="Niederschlag je Tag, gefallen und vorhergesagt" onpointermove={move} onpointerdown={move} onpointerleave={() => hv = null}>
    {#each g.yt as v}<line x1={L0} x2={Wd - R0} y1={g.Y(v)} y2={g.Y(v)} stroke="var(--line)" stroke-width="1" /><text x={L0 - 6} y={g.Y(v) + 4} text-anchor="end">{fmt(v)}</text>{/each}
    <text x="2" y={T0 - 5}>mm</text>
    {#if ti >= 0}<rect x={g.X(ti)} y={T0} width={g.bw} height={Ht - T0 - B0} fill="var(--fg)" fill-opacity=".06" /><text x={g.X(ti) + g.bw / 2} y={T0 - 5} text-anchor="middle" style="fill:var(--fg)">heute</text>{/if}
    {#each bars as b, i}
      {@const x = g.X(i) + 1}
      {@const w = Math.max(1, g.bw - 2)}
      {@const y0 = g.Y(0)}
      {@const y1 = g.Y(b.fell)}
      {@const y2 = g.Y(b.fell + b.fc)}
      {#if b.fell > 0}<path d={bar(x, w, y0, y1, !b.fc)} fill="var(--rain)" />{/if}
      {#if b.fc > 0}<path d={bar(x, w, b.fell > 0 ? y1 - 2 : y0, y2, true)} fill="var(--rainf)" />{/if}
      {#if showX(i)}<text x={g.X(i) + g.bw / 2} y={Ht - B0 + 15} text-anchor="middle">{i === ti ? wd(b.date) : lbl(b.date)}</text>{/if}
    {/each}
    <line x1={L0} x2={Wd - R0} y1={g.Y(0)} y2={g.Y(0)} stroke="var(--muted)" stroke-width="1" />
    {#if hv != null}<rect x={g.X(hv)} y={T0} width={g.bw} height={Ht - T0 - B0} fill="none" stroke="var(--fg)" stroke-opacity=".5" />{/if}
  </svg>
  {#if hv != null}<div class="tip" style="left:{tipLeft}px">{tip}</div>{/if}
</div>
<div class="nleg"><span><i style="background:var(--rain)"></i>gefallen</span><span><i style="background:var(--rainf)"></i>Vorhersage</span>
  <button class="link" onclick={() => table = !table}>{table ? 'Tabelle ausblenden' : 'Als Tabelle'}</button></div>
{#if table}
  <div class="tblw"><table><thead><tr><th>Tag</th><th class="r">gefallen mm</th><th class="r">erwartet mm</th><th class="r">Wahrsch.</th></tr></thead>
    <tbody>{#each [...bars].reverse() as b}<tr><td>{wd(b.date)} {lbl(b.date)}</td><td class="r num">{b.kind !== 'fut' ? fmt(b.fell, 1) : ''}</td>
      <td class="r num">{b.kind !== 'past' ? fmt(b.fc, 1) : ''}</td><td class="r num">{b.prob != null ? Math.round(b.prob) + ' %' : ''}</td></tr>{/each}</tbody></table></div>
{/if}

<style>
  .stats { display:flex; flex-wrap:wrap; gap:6px 22px; margin-bottom:6px; }
  .stats div { display:flex; flex-direction:column; color:var(--muted); font-size:13px; }
  .stats b { font-size:22px; color:var(--fg); font-weight:650; line-height:1.15; }
  .stats small { font-size:12px; }
  .link { background:none; padding:10px 4px; color:var(--muted); text-decoration:underline; font-size:13px; }
</style>
