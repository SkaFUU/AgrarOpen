<script lang="ts">
  // Kosten je Std. bzw. ha abhängig von der Auslastung, mit Lohnunternehmer-Linie und Zeiger beim Darüberfahren
  import { mcost, type MCalc } from '../core/maschinen';
  import { fmt } from '../fmt';

  let { c, tr }: { c: MCalc; tr: boolean } = $props();
  const Wd = 600, Ht = 230, L0 = 50, R0 = 16, T0 = 14, B0 = 38;
  const niceStep = (v: number) => { const e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; };

  const g = $derived.by(() => {
    const x0 = Math.max(1, c.al * .25), x1 = Math.max(x0 + 1, c.al * 2), lu = !tr && (c.lu ?? 0) > 0 ? c.lu! : 0;
    const raw = Math.max(mcost(c, tr, x0).tot, lu, .01) * 1.08, ys = niceStep(raw / 4), yMax = Math.ceil(raw / ys) * ys;
    const X = (v: number) => L0 + (v - x0) / (x1 - x0) * (Wd - L0 - R0), Y = (v: number) => T0 + (1 - v / yMax) * (Ht - T0 - B0);
    let d = '';
    for (let i = 0; i <= 80; i++) { const v = x0 + (x1 - x0) * i / 80; d += (i ? 'L' : 'M') + X(v).toFixed(1) + ' ' + Y(Math.min(yMax, mcost(c, tr, v).tot)).toFixed(1); }
    const yt: number[] = []; for (let v = 0; v <= yMax + 1e-9; v += ys) yt.push(v);
    const xs = niceStep((x1 - x0) / 5), xt: number[] = []; for (let v = Math.ceil(x0 / xs) * xs; v <= x1; v += xs) xt.push(v);
    const m = mcost(c, tr), be = lu && lu > m.rep ? m.fix / Math.max(.01, lu - m.rep) : null;
    return { x0, x1, X, Y, yMax, d, yt, xt, lu, be:be && be > x0 && be < x1 ? be : null, cur:Math.min(yMax, m.tot) };
  });
  const unit = $derived(tr ? 'Std.' : 'ha');
  let hv = $state<number | null>(null), svg: SVGSVGElement, box = $state<HTMLDivElement>();
  function move(e: PointerEvent) {
    const r = svg.getBoundingClientRect(), sx = (e.clientX - r.left) / r.width * Wd;
    hv = Math.min(g.x1, Math.max(g.x0, g.x0 + (sx - L0) / (Wd - L0 - R0) * (g.x1 - g.x0)));
  }
  const tipLeft = $derived(hv == null || !box ? 0 : Math.min(box.clientWidth - 70, Math.max(70, g.X(hv) / Wd * box.clientWidth)));
</script>

<div class="chart" bind:this={box}>
  <svg bind:this={svg} viewBox="0 0 {Wd} {Ht}" role="img" aria-label="Kosten je {unit} abhängig von der Auslastung" onpointermove={move} onpointerleave={() => hv = null}>
    {#each g.yt as v}<line x1={L0} x2={Wd - R0} y1={g.Y(v)} y2={g.Y(v)} stroke="var(--line)" stroke-width="1" /><text x={L0 - 6} y={g.Y(v) + 4} text-anchor="end">{fmt(v)}</text>{/each}
    {#each g.xt as v}<text x={g.X(v)} y={Ht - B0 + 16} text-anchor="middle">{fmt(v)}</text>{/each}
    <text x={(L0 + Wd - R0) / 2} y={Ht - 6} text-anchor="middle">Auslastung ({unit} je Jahr)</text>
    <text x="12" y={T0 + 4} transform="rotate(-90 12 {T0 + 4})" text-anchor="end">€ je {unit}</text>
    {#if g.lu}
      <line x1={L0} x2={Wd - R0} y1={g.Y(g.lu)} y2={g.Y(g.lu)} stroke="var(--fg)" stroke-opacity=".55" stroke-width="1.5" stroke-dasharray="5 4" />
      <text x={Wd - R0} y={g.Y(g.lu) - 6} text-anchor="end" style="fill:var(--fg)">Lohnunternehmer {fmt(g.lu)} €/ha</text>
      {#if g.be}<line x1={g.X(g.be)} x2={g.X(g.be)} y1={T0} y2={Ht - B0} stroke="var(--muted)" stroke-dasharray="2 3" />{/if}
    {/if}
    <path d={g.d} fill="none" stroke="var(--c-min)" stroke-width="2" stroke-linejoin="round" />
    <circle cx={g.X(c.al)} cy={g.Y(g.cur)} r="5" fill="var(--c-min)" stroke="var(--panel)" stroke-width="2" />
    {#if hv != null}
      <line x1={g.X(hv)} x2={g.X(hv)} y1={T0} y2={Ht - B0} stroke="var(--fg)" stroke-opacity=".4" />
      <circle cx={g.X(hv)} cy={g.Y(Math.min(g.yMax, mcost(c, tr, hv).tot))} r="5" fill="var(--c-min)" stroke="var(--fg)" stroke-width="2" />
    {/if}
    <rect x={L0} y="0" width={Wd - L0 - R0} height={Ht} fill="transparent" />
  </svg>
  {#if hv != null}<div class="tip" style="left:{tipLeft}px">{fmt(hv)} {unit}/Jahr: {fmt(mcost(c, tr, hv).tot, 2)} €/{unit}</div>{/if}
</div>
