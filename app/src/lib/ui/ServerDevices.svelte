<script lang="ts">
  // Geräte und Personen am Hof-Server (nur Betriebsführer): wer ist verbunden, mit welcher Rolle; einladen, ändern, sperren
  import { untrack, onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import Erkl from './Erkl.svelte';
  import ServerPair from './ServerPair.svelte';
  import { sync, syncNow, devicesApi, ROLE_NAMES, type Role, type DevicesState } from '../sync/sync.svelte';
  import { say } from '../nav.svelte';
  import { replaceWarning } from '../sync/ersetzen';

  let st = $state<DevicesState | null>(null), err = $state(''), busy = $state(false);
  let adding = $state(false), name = $state(''), newRole = $state<Role>('mitarbeit');
  let shown = $state<{ code: string; name: string; role: Role; expires?: string } | null>(null);
  let editing = $state<string | null>(null), askCode = $state(false);
  let renaming = $state<string | null>(null), newName = $state('');

  async function run(action: Record<string, unknown> = {}) {
    err = ''; busy = true;
    try { const r = await devicesApi(action); if (r.devices) st = r; return r; }
    catch (e: any) { err = String(e?.message ?? e); return null; }
    finally { busy = false; }
  }
  $effect(() => { if (sync.conf?.role === 'chef') untrack(() => run()); });

  // Solange die Seite offen ist: alle 4 s neu laden (neue Anfragen, „zuletzt gesehen“) – still, ohne Knöpfe zu sperren
  const still = async () => { if (busy || sync.conf?.role !== 'chef') return; try { const r = await devicesApi(); if (r.devices && !busy) st = r; } catch { } };
  onMount(() => { const t = setInterval(still, 4000); return () => clearInterval(t); });

  // Anfragen: Rolle (Vorauswahl Mitarbeiter) und optional „ersetzt bestehendes Gerät“ je Anfrage
  let reqRole = $state<Record<string, Role>>({}), reqRepl = $state<Record<string, string>>({});
  async function approve(id: string) {
    const r = await run({ action:'approve', id, role:reqRole[id] ?? 'mitarbeit', ...(reqRepl[id] ? { replace:reqRepl[id] } : {}) });
    if (r) say(reqRepl[id] ? 'Zugelassen – ersetzt das bisherige Gerät' : 'Zugelassen – das Gerät verbindet sich jetzt');
  }
  const deny = (id: string) => run({ action:'deny', id }).then(r => { if (r) say('Anfrage abgelehnt'); });
  const uhr = (iso: string) => new Date(iso).toLocaleTimeString('de-AT', { hour:'2-digit', minute:'2-digit' });

  async function addInvite(n = name.trim(), role: Role = newRole) {
    if (!n) return;
    const r = await run({ action:'invite', name:n, role });
    if (r?.code) { shown = { code:r.code, name:n, role:r.role, expires:r.expires }; adding = false; name = ''; newRole = 'mitarbeit'; await run(); }
  }
  /** abgelaufene Einladung neu erstellen: gleiche Person, gleiche Rolle (die alte ist schon ungültig und verschwindet von selbst) */
  const renew = () => { if (shown) addInvite(shown.name, shown.role); };
  /** Restzeit einer offenen Einladung für die Liste */
  const gilt = (iso: string) => {
    const ms = Date.parse(iso) - Date.now();
    return ms > 3600_000 ? 'gültig bis ' + new Date(iso).toLocaleString('de-AT', { dateStyle:'short', timeStyle:'short' })
      : `gültig bis ${uhr(iso)} (noch ${Math.max(1, Math.ceil(ms / 60_000))} Min.)`;
  };
  /** Reihenfolge beim Hinzufügen: Betriebsführer ausdrücklich wählbar (z. B. eigenes zweites Handy), Vorauswahl Mitarbeit */
  const ADD_ROLES: Role[] = ['chef', 'mitarbeit', 'ansehen'];
  const setRole = (id: string, role: Role) => run({ action:'set', id, role }).then(r => { if (r) { editing = null; say('Rolle geändert'); } });
  const startRename = (id: string, cur: string) => { renaming = id; newName = cur; editing = null; };
  async function rename(id: string) {
    const n = newName.trim(); if (!n) return;
    if (await run({ action:'set', id, name:n })) {
      renaming = null; say('Name geändert');
      if (id === st?.me.id) syncNow();   // eigener Name: gleich übernehmen (kommt mit dem Abgleich)
    }
  }
  let removing = $state<string | null>(null);
  const remove = (id: string) => run({ action:'remove', id }).then(r => { if (r) { removing = null; say('Gerät entfernt – seine Arbeiten bleiben'); } });
  /** länger als 30 Tage nicht gesehen (dezent markieren – Kandidat zum Sperren/Entfernen) */
  const alt = (iso: string | null) => !!iso && Date.now() - Date.parse(iso) > 30 * 864e5;
  const lock = (id: string, revoked: boolean) => run({ action:'set', id, revoked }).then(r => { if (r) say(revoked ? 'Gerät gesperrt' : 'Gerät wieder freigegeben'); });
  const when = (iso: string | null) => !iso ? 'noch nie' : Date.now() - Date.parse(iso) < 120_000 ? 'gerade eben'
    : new Date(iso).toLocaleString('de-AT', { dateStyle:'short', timeStyle:'short' });
  const ROLES: Role[] = ['mitarbeit', 'ansehen', 'chef'];
  const WHAT: Record<Role, string> = {
    chef:'darf alles, auch Einrichten und Geräte verwalten',
    mitarbeit:'trägt Arbeiten und Fotos ein, sieht alles, ändert nichts unter Einrichten',
    ansehen:'sieht alles, trägt nichts ein',
  };
</script>

<div class="panel">
  <div class="crow"><span><b>Geräte und Personen</b></span>
    {#if !adding && !shown}<button class="cta sm" onclick={() => adding = true} disabled={busy}><Icon name="plus" /> Gerät hinzufügen</button>{/if}</div>

  {#if adding}
    <!-- Hauptweg für jedes weitere Gerät: Einladung mit Rolle vorab → QR-Code (Android) bzw. Code zum Eintippen (PC, Browser) -->
    <div class="crow"><label for="inv-name">Name</label><input id="inv-name" bind:value={name} placeholder="z. B. Sepp, Lehrling oder Mein Handy" maxlength="40"></div>
    <div class="lbl">Rolle</div>
    <div class="chips">{#each ADD_ROLES as r}<button class="chip" class:on={newRole === r} onclick={() => newRole = r}>{ROLE_NAMES[r]}</button>{/each}</div>
    <p class="muted" style="font-size:12.5px">{ROLE_NAMES[newRole]}: {WHAT[newRole]}.{newRole === 'chef' ? ' Zum Beispiel dein eigenes zweites Handy oder dein PC.' : ''}</p>
    <div class="btnrow"><button class="cta sm" onclick={() => addInvite()} disabled={!name.trim() || busy}><Icon name="plus" /> QR-Code erstellen</button>
      <button onclick={() => adding = false}>Abbrechen</button></div>
    <Erkl kurz="QR-Code gilt einmal und 15 Minuten." klein>Am neuen Gerät: Handy-App „QR-Code scannen“, am PC oder im Browser den Code eintippen.
      Oder am neuen Gerät „Zugang anfragen“ – die Anfrage erscheint dann hier.</Erkl>
  {/if}

  {#if st?.requests?.length}
    <!-- Zugang anfragen: ein neues Gerät wartet; zulassen nur, wenn dort dieselbe Prüfzahl steht -->
    <h3 class="cap">Anfragen</h3>
    {#each st.requests as a (a.id)}
      <div class="req">
        <div class="reqkopf">
          <div><b>{a.name}</b> möchte sich verbinden<div class="muted" style="font-size:12.5px">{a.ip ? `von ${a.ip} · ` : ''}um {uhr(a.created)}, gilt bis {uhr(a.expires)}</div></div>
          <div class="pz num" aria-label="Prüfzahl {a.check.split('').join(' ')}">{a.check}</div>
        </div>
        <p class="warnc" style="font-size:13px;margin:4px 0 8px">Nur zulassen, wenn am neuen Gerät dieselbe Zahl steht.</p>
        <div class="lbl">Rolle</div>
        <div class="chips">{#each ROLES as r}<button class="chip" class:on={(reqRole[a.id] ?? 'mitarbeit') === r} onclick={() => reqRole[a.id] = r}>{ROLE_NAMES[r]}</button>{/each}</div>
        <p class="muted" style="font-size:12.5px">{ROLE_NAMES[reqRole[a.id] ?? 'mitarbeit']}: {WHAT[reqRole[a.id] ?? 'mitarbeit']}.</p>
        <div class="crow"><label for="repl-{a.id}">Ersetzt ein bestehendes Gerät?</label>
          <select id="repl-{a.id}" bind:value={reqRepl[a.id]}>
            <option value="">nein – neues Gerät</option>
            {#each st.devices as d (d.id)}<option value={d.id}>{d.name} ({ROLE_NAMES[d.role]}{d.revoked ? ', gesperrt' : ''})</option>{/each}
          </select></div>
        {#if reqRepl[a.id]}<p class="muted" style="font-size:12.5px">Das neue Gerät übernimmt Eintrag und Rechte (z. B. eigene Arbeiten ändern).</p>{/if}
        {#if replaceWarning(st.devices, reqRepl[a.id])}<div class="note w"><Icon name="warn" cls="s" /><span>{replaceWarning(st.devices, reqRepl[a.id])}</span></div>{/if}
        <div class="btnrow"><button class="cta sm" onclick={() => approve(a.id)} disabled={busy}><Icon name="check" /> Zulassen</button>
          <button onclick={() => deny(a.id)} disabled={busy}>Ablehnen</button></div>
      </div>
    {/each}
  {/if}

  {#if st}
    <div class="list devs">
      {#each st.devices as d (d.id)}
        <div class="row" class:off={d.revoked}>
          <Icon name="person" cls="s" />
          <div class="main">
            <div class="t1">{d.name}{d.id === st.me.id ? ' (dieses Gerät)' : ''}{d.revoked ? ' · gesperrt' : ''}</div>
            <div class="t2">{ROLE_NAMES[d.role]} · zuletzt {when(d.seen)}{#if alt(d.seen) && d.id !== st.me.id}<span class="alt"> · seit über 30 Tagen nicht gesehen</span>{/if}</div>
            {#if removing === d.id}
              <div class="btnrow" style="margin-top:6px"><span class="muted" style="align-self:center;font-size:12.5px">Eintrag löschen? Arbeiten dieses Geräts bleiben.</span>
                <button class="cta sm" onclick={() => remove(d.id)} disabled={busy}>Ja, entfernen</button><button onclick={() => removing = null}>Abbrechen</button></div>
            {/if}
            {#if editing === d.id}
              <div class="chips">{#each ROLES as r}<button class="chip" class:on={d.role === r} onclick={() => setRole(d.id, r)} disabled={busy}>{ROLE_NAMES[r]}</button>{/each}</div>
              <p class="muted" style="font-size:12px">Pacht sieht nur ein Betriebsführer. Wird das Gerät Mitarbeiter oder „Nur ansehen“, löscht es seine Pachtdaten beim nächsten Abgleich – eine Sicherung, die vorher auf dem Gerät gemacht wurde, enthält sie weiter.</p>
            {/if}
            {#if renaming === d.id}
              <div class="btnrow" style="margin-top:6px">
                <input bind:value={newName} maxlength="40" style="max-width:220px" aria-label="Neuer Name" onkeydown={e => { if (e.key === 'Enter') rename(d.id); if (e.key === 'Escape') renaming = null; }}>
                <button class="cta sm" onclick={() => rename(d.id)} disabled={!newName.trim() || busy}>Speichern</button>
                <button onclick={() => renaming = null}>Abbrechen</button>
              </div>
            {/if}
          </div>
          <div class="end btns">
            {#if renaming !== d.id}<button class="chip" onclick={() => startRename(d.id, d.name)}>Umbenennen</button>{/if}
            {#if d.id !== st.me.id}
              {#if !d.revoked}<button class="chip" onclick={() => { editing = editing === d.id ? null : d.id; renaming = null; }}>Rolle</button>{/if}
              <button class="chip" onclick={() => lock(d.id, !d.revoked)} disabled={busy}>{d.revoked ? 'Freigeben' : 'Sperren'}</button>
              <!-- Entfernen nur in zwei Schritten: erst sperren, dann entfernen (mit Rückfrage) -->
              {#if d.revoked && removing !== d.id}<button class="chip" onclick={() => { removing = d.id; editing = renaming = null; }} disabled={busy}><Icon name="trash" cls="s" /> Entfernen</button>{/if}
            {/if}
          </div>
        </div>
      {/each}
      {#each st.invites as i (i.code)}
        <div class="row">
          <Icon name="clock" cls="s" />
          <div class="main"><div class="t1">{i.name} · eingeladen</div>
            <div class="t2">{ROLE_NAMES[i.role]} · Code <span class="num">{i.code}</span> · {gilt(i.expires)}</div></div>
          <div class="end btns">
            <button class="chip" onclick={() => shown = { code:i.code, name:i.name, role:i.role, expires:i.expires }}>QR-Code</button>
            <button class="chip" onclick={() => run({ action:'drop', code:i.code })} disabled={busy}>Zurückziehen</button>
          </div>
        </div>
      {/each}
    </div>
    <Erkl kurz="Handy verloren? Sperren, dann entfernen." klein>Verlorenes Handy oder Mitarbeiter weg: <b>Sperren</b> – das Gerät gleicht dann nicht mehr ab. Was es schon eingetragen hat, bleibt. Gesperrte Geräte lassen sich danach <b>entfernen</b>.</Erkl>
    <div class="btnrow">
      {#if askCode}
        <span class="muted" style="align-self:center;font-size:12.5px">Der Hof-Code ist nur der Notweg am Server (Konsole, Windows-Symbol). Der alte gilt danach nicht mehr, verbundene Geräte bleiben verbunden. Den neuen zeigt der Hof-Server an.</span>
        <button class="cta sm" onclick={async () => { askCode = false; if (await run({ action:'newcode' })) say('Neuer Hof-Code erzeugt – er steht am Hof-Server'); }}>Ja, neuen Hof-Code</button>
        <button onclick={() => askCode = false}>Abbrechen</button>
      {:else}<button onclick={() => askCode = true}>Hof-Code (Notweg) neu erzeugen</button>{/if}
    </div>
  {/if}
  {#if err}<div class="note w"><Icon name="warn" cls="s" /><span>{err}</span></div>{/if}
</div>
{#if shown}<ServerPair invite={shown} onClose={() => shown = null} onRenew={renew} />{/if}

<style>
  /* am Handy rutschen die Knöpfe unter den Namen, statt ihn auf einen Buchstaben zusammenzudrücken */
  .devs .row { align-items:flex-start; flex-wrap:wrap; }
  .devs .main { flex:1 1 190px; }
  .devs .off { opacity:.55; }
  .alt { color:var(--muted); font-style:italic; }
  .req { border:2px solid var(--warn, #e0a800); border-radius:10px; padding:10px 12px; margin:6px 0 14px; }
  .reqkopf { display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap; }
  .req .pz { font-size:40px; font-weight:700; letter-spacing:.2em; line-height:1; }
  .req select { max-width:280px; }
  .btns { display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; flex:0 1 auto; margin-left:auto; white-space:normal; }
</style>
