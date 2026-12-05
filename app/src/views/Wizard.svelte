<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte';
  import Erkl from '../lib/ui/Erkl.svelte';
  import FieldMap from '../lib/ui/FieldMap.svelte';
  import ZfFragen from '../lib/ui/ZfFragen.svelte';
  import BelegAnhaenge from '../lib/ui/BelegAnhaenge.svelte';
  import { loadWetter, placeOf, weatherAt } from '../lib/wetter.svelte';
  import { data, crop, F, M, G, Pr, T, visibleFields, SEED_CATS, anhangZahl } from '../lib/data.svelte';
  import { belegText } from '../lib/belege';
  import { measureCost, duengeHinweise, ffListe, nStatus, ueberMittel, stufe15, ERTRAGSLAGE_SCHEMA } from '../lib/logic';
  import { erntejahr } from '../lib/core/duengung';
  import { indFor, toUnit } from '../lib/register';
  import { TYPES, type TypeKey } from '../lib/laender/at';
  import { fdate, fdt, feur, fha, fmt, isoDate, nowLocal, rateStr, totStr } from '../lib/fmt';
  import { traktorBehalten, kostensatzFehlt } from '../lib/core/maschinen';
  import {
    W, needsP, sumHa, stepNames, valid, firstInvalid, closeWizard, fromTemplate, fromPlan, withoutTemplate, chooseProduct, chooseTool,
    cropCfg, seedResult, seedStep, seedSet, chooseLot, rememberSeed, saveWizard, deleteMeasure, isCover, coverWarnings, bioMeldungen, bioOffen, stockFor,
    zaehltZu, zaehltWahl, setZaehlt, haOf, haAnders, setHaNeu, planAbweichung, abweichungText, startArbeit
  } from '../lib/wizard.svelte';
  import { auflage } from '../lib/auflagen';
  import { say, go } from '../lib/nav.svelte';
  import { can, sperrText } from '../lib/sync/sync.svelte';
  import { LAND } from '../lib/laender/index';
  const B = LAND.begruenung;
  /** Datum mit Jahr, ohne Wochentag (Fristen liegen oft im Folgejahr) */
  const dmy = (s: string) => s.slice(0, 10).split('-').reverse().join('.');
  // ÖPUL: verträgt sich die Arbeit mit einer Begrünung auf den gewählten Schlägen?
  const cw = $derived(W.step >= 3 ? coverWarnings(W.type, needsP(W.type) ? W.product : null, W.at || nowLocal(), W.fields) : []);
  // Düngerecht (NAPV): gleicher Hinweis auf mehreren Schlägen → eine Zeile
  const dw = $derived.by(() => {
    if (W.step < 3 || W.type !== 'dueng') return [];
    const g = new Map<string, string[]>();
    for (const x of duengeHinweise(W.product, W.rate, W.at || nowLocal(), W.fields)) g.set(x.text, [...(g.get(x.text) ?? []), x.field]);
    return [...g].map(([text, f]) => ({ text, fields:f.length > 3 ? `${f.slice(0, 3).join(', ')} +${f.length - 3}` : f.join(', ') }));
  });

  // Säen: Fruchtfolge mit der neuen Kultur durchspielen – hier ist der Moment, an dem man es noch ändern kann (Empfehlung, keine Pflicht)
  const ffw = $derived.by(() => {
    const cid = W.type === 'saat' && W.step >= 3 ? Pr(W.product)?.cropId : null;
    if (!cid) return [];
    const y = erntejahr(W.at || nowLocal(), crop(cid).winter);
    return W.fields.flatMap(id => { const f = F(id); return f ? ffListe(f, y, { ...f.rot, [y]:cid }).filter(h => h.jahr === y && !h.ok).map(h => ({ name:f.name, text:h.text })) : []; });
  });
  const bw = $derived(W.step >= 3 ? bioMeldungen() : []);
  let whyOpen = $state<string | null>(null);
  let zOpen = $state(false);
  const names = (ids: string[]) => ids.map(id => F(id)?.name).filter(Boolean).join(', ');
  const round = (v: number) => Math.round(v * 100) / 100;
  const used = (id: string) => data.measures.filter(m => m.templateId === id).length;
  const tpls = $derived([...data.templates].sort((a, b) => used(b.id) - used(a.id)));
  const typesOn = $derived((data.settings.types ?? Object.keys(TYPES)) as TypeKey[]);
  const ha = $derived(sumHa(W.fields));
  // Belege (Foto/PDF) der Arbeit: beim Ändern die angehängten, bei einer neuen die vorgemerkten
  const nAnh = $derived(W.edit ? anhangZahl('measure', W.edit) : W.anhaenge.length);
  const p = $derived(Pr(W.product));
  const reach = $derived(firstInvalid());
  let saving = $state(false);
  // Wetter für die gewählten Schläge laden, sobald es um Menge und Zeit geht
  $effect(() => { if (W.step >= 3 && W.fields.length) loadWetter(placeOf(W.fields)); });
  const wx = $derived(W.step >= 3 ? weatherAt(W.at) : null);
  // Zulassung laut Register je Kultur der gewählten Schläge
  const regFit = $derived(p?.reg ? [...new Set(W.fields.map(id => zaehltZu(id).c).filter(c => c && c !== 'NA' && c !== 'ST'))].map(id => {
    const c = crop(id!); return { name:c.name, ind:indFor(p.reg!, c.id, c.grp, c.winter) };
  }) : []);

  function tplDesc(id: string) {
    const t = T(id)!, q = Pr(t.productId);
    return [M(t.machineId)?.name, G(t.toolId)?.name, q && t.rate ? `${q.name} ${rateStr(t.rate, q.unit)} ${q.unit}/ha` : null].filter(Boolean).join(' · ');
  }
  const toggleField = (id: string) => { W.fields = W.fields.includes(id) ? W.fields.filter(x => x !== id) : [...W.fields, id]; };
  const rateStep = (u: string, r: number) => u === 'l' ? .05 : u === 'm³' ? 1 : u === 'Einh.' ? .05 : r >= 1000 ? 100 : 10;
  function bumpRate(dir: number) { if (!p) return; const r = W.rate ?? 0; W.rate = Math.max(0, round(r + dir * rateStep(p.unit, r))); }
  function bumpYield(dir: number) { const st = (W.yield ?? 0) >= 20 ? 1 : .1; W.yield = Math.max(0, Math.round(((W.yield ?? 0) + dir * st) * 10) / 10); }
  const harvestCrop = $derived(W.fields.length ? zaehltZu(W.fields[0]).c ?? 'NA' : 'NA');
  // Ernte auf einem Schlag, der über „mittel“ gedüngt werden durfte (Plan des Erntejahrs)
  const ueberMittelHier = $derived(W.type === 'ernte' && W.fields.some(id => { const f = F(id); return !!f && ueberMittel(nStatus(f, Number((W.at || nowLocal()).slice(0, 4)))); }));

  async function next() {
    if (!valid(W.step)) return;
    // Aus Vorlage oder Auftrag ist Womit und Menge oft schon fertig: nach „Wo“ gleich zu „Prüfen“
    // (Womit/Menge bleiben in der Leiste oben antippbar). Beim Pflanzenschutz nur mit BBCH-Stadium, das gehört in die Aufzeichnung.
    if (W.step === 1 && !W.edit && firstInvalid() === 4 && (W.type !== 'psm' || !!W.bbch)) { W.step = 4; return; }
    if (W.step < 4) { W.step++; return; }
    saving = true;
    if (W.start) { try { await startArbeit(); } finally { saving = false; } return; }   // Bio-Begründung kommt beim „Erledigt“ je Schlag
    if (bioOffen().length) { saving = false; say('Bitte bei den Bio-Warnungen eine Begründung eintragen – sie wird mit der Arbeit gespeichert.'); return; }
    try { await saveWizard(); } finally { saving = false; }
  }
  const back = () => { if (W.step === 0) closeWizard(); else W.step--; };
  // Eigenes Gerät ohne Kostensatz: Hinweis bei den Kosten, Sprung in den Kostenrechner erst nach dem Speichern (sonst wäre der Eintrag weg)
  const ohneSatz = $derived.by(() => { const g = G(W.tool); return g && kostensatzFehlt(g) ? g : null; });
  async function zumRechner() { const id = ohneSatz?.id; await next(); if (id && !W.open) go('setup', 'masch:' + id); }
  const toStep = (s: number) => { if (s <= reach) W.step = s; };
  // schmale Handys: die Schrittleiste scrollt in sich – der aktive Schritt (z. B. „Prüfen“) wird ins Bild gerückt (M2)
  let stepsEl = $state<HTMLElement>();
  $effect(() => {
    const el = stepsEl, b = el?.children[W.step] as HTMLElement | undefined;
    if (!el || !b) return;
    if (b.offsetLeft + b.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = b.offsetLeft + b.offsetWidth - el.clientWidth;
    else if (b.offsetLeft < el.scrollLeft) el.scrollLeft = b.offsetLeft;
  });

  // Kosten und was automatisch mitläuft
  const cost = $derived(W.type ? measureCost({ id:'', at:W.at, type:W.type, name:'', templateId:null, machineId:W.machine, toolId:W.tool,
    productId:needsP(W.type) ? W.product : null, rate:W.rate, water:null, bbch:null, yield:null, hours:W.tool ? null : W.hours, person:null, note:null, weather:null, lot:W.seed?.lot ?? null,
    fields:W.fields.map(id => ({ fieldId:id, cropId:null, ha:haOf(id) })) }) : null);
  const targets = $derived([
    'Arbeitstagebuch', 'Schlagkartei', 'Kosten',
    ...(W.type === 'dueng' ? ['Dünge-Aufzeichnung'] : []), ...(W.type === 'psm' ? ['Pflanzenschutz-Aufzeichnung'] : []),
    ...(W.type === 'saat' ? [isCover(p) ? 'Begrünung' : 'Fruchtfolge'] : []), ...(W.type === 'ernte' ? ['Ertrag und Deckungsbeitrag'] : []),
    ...(p && p.stock != null && needsP(W.type) ? ['Lager'] : [])
  ]);

  const SEEDP = { k:['Körner je m²', ''], tkg:['Tausendkorngewicht', 'g'], kf:['Keimfähigkeit', '%'], rw:['Reihenweite', 'cm'], td:['Ablagetiefe', 'cm'] } as const;
  const SRC: Record<string, string> = { gewogen:'selbst gewogen', Etikett:'laut Etikett', Labor:'Laborwert', geschaetzt:'geschätzt' };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeWizard(); };
</script>

<svelte:window onkeydown={onKey} />

{#snippet tile(on: boolean, icon: string, title: string, desc: string, color: string | null, click: () => void)}
  <button class="tile" class:on style={color ? `--c:${color}` : ''} onclick={click}><Icon name={icon} /><span class="tn">{title}</span>{#if desc}<span class="td">{desc}</span>{/if}</button>
{/snippet}
{#snippet bioBox()}
  <!-- Bio: Warnungen nicht blockierend, aber mit Begründung (wird gespeichert); Hinweise ohne Begründung -->
  {#each bw as m (m.text)}
    <div class="note bion" class:w={m.grund}><Icon name={m.grund ? 'warn' : 'info'} cls="s" />
      <div class="bt"><span>{#if m.grund}<b>Bio:</b>&nbsp;{/if}{m.text}</span>
        {#if m.grund}<input bind:value={W.bioGrund[m.text]} placeholder="Begründung (Pflicht, wird mit der Arbeit gespeichert)" aria-label="Begründung zu: {m.text}">{/if}</div>
      <button class="why" onclick={() => whyOpen = whyOpen === m.text ? null : m.text} aria-expanded={whyOpen === m.text} aria-label="Warum?">ⓘ</button>
    </div>
    {#if whyOpen === m.text}{@render whyBox(m.why)}{/if}
  {/each}
{/snippet}
{#snippet whyBox(id: string)}
  <!-- im Assistenten gleich hier aufklappen (ein Sprung ins Nachschlagewerk würde die Eingabe schließen) -->
  {@const a = auflage(id)}
  {#if a}<div class="panel whyp"><b>{a.thema}</b><p>{a.text}</p><p class="muted" style="font-size:12px">Quelle: {a.quelle} · Stand: {a.stand} · Ohne Gewähr</p>
    <div class="btnrow"><a class="btn" href={a.url} target="_blank" rel="noopener"><span aria-hidden="true">🌐</span> Original öffnen</a></div></div>{/if}
{/snippet}
{#snippet abweichung()}
  <!-- Säen ist Ist: weicht die gesäte Kultur vom Plan ab, wird die Fruchtfolge angepasst – hier sichtbar, bevor gespeichert wird -->
  {#each planAbweichung() as x (x.fieldId)}
    <div class="note w"><Icon name="seed" cls="s" /><span><b>{x.name}:</b> {abweichungText(x)} – Fruchtfolge {x.y} wird angepasst</span></div>
  {/each}
{/snippet}
{#snippet zaehlt()}
  <!-- Zu welcher Kultur die Arbeit zählt: nach Datum und Fruchtfolge, nicht nach dem, was heute am Feld steht. Antippen = von Hand ändern -->
  {@const zs = W.fields.map(id => ({ id, z:zaehltZu(id) }))}
  {@const grp = [...new Set(zs.map(x => x.z.c ? `${crop(x.z.c).name} ${x.z.y}` : 'keine Kultur eingetragen'))]}
  {@const fest = W.type === 'saat' && !!p?.cropId}
  <div class="zt"><Icon name="seed" cls="s" /><span class="grow">zählt zu: <b>{grp.join(' · ')}</b>{#if zs.some(x => x.z.hand)} <span class="muted">(von Hand)</span>{/if}</span>
    {#if !fest && W.fields.length}<button class="chip" onclick={() => zOpen = !zOpen} aria-expanded={zOpen}>{zOpen ? 'Fertig' : 'Ändern'}</button>{/if}</div>
  {#if zOpen && !fest}
    {#each zs as { id, z } (id)}
      <div class="ztf"><span class="muted">{F(id)?.name}</span><div class="chips">
        {#each zaehltWahl(id) as k (k.c + k.y)}<button class="chip" class:on={z.c === k.c && z.y === k.y} onclick={() => setZaehlt(id, k)}>{crop(k.c).name} {k.y}</button>{/each}
        {#if z.hand}<button class="chip" onclick={() => setZaehlt(id, null)}>nach Datum</button>{/if}
      </div></div>
    {/each}
  {/if}
{/snippet}
{#snippet stepper(val: string, unit: string, minus: () => void, plus: () => void)}
  <div class="stepper"><button onclick={minus} aria-label="weniger">−</button><div class="val">{val} <small>{unit}</small></div><button onclick={plus} aria-label="mehr">+</button></div>
{/snippet}
{#snippet seedRow(k: 'tkg' | 'kf' | 'rw' | 'td')}
  {@const s = W.seed!}
  <div class="crow"><label for="sd-{k}">{SEEDP[k][0]}</label>
    <div class="mstep">
      <button onclick={() => seedSet(k, s[k] - seedStep(k, s))} aria-label="{SEEDP[k][0]} weniger">−</button>
      <input id="sd-{k}" type="number" inputmode="decimal" step="any" value={s[k]} onchange={e => seedSet(k, parseFloat(e.currentTarget.value.replace(',', '.')))}>
      <button onclick={() => seedSet(k, s[k] + seedStep(k, s))} aria-label="{SEEDP[k][0]} mehr">+</button><small>{SEEDP[k][1]}</small>
    </div></div>
{/snippet}

<div id="scrim"></div>
<div id="wiz" role="dialog" aria-modal="true" aria-label="Neue Arbeit eintragen">
  <div class="wtop"><button class="x" onclick={closeWizard} aria-label="Abbrechen"><Icon name="close" /></button>
    <div class="steps" bind:this={stepsEl}>
      {#each stepNames() as s, i}
        <button class="st" class:on={i === W.step} class:done={i < reach && i !== W.step} disabled={i > reach} onclick={() => toStep(i)}>{s}</button>
      {/each}
    </div>
  </div>

  <div class="wsum">{#if W.edit}<span class="edit">Arbeit ändern</span>{/if}{#if W.type}
    <span>{W.name || TYPES[W.type].n}</span>
    {#if W.fields.length}<span>{W.fields.length} {W.fields.length === 1 ? 'Schlag' : 'Schläge'} · {fha(ha)}</span>{/if}
    {#if W.machine || W.tool}<span>{[M(W.machine)?.name, G(W.tool)?.name].filter(Boolean).join(' + ')}</span>{/if}
    {#if p && W.rate && needsP(W.type)}<span>{p.name} {rateStr(W.rate, p.unit)} {p.unit}/ha</span>{/if}
  {/if}</div>

  <div class="wbody">
    {#if W.step === 0}
      {#if W.start}<div class="note"><Icon name="info" cls="s" /><span><b>Arbeit starten:</b> Vorlage wählen, Schläge antippen, dann „Starten“. Das legt einen Auftrag an und öffnet den Feld-Modus – dort je Schlag „Erledigt“.</span></div>{/if}
      {#if data.plans.length && !W.start}
        <section><h2 class="cap">Geplant</h2><div class="tiles">
          {#each data.plans as a (a.id)}
            {@const t = T(a.templateId)}
            {#if t}{@render tile(W.plan === a.id, TYPES[t.type as TypeKey].i, t.name, `${names(a.fields)} · ${fdate(a.date + 'T12:00')}`, TYPES[t.type as TypeKey].c, () => fromPlan(a.id))}{/if}
          {/each}
        </div></section>
      {/if}
      <section><h2 class="cap">Meine Vorlagen</h2>
        {#if tpls.length}<div class="tiles">
          {#each tpls as t (t.id)}{@render tile(W.tpl === t.id && !W.plan, TYPES[t.type as TypeKey].i, t.name, tplDesc(t.id), TYPES[t.type as TypeKey].c, () => fromTemplate(t.id))}{/each}
        </div>{:else}<Erkl kurz="Noch keine Vorlagen.">Am PC unter Einrichten anlegen, dann reicht hier ein Tipp.</Erkl>{/if}
      </section>
      {#if !W.start}<section><h2 class="cap">Ohne Vorlage</h2><div class="chips">
        {#each typesOn as k}<button class="chip" class:on={!W.tpl && W.type === k} onclick={() => withoutTemplate(k)}>{TYPES[k].n}</button>{/each}
      </div></section>{/if}

    {:else if W.step === 1}
      {#if W.gps}<div class="note"><Icon name="gps" cls="s" /><span>Per GPS erkannt: <b>{F(W.fields[0])?.name}</b>. Weitere Schläge auf der Karte dazutippen.</span></div>{/if}
      {#if visibleFields().some(f => f.geom)}
        <div class="mapbox wmap"><FieldMap selected={W.fields} onTap={id => { toggleField(id); W.gps = false; }} /></div>
      {:else}
        <div class="note"><Icon name="map" cls="s" /><span>Schläge antippen, mehrere sind möglich. Mit Feldgrenzen (Einrichten → Schläge) geht es auch auf der Karte.</span></div>
      {/if}
      <div class="selbar"><b class="num">{W.fields.length} {W.fields.length === 1 ? 'Schlag' : 'Schläge'} · {fha(ha)}</b>
        {#if W.fields.length}<button class="chip" onclick={() => W.fields = []}>Auswahl leeren</button>{/if}</div>
      <div class="chips">
        {#each visibleFields() as f (f.id)}
          <button class="chip" class:on={W.fields.includes(f.id)} onclick={() => toggleField(f.id)}><i class="sw" style="--c:{crop(f.cur).color}"></i>{f.name} <span class="num">{fmt(f.ha, 2)}</span></button>
        {:else}<p class="muted">Noch keine Schläge angelegt.</p>{/each}
      </div>

    {:else if W.step === 2}
      {@const tl = data.tools.filter(g => !g.hidden && g.types.includes(W.type!))}
      {@const lohn = !!G(W.tool)?.contractor}
      <section><h2 class="cap">Traktor</h2>
        {#if lohn}<p class="muted" style="font-size:12.5px">Lohnunternehmer: Der Traktor steckt im Preis je ha – kein eigener Traktor nötig.</p>{/if}
        <div class="tiles">
        {#each data.machines.filter(m => !m.hidden && traktorBehalten(lohn, m.costH)) as m (m.id)}{@render tile(W.machine === m.id, 'tractor', m.name, m.costH ? fmt(m.costH) + ' €/Std.' : (m.note ?? ''), null, () => W.machine = W.machine === m.id ? null : m.id)}{/each}
      </div></section>
      <section><h2 class="cap">Gerät / Maschine</h2><div class="tiles">
        {#each (tl.length ? tl : data.tools.filter(g => !g.hidden)) as g (g.id)}{@const ty = TYPES[(g.types.includes(W.type!) ? W.type : g.types[0]) as TypeKey]}{@render tile(W.tool === g.id, ty?.i ?? 'implement', g.name, `${fmt(g.haH, 1)} ha/Std. · ${kostensatzFehlt(g) ? 'Kostensatz fehlt' : fmt(g.costHa) + ' €/ha'}`, ty?.c ?? null, () => chooseTool(g.id))}{/each}
      </div></section>
      <section><h2 class="cap">Wer</h2><div class="chips">
        {#each (data.settings.persons ?? []) as x}<button class="chip" class:on={W.person === x} onclick={() => W.person = x}>{x}</button>{/each}
      </div></section>

    {:else if W.step === 3}
      {@render bioBox()}
      <!-- Fruchtfolge gleich oben: hier kann man das Saatgut noch ändern -->
      {@render abweichung()}
      {#each ffw as x}<div class="note"><Icon name="info" cls="s" /><span><b>Fruchtfolge {x.name}:</b> {x.text}</span></div>{/each}
      {#if needsP(W.type)}
        {@const list = data.products.filter(x => !x.hidden && x.kind === W.type)}
        <section><h2 class="cap">{({ dueng:'Dünger', psm:'Pflanzenschutzmittel', saat:'Saatgut' } as Record<string, string>)[W.type!]}</h2>
          {#if list.length}<div class="tiles">
            {#each list as x (x.id)}{@render tile(W.product === x.id, TYPES[W.type!].i, x.name, x.stock == null ? `${fmt(x.price, 2)} €/${x.unit}` : `Lager ${fmt(Math.max(0, x.stock))} ${x.unit}`, TYPES[W.type!].c, () => chooseProduct(x.id))}{/each}
          </div>{:else}<p class="muted">Noch kein passendes Betriebsmittel angelegt.</p>{/if}
        </section>

        {#if p && W.seed}
          {@const s = W.seed}
          {@const cc = cropCfg(s.crop)}
          {@const r = seedResult(s)}
          {@const lot = p.lots.find(l => l.id === s.lot)}
          {@const g = G(W.tool)}
          <section><h2 class="cap">Saatstärke · {crop(s.crop).name}</h2>
            {@render stepper(fmt(s.k, cc.eks ? 1 : 0), cc.eks ? 'Körner/m²' : 'keimf. Körner/m²', () => seedSet('k', s.k - seedStep('k', s)), () => seedSet('k', s.k + seedStep('k', s)))}
            <div class="chips">{#each cc.kpm as x}<button class="chip" class:on={s.k === x} onclick={() => seedSet('k', x)}>{fmt(x, x % 1 ? 1 : 0)}</button>{/each}</div>
            <div class="panel">{@render seedRow('tkg')}{@render seedRow('kf')}</div>
            {#if !lot}
              <div class="note w"><Icon name="warn" cls="s" /><span>Für dieses Saatgut ist keine Partie erfasst. TKG und Keimfähigkeit sind <b>Standardwerte der Kultur</b>. Genauer wird es mit eigenen Werten der Partie.</span></div>
            {:else}
              {#if p.lots.length > 1}<div class="chips">{#each p.lots as l (l.id)}<button class="chip" class:on={l.id === s.lot} onclick={() => chooseLot(l.id)}>{l.name} <span class="num">{fmt(l.tkg, 1)} g</span></button>{/each}</div>{/if}
              {@const old = lot.year < new Date().getFullYear()}
              {@const est = lot.source === 'geschaetzt'}
              <div class="note" class:w={old || est}><Icon name={old || est ? 'warn' : 'seed'} cls="s" /><span>Partie <b>{lot.name}</b>{lot.variety || lot.cat ? ` (${[lot.variety, lot.cat ? SEED_CATS[lot.cat] : null].filter(Boolean).join(', ')})` : ''}: TKG {fmt(lot.tkg, 1)} g, Keimfähigkeit {fmt(lot.germ)} % ({SRC[lot.source] ?? lot.source}).{old ? ` Die Werte sind aus ${lot.year}, bitte prüfen.` : ''}{est ? ' Ohne Keimprobe ist das nur die Mindestkeimfähigkeit – mit einer Keimprobe stimmt die Saatmenge genauer.' : ''}</span></div>
            {/if}
            <div class="bignum">{#if cc.eks}{fmt(r.ein, 2)} <small>Einheiten/ha</small>{:else}{fmt(r.kgha)} <small>kg/ha</small>{/if}</div>
            <p class="muted num">{cc.eks ? `${fmt(r.kha)} Körner/ha · Ablage alle ${fmt(r.abst, 1)} cm bei ${fmt(s.rw, 1)} cm Reihenweite · ` : ''}Gesamt {totStr((W.rate ?? 0) * ha, p.unit)} {p.unit} auf {fha(ha)}{p.stock != null ? ` · Lager danach ${fmt(stockFor(p)! - (W.rate ?? 0) * ha, p.unit === 'Einh.' ? 1 : 0)} ${p.unit}` : ''}</p>
          </section>
          <section><h2 class="cap">Sämaschine{g ? ' · ' + g.name : ''}</h2>
            <div class="panel">{@render seedRow('rw')}{@render seedRow('td')}
              <div class="crow"><label for="sd-dos">Dosierung</label><input id="sd-dos" bind:value={s.dos} placeholder="z. B. Särad grob, Getriebe 42" style="flex:1 1 200px"></div>
              {#if g?.sampleHa && !cc.eks}<div class="crow"><span>Abdrehprobe auf {fmt(g.sampleHa, 3)} ha</span><b class="num">Sollmenge {fmt((W.rate ?? 0) * g.sampleHa, 2)} kg</b></div>{/if}
            </div>
            <div class="btnrow"><button class="chip" onclick={rememberSeed}><Icon name="check" cls="s" /> Als Standard merken</button></div>
          </section>
        {:else if p}
          {@const r = W.rate ?? 0}
          <section><h2 class="cap">Menge je Hektar</h2>
            {@render stepper(rateStr(r, p.unit), p.unit + '/ha', () => bumpRate(-1), () => bumpRate(1))}
            <div class="chips">{#each p.presets as x}<button class="chip" class:on={r === x} onclick={() => W.rate = x}>{rateStr(x, p.unit)} {p.unit}</button>{/each}</div>
            <p class="muted num">Gesamt {totStr(r * ha, p.unit)} {p.unit} auf {fha(ha)}{p.stock != null ? ` · Lager danach ${fmt(stockFor(p)! - r * ha)} ${p.unit}` : ''}</p>
          </section>
          {#if p.stock != null && p.stock - r * ha < 0}
            <div class="note w"><Icon name="warn" cls="s" /><span>Laut Lager ist nicht genug {p.name} da. Du kannst trotzdem speichern, der Bestand wird dann negativ.</span></div>
          {/if}
          {#if W.type === 'saat' && isCover(p) && B}
            <!-- Zwischenfrucht: Förder-Variante (Österreich: ÖPUL) wählen, Komponenten je ha -->
            {@const chk = B.pruefeMischung(p.mix)}
            {#if p.mix.length}<p class="muted num">In den Sack je ha: {p.mix.map(k => `${k.art} ${fmt(r * k.share / 100, 1)} ${p.unit}`).join(' · ')} · gesamt {totStr(r * ha, p.unit)} {p.unit}</p>{/if}
            <section><h2 class="cap">Begrünung · {B.programm}-Variante</h2>
              <div class="chips">
                {#each B.varianten as v}
                  {@const z = B.zeitraum(v.v, Number((W.at || nowLocal()).slice(0, 4)))}
                  <button class="chip" class:on={W.cover === v.v} disabled={!!p.mix.length && !chk.ok.includes(v.v)}
                    title={chk.why[v.v] ?? v.text} onclick={() => W.cover = v.v}>Var. {v.v}{z ? ` · bis ${fdate(z.sowBy + 'T12:00')}` : ''}</button>
                {/each}
                <button class="chip" class:on={W.cover === 0} onclick={() => W.cover = 0}>ohne {B.programm}</button>
              </div>
              {#if W.cover}
                {@const v = B.varianten.find(x => x.v === W.cover)!}
                {@const z = B.zeitraum(v.v, Number((W.at || nowLocal()).slice(0, 4)), (W.at || nowLocal()).slice(0, 10))!}
                {@const late = (W.at || nowLocal()).slice(0, 10) > z.sowBy}
                <div class="note" class:w={late}><Icon name={late ? 'warn' : 'check'} cls="s" /><span>Variante {v.v}: {v.text}. Anbau bis {dmy(z.sowBy)}{#if late}&nbsp;– <b>dieser Termin ist schon vorbei</b>{/if}, Umbruch frühestens {dmy(z.end)}. Bis dahin kein Pflanzenschutz{v.v === 7 ? ' (außer im Raps erlaubte)' : ''}, kein mineralischer Stickstoff.</span></div>
              {/if}
              {#if !p.mix.length}<Erkl kurz="Tipp: Komponenten der Mischung eintragen." klein>Unter Einrichten → Betriebsmittel die Mischung mit ihren Komponenten eintragen, dann prüft die App, welche Varianten passen.</Erkl>{/if}
            </section>
          {/if}
          {#if W.type === 'saat' && isCover(p) && LAND.nRegeln?.zwischenfrucht}
            <!-- Zwischenfrucht als Vorfrucht der nächsten Kultur (NAPV Anlage 3 Abschnitt III) -->
            <section><h2 class="cap">Zwischenfrucht als Vorfrucht</h2>
              <ZfFragen leg={W.zf.leg} genutzt={W.zf.genutzt} onSet={(l, g) => W.zf = { leg:l, genutzt:g }} />
            </section>
          {/if}
          {#if W.type === 'psm'}
            <div class="note"><Icon name="doc" cls="s" /><span>Reg.-Nr. <b>{p.regNr ?? '–'}</b> · Wartezeit {p.waiting ?? '–'} · {p.conditions ?? 'keine Auflagen eingetragen'}</span></div>
            {#if p.reg}
              {#each regFit as f}
                {#if f.ind.length}
                  {@const top = Math.max(...f.ind.map(i => toUnit(i.rate, i.unit)?.v ?? 0))}
                  <div class="note" class:w={r > top && top > 0}><Icon name={r > top && top > 0 ? 'warn' : 'check'} cls="s" /><span><b>{f.name}</b>: {f.ind.map(i =>
                    `${i.rateTxt}${i.water ? `, Wasser ${i.water[0]}–${i.water[1]} l` : ''}${i.bbch ? `, BBCH ${i.bbch[0]}–${i.bbch[1]}` : ''}${i.max ? `, höchstens ${i.max}×` : ''}${i.phi.length ? `, Wartezeit ${i.phi.join('/')}` : ''}`).filter((x, k, a) => a.indexOf(x) === k).join(' · ')}{r > top && top > 0 ? ' – deine Menge liegt über der zugelassenen!' : ''}</span></div>
                {:else}
                  <div class="note w"><Icon name="warn" cls="s" /><span>Für <b>{f.name}</b> keine passende Zulassung im Register gefunden – bitte Gebrauchsanweisung prüfen.</span></div>
                {/if}
              {/each}
            {/if}
            <section><h2 class="cap">Entwicklungsstadium (BBCH)</h2><div class="chips">
              {#each (data.settings.bbch ?? []) as b}<button class="chip" class:on={W.bbch === b} onclick={() => W.bbch = b}>{b}</button>{/each}
            </div></section>
            <section><h2 class="cap">Wassermenge</h2><div class="chips">
              {#each (data.settings.water ?? []) as x}<button class="chip" class:on={W.water === x} onclick={() => W.water = x}>{x} l/ha</button>{/each}
            </div></section>
            {#if wx}
              <div class="note" class:w={wx.r.level > 0}><Icon name={['check', 'warn', 'close'][wx.r.level]} cls="s" />
                <span>Spritzwetter zur gewählten Zeit: <b>{['gut', 'bedingt', 'nicht spritzen'][wx.r.level]}</b> · Wind {fmt(wx.wind, 1)} m/s, Böen {fmt(wx.gust, 1)}, {fmt(wx.temp)} °C, {fmt(wx.rh)} %{wx.r.why.length ? ' – ' + wx.r.why.join(', ') : ''}. Wird mit der Arbeit gespeichert.</span></div>
            {/if}
          {/if}
        {/if}
      {:else if W.type === 'ernte'}
        <section><h2 class="cap">Ertrag{harvestCrop !== 'NA' && harvestCrop !== 'ST' ? ' · ' + crop(harvestCrop).name : ''}</h2>
          {#if !W.mengeFolgt}
            {@render stepper(fmt(W.yield ?? 0, 1), 't/ha', () => bumpYield(-1), () => bumpYield(1))}
            <div class="chips">{#each cropCfg(harvestCrop).yld as x}<button class="chip" class:on={W.yield === x} onclick={() => W.yield = x}>{fmt(x, 1)} t</button>{/each}</div>
            <p class="muted num">Gesamt {fmt((W.yield ?? 0) * ha, 1)} t auf {fha(ha)}</p>
          {/if}
          <!-- Menge folgt: Ernte (Datum) gilt sofort, die Menge wird später eingetragen – Aufgabe auf „Heute“ -->
          <div class="chips"><button class="chip" class:on={W.mengeFolgt} onclick={() => W.mengeFolgt = !W.mengeFolgt}>{#if W.mengeFolgt}<Icon name="check" cls="s" />{/if} Menge folgt (Wiegeschein kommt noch)</button></div>
          {#if W.mengeFolgt}<Erkl kurz="Menge später nachtragen (Aufgabe auf „Heute“)." klein>Die Ernte zählt ab dem Erntetag. Die Menge trägst du nach, sobald der Wiegeschein da ist – auf „Heute“ steht dafür eine Aufgabe.</Erkl>{/if}
        </section>
        <!-- NAPV § 8 Abs. 1 Z 6: bei Düngung über „mittel“ Erntemenge mit Wiegebeleg bzw. (Silo-)Kubatur -->
        <section><label class="cap" for="wbeleg">Wiegeschein / Beleg (optional)</label>
          <input id="wbeleg" bind:value={W.beleg} disabled={!stufe15()} placeholder={stufe15() ? 'z. B. Wiegeschein 4711 oder Silo 12 × 30 × 2,5 m' : sperrText(ERTRAGSLAGE_SCHEMA) ?? ''}>
          {#if ueberMittelHier}<p class="muted" style="font-size:12.5px">Gedüngt über „mittel“: Erntemenge mit Wiegebeleg aufzeichnen (NAPV § 8 Abs. 1 Z 6).</p>{/if}
          <!-- Wiegeschein als Foto oder PDF: neue Arbeit → mit dem Speichern, beim Ändern gleich -->
          <div style="margin-top:8px"><BelegAnhaenge tbl="measure" refId={W.edit} bind:pending={W.anhaenge} darf={can.enter()} /></div></section>
      {/if}

      {@const tw = G(W.tool)}
      <section><h2 class="cap">Wann</h2>
        <div class="chips">
          <button class="chip" onclick={() => W.at = nowLocal()}>Jetzt</button>
          <button class="chip" class:on={W.at === isoDate(0) + 'T07:00'} onclick={() => W.at = isoDate(0) + 'T07:00'}>Heute früh</button>
          <button class="chip" class:on={W.at === isoDate(-1) + 'T07:00'} onclick={() => W.at = isoDate(-1) + 'T07:00'}>Gestern</button>
        </div>
        <input type="datetime-local" bind:value={W.at} aria-label="Datum und Uhrzeit">
        {@render zaehlt()}
        {#if tw}<p class="muted"><Icon name="clock" cls="s" /> ca. {fmt(ha / tw.haH, 1)} Std. Arbeitszeit, berechnet aus der Flächenleistung des Geräts</p>{/if}
      </section>
      {#if !tw}
        <section><h2 class="cap">Arbeitszeit</h2>
          {@render stepper(fmt(W.hours ?? 0, 1), 'Std.', () => W.hours = Math.max(0, round((W.hours ?? 0) - .5)), () => W.hours = round((W.hours ?? 0) + .5))}
          <div class="chips">{#each [.5, 1, 2, 3, 4, 6, 8] as x}<button class="chip" class:on={W.hours === x} onclick={() => W.hours = x}>{fmt(x, x % 1 ? 1 : 0)} Std.</button>{/each}</div>
          <Erkl kurz="Stunden zählen für die Traktorkosten." klein>Ohne Gerät gibt es keine Flächenleistung – darum die Stunden hier eintragen.</Erkl>
        </section>
      {/if}
      {#each cw as x}<div class="note w"><Icon name="warn" cls="s" /><span class="grow"><b>Begrünung ({B?.programm}) auf {x.field}:</b> {x.text}.</span>
        <button class="why" onclick={() => whyOpen = whyOpen === 'cw' + x.text ? null : 'cw' + x.text} aria-label="Warum?">ⓘ</button></div>
        {#if whyOpen === 'cw' + x.text}{@render whyBox('oepul-begruenung')}{/if}{/each}
      {#each dw as x}<div class="note w"><Icon name="warn" cls="s" /><span class="grow"><b>{x.fields}:</b> {x.text}</span>
        <button class="why" onclick={() => whyOpen = whyOpen === 'dw' + x.text ? null : 'dw' + x.text} aria-label="Warum?">ⓘ</button></div>
        {#if whyOpen === 'dw' + x.text}{@render whyBox('napv')}{/if}{/each}
      <section><label class="cap" for="wnote">Notiz (optional)</label><input id="wnote" bind:value={W.note} placeholder="z. B. Wind schwach, Boden abgetrocknet"></section>

    {:else}
      {@const s = W.seed}
      <div class="list">
        <button class="row" onclick={() => toStep(0)}><div class="main"><div class="t2">Arbeit</div><div class="t1" style="font-weight:500">{W.name || TYPES[W.type!].n}</div></div><span class="muted">Ändern</span></button>
        <button class="row" onclick={() => toStep(1)}><div class="main"><div class="t2">Schläge</div><div class="t1" style="font-weight:500">{names(W.fields)} · {fha(ha)}</div></div><span class="muted">Ändern</span></button>
        <button class="row" onclick={() => toStep(2)}><div class="main"><div class="t2">Traktor und Gerät</div><div class="t1" style="font-weight:500">{[M(W.machine)?.name, G(W.tool)?.name].filter(Boolean).join(' + ') || '–'}</div></div><span class="muted">Ändern</span></button>
        {#if p && needsP(W.type)}
          <button class="row" onclick={() => toStep(3)}><div class="main"><div class="t2">{W.type === 'saat' ? 'Saatgut' : 'Mittel'}</div>
            <div class="t1" style="font-weight:500">{p.name} · {rateStr(W.rate ?? 0, p.unit)} {p.unit}/ha · gesamt {totStr((W.rate ?? 0) * ha, p.unit)} {p.unit}{W.type === 'psm' ? ` · BBCH ${W.bbch || '–'} · ${W.water || '–'} l Wasser/ha` : ''}</div></div><span class="muted">Ändern</span></button>
        {/if}
        {#if s && W.type === 'saat'}
          <button class="row" onclick={() => toStep(3)}><div class="main"><div class="t2">Saatstärke und Sämaschine</div>
            <div class="t1" style="font-weight:500">{fmt(s.k, s.k % 1 ? 1 : 0)} Körner/m² · TKG {fmt(s.tkg, s.tkg % 1 ? 1 : 0)} g · Keimf. {fmt(s.kf)} % · Reihe {fmt(s.rw, 1)} cm · {fmt(s.td, 1)} cm tief{s.dos ? ' · ' + s.dos : ''}</div></div><span class="muted">Ändern</span></button>
        {/if}
        {#if W.type === 'ernte'}
          <button class="row" onclick={() => toStep(3)}><div class="main"><div class="t2">Ertrag</div><div class="t1" style="font-weight:500">{W.mengeFolgt ? 'Menge folgt' : `${fmt(W.yield, 1)} t/ha · gesamt ${fmt((W.yield ?? 0) * ha, 1)} t`}{#if W.beleg.trim() || nAnh}{' · Beleg ' + belegText(W.beleg.trim(), nAnh)}{/if}</div></div><span class="muted">Ändern</span></button>
        {/if}
        {#if !W.start}<!-- Starten: Zeit und Wer kommen beim „Erledigt“ je Schlag -->
          <button class="row" onclick={() => toStep(3)}><div class="main"><div class="t2">Zeitpunkt</div><div class="t1" style="font-weight:500">{fdt(W.at || nowLocal())}{W.note ? ' · ' + W.note : ''}</div></div><span class="muted">Ändern</span></button>
          <button class="row" onclick={() => toStep(2)}><div class="main"><div class="t2">Wer</div><div class="t1" style="font-weight:500">{W.person}</div></div><span class="muted">Ändern</span></button>
        {/if}
      </div>
      {#if !W.start}{@render zaehlt()}{/if}
      <!-- beim Ändern bleibt die Fläche vom Tag der Arbeit; nur ausdrücklich die von heute übernehmen -->
      {#each haAnders() as id (id)}
        {@const neu = W.haNeu.includes(id)}
        <div class="zt"><Icon name="info" cls="s" /><span class="grow">{F(id)?.name}: in der Arbeit <b>{fha(W.alt[id].ha)}</b>, der Schlag hat heute {fha(F(id)?.ha ?? 0)}{neu ? ' – wird übernommen' : ''}</span>
          <button class="chip" onclick={() => setHaNeu(id, !neu)}>{neu ? 'Fläche behalten' : 'Fläche von heute'}</button></div>
      {/each}
      {#each cw as x}<div class="note w"><Icon name="warn" cls="s" /><span class="grow"><b>Begrünung ({B?.programm}) auf {x.field}:</b> {x.text}.</span>
        <button class="why" onclick={() => whyOpen = whyOpen === 'cw' + x.text ? null : 'cw' + x.text} aria-label="Warum?">ⓘ</button></div>
        {#if whyOpen === 'cw' + x.text}{@render whyBox('oepul-begruenung')}{/if}{/each}
      {#each dw as x}<div class="note w"><Icon name="warn" cls="s" /><span class="grow"><b>{x.fields}:</b> {x.text}</span>
        <button class="why" onclick={() => whyOpen = whyOpen === 'dw' + x.text ? null : 'dw' + x.text} aria-label="Warum?">ⓘ</button></div>
        {#if whyOpen === 'dw' + x.text}{@render whyBox('napv')}{/if}{/each}
      {@render abweichung()}
      {#each ffw as x}<div class="note"><Icon name="info" cls="s" /><span><b>Fruchtfolge {x.name}:</b> {x.text}</span></div>{/each}
      {#if W.start}{#each bw as m (m.text)}<div class="note" class:w={m.grund}><Icon name={m.grund ? 'warn' : 'info'} cls="s" /><span>{#if m.grund}<b>Bio:</b>&nbsp;{/if}{m.text}{m.grund ? ' Die Begründung kommt beim „Erledigt“.' : ''}</span></div>{/each}
      {:else}{@render bioBox()}{/if}
      {#if dw.length}<p class="muted" style="font-size:12px">Nicht geprüft: gefrorener, schneebedeckter oder wassergesättigter Boden und Abstände zu Gewässern.</p>{/if}
      {#if W.start}
        <!-- Starten legt nur den Auftrag an; eingetragen wird je Schlag beim „Erledigt“ im Feld-Modus -->
        <div class="note"><Icon name="info" cls="s" /><span><b>„Starten“ trägt noch nichts ein.</b> Es legt einen Auftrag an (auch am PC sichtbar) und öffnet den Feld-Modus.
          Dort je Schlag „Erledigt“ – erst dann kommen Zeit, Wetter und Lager dazu. Traktor und Gerät kommen aus der Vorlage.</span></div>
      {:else if cost}
        <section><h2 class="cap">Kosten dieser Arbeit</h2><div class="kv">
          <div><small>Maschinen</small><b>{feur(cost.mach)}</b></div><div><small>Betriebsmittel</small><b>{feur(cost.mat)}</b></div>
          <div><small>Summe</small><b>{feur(cost.mach + cost.mat)}</b></div><div><small>je ha</small><b>{feur(ha ? (cost.mach + cost.mat) / ha : 0)}</b></div>
        </div>
        {#if ohneSatz}
          <!-- gerechnet wird mit 0: sichtbar machen; antippen = speichern und den Kostenrechner des Geräts öffnen (nur wer einrichten darf) -->
          {#if can.setup()}<button class="note w fehlt" onclick={zumRechner} disabled={saving}><Icon name="warn" cls="s" /><span>Gerätekosten nicht enthalten – Kostensatz fehlt ({ohneSatz.name}).
            <small class="muted">Antippen: speichern und Kostenrechner öffnen</small></span></button>
          {:else}<div class="note w"><Icon name="warn" cls="s" /><span>Gerätekosten nicht enthalten – Kostensatz fehlt ({ohneSatz.name}).</span></div>{/if}
        {/if}</section>
      {/if}
      {#if !W.start}<section><h2 class="cap">Wird automatisch eingetragen in</h2><div class="chips">
        {#each targets as x}<span class="chip done"><Icon name="check" cls="s" />{x}</span>{/each}
      </div></section>{/if}
    {/if}
  </div>

  <div class="wfoot">
    <button onclick={back}>{W.step === 0 ? 'Abbrechen' : 'Zurück'}</button>
    <!-- Löschen ohne Rückfrage: danach 6 Sekunden „Rückgängig“ -->
    {#if W.edit && W.step === 4}<button onclick={async () => { saving = true; try { await deleteMeasure(); } finally { saving = false; } }} disabled={saving} aria-label="Arbeit löschen" class="del" title="Arbeit löschen"><Icon name="trash" /><span class="lbl">Löschen</span></button>{/if}
    <button class="go" onclick={next} disabled={!valid(W.step) || saving}>{#if W.step === 4}<Icon name="check" />{saving ? (W.start ? 'Startet …' : 'Speichert …') : W.start ? 'Starten' : W.edit ? 'Änderung speichern' : 'Speichern'}{:else}Weiter{/if}</button>
  </div>
</div>

<style>
  .bion { align-items:flex-start; }
  .bt { flex:1; min-width:0; display:flex; flex-direction:column; gap:6px; }
  .grow { flex:1; min-width:0; }
  .zt { display:flex; align-items:center; gap:8px; font-size:14px; }
  .zt .chip { flex:none; padding:7px 12px; font-size:13px; }
  .ztf { display:flex; flex-direction:column; gap:4px; font-size:13px; }
  .whyp { gap:6px; font-size:13.5px; margin-top:-4px; }
  .whyp p { margin:0; }
  .fehlt { width:100%; margin-top:10px; text-align:left; font:inherit; color:inherit; cursor:pointer; }
  .fehlt small { display:block; margin-top:2px; }
</style>
