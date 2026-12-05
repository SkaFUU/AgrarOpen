<script lang="ts">
  // QR-Code mit der Kamera lesen (Handy-App). Kamera über getUserMedia – Capacitor fragt dabei die Android-Berechtigung
  // „Kamera“ ab. Lesen mit zxing-wasm (lib/qrLesen.ts), ohne Google-Dienste. Abgelehnt oder keine Kamera: Meldung mit
  // dem Weg „Adresse und Code eintippen“.
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { qrAusBild, kameraProblem, KAMERA_TEXT, type KameraProblem } from '../qrLesen';

  let { onfertig, onabbruch }: { onfertig: (text: string) => void; onabbruch: (tippen: boolean) => void } = $props();

  let video: HTMLVideoElement;
  let problem = $state<KameraProblem | null>(null), laeuft = $state(false);
  let licht = $state(false), lichtGeht = $state(false), lichtBusy = $state(false);
  let stream: MediaStream | null = null, aus = false;
  /** Durchgang der Lese-Schleife: Stoppen oder Neustart der Kamera beendet die laufende Schleife */
  let lauf = 0;
  /** Messung: ab dem ersten Kamerastart, auch über einen Neustart („Licht aus“) hinweg */
  let t0 = 0, bilder = 0;
  const leinwand = document.createElement('canvas');
  const ctx = leinwand.getContext('2d', { willReadFrequently: true })!;

  function kameraZu() { stream?.getTracks().forEach(t => t.stop()); stream = null; }
  function stop() {
    aus = true; laeuft = false; licht = false; lauf++;
    kameraZu();
  }

  /** Kamera öffnen und ins Video legen; false = Problem (steht dann in problem) oder inzwischen geschlossen */
  async function kamera(): Promise<boolean> {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    } catch (e) { problem = kameraProblem(e); return false; }
    if (aus) { stop(); return false; }
    video.srcObject = stream;
    await video.play().catch(() => {});
    return true;
  }

  async function start() {
    aus = false; problem = null; laeuft = false; licht = false;
    if (!navigator.mediaDevices?.getUserMedia) { problem = 'sonst'; return; }
    if (!await kamera()) return;
    const track = stream!.getVideoTracks()[0];
    lichtGeht = !!(track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch;
    laeuft = true; t0 = performance.now(); bilder = 0;
    lesen(++lauf);
  }

  // Bild für Bild lesen, bis ein QR-Code erkannt ist (das erste Mal lädt auch den Leser)
  async function lesen(n: number) {
    while (!aus && stream && n === lauf) {
      const vw = video.videoWidth, vh = video.videoHeight;
      if (video.readyState >= 2 && vw) {
        const s = Math.min(1, 1280 / Math.max(vw, vh)), w = Math.round(vw * s), h = Math.round(vh * s);
        if (leinwand.width !== w || leinwand.height !== h) { leinwand.width = w; leinwand.height = h; }
        ctx.drawImage(video, 0, 0, w, h);
        let text: string | null = null;
        try { text = await qrAusBild(ctx.getImageData(0, 0, w, h)); } catch (e) { console.warn('[qr]', e); }
        bilder++;
        if (bilder === 1) console.info(`[qr] erstes Bild gelesen nach ${Math.round(performance.now() - t0)} ms (${w}×${h}, Licht ${lichtGeht ? 'möglich' : 'nicht möglich'})`);
        if (text && !aus && n === lauf) {
          // Messung (Logcat / Entwicklerwerkzeuge): Zeit ab laufender Kamera bis erkannt
          const ms = Math.round(performance.now() - t0);
          (globalThis as Record<string, unknown>).__aoQr = { ms, bilder, w, h, licht };
          console.info(`[qr] erkannt nach ${ms} ms, ${bilder} Bilder, ${w}×${h}${licht ? ', Licht an' : ''}`);
          stop(); onfertig(text); return;
        }
      }
      await new Promise(r => setTimeout(r, 60));
    }
  }

  // Licht an: torch über applyConstraints. Licht aus: NICHT über applyConstraints(torch:false) – das brachte das Android-WebView
  // einmal zum Absturz (A19-M1, Chromium VideoCapture). Stattdessen Kamera schließen und ohne Licht neu öffnen, dann weiterlesen.
  // Der Knopf ist gesperrt, bis die Kamera wieder läuft (kein Doppel-Start).
  async function lichtUm() {
    if (lichtBusy || aus) return;
    const track = stream?.getVideoTracks()[0]; if (!track) return;
    lichtBusy = true;
    try {
      if (!licht) { await track.applyConstraints({ advanced: [{ torch: true } as MediaTrackConstraintSet] }); licht = true; return; }
      lauf++; laeuft = false; licht = false;
      kameraZu();
      await new Promise(r => setTimeout(r, 150));   // Kamera ganz freigeben lassen
      if (aus || !await kamera()) return;
      laeuft = true;
      console.info('[qr] Licht aus: Kamera ohne Licht neu gestartet');
      lesen(++lauf);
    } catch { lichtGeht = false; }
    finally { lichtBusy = false; }
  }

  onMount(() => { start(); return stop; });
</script>

<div class="qrs" role="dialog" aria-modal="true" aria-label="QR-Code scannen">
  <!-- erst zeigen, wenn die Kamera läuft (sonst zeigt das Android-WebView sein Standard-Videobild) -->
  <video bind:this={video} playsinline muted class:weg={!!problem || !laeuft} aria-hidden="true"></video>
  {#if problem}
    <div class="meldung">
      <p><Icon name="warn" cls="s" /> {KAMERA_TEXT[problem]}</p>
      <div class="btnrow">
        <button class="cta sm" onclick={() => onabbruch(true)}>Adresse und Code eintippen</button>
        {#if problem !== 'keine'}<button onclick={start}>Noch einmal versuchen</button>{/if}
      </div>
    </div>
  {:else}
    <div class="rahmen" aria-hidden="true"></div>
    <p class="hinweis">{laeuft ? 'QR-Code vom Betriebsführer-Gerät in den Rahmen halten' : 'Kamera startet …'}</p>
  {/if}
  <div class="leiste">
    {#if lichtGeht && !problem}<button onclick={lichtUm} aria-pressed={licht} disabled={lichtBusy || !laeuft}><Icon name="sun" /> {licht ? 'Licht aus' : 'Licht an'}</button>{/if}
    <button onclick={() => { stop(); onabbruch(false); }}><Icon name="close" /> Abbrechen</button>
  </div>
</div>

<style>
  .qrs { position:fixed; inset:0; z-index:55; background:#000; color:#fff; overflow:hidden; }
  video { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
  video.weg { visibility:hidden; }
  .rahmen { position:absolute; left:50%; top:45%; width:min(70vw, 70vh, 320px); aspect-ratio:1; transform:translate(-50%, -50%);
    border:3px solid #fff; border-radius:14px; box-shadow:0 0 0 100vmax rgba(0,0,0,.45); }
  .hinweis { position:absolute; left:16px; right:16px; top:calc(16px + var(--sa-top)); margin:0; text-align:center; font-weight:600;
    text-shadow:0 1px 3px #000; }
  .leiste { position:absolute; left:0; right:0; bottom:0; display:flex; gap:10px; justify-content:center; flex-wrap:wrap;
    padding:14px 16px calc(18px + var(--sa-bottom)); }
  .leiste button { display:inline-flex; align-items:center; gap:8px; }
  .meldung { position:absolute; left:16px; right:16px; top:50%; transform:translateY(-50%); max-width:460px; margin-inline:auto;
    background:var(--bg); color:var(--fg); border-radius:12px; padding:16px; }
  .meldung p { margin:0 0 12px; line-height:1.4; }
</style>
