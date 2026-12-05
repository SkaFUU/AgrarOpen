<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte';
  import Erkl from '../lib/ui/Erkl.svelte';
  import TypeIcon from '../lib/ui/TypeIcon.svelte';
  import { data, F, M, G, crop, visibleFields, anhangZahl } from '../lib/data.svelte';
  import { measureCost, prodTxt, seasons, warnings, seedOf, SEED_SHORT, varietiesOf, nStatus, ffListe } from '../lib/logic';
  import { setCurrentCrop, setRotation, setRotationSeed, setDiv } from '../lib/actions';
  import KulturWahl from '../lib/ui/KulturWahl.svelte';
  import FfHinweis from '../lib/ui/FfHinweis.svelte';
  import { SEED_CATS, type SeedCat } from '../lib/data.svelte';
  import { nav, go, zurueck } from '../lib/nav.svelte';
  import { openWizard, editMeasure } from '../lib/wizard.svelte';
  import { can } from '../lib/sync/sync.svelte';
  import { planungsjahr } from '../lib/core/duengung';
  import { istPlanText } from '../lib/core/karte';
  import NCard from '../lib/ui/NCard.svelte';
  import Photos from '../lib/ui/Photos.svelte';
  import CoverCard from '../lib/ui/CoverCard.svelte';
  import SoilCard from '../lib/ui/SoilCard.svelte';
  import FieldShape from '../lib/ui/FieldShape.svelte';
  import Fold from '../lib/ui/Fold.svelte';
  import { LAND } from '../lib/laender/index';
  import { fdate, fdt, feur, fha, fmt } from '../lib/fmt';
  import { pachtSicht } from '../lib/pacht';
  import { modul } from '../lib/module';
  import { feldPacht } from '../lib/core/pacht';
  const haOf = (id: string) => F(id)?.ha ?? 0;
  /** Vertragsende mit Jahr (TT.MM.JJJJ) – fdate ließe das Jahr weg */
  const datum = (s: string) => s.split('-').reverse().join('.');

  // fünf Jahre zurück und die kommende Ernte (ab August ist das die Ernte im Folgejahr)
  const NEXT = planungsjahr(), YEARS = [NEXT - 5, NEXT - 4, NEXT - 3, NEXT - 2, NEXT - 1, NEXT];
  const f = $derived(nav.field ? F(nav.field) : undefined);
  const total = $derived(visibleFields().reduce((s, x) => s + x.ha, 0));
  const byCrop = $derived.by(() => {
    const m = new Map<string, number>();
    for (const x of visibleFields()) m.set(x.cur, (m.get(x.cur) ?? 0) + x.ha);
    return [...m].map(([id, ha]) => ({ id, ha, name:crop(id).name, color:crop(id).color })).sort((a, b) => b.ha - a.ha);
  });
  // offene Kultur-Auswahl: 'cur' oder ein Erntejahr
  let pick = $state<string | null>(null);
  $effect(() => { nav.field; pick = null; });

  async function choose(c: string | null) {
    if (!f || !pick) return;
    if (pick === 'cur') { await setCurrentCrop(f.id, c || 'NA'); pick = null; }
    else { const y = +pick; await setRotation(f.id, y, c); pick = y < YEARS[YEARS.length - 1] ? String(y + 1) : null; }
  }
</script>

{#snippet picker(k: string)}
  {@const now = f ? (k === 'cur' ? f.cur : f.rot[+k]) : undefined}
  <KulturWahl titel={k === 'cur' ? 'Was steht jetzt auf dem Feld?' : `Kultur für Ernte ${k}`} jetzt={now} extra={k === 'cur' ? ['ST'] : []}
    leeren={k !== 'cur' && !!now} onWahl={choose} onFertig={() => pick = null}
    hinweise={k !== 'cur' && f ? ffListe(f).filter(h => h.jahr === +k || h.bezugJahr === +k) : []} />
  {#if k !== 'cur' && now && f}
    <!-- ÖPUL: Biodiversitätsfläche laut Mehrfachantrag (kommt sonst mit dem eAMA-Import) -->
    {@const div = /\bDIV\b/.test(f.codes[+k] ?? '')}
    {#if LAND.foerderung}<div class="chips"><button class="chip" class:on={div} onclick={() => setDiv(f.id, +k, !div)}>Biodiversitätsfläche (DIV) {k}</button></div>{/if}
    <!-- womit gesät: aus der Säen-Arbeit, sonst von Hand (für Jahre vor der App) -->
    {@const s = seedOf(f, +k)}
    {#if s?.auto}
      <p class="muted" style="font-size:12.5px">Gesät mit {[s.variety, s.cat ? SEED_CATS[s.cat] : null].filter(Boolean).join(', ')} (laut Säen-Arbeit)</p>
    {:else}
      <div class="lbl">Saatgut für Ernte {k} (wenn bekannt)</div>
      <div class="chips">
        {#each Object.keys(SEED_CATS) as c}<button class="chip" class:on={s?.cat === c} onclick={() => setRotationSeed(f.id, +k, s?.variety ?? null, s?.cat === c ? null : c)}>{SEED_CATS[c as SeedCat]}</button>{/each}
      </div>
      <input value={s?.variety ?? ''} placeholder="Sorte, z. B. Arnold" style="max-width:240px" aria-label="Sorte für Ernte {k}"
        onchange={e => setRotationSeed(f.id, +k, e.currentTarget.value.trim() || null, s?.cat ?? null)}>
      {@const known = varietiesOf(now)}
      {#if known.length}<div class="chips">{#each known.slice(0, 8) as v}<button class="chip" class:on={s?.variety === v} onclick={() => setRotationSeed(f.id, +k, s?.variety === v ? null : v, s?.cat ?? null)}>{v}</button>{/each}</div>{/if}
    {/if}
  {/if}
{/snippet}

{#if f}
  {@const ffAll = ffListe(f)}
  {@const w = ffAll.filter(h => !h.ok)}
  {@const ms =data.measures.filter(m => m.fields.some(x => x.fieldId === f.id))}
  {@const n = nStatus(f)}
  {@const nOk = !!n.c && !n.none}
  <!-- Ist (aus Säen/Ernte bzw. „Kultur jetzt“) und Plan (Fruchtfolge) getrennt -->
  {@const ip = istPlanText(f, NEXT, c => crop(c).name)}
  <!-- zurück dorthin, wo man herkam (Karte mit demselben Schlag gewählt), sonst zur Liste -->
  {@const zu = zurueck(nav.from, f.id)}
  {@const pv = pachtSicht() ? data.pacht.filter(p => p.fields.includes(f.id)) : []}
  <div class="view">
    <div><button class="back" onclick={() => go(zu.view, zu.field)}><Icon name="back" cls="s" /> {zu.label}</button></div>
    <div class="fhead"><FieldShape geom={f.geom} color={crop(f.cur).color} size={52} />
      <div class="main"><h1>{f.name}</h1><div class="muted">{f.nr ?? ''} · {fha(f.ha)} · jetzt: {ip.ist}{ip.plan ? ' · ' + ip.plan : ''}</div></div></div>
    <!-- Pacht: Betriebsführer sieht den Vertrag, alle anderen nur „Pachtfläche bis …“ (ohne Namen und Beträge) -->
    {#if pv.length}
      {#each pv as p (p.id)}<div class="pz muted"><Icon name="contract" cls="s" /><span>Pacht: <b>{p.verpaechter}</b>, {p.ende ? 'bis ' + datum(p.ende) : 'unbefristet'}{p.zins != null ? ', ' + feur(p.zins) + (p.zinsArt === 'ha' ? '/ha' : ' pauschal') : ''}{p.faellig ? ', fällig ' + p.faellig : ''}</span></div>{/each}
    {:else if f.pachtBis && modul('pacht')}
      <div class="pz muted"><Icon name="contract" cls="s" /><span>Pachtfläche {f.pachtBis === 'unbefristet' ? '(unbefristet)' : 'bis ' + datum(f.pachtBis)}</span></div>
    {/if}
    <div class="btnrow">
      {#if can.enter()}<button class="cta sm" onclick={() => openWizard({ field:f.id })}><Icon name="plus" /> Neue Arbeit hier</button>{/if}
      {#if can.setup()}<button onclick={() => pick = pick === 'cur' ? null : 'cur'}><Icon name="seed" cls="s" /> Kultur jetzt</button>{/if}
      {#if f.geom}<button onclick={() => go('karte', f.id)}><Icon name="map" cls="s" /> Auf Karte</button>{/if}
    </div>
    {#if pick === 'cur'}<div class="panel">{@render picker('cur')}</div>{/if}

    <!-- Kurzfassung: das Wichtigste auf einen Blick, Details in den Abschnitten darunter (zuklappbar) -->
    <div class="kv kurz">
      <div><small>Kultur jetzt</small><b class="txt" class:muted={f.cur === 'NA'}>{ip.ist}</b>{#if ip.plan}<span class="muted" style="font-size:12.5px;display:block">{ip.plan}</span>{/if}</div>
      <div><small>Letzte Arbeit</small><b class="txt">{ms[0] ? ms[0].name : '–'}</b>{#if ms[0]}<span class="muted" style="font-size:12.5px">{' · ' + fdate(ms[0].at)}</span>{/if}</div>
      <div><small>N offen · {n.Y}</small><b class:warnc={nOk && n.ueber}>{nOk ? fmt(n.offen) : '–'}</b>{#if nOk}<span class="muted" style="font-size:12.5px">{' kg N/ha'}</span>{/if}</div>
    </div>

    <Fold id="ff" title="Fruchtfolge · Erntejahre" info={w.length ? `${w.length} Hinweis${w.length > 1 ? 'e' : ''}` : ''}>
      <div class="ff">
        {#each YEARS as y}
          {@const c = f.rot[y] ? crop(f.rot[y]) : null}
          {@const s = c ? seedOf(f, y) : null}
          <button class="ffc" class:plan={y === NEXT} class:sel={pick === String(y)} style="--c:{c?.color ?? '#555'}"
            title={c ? c.name + (s ? ` · ${[s.variety, s.cat ? SEED_CATS[s.cat] : null].filter(Boolean).join(', ')}` : '') : 'nicht eingetragen'}
            disabled={!can.setup()} onclick={() => pick = pick === String(y) ? null : String(y)}><span>{y}</span><b>{c?.short ?? '+'}</b>{#if s?.cat}<small>{SEED_SHORT[s.cat]}</small>{/if}</button>
        {/each}
      </div>
      {#if pick && pick !== 'cur'}{@render picker(pick)}{:else}<p class="muted" style="font-size:12.5px">Umrandet: kommende Ernte.{can.setup() ? ' Zum Ändern auf ein Jahr tippen.' : ''}</p>{/if}
      <!-- beim Wählen eines Jahres stehen dessen Hinweise schon im Auswahl-Feld oben -->
      {#each ffAll.filter(h => !(pick && pick !== 'cur' && (h.jahr === +pick || h.bezugJahr === +pick))) as h (h.key)}<FfHinweis {h} />{/each}
    </Fold>

    {#if LAND.begruenung}<Fold id="cover" title="Begrünung / Zwischenfrucht" open={false}>{#key f.id}<CoverCard {f} head={false} />{/key}</Fold>{/if}

    <Fold id="n" title="Düngebedarf Stickstoff" info={nOk ? `offen ${fmt(n.offen)} kg N/ha` : ''} open={false}><NCard {f} /></Fold>

    {#if LAND.boden}<Fold id="boden" title="Boden" open={false}>{#key f.id}<SoilCard {f} head={false} />{/key}</Fold>{/if}

    <Fold id="fotos" title="Fotos" open={false}>{#key f.id}<Photos fieldId={f.id} head={false} />{/key}</Fold>

    <Fold id="kosten" title="Anbau, Kosten und Deckungsbeitrag" open={false}>
      <div class="seasons">
        {#each seasons(f) as s}
          {@const c = crop(s.c)}
          <div class="card"><div class="sh"><i class="sw" style="--c:{c.color}"></i><span>Ernte {s.y} · {c.name}</span><span class="grow"></span>
              <span class="pill" class:ok={s.yld}>{s.yld ? `geerntet ${fmt(s.yld, 1)} t/ha` : 'läuft'}</span></div>
            <div class="kv">
              <div><small>Maschinen</small><b>{feur(s.mach / f.ha)}</b><span class="muted"> /ha</span></div>
              <div><small>Betriebsmittel</small><b>{feur(s.mat / f.ha)}</b><span class="muted"> /ha</span></div>
              {#if s.yld}
                <div><small>Erlös</small><b>{feur(s.rev / f.ha)}</b><span class="muted"> /ha</span></div>
                <div><small>Deckungsbeitrag</small><b class={s.db >= 0 ? 'pos' : 'neg'}>{feur(s.db / f.ha)}</b><span class="muted"> /ha</span></div>
              {/if}
            </div>
            <!-- Pacht als Fixkosten UNTER dem Deckungsbeitrag (zählt nicht in den DB); nur Betriebsführer -->
            {#if pachtSicht()}
              {@const pa = feldPacht(f.id, s.y, data.pacht, haOf)}
              {#if pa.eur}
                <div class="pkost"><span>Pacht {s.y}: <b class="num">{feur(pa.eur / f.ha)}</b><span class="muted"> /ha · {feur(pa.eur)} gesamt</span></span>
                  {#if s.yld}<span>nach Pacht: <b class="num {s.db - pa.eur >= 0 ? 'pos' : 'neg'}">{feur((s.db - pa.eur) / f.ha)}</b><span class="muted"> /ha</span></span>{/if}</div>
                {#each pa.hinweise as h}<div class="muted" style="font-size:12px">{h} – Betrag nach Vertrag</div>{/each}
              {/if}
            {/if}
            {#if s.N || s.P2 || s.K2}<div class="muted num" style="font-size:13px">Gedüngt: {fmt(s.N)} kg N · {fmt(s.P2)} kg P₂O₅ · {fmt(s.K2)} kg K₂O je ha</div>{/if}
            <div class="muted" style="font-size:12px">{s.ms.length} erfasste Arbeiten{s.yld ? ` · Erlös mit Preis ${fmt(c.price)} €/t` : ''}</div>
          </div>
        {:else}<p class="muted">Noch keine Arbeiten auf diesem Schlag.</p>{/each}
      </div>
    </Fold>

    <Fold id="arbeiten" title="Alle Arbeiten auf diesem Schlag" info={ms.length ? `${ms.length} ${ms.length === 1 ? 'Eintrag' : 'Einträge'}` : ''}>
      {#if ms.length}
        <div class="list">
          {#each ms as m (m.id)}
            {@const k = measureCost(m, f.id)}
            <!-- antippen = ändern oder löschen (wenn das Gerät darf) -->
            <button class="row" class:ro={!can.editMeasure(m)} onclick={() => editMeasure(m.id)}><TypeIcon type={m.type} />
              <div class="main"><div class="t1">{m.name}{#if anhangZahl('measure', m.id)}<span class="clip-i" title="{anhangZahl('measure', m.id)} Beleg(e)"><Icon name="clip" cls="s" /></span>{/if}</div><div class="t2">{fdt(m.at)}{prodTxt(m)} · {[M(m.machineId)?.name, G(m.toolId)?.name].filter(Boolean).join(' + ')}{m.enteredBy ? ' · eingetragen von ' + m.enteredBy : ''}</div></div>
              <div class="end">{feur((k.mach + k.mat) / f.ha)}<div class="muted" style="font-size:11.5px">je ha</div></div>
            </button>
          {/each}
        </div>
      {:else}<p class="muted">Noch keine Arbeiten auf diesem Schlag.</p>{/if}
    </Fold>
  </div>
{:else}
  <div class="view">
    <div class="vhead"><h1>Schlagkartei</h1><span class="muted num">{visibleFields().length} Schläge · {fha(total)}</span></div>
    {#if visibleFields().length}
      <!-- Anbau jetzt: Fläche je Kultur auf einen Blick -->
      <div class="panel anbau">
        <div class="abar" role="img" aria-label="Anbau jetzt: {byCrop.map(c => `${c.name} ${fha(c.ha)}`).join(', ')}">
          {#each byCrop as c (c.id)}<i style="flex:{c.ha} 1 0;--c:{c.color}" title="{c.name} · {fha(c.ha)}"></i>{/each}
        </div>
        <div class="nleg">{#each byCrop as c (c.id)}<span><i class="sw" style="--c:{c.color}"></i>{c.name} <b class="num">{fha(c.ha)}</b> <span class="muted num">{fmt(c.ha / total * 100)} %</span></span>{/each}</div>
      </div>
      <div class="list">
        {#each visibleFields() as x (x.id)}
          {@const n = data.measures.filter(m => m.fields.some(y => y.fieldId === x.id)).length}
          <button class="row" onclick={() => go('kartei', x.id)}><FieldShape geom={x.geom} color={crop(x.cur).color} />
            <div class="main"><div class="t1">{x.name}{#if warnings(x).length}<Icon name="warn" cls="s warnc" />{/if}</div><div class="t2">{crop(x.cur).name} · {n} Einträge{x.nr ? ' · ' + x.nr : ''}</div></div>
            <div class="end">{fha(x.ha)}</div>
          </button>
        {/each}
      </div>
    {:else}
      <Erkl kurz="Noch keine Schläge.">Unter Einrichten → Schläge aus einer KML-Datei oder dem eAMA übernehmen oder von Hand anlegen.</Erkl>
      <div class="btnrow"><button class="cta sm" onclick={() => go('setup', 'schlag')}><Icon name="plus" /> Schläge anlegen</button></div>
    {/if}
  </div>
{/if}

<style>
  .anbau { gap:10px; }
  .kurz > div { background:var(--panel); }
  .pz { display:flex; gap:6px; align-items:center; font-size:13.5px; margin-top:-4px; }
  .pkost { font-size:13px; display:flex; flex-wrap:wrap; gap:2px 12px; border-top:1px dashed var(--line); padding-top:6px; }
  .kurz b.txt { font-size:15px; }
  .abar { display:flex; gap:2px; height:14px; border-radius:4px; overflow:hidden; }
  .abar i { display:block; min-width:3px; background:var(--c); }
</style>
