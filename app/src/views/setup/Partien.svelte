<script lang="ts">
  // Saatgut-Partien: je Lieferung bzw. Jahr eigene Werte, mit TKG-Rechner (Körner zählen, Proben wiegen) und Keimprobe
  import Icon from '../../lib/ui/Icon.svelte';
  import Erkl from '../../lib/ui/Erkl.svelte';
  import { crop, SEED_CATS, type Product, type SeedCat } from '../../lib/data.svelte';
  import { addLot, deleteLot, update } from '../../lib/actions';
  import { tkgAusProben, keimfaehigkeit } from '../../lib/core/saat';
  import { cropCfg } from '../../lib/wizard.svelte';
  import { seedPrice, varietiesOf, SORTENFINDER } from '../../lib/logic';
  import { MIN_KEIM } from '../../lib/laender/at';
  import { say } from '../../lib/nav.svelte';
  import { bioVorhanden } from '../../lib/bio.svelte';
  import { fmt } from '../../lib/fmt';

  let { p }: { p: Product } = $props();
  // Bio: nur sichtbar, wenn der Betrieb Bio- oder Umstellungsflächen hat
  const bio = $derived(bioVorhanden());
  const HERK = [['bio', 'Bio-Saatgut'], ['umst', 'Umstellungsware'], ['konv', 'konventionell']] as const;
  const SRC: Record<string, string> = { gewogen:'selbst gewogen', Etikett:'laut Etikett', Labor:'Laborwert', geschaetzt:'Keimfähigkeit geschätzt' };
  // Kategorie und Sorte; bei Nachbau die Kosten je kg (Reinigen/Beizen, Nachbaugebühr – Betrag selbst eintragen)
  let cat = $state<SeedCat>('z2'), variety = $state(''), clean = $state<string | number>(''), fee = $state<string | number>('');
  const CATS = (Object.keys(SEED_CATS) as SeedCat[]).filter(k => k !== 'mix');
  const known = $derived(varietiesOf(p.cropId));
  const lotTxt =(l: Product['lots'][number]) => [l.variety, l.cat ? SEED_CATS[l.cat] : null].filter(Boolean).join(' · ');
  const Y = new Date().getFullYear();
  let name = $state(''), src = $state('gewogen'), n = $state(100), w = $state<(string | number)[]>(['', '', '', '']), kn = $state(100), kg = $state<string | number>('');
  let tkgm = $state<string | number>(''), kfm = $state<string | number>('');
  const num = (v: unknown) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(x) ? x : NaN; };
  const tk = $derived(tkgAusProben(w.map(num), n));
  const kf = $derived(String(kg).trim() === '' ? null : keimfaehigkeit(kn, num(kg)));

  async function save() {
    let tkg: number, germ: number, source = src;
    if (src === 'gewogen') {
      if (!tk) { say('Bitte mindestens eine Probe wiegen'); return; }
      tkg = tk.tkg;
      if (kf != null) germ = kf;
      // Nachbau ohne Keimprobe: vorsichtig mit der gesetzlichen Mindestkeimfähigkeit rechnen (und als geschätzt kennzeichnen)
      else if (cat === 'nachbau') { germ = MIN_KEIM[p.cropId ?? ''] ?? 85; source = 'geschaetzt'; }
      else germ = p.lots.find(l => l.id === p.activeLot)?.germ ?? cropCfg(p.cropId ?? '').kf ?? 95;
    } else {
      tkg = num(tkgm); germ = num(kfm);
      if (!(tkg > 0) || !(germ > 0 && germ <= 100)) { say('Bitte TKG und Keimfähigkeit eintragen'); return; }
    }
    const nb = cat === 'nachbau', eur = (v: unknown) => { const x = num(v); return isFinite(x) && x >= 0 ? x : null; };
    const l = { name:name.trim() || (nb ? `Nachbau Ernte ${Y}` : `Partie ${Y}`), year:Y, tkg:Math.round(tkg * 10) / 10, germ:Math.round(germ), source,
      cat, variety:variety.trim() || null, clean:nb ? eur(clean) : null, fee:nb ? eur(fee) : null };
    await addLot(p.id, l);
    name = ''; w = ['', '', '', '']; kg = ''; tkgm = ''; kfm = ''; variety = ''; clean = ''; fee = '';
    say(`Partie gespeichert: TKG ${fmt(l.tkg, 1)} g, Keimfähigkeit ${fmt(l.germ)} %${source === 'geschaetzt' ? ' (geschätzt – Keimprobe empfohlen)' : ''}`);
  }
</script>

<section><h2 class="cap">Partien{p.cropId ? ' · ' + crop(p.cropId).name : ''}</h2>
  <div class="list">
    {#each p.lots as l (l.id)}
      <div class="row"><div class="main"><div class="t1">{l.name}{#if lotTxt(l)} <span class="muted" style="font-weight:400">· {lotTxt(l)}</span>{/if}</div>
        <div class="t2">TKG {fmt(l.tkg, 1)} g · Keimfähigkeit {fmt(l.germ)} % · <span class:warnc={l.source === 'geschaetzt'}>{SRC[l.source] ?? l.source}</span> · {l.year}{l.cat === 'nachbau' && p.unit === 'kg' ? ` · ${fmt(seedPrice(p, l.id), 2)} €/kg` : ''}</div>
        {#if bio}
          <!-- Bio: Herkunft der Partie; konventionelles Saatgut auf Bio-Flächen nur mit Ausnahmegenehmigung -->
          <div class="chips herk">{#each HERK as [k, t]}<button class="chip" class:on={l.herkunft === k} onclick={() => update('seed_lot', l.id, { herkunft:l.herkunft === k ? null : k })}>{t}</button>{/each}</div>
          {#if l.herkunft === 'konv'}
            <div class="frow">
              <label for="ag-nr-{l.id}">Ausnahmegenehmigung Nr.<input id="ag-nr-{l.id}" value={l.ausnahme?.nr ?? ''} placeholder="laut Bescheid"
                onchange={e => update('seed_lot', l.id, { ausnahme:{ nr:e.currentTarget.value.trim(), datum:l.ausnahme?.datum ?? '' } })}></label>
              <label for="ag-dat-{l.id}">vom<input id="ag-dat-{l.id}" type="date" value={l.ausnahme?.datum ?? ''}
                onchange={e => update('seed_lot', l.id, { ausnahme:{ nr:l.ausnahme?.nr ?? '', datum:e.currentTarget.value } })}></label>
            </div>
          {/if}
        {/if}</div>
        <button class="chip" class:on={p.activeLot === l.id} onclick={() => update('product', p.id, { active_lot:l.id })}>{p.activeLot === l.id ? 'Aktiv' : 'Aktiv setzen'}</button>
        <button class="del" onclick={() => deleteLot(p.id, l.id)} aria-label="Partie löschen"><Icon name="trash" cls="s" /></button></div>
    {:else}<div class="row muted">Noch keine Partie. Beim Säen werden die Standardwerte der Kultur verwendet.</div>{/each}
  </div>
  <Erkl kurz="Die aktive Partie gilt beim Säen." klein>Jedes Jahr bzw. jede Lieferung eine eigene Partie anlegen, weil sich TKG und Keimfähigkeit ändern.</Erkl>
</section>

<div class="panel"><h2 class="cap">Neue Partie</h2>
  <label class="lbl" for="tk-name">Bezeichnung</label><input id="tk-name" bind:value={name} placeholder="z. B. Lieferung Herbst {Y} oder Nachbau">
  <div class="lbl">Saatgut</div>
  <div class="chips">{#each CATS as k}<button class="chip" class:on={cat === k} onclick={() => cat = k}>{SEED_CATS[k]}</button>{/each}</div>
  <label class="lbl" for="tk-var">Sorte</label><input id="tk-var" bind:value={variety} placeholder="z. B. Arnold" style="max-width:240px">
  {#if known.length}<div class="chips">{#each known.slice(0, 8) as v}<button class="chip" class:on={variety === v} onclick={() => variety = v}>{v}</button>{/each}</div>{/if}
  <p class="muted" style="font-size:12.5px">Eingetippte Sorten merkt sich die App für {crop(p.cropId ?? '').name}. Beschreibung der Sorten: <a href={SORTENFINDER} target="_blank" rel="noopener">Sortenfinder der AGES</a>.</p>
  {#if cat === 'nachbau'}
    <div class="frow">
      <label for="tk-clean">Reinigen und Beizen (€ je kg)<input id="tk-clean" type="number" inputmode="decimal" step="any" bind:value={clean} placeholder="z. B. 0,08"></label>
      <label for="tk-fee">Nachbaugebühr (€ je kg)<input id="tk-fee" type="number" inputmode="decimal" step="any" bind:value={fee} placeholder="laut Abrechnung"></label>
    </div>
    <p class="muted" style="font-size:12.5px">Kosten je kg = eigener Preis von {crop(p.cropId ?? '').name} ({fmt(crop(p.cropId ?? '').price ?? 0)} €/t, unter Einrichten → Kulturen) + Reinigen/Beizen + Nachbaugebühr. Ohne Keimprobe rechnet die Saatstärke mit der Mindestkeimfähigkeit ({MIN_KEIM[p.cropId ?? ''] ?? 85} %) – eine Keimprobe lohnt sich.</p>
  {/if}
  <div class="lbl">Woher kommen die Werte?</div>
  <div class="chips">{#each Object.entries(SRC).filter(([k]) => k !== 'geschaetzt') as [k, t]}<button class="chip" class:on={src === k} onclick={() => src = k}>{t}</button>{/each}</div>
  {#if src === 'gewogen'}
    <div class="lbl">1. Körner abzählen, je Probe</div>
    <div class="chips">{#each [100, 200, 500, 1000] as x}<button class="chip" class:on={n === x} onclick={() => n = x}>{x} Körner</button>{/each}</div>
    <div class="lbl">2. Jede Probe wiegen (Gramm)</div>
    <div class="frow">{#each w as _, i}<label for="tk-w{i}">Probe {i + 1}<input id="tk-w{i}" type="number" inputmode="decimal" step="any" bind:value={w[i]} placeholder="g"></label>{/each}</div>
    <div class="lbl">3. Keimprobe (wenn gemacht): Körner ausgelegt</div>
    <div class="chips">{#each [50, 100, 200] as x}<button class="chip" class:on={kn === x} onclick={() => kn = x}>{x} Körner</button>{/each}</div>
    <label class="lbl" for="tk-kg">davon gekeimt</label>
    <input id="tk-kg" type="number" inputmode="numeric" bind:value={kg} placeholder="z. B. {Math.round(kn * .94)}" style="max-width:160px">
    {#if tk}
      <div class="bignum">{fmt(tk.tkg, 1)} g <small>TKG aus {tk.proben} {tk.proben === 1 ? 'Probe' : 'Proben'}</small></div>
      {#if tk.abweichung != null}
        <p class={tk.abweichung > 10 ? 'warnc' : 'muted'}>{#if tk.abweichung > 10}<Icon name="warn" cls="s" /> {/if}Proben weichen um {fmt(tk.abweichung, 1)} % ab{tk.abweichung > 10 ? '. Bitte noch eine Probe zählen und wiegen.' : ', das passt.'}</p>
      {:else}<p class="muted">Mit 2 oder mehr Proben wird es genauer.</p>{/if}
      {#if kf != null}<p>Keimfähigkeit <b>{fmt(kf)} %</b></p>{/if}
    {:else}<p class="muted">Gewicht der Proben eintragen, dann erscheint hier das TKG.</p>{/if}
  {:else}
    <div class="frow"><label for="tk-tkgm">TKG (g)<input id="tk-tkgm" type="number" inputmode="decimal" step="any" bind:value={tkgm}></label>
      <label for="tk-kfm">Keimfähigkeit (%)<input id="tk-kfm" type="number" inputmode="decimal" step="any" bind:value={kfm}></label></div>
  {/if}
  <div class="btnrow"><button class="cta sm" onclick={save}><Icon name="check" /> Partie speichern und aktiv setzen</button></div>
</div>
