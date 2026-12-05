<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import TypeIcon from '../../lib/ui/TypeIcon.svelte';
  import { data, F, T, visibleFields } from '../../lib/data.svelte';
  import { addPlan, remove } from '../../lib/actions';
  import { say } from '../../lib/nav.svelte';
  import { fdate, fha, fmt, isoDate } from '../../lib/fmt';

  // Auf Heute als Fenster geöffnet (onClose) – nach dem Anlegen schließt es; „Offene Aufträge“ zum Löschen bleibt darunter
  let { onClose }: { onClose?: () => void } = $props();
  let tpl = $state<string | null>(null), fields = $state<string[]>([]), date = $state(isoDate(1)), note = $state('');
  const names = (ids: string[]) => ids.map(id => F(id)?.name).filter(Boolean).join(', ');
  const area = (ids: string[]) => ids.reduce((s, id) => s + (F(id)?.ha ?? 0), 0);

  async function save() {
    if (!tpl || !fields.length) { say('Bitte Arbeit und mindestens einen Schlag wählen'); return; }
    await addPlan({ templateId:tpl, fields, date:date || isoDate(1), note:note.trim() });
    tpl = null; fields = []; date = isoDate(1); note = '';
    say('Auftrag angelegt. Er steht jetzt auf „Heute“ unter Arbeiten.');
    onClose?.();
  }
</script>

<div class="panel"><h2 class="cap">Neuer Auftrag</h2>
  <div class="lbl">Was soll gemacht werden?</div>
  {#if data.templates.length}
    <div class="chips">{#each data.templates as t (t.id)}<button class="chip" class:on={tpl === t.id} onclick={() => tpl = tpl === t.id ? null : t.id}>{t.name}</button>{/each}</div>
  {:else}<p class="muted">Zuerst unter Einrichten → Vorlagen eine Arbeit anlegen.</p>{/if}
  <div class="lbl">Auf welchen Schlägen?</div>
  <div class="chips">{#each visibleFields() as f (f.id)}<button class="chip" class:on={fields.includes(f.id)} onclick={() => fields = fields.includes(f.id) ? fields.filter(x => x !== f.id) : [...fields, f.id]}>{f.name} <span class="num">{fmt(f.ha, 2)}</span></button>{/each}</div>
  <div class="frow"><label for="pfd">Wann<input type="date" id="pfd" bind:value={date}></label>
    <label for="pfn">Hinweis für den Fahrer<input id="pfn" bind:value={note} placeholder="z. B. erst nach dem Regen"></label></div>
  <div class="btnrow"><button class="cta sm" onclick={save}><Icon name="plus" /> Auftrag anlegen</button>
    {#if onClose}<button onclick={onClose}>Schließen</button>{/if}</div>
</div>

<section><h2 class="cap">Offene Aufträge</h2>
  <div class="list">
    {#each data.plans as a (a.id)}
      {@const t = T(a.templateId)}
      <div class="row"><TypeIcon type={t?.type ?? 'sonst'} />
        <div class="main"><div class="t1">{t?.name ?? '?'}</div><div class="t2">{names(a.fields)} · {fha(area(a.fields))} · {fdate(a.date + 'T12:00')}{a.note ? ' · ' + a.note : ''}</div></div>
        <button class="del" onclick={async () => { await remove('plan', a.id); say('Auftrag gelöscht'); }} aria-label="Auftrag löschen"><Icon name="trash" cls="s" /></button></div>
    {:else}<div class="row muted">Keine offenen Aufträge.</div>{/each}
  </div>
</section>
