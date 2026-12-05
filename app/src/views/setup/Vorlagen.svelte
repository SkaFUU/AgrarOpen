<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import Erkl from '../../lib/ui/Erkl.svelte';
  import TypeIcon from '../../lib/ui/TypeIcon.svelte';
  import { data, M, G, Pr } from '../../lib/data.svelte';
  import { deleteTemplate, insert, setSetting } from '../../lib/actions';
  import { uid } from '../../lib/db/client';
  import { TYPES, type TypeKey } from '../../lib/laender/at';
  import { needsP } from '../../lib/wizard.svelte';
  import { say } from '../../lib/nav.svelte';
  import { rateStr } from '../../lib/fmt';

  const typesOn = $derived((data.settings.types ?? Object.keys(TYPES)) as TypeKey[]);
  let name = $state(''), type = $state<TypeKey>('dueng'), machine = $state<string | null>(null), tool = $state<string | null>(null);
  let product = $state<string | null>(null), rate = $state<string | number>('');
  const tools = $derived(data.tools.filter(g => !g.hidden && g.types.includes(type)));
  const prods = $derived(data.products.filter(p => !p.hidden && p.kind === type));
  const p = $derived(Pr(product));

  function desc(t: (typeof data.templates)[number]) {
    const q = Pr(t.productId);
    return [M(t.machineId)?.name, G(t.toolId)?.name, q && t.rate ? `${q.name} ${rateStr(t.rate, q.unit)} ${q.unit}/ha` : null, t.yield ? `${t.yield} t/ha` : null].filter(Boolean).join(' · ');
  }
  const setType = (k: TypeKey) => { type = k; tool = null; product = null; rate = ''; };
  // Arten von Arbeiten, die im Assistenten zur Auswahl stehen (früher unter „Vorschläge“)
  function toggleType(k: string) {
    if (typesOn.includes(k as TypeKey) && typesOn.length < 2) { say('Mindestens eine Art bleibt'); return; }
    setSetting('types', Object.keys(TYPES).filter(x => x === k ? !typesOn.includes(k as TypeKey) : typesOn.includes(x as TypeKey)));
  }

  async function save() {
    if (!name.trim()) { say('Bitte einen Namen für die Vorlage eingeben'); return; }
    if (needsP(type) && !p) { say('Bitte ein Mittel wählen'); return; }
    const r = parseFloat(String(rate).replace(',', '.')) || (p ? p.presets[1] ?? p.presets[0] ?? null : null);
    await insert('template', { id:uid('t'), name:name.trim(), type, machine_id:machine, tool_id:tool, product_id:needsP(type) ? product : null,
      rate:needsP(type) ? r : null, water:type === 'psm' ? 250 : null });
    name = ''; machine = null; tool = null; product = null; rate = '';
    say('Vorlage gespeichert. Sie erscheint am Handy unter „Neue Arbeit“.');
  }
</script>

<section><h2 class="cap">Meine Vorlagen</h2>
  <div class="list">
    {#each data.templates as t (t.id)}
      <div class="row"><TypeIcon type={t.type} />
        <div class="main"><div class="t1">{t.name}</div><div class="t2">{desc(t) || TYPES[t.type as TypeKey]?.n}</div></div>
        <button class="del" onclick={async () => { await deleteTemplate(t.id); say('Vorlage gelöscht'); }} aria-label="Vorlage löschen"><Icon name="trash" cls="s" /></button></div>
    {:else}<div class="row muted">Noch keine Vorlagen.</div>{/each}
  </div>
</section>

<div class="panel"><h2 class="cap">Neue Vorlage</h2>
  <label class="lbl" for="vfn">Name, so wie du es am Handy sehen willst</label><input id="vfn" bind:value={name} placeholder="z. B. 2. Gabe Weizen">
  <div class="lbl">Art der Arbeit</div>
  <div class="chips">{#each typesOn as k}<button class="chip" class:on={type === k} onclick={() => setType(k)}>{TYPES[k].n}</button>{/each}</div>
  <div class="lbl">Traktor</div>
  <div class="chips">{#each data.machines.filter(m => !m.hidden) as m (m.id)}<button class="chip" class:on={machine === m.id} onclick={() => machine = machine === m.id ? null : m.id}>{m.name}</button>{/each}</div>
  <div class="lbl">Gerät</div>
  <div class="chips">{#each (tools.length ? tools : data.tools.filter(g => !g.hidden)) as g (g.id)}<button class="chip" class:on={tool === g.id} onclick={() => tool = tool === g.id ? null : g.id}>{g.name}</button>{/each}</div>
  {#if needsP(type)}
    <div class="lbl">Mittel</div>
    <div class="chips">{#each prods as x (x.id)}<button class="chip" class:on={product === x.id} onclick={() => product = product === x.id ? null : x.id}>{x.name}</button>{:else}<span class="muted">Noch keines angelegt (Betriebsmittel).</span>{/each}</div>
    <label class="lbl" for="vfr">Menge je ha{p ? ' in ' + p.unit : ''}</label>
    <input id="vfr" type="number" inputmode="decimal" min="0" step="any" bind:value={rate} placeholder={p ? String(p.presets[1] ?? '') : ''} style="max-width:160px">
  {/if}
  <div class="btnrow"><button class="cta sm" onclick={save}><Icon name="plus" /> Vorlage speichern</button></div>
</div>

<section><h2 class="cap">Arten von Arbeiten</h2>
  <div class="chips">{#each Object.entries(TYPES) as [k, t]}<button class="chip" class:on={typesOn.includes(k as TypeKey)} onclick={() => toggleType(k)}>{t.n}</button>{/each}</div>
  <Erkl kurz="Nur eingeschaltete Arten stehen zur Wahl." klein>Nur eingeschaltete Arten stehen beim Eintragen unter „Ohne Vorlage“ und hier bei „Art der Arbeit“.</Erkl>
</section>
