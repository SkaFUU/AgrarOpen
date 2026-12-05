<script lang="ts">
  // Kulturen zur Auswahl und Vorgaben je Kultur (Preis, Saatstärke, Ertrag) – früher Teil von „Vorschläge“
  import Icon from '../../lib/ui/Icon.svelte';
  import Erkl from '../../lib/ui/Erkl.svelte';
  import NumRow from '../../lib/ui/NumRow.svelte';
  import ListEd from '../../lib/ui/ListEd.svelte';
  import { data, crop } from '../../lib/data.svelte';
  import { setCropCfg, update, zusammenfuehren } from '../../lib/actions';
  import { cropCfg } from '../../lib/wizard.svelte';
  import { napvZuordnung, zuordnungVorschlag, katalogGleich, zusammenfuehrenUmfang } from '../../lib/logic';
  import { LAND } from '../../lib/laender/index';
  import { say } from '../../lib/nav.svelte';
  import FarbWahl from '../../lib/ui/FarbWahl.svelte';
  import { can } from '../../lib/sync/sync.svelte';
  import { standardFarbe, farbAenderung } from '../../lib/kulturFarben';

  let { edit }: { edit: (kind: 'crop', id?: string) => void } = $props();
  const all = $derived(Object.values(data.crops).filter(c => c.id !== 'NA' && c.id !== 'ST').sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, 'de')));
  const on = $derived(all.filter(c => c.active));
  let sel = $state<string | null>(null);
  const c = $derived(on.find(x => x.id === sel) ?? on[0]);
  const cc = $derived(c ? cropCfg(c.id) : null);
  const toggleCrop = (id: string) => update('crop', id, { active:crop(id).active ? 0 : 1 });
  const setK = (k: 'k' | 'tkg' | 'kf' | 'rw' | 'td') => (v: number | null) => { if (c && v && v > 0) setCropCfg(c.id, { [k]:v }); };
  // eigene Kulturen (z. B. aus dem eAMA-Import) mit NAPV-Zuordnung
  const eigene = $derived(all.filter(x => x.own));
  const zeileName = (z: string) => LAND.nRegeln?.zuordnungen?.find(x => x.id === z)?.zeile ?? z;
  let frage = $state<string | null>(null);
  const pl = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
  const std = $derived(c ? standardFarbe(c.id, !!c.own) : null);
  function farbe(id: string, alt: string, neu: string) { const ch = farbAenderung(alt, neu); if (ch) update('crop', id, ch); }
  async function merge(von: string, nach: string) { const n = crop(von).name; frage = null; await zusammenfuehren(von, nach); say(`„${n}“ mit ${crop(nach).name} zusammengeführt`); }
</script>

<section><h2 class="cap">Kulturen, die zur Auswahl stehen</h2>
  <div class="chips">{#each all as x (x.id)}<button class="chip" class:on={x.active} onclick={() => toggleCrop(x.id)}><i class="sw" style="--c:{x.color}"></i>{x.name}</button>{/each}</div>
  <Erkl kurz="Nur eingeschaltete stehen zur Auswahl." klein>Nur eingeschaltete Kulturen erscheinen in Fruchtfolge, Kartei und Assistent.</Erkl>
  <div class="btnrow"><button class="cta sm" onclick={() => edit('crop')}><Icon name="plus" /> Eigene Kultur</button></div>
</section>

{#if eigene.length && LAND.nRegeln?.zuordnungen}
  <!-- eigene Kulturen: Stickstoff nach NAPV wie … (Zuordnung, nie stillschweigend); passt eine Katalog-Kultur genau: zusammenführen nach Bestätigung -->
  <section><h2 class="cap">Eigene Kulturen · Stickstoff nach NAPV</h2>
    <div class="list">
      {#each eigene as x (x.id)}
        {@const z = napvZuordnung(x.id)}
        {@const vs = z ? null : zuordnungVorschlag(x.id)}
        <!-- Zusammenführen nur, solange die eigene Kultur noch irgendwo verwendet wird -->
        {@const um = zusammenfuehrenUmfang(x.id)}
        {@const k = um.rot + um.arbeiten + um.jetzt + um.saatgut > 0 ? katalogGleich(x.id) : null}
        <div class="row eig">
          <i class="sw" style="--c:{x.color}"></i>
          <div class="main"><div class="t1">{x.name}{x.active ? '' : ' · ausgeblendet'}</div>
            <div class="t2" class:warnc={!z}>{z ? `wie ${zeileName(z)}` : 'keiner NAPV-Zeile zugeordnet'}{vs ? ` · Vorschlag: ${zeileName(vs)}` : ''}</div>
            {#if frage === x.id && k}
              {@const u = zusammenfuehrenUmfang(x.id)}
              <div class="note w" style="margin-top:6px"><Icon name="warn" cls="s" /><span>„{x.name}“ mit der Katalog-Kultur <b>{crop(k).name}</b> zusammenführen? Ändert {pl(u.rot, 'Fruchtfolge-Eintrag', 'Fruchtfolge-Einträge')}, {pl(u.arbeiten, 'Arbeit', 'Arbeiten')}{u.jetzt ? `, ${u.jetzt} × „Kultur jetzt“` : ''}{u.saatgut ? `, ${u.saatgut} Saatgut` : ''}. Die gespeicherten Werte der Arbeiten bleiben; „{x.name}“ wird ausgeblendet.</span></div>
              <div class="btnrow"><button class="cta sm" onclick={() => merge(x.id, k)}>Ja, zusammenführen</button><button onclick={() => frage = null}>Abbrechen</button></div>
            {:else}
              <div class="btnrow">
                {#if vs}<button class="chip" onclick={() => setCropCfg(x.id, { napv:vs })}>Vorschlag übernehmen</button>{/if}
                <button class="chip" onclick={() => edit('crop', x.id)}>{z ? 'Ändern' : 'Zeile wählen'}</button>
                {#if k}<button class="chip" onclick={() => frage = x.id}>Gleich wie {crop(k).name}? Zusammenführen …</button>{/if}
              </div>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  </section>
{/if}

{#if c && cc}
  <section><h2 class="cap">Vorgaben je Kultur</h2>
    <div class="tabs">{#each on as x (x.id)}<button class:on={x.id === c.id} onclick={() => sel = x.id}>{x.name}</button>{/each}</div>
    {#if c.own}<div class="btnrow"><button onclick={() => edit('crop', c.id)}><Icon name="wrench" cls="s" /> {c.name} bearbeiten</button></div>{/if}
    <div class="panel">
      {#if can.setup()}
        <div class="lbl">Farbe auf der Karte</div>
        <FarbWahl value={c.color} onWahl={f => farbe(c.id, c.color, f)} />
        {#if std && String(c.color).toLowerCase() !== std}<div class="btnrow"><button class="chip" onclick={() => farbe(c.id, c.color, std)}><i class="sw" style="--c:{std}"></i>Standard-Farbe</button></div>{/if}
      {/if}
      <NumRow label="Preis zum Rechnen" value={c.price} unit="€ je t" step={10} onSet={v => update('crop', c.id, { price:v ?? 0 })} />
      {#if cc.k}
        <NumRow label={cc.eks ? 'Standard Körner je m²' : 'Standard keimfähige Körner je m²'} value={cc.k} unit="Körner/m²" step={cc.eks ? .5 : 10} onSet={setK('k')} />
        <NumRow label="Tausendkorngewicht" value={cc.tkg} unit="g" step={(cc.tkg ?? 0) < 10 ? .1 : 1} onSet={setK('tkg')} />
        <NumRow label="Keimfähigkeit" value={cc.kf} unit="%" onSet={setK('kf')} />
        <NumRow label="Reihenweite" value={cc.rw} unit="cm" step={2.5} onSet={setK('rw')} />
        <NumRow label="Ablagetiefe" value={cc.td} unit="cm" step={.5} onSet={setK('td')} />
        <div class="lbl">Vorschläge Saatstärke (Körner/m²)</div>
        <ListEd values={cc.kpm} placeholder="z. B. 380" onChange={v => setCropCfg(c.id, { kpm:v as number[] })} />
      {:else if ['getr', 'mais', 'leg', 'hack', 'raps', 'sobl', 'kuerb'].includes(c.grp)}
        <!-- keine belegte Quelle für Vorgaben (z. B. Hartweizen, Ackerbohne): nicht schätzen – der Betrieb trägt sie selbst ein -->
        <Erkl kurz="Keine Vorgaben – Werte selbst eintragen.">Keine Saatstärke-Vorgaben hinterlegt – <b>Werte selbst eintragen</b> (Sortenbeschreibung, Saatgutfirma). Ab „Körner je m²“ rechnet der Assistent die Saatmenge.</Erkl>
        <NumRow label="Standard keimfähige Körner je m²" value={null} unit="Körner/m²" step={10} empty onSet={setK('k')} />
        <NumRow label="Tausendkorngewicht" value={cc.tkg ?? null} unit="g" empty onSet={setK('tkg')} />
        <NumRow label="Keimfähigkeit" value={cc.kf ?? null} unit="%" empty onSet={setK('kf')} />
      {:else}<p class="muted">Für diese Kultur gibt es keine Saatstärke-Vorgaben.</p>{/if}
      <div class="lbl">Vorschläge Ertrag (t/ha)</div>
      <ListEd values={cc.yld} unit="t" onChange={v => setCropCfg(c.id, { yld:v as number[] })} />
    </div>
  </section>
{/if}
<style>
  .row.eig { align-items:flex-start; }
  .row.eig .sw { margin-top:4px; }
  .row.eig .btnrow { margin-top:6px; gap:6px; }
  .row.eig .chip { padding:7px 12px; font-size:13px; }
</style>
<Erkl kurz="Mengen und Sämaschine: anderswo einstellen." klein>Mengen-Vorschläge je Dünger, Mittel und Saatgut stellst du unter Betriebsmittel ein, die Sämaschine je Kultur unter Maschinen und Geräte.</Erkl>
