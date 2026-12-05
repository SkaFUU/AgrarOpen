<script lang="ts">
  // Desktop-Programm: eigene Version und Update auf Knopfdruck – auch ohne Hof-Server (desktop/src-tauri/src/update.rs)
  import Icon from './Icon.svelte';
  import Notizen from './Notizen.svelte';
  import { appUpdate, onWindows, type AppUpdate } from '../native';

  let st = $state<AppUpdate | null>(null), busy = $state<'' | 'check' | 'install'>(''), err = $state('');
  async function check() {
    busy = 'check'; err = '';
    try { st = await appUpdate.status(); } catch (e: any) { err = String(e?.message ?? e); }
    busy = '';
  }
  async function install() {
    busy = 'install'; err = '';
    try { await appUpdate.install(); } catch (e: any) { err = String(e?.message ?? e); }
    busy = '';
  }
  check();
</script>

<div class="panel">
  <div class="crow"><span>Version dieses Programms</span><b class="num">{st?.current ?? '…'}</b></div>
  {#if busy === 'install'}
    <div class="note"><Icon name="cloud" cls="s" /><span>Update wird heruntergeladen und geprüft … {onWindows ? 'Danach fragt Windows einmal nach, das Fenster schließt sich und kommt neu.' : 'Danach fragt Linux einmal nach dem Passwort.'}</span></div>
  {:else if st?.available}
    <div class="note"><Icon name="import" cls="s" /><span><b>Neue Version {st.latest}</b>{st.date ? ` vom ${new Date(st.date).toLocaleDateString('de-AT')}` : ''}</span></div>
    <Notizen text={st.notes} />
    {#if st.canInstall}
      <div class="btnrow"><button class="cta sm" onclick={install}><Icon name="import" /> Programm aktualisieren</button></div>
      <p class="muted" style="font-size:12.5px">Deine Daten bleiben erhalten.</p>
    {:else}
      <p class="muted" style="font-size:12.5px">Für dieses System gibt es noch kein Paket.</p>
    {/if}
  {:else if st}
    <div class="crow"><span>Updates</span><span class="muted">{st.error ? 'konnte nicht nachsehen' : st.latest ? 'aktuell' : '–'}</span></div>
    <div class="btnrow"><button onclick={check} disabled={!!busy}><Icon name="cloud" cls="s" /> {busy === 'check' ? 'Sucht …' : 'Nach Updates suchen'}</button></div>
  {/if}
  {#if st?.error}<div class="note w"><Icon name="warn" cls="s" /><span>{st.error}</span></div>{/if}
  {#if err}<div class="note w"><Icon name="warn" cls="s" /><span>{err}</span></div>{/if}
</div>
