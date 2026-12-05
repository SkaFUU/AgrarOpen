<script lang="ts">
  // Einrichten → Pacht (nur Betriebsführer): Verträge mit Verpächter, Laufzeit, Pachtzins und Schlägen.
  // Rechenregeln in lib/core/pacht.ts. Keine Rechtsprüfung – Fristen und Beträge laut Vertrag trägt der Nutzer ein.
  import Icon from '../../lib/ui/Icon.svelte';
  import Erkl from '../../lib/ui/Erkl.svelte';
  import { data, F } from '../../lib/data.svelte';
  import { savePacht, deletePacht, PACHT_SCHEMA } from '../../lib/pacht';
  import { jahresbetrag, schlagHa, flaechenHinweis, erinnerung, type Pacht } from '../../lib/core/pacht';
  import { sperrText } from '../../lib/sync/sync.svelte';
  import { say } from '../../lib/nav.svelte';
  import { feur, fha, fmt, isoDate } from '../../lib/fmt';

  const haOf = (id: string) => F(id)?.ha ?? 0;
  const heute = isoDate(0);
  const dmy = (s: string | null) => s ? s.split('-').reverse().join('.') : '';
  const gesperrt = $derived(sperrText(PACHT_SCHEMA));
  type Form = { id: string | null; verpaechter: string; kontakt: string; grundstuecke: string; flaecheHa: string | number; beginn: string; ende: string;
    kuendigung: string | number; zinsArt: 'ha' | 'pauschal'; zins: string | number; faellig: string; notiz: string; fields: string[] };
  let form = $state<Form | null>(null), ask = $state(false), busy = $state(false);
  const num = (v: unknown) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(x) ? x : null; };
  const neu = (): Form => ({ id:null, verpaechter:'', kontakt:'', grundstuecke:'', flaecheHa:'', beginn:'', ende:'', kuendigung:'', zinsArt:'ha', zins:'', faellig:'', notiz:'', fields:[] });
  const aus = (p: Pacht): Form => ({ id:p.id, verpaechter:p.verpaechter, kontakt:p.kontakt ?? '', grundstuecke:p.grundstuecke ?? '', flaecheHa:p.flaecheHa ?? '',
    beginn:p.beginn ?? '', ende:p.ende ?? '', kuendigung:p.kuendigungMonate ?? '', zinsArt:p.zinsArt, zins:p.zins ?? '', faellig:p.faellig ?? '', notiz:p.notiz ?? '', fields:[...p.fields] });
  // Vorschau: so wie gespeichert würde
  const vorschau = $derived.by((): Pacht | null => form && ({ id:form.id ?? '', verpaechter:form.verpaechter, kontakt:null, grundstuecke:null, flaecheHa:num(form.flaecheHa),
    beginn:form.beginn || null, ende:form.ende || null, kuendigungMonate:num(form.kuendigung), zinsArt:form.zinsArt, zins:num(form.zins), faellig:null, notiz:null, fields:form.fields }));
  // Schläge zur Auswahl: sichtbare und alle, die der Vertrag schon hat (auch ausgeblendete)
  const wahl = $derived(data.fields.filter(f => !f.hidden || form?.fields.includes(f.id)));
  const toggle = (id: string) => { if (form) form.fields = form.fields.includes(id) ? form.fields.filter(x => x !== id) : [...form.fields, id]; };

  async function speichern() {
    const f = form!; if (!f.verpaechter.trim()) { say('Bitte den Verpächter eintragen'); return; }
    if (f.beginn && f.ende && f.ende < f.beginn) { say('Das Ende liegt vor dem Beginn'); return; }
    busy = true;
    try {
      await savePacht({ id:f.id, verpaechter:f.verpaechter, kontakt:f.kontakt, grundstuecke:f.grundstuecke, flaecheHa:num(f.flaecheHa), beginn:f.beginn || null, ende:f.ende || null,
        kuendigungMonate:num(f.kuendigung) == null ? null : Math.round(num(f.kuendigung)!), zinsArt:f.zinsArt, zins:num(f.zins), faellig:f.faellig, notiz:f.notiz, fields:f.fields });
      say(f.id ? 'Pachtvertrag geändert' : 'Pachtvertrag gespeichert'); form = null;
    } catch (e: any) { say(e?.message ?? String(e)); }
    busy = false;
  }
  async function loeschen() { const id = form?.id; if (!id) return; await deletePacht(id); form = null; ask = false; say('Pachtvertrag gelöscht'); }
  const zinsText = (p: Pacht) => p.zins == null ? 'Pachtzins fehlt' : p.zinsArt === 'ha' ? `${feur(p.zins)}/ha` : `${feur(p.zins)} pauschal`;
</script>

{#if gesperrt}
  <div class="note"><Icon name="info" cls="s" /><span>Pacht eintragen {gesperrt} (Geräte & Hof-Server).</span></div>
{:else if form}
  {@const v = vorschau!}
  <div class="panel pform">
    <h2 class="cap">{form.id ? 'Pachtvertrag ändern' : 'Neuer Pachtvertrag'}</h2>
    <div class="frow">
      <label for="pa-v">Verpächter<input id="pa-v" bind:value={form.verpaechter} placeholder="Name"></label>
      <label for="pa-k">Kontakt<input id="pa-k" bind:value={form.kontakt} placeholder="optional: Telefon, Adresse"></label>
    </div>
    <div class="lbl">Schläge</div>
    <div class="chips">{#each wahl as f (f.id)}<button class="chip" class:on={form.fields.includes(f.id)} onclick={() => toggle(f.id)}>{f.name} <span class="muted">{fha(f.ha)}</span></button>{/each}</div>
    <div class="frow">
      <label for="pa-ha">Vertragsfläche ha<input id="pa-ha" type="number" inputmode="decimal" min="0" step="any" bind:value={form.flaecheHa} placeholder={form.fields.length ? fmt(schlagHa(v, haOf), 2) + ' (Schläge)' : 'optional'}></label>
      <label for="pa-g">Grundstücke (KG, Gst.-Nr.)<input id="pa-g" bind:value={form.grundstuecke} placeholder="optional, z. B. KG 12345 Gst. 101/2"></label>
    </div>
    <div class="frow">
      <label for="pa-b">Beginn<input id="pa-b" type="date" bind:value={form.beginn}></label>
      <label for="pa-e">Ende (leer = unbefristet)<input id="pa-e" type="date" bind:value={form.ende}></label>
      <label for="pa-kf">Kündigungsfrist Monate<input id="pa-kf" type="number" inputmode="numeric" min="0" step="1" bind:value={form.kuendigung} placeholder="laut Vertrag"></label>
    </div>
    <div class="lbl">Pachtzins</div>
    <div class="chips"><button class="chip" class:on={form.zinsArt === 'ha'} onclick={() => form!.zinsArt = 'ha'}>€ je ha und Jahr</button>
      <button class="chip" class:on={form.zinsArt === 'pauschal'} onclick={() => form!.zinsArt = 'pauschal'}>pauschal € je Jahr</button></div>
    <div class="frow">
      <label for="pa-z">{form.zinsArt === 'ha' ? '€ je ha' : '€ je Jahr'}<input id="pa-z" type="number" inputmode="decimal" min="0" step="any" bind:value={form.zins}></label>
      <label for="pa-f">Fällig<input id="pa-f" bind:value={form.faellig} placeholder="z. B. 1. November"></label>
    </div>
    <label class="lbl" for="pa-n">Notiz</label><input id="pa-n" bind:value={form.notiz} placeholder="optional, z. B. Wertsicherung laut Vertrag">
    <p class="muted" style="font-size:12.5px">Jahresbetrag: <b>{feur(jahresbetrag(v, haOf))}</b>{flaechenHinweis(v, haOf) ? ' · ' + flaechenHinweis(v, haOf) + ' – gerechnet wird nach Vertrag' : ''}.
      Fristen und Beträge so, wie sie im Vertrag stehen – die App prüft sie nicht rechtlich und passt nichts automatisch an.</p>
    <div class="btnrow"><button class="cta sm" onclick={speichern} disabled={busy || !form.verpaechter.trim()}><Icon name="check" /> Speichern</button>
      <button onclick={() => { form = null; ask = false; }}>Abbrechen</button>
      {#if form.id}{#if ask}<span class="muted" style="align-self:center">Vertrag löschen?</span><button onclick={loeschen}>Ja, löschen</button><button onclick={() => ask = false}>Nein</button>
        {:else}<button onclick={() => ask = true} aria-label="Pachtvertrag löschen"><Icon name="trash" cls="s" /></button>{/if}{/if}</div>
  </div>
{:else}
  <section>
    <div class="shead"><h2 class="cap">Pachtverträge</h2><button class="chip" onclick={() => form = neu()}><Icon name="plus" cls="s" /> Vertrag dazu</button></div>
    {#if data.pacht.length}
      <div class="list">
        {#each data.pacht as p (p.id)}
          {@const e = erinnerung(p, heute)}
          <button class="row" onclick={() => { form = aus(p); ask = false; }}><Icon name="contract" cls="s" />
            <div class="main"><div class="t1">{p.verpaechter}</div>
              <div class="t2">{[p.fields.map(id => F(id)?.name).filter(Boolean).join(', ') || 'keine Schläge', fha(p.flaecheHa ?? schlagHa(p, haOf)), zinsText(p), feur(jahresbetrag(p, haOf)) + '/Jahr'].join(' · ')}</div></div>
            <div class="end" class:warnc={!!e}>{e?.art === 'abgelaufen' ? 'abgelaufen' : p.ende ? 'bis ' + dmy(p.ende) : 'unbefristet'}{#if e?.art === 'laeuftAus'}<div style="font-size:11.5px">läuft aus</div>{/if}</div>
          </button>
        {/each}
      </div>
    {:else}<Erkl kurz="Noch keine Pachtverträge.">Mit einem Vertrag siehst du die Pacht je Schlag bei den Kosten, eine Abrechnung je Verpächter unter Berichte und rechtzeitig einen Hinweis, bevor ein Vertrag ausläuft.</Erkl>{/if}
    <Erkl kurz="Pacht sieht nur der Betriebsführer." klein>Mitarbeiter sehen am Schlag nur „Pachtfläche bis …“ – ohne Namen und Beträge.</Erkl>
  </section>
{/if}

<style>
  .pform { gap:8px; }
  .shead { display:flex; align-items:center; justify-content:space-between; gap:8px; }
</style>
