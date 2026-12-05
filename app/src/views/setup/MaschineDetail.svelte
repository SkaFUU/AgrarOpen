<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Erkl from '../../lib/ui/Erkl.svelte';
  import NumRow from '../../lib/ui/NumRow.svelte';
  import CostChart from '../../lib/ui/CostChart.svelte';
  import { data, M, G } from '../../lib/data.svelte';
  import { saveCalc, update } from '../../lib/actions';
  import { stammAendern } from '../../lib/korrektur.svelte';
  import { mcost, breakEven, fromOkl, dieselLh, geraetStart, OKL, type MCalc, type OklIn } from '../../lib/core/maschinen';
  import { OKL_PAUSCHAL, OKL_LINK } from '../../lib/laender/at';
  import { seedCalc } from '../../lib/core/saat';
  import { cropCfg } from '../../lib/wizard.svelte';
  import { say } from '../../lib/nav.svelte';
  import { fmt } from '../../lib/fmt';

  let { id, onBack, edit }: { id: string; onBack: () => void; edit: (kind: 'tr' | 'tool', id: string) => void } = $props();
  const tr = $derived(!!M(id));
  const m = $derived(M(id)), g = $derived(G(id));
  const name = $derived(m?.name ?? g?.name ?? '');

  // Vergleichspreis: ÖKL-Pauschalrichtwert, der zum Gerät passt (nach Name, sonst nach Arbeitsart)
  const paus = $derived(g ? OKL_PAUSCHAL.filter(p => g.types.includes(p.t)) : []);
  const pausFit = (nm: string, types: string[]) => OKL_PAUSCHAL.find(p => nm.toLowerCase().includes(p.n.split(/[ (]/)[0].toLowerCase()))
    ?? OKL_PAUSCHAL.find(p => types.includes(p.t));
  const defaults = (): MCalc => tr ? { kp:120000, rw:12000, nd:12, al:600, zins:OKL.zins, rep:60, vers:1500, diesel:14, dp:1.45, lohn:0 }
    : geraetStart(pausFit(g?.name ?? '', g?.types ?? [])?.v ?? 40);
  // „dpAuto“ (automatischer Dieselpreis, bis 0.1.28) fällt beim nächsten Speichern weg; der Dieselpreis bleibt
  let c = $state<MCalc>(untrack(() => { const { dpAuto:_, ...x } = ((M(id) ?? G(id))?.calc ?? defaults()) as MCalc & { dpAuto?: unknown }; return x; }));
  const save = () => saveCalc(tr ? 'machine' : 'tool', id, $state.snapshot(c));
  const set = (k: Exclude<keyof MCalc, 'okl'>) => (v: number | null) => {
    c[k] = Math.max(k === 'nd' || k === 'al' ? 1 : 0, v ?? 0);
    save();
  };

  // Werte aus den ÖKL-Richtwerten (Online-Richtwerte mit Kundenkonto oder Heft) abschreiben → Rechner rechnet wie der ÖKL
  const haH = $derived(tr ? null : g?.haH || 1);
  let o = $state<OklIn>(untrack(() => c.okl ?? { kp:c.kp, h:tr ? c.al : Math.round(c.al / (G(id)?.haH || 1)), nd:c.nd,
    rf:Math.round(c.rep * 1000 / Math.max(1, c.nd * (tr ? c.al : c.al / (G(id)?.haH || 1)))) / 10, m2:tr ? 20 : 10, bau:'einfach', kw:tr ? 100 : undefined }));
  // Motorleistung in kW oder PS: beide Felder zeigen denselben Wert, das zuletzt eingegebene zählt
  const PS = .73549875;
  const kwSet = (v: number) => o.kw = Math.max(0, Math.round(v * 10) / 10);
  const psOf = (kw?: number) => Math.round((kw ?? 0) / PS);
  const num = (s: string) => { const v = parseFloat(s.replace(',', '.')); return isFinite(v) && v >= 0 ? v : null; };
  const OPAR: [Exclude<keyof OklIn, 'bau' | 'kw'>, string, string, number][] = $derived([
    ['kp', 'Neuwert (Zeile 1)', '€', 1000], ['h', 'Auslastung (Zeile 2)', 'Std. je Jahr', 10], ['nd', 'Nutzungsdauer (Zeile 3)', 'Jahre', 1],
    ['rf', 'Reparaturkostenfaktor', '% je 100 Std.', .5], ['m2', 'Einstellfläche im Unterstand', 'm²', 1]]);
  function oklApply() {
    c = fromOkl($state.snapshot(o), haH, $state.snapshot(c)); save();
    say('Nach ÖKL gerechnet: Restwert 10 %, Zinsen 3,5 %, Versicherung 1 % plus Unterstand' + (tr ? ', Diesel bei mittlerer Motorauslastung.' : '.'));
  }
  const PAR: [Exclude<keyof MCalc, 'okl'>, string, string, number][] = $derived(tr
    ? [['kp', 'Kaufpreis', '€', 1000], ['rw', 'Restwert am Ende', '€', 1000], ['nd', 'Nutzungsdauer', 'Jahre', 1], ['al', 'Auslastung', 'Std. je Jahr', 50],
      ['zins', 'Zinssatz', '%', .5], ['rep', 'Reparaturen über die ganze Nutzung', '% vom Kaufpreis', 5], ['vers', 'Versicherung, Unterstand', '€ je Jahr', 100],
      ['diesel', 'Dieselverbrauch', 'l je Std.', 1], ['dp', 'Dieselpreis', '€ je l', .05], ['lohn', 'Lohnansatz eigene Arbeit', '€ je Std.', 1]]
    : [['kp', 'Kaufpreis', '€', 1000], ['rw', 'Restwert am Ende', '€', 500], ['nd', 'Nutzungsdauer', 'Jahre', 1], ['al', 'Auslastung', 'ha je Jahr', 10],
      ['zins', 'Zinssatz', '%', .5], ['rep', 'Reparaturen über die ganze Nutzung', '% vom Kaufpreis', 5], ['vers', 'Versicherung, Unterstand', '€ je Jahr', 50],
      ['lu', 'Lohnunternehmer zum Vergleich', '€ je ha', 1]]);
  const r = $derived(mcost(c, tr));
  const unit = $derived(tr ? 'Std.' : 'ha');
  const parts = $derived(([['Abschreibung', r.afa], ['Zinsen', r.zi], ['Versicherung, Unterstand', r.vers], ['Reparaturen', r.rep]] as [string, number][])
    .concat(tr ? [['Diesel', r.fuel], ['Lohn', r.lohn]] : []));
  const pmax = $derived(Math.max(...parts.map(p => p[1]), .01));
  const be = $derived(tr ? null : breakEven(c));

  // Schnell rechnen: Kaufpreis → Restwert, Versicherung und Zinsen nach den ÖKL-Annahmen; Art → Diesel (Traktor) bzw. Vergleichspreis (Gerät)
  let genau = $state(untrack(() => !!c.okl));
  const PSK = [75, 100, 130, 180, 250];
  const psNow = $derived(tr && c.diesel ? PSK.reduce((a, b) => Math.abs(dieselLh(b * PS) * OKL.oel - c.diesel!) < Math.abs(dieselLh(a * PS) * OKL.oel - c.diesel!) ? b : a) : null);
  function setPs(ps: number) { c.diesel = Math.round(dieselLh(ps * PS) * OKL.oel * 10) / 10; o.kw = Math.round(ps * PS); save(); }
  function quickKp(v: number | null) {
    const kp = Math.max(0, v ?? 0);
    c.kp = kp; c.rw = Math.round(kp * OKL.rest / 100); c.zins = OKL.zins;
    c.vers = Math.round(kp * OKL.vers / 100 + (tr ? 20 : 10) * OKL.geb.einfach);
    save();
  }

  async function take() {
    const t = Math.round(r.tot * 100) / 100;
    say(`Übernommen: ${fmt(t, 2)} € je ${unit}${unit.endsWith('.') ? '' : '.'} Gilt ab jetzt – gespeicherte Arbeiten behalten ihren Satz.`);
    await stammAendern(tr ? 'm' : 'g', id, tr ? { cost_h:t } : { cost_ha:t });
  }

  // Sämaschine: Einstellung je Kultur
  const seedCrops = $derived(Object.values(data.crops).filter(x => x.active && cropCfg(x.id).k));
  let tc = $state<string | null>(null);
  const sc = $derived(seedCrops.find(x => x.id === tc) ?? seedCrops[0]);
  const ss = $derived.by(() => { if (!g || !sc) return null; const cc = cropCfg(sc.id); return { cc, s:{ rw:cc.rw ?? 12.5, td:cc.td ?? 3, dos:'', ...(g.settings[sc.id] ?? {}) } }; });
  function setSeed(k: 'rw' | 'td' | 'dos', v: number | string | null) {
    if (!g || !sc || !ss || v == null || v === '') return;
    update('tool', g.id, { settings:{ ...g.settings, [sc.id]:{ ...ss.s, [k]:v } } });
  }
</script>

<div class="vhead"><button class="back" onclick={onBack}><Icon name="back" cls="s" /> Alle Maschinen und Geräte</button>
  <div class="btnrow"><button onclick={() => edit(tr ? 'tr' : 'tool', id)}><Icon name="wrench" cls="s" /> Bearbeiten</button></div></div>
<h1>{name}</h1>

{#if g?.contractor}
  <div class="panel"><p class="muted">Lohnarbeit: Hier zählt nur der Preis des Lohnunternehmers je ha.</p>
    <NumRow label="Preis Lohnunternehmer" value={g.costHa} unit="€ je ha" onSet={v => stammAendern('g', g.id, { cost_ha:v ?? 0 })} />
    {#if paus.length}<div class="lbl">ÖKL-Pauschalrichtwert {OKL.jahr} übernehmen (netto, Traktor + Gerät)</div>
      <div class="chips">{#each paus as p (p.n)}<button class="chip" class:on={g.costHa === p.v} onclick={() => stammAendern('g', g.id, { cost_ha:p.v })}>{p.n} · {p.v} €</button>{/each}</div>{/if}</div>
{:else if m && !m.costH && /Lohn/.test(m.name)}
  <div class="panel"><p class="muted">Beim Lohnunternehmer steckt der Traktor im Preis je ha des Geräts.</p></div>
{:else}
  {#if g && g.types.includes('saat') && ss && sc}
    <section><h2 class="cap">Einstellung je Kultur</h2>
      <div class="tabs">{#each seedCrops as x (x.id)}<button class:on={x.id === sc.id} onclick={() => tc = x.id}>{x.name}</button>{/each}</div>
      <div class="panel">
        <div class="crow"><label for="ts-dos">Dosierung / Getriebe</label><input id="ts-dos" style="max-width:260px" value={ss.s.dos} placeholder="z. B. Särad grob, Stellung 42" onchange={e => setSeed('dos', e.currentTarget.value.trim())}></div>
        <NumRow label="Reihenweite" value={ss.s.rw} unit="cm" step={2.5} onSet={v => setSeed('rw', v)} />
        <NumRow label="Ablagetiefe" value={ss.s.td} unit="cm" step={.5} onSet={v => setSeed('td', v)} />
        {#if !ss.cc.eks}
          {@const rate = seedCalc({ k:ss.cc.k!, tkg:ss.cc.tkg ?? 0, kf:ss.cc.kf ?? 95 }).kgha}
          <div class="lbl">Abdrehprobe auf</div>
          <div class="chips">{#each [.01, .025, .05, .1] as x}<button class="chip" class:on={g.sampleHa === x} onclick={() => update('tool', g.id, { sample_ha:g.sampleHa === x ? null : x })}>{fmt(x, 3)} ha</button>{/each}</div>
          {#if g.sampleHa}<p class="num">Sollmenge bei Standard-Saatstärke ({fmt(ss.cc.k)} Körner/m², {fmt(rate)} kg/ha): <b>{fmt(rate * g.sampleHa, 2)} kg</b></p>{/if}
        {/if}
        <p class="muted" style="font-size:12.5px">Diese Werte stehen beim Säen schon drin und werden mit jedem Eintrag gespeichert.</p>
      </div>
    </section>
    <h2 class="cap">Kostensatz</h2>
  {/if}
  <!-- Schnell: nur Art und Kaufpreis, den Rest ergänzen die ÖKL-Annahmen. Alles Weitere unter „Genau rechnen“ -->
  <div class="panel">
    {#if tr}
      <div class="lbl">Art (Motorleistung) – für den Dieselverbrauch</div>
      <div class="chips">{#each PSK as ps}<button class="chip" class:on={psNow === ps} onclick={() => setPs(ps)}>{ps} PS</button>{/each}</div>
    {:else if paus.length}
      <div class="lbl">Art – ÖKL-Pauschalrichtwert {OKL.jahr} zum Vergleich (Traktor + Gerät)</div>
      <div class="chips">{#each paus as p (p.n)}<button class="chip" class:on={c.lu === p.v} onclick={() => set('lu')(p.v)}>{p.n} · {p.v} €</button>{/each}</div>
    {/if}
    <NumRow label="Kaufpreis" value={c.kp} unit="€" step={1000} onSet={quickKp} />
    <div class="bignum">{fmt(r.tot, 2)} € <small>je {unit}</small></div>
    <p class="muted" style="font-size:12.5px">Gerechnet mit {fmt(c.nd)} Jahren, {fmt(c.al)} {unit} im Jahr, Restwert {fmt(c.rw)} €{tr ? `, ${fmt(c.diesel ?? 0, 1)} l Diesel je Std.` : ''} – unter „Genau rechnen“ änderbar.</p>
    {#if !tr && c.lu}<p class="num">{#if be}Ab etwa <b>{fmt(be)} ha im Jahr</b> ist das eigene Gerät günstiger als der Lohnunternehmer ({fmt(c.lu)} €/ha).{:else}Bei {fmt(c.lu)} €/ha ist der Lohnunternehmer immer günstiger.{/if}</p>{/if}
    <div class="btnrow"><button class="cta sm" onclick={take}><Icon name="check" /> {fmt(r.tot, 2)} €/{unit} übernehmen</button></div>
  </div>
  <details class="genau" bind:open={genau}>
  <summary><b>Genau rechnen</b> <span class="muted">· ÖKL-Werte, Nutzungsdauer, Auslastung, Reparaturen{tr ? ', Diesel' : ''}</span></summary>
  <details class="panel okl" open={!c.okl}>
    <summary><b>Werte aus den ÖKL-Richtwerten</b> <span class="muted">– dann rechnet die App genau wie der ÖKL</span></summary>
    <p class="muted" style="font-size:12.5px">Deine Maschine in den ÖKL-Richtwerten {OKL.jahr} suchen (online kostenlos mit Kundenkonto, oder im Heft) und diese Zahlen abschreiben.
      Den Rest ergänzt die App nach den ÖKL-Annahmen: Restwert {OKL.rest} %, Zinsen {String(OKL.zins).replace('.', ',')} %, Versicherung {OKL.vers} % vom Neuwert, Unterstand je m²{tr ? ', Diesel nach Motorleistung' : ''}.</p>
    {#if tr}
      <div class="crow"><span>Motorleistung</span><div class="kwps">
        <div class="mstep"><button onclick={() => kwSet((o.kw ?? 0) - 5)} aria-label="weniger kW">−</button>
          <input type="number" inputmode="decimal" step="any" aria-label="Motorleistung in kW" value={o.kw ?? ''} onchange={e => { const v = num(e.currentTarget.value); if (v != null) kwSet(v); }}>
          <button onclick={() => kwSet((o.kw ?? 0) + 5)} aria-label="mehr kW">+</button><small>kW</small></div>
        <div class="mstep"><button onclick={() => kwSet((psOf(o.kw) - 5) * PS)} aria-label="weniger PS">−</button>
          <input type="number" inputmode="decimal" step="any" aria-label="Motorleistung in PS" value={o.kw ? psOf(o.kw) : ''} onchange={e => { const v = num(e.currentTarget.value); if (v != null) kwSet(v * PS); }}>
          <button onclick={() => kwSet((psOf(o.kw) + 5) * PS)} aria-label="mehr PS">+</button><small>PS</small></div>
      </div></div>
    {/if}
    {#each OPAR as [k, l, u, st] (k)}<NumRow label={l} value={o[k] ?? 0} unit={u} step={st} onSet={v => o[k] = Math.max(k === 'nd' || k === 'h' ? 1 : 0, v ?? 0)} />{/each}
    <div class="crow"><span>Unterstand</span><div class="chips">
      <button class="chip" class:on={o.bau === 'einfach'} onclick={() => o.bau = 'einfach'}>einfach · {String(OKL.geb.einfach).replace('.', ',')} €/m²</button>
      <button class="chip" class:on={o.bau === 'massiv'} onclick={() => o.bau = 'massiv'}>massiv · {String(OKL.geb.massiv).replace('.', ',')} €/m²</button></div></div>
    {#if !tr}<p class="muted" style="font-size:12.5px">ÖKL rechnet je Stunde. Umgerechnet auf ha mit der Flächenleistung des Geräts: {fmt(haH ?? 1, 1)} ha je Std. (unter „Bearbeiten“ änderbar).</p>{/if}
    <div class="btnrow"><button class="cta sm" onclick={oklApply}><Icon name="check" /> Nach ÖKL rechnen</button>
      <a class="btn" href={OKL_LINK} target="_blank" rel="noopener"><Icon name="import" cls="s" /> ÖKL-Richtwerte online</a></div>
  </details>
  <div class="calc">
    <div class="panel">{#each PAR as [k, l, u, st] (k)}<NumRow label={l} value={c[k] ?? 0} unit={u} step={st} onSet={set(k)} />{/each}
    </div>
    <div class="panel"><div class="bignum">{fmt(r.tot, 2)} € <small>je {unit}</small></div>
      <p class="muted">bei {fmt(c.al)} {unit} im Jahr · bisher eingetragen {fmt(tr ? m?.costH : g?.costHa, 2)} €/{unit}</p>
      <div class="comp">{#each parts as [l, v]}<span>{l}</span><span class="b" style="width:{(v / pmax * 100).toFixed(1)}%"></span><span class="v">{fmt(v, 2)} €</span>{/each}</div>
      <h2 class="cap" style="margin-top:6px">Kosten je {unit} nach Auslastung</h2>
      <CostChart {c} {tr} />
      {#if !tr && c.lu}<p class="num">{#if be}Ab etwa <b>{fmt(be)} ha im Jahr</b> ist das eigene Gerät günstiger als der Lohnunternehmer.{:else}Bei diesem Lohnpreis ist der Lohnunternehmer immer günstiger.{/if}</p>{/if}
      <div class="btnrow"><button class="cta sm" onclick={take}><Icon name="check" /> {fmt(r.tot, 2)} €/{unit} übernehmen</button></div>
      <p class="muted" style="font-size:12px">{c.okl ? `Gerechnet nach ÖKL-Richtwerten ${OKL.jahr}, netto ohne USt. und ohne Arbeitszeit.` : 'Beispielwerte zum Ausprobieren – oben die ÖKL-Werte eintragen.'}</p>
    </div>
  </div>
  </details>
{/if}

<style>
  .genau { display:flex; flex-direction:column; gap:12px; }
  .genau > summary { cursor:pointer; padding:10px 14px; background:var(--panel); border-radius:10px; box-shadow:inset 0 0 0 1px var(--line); }
  .genau[open] > summary { margin-bottom:4px; }
  .kwps { display:flex; flex-wrap:wrap; gap:8px 14px; justify-content:flex-end; }
  @media (max-width:600px) { .kwps { justify-content:flex-start; } }
</style>
