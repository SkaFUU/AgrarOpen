// A24: Play-Variante ohne APK-Selbst-Update; Hof-Server-Anfragen der Handy-App über HofPin.http (kein unsicherer SslErrorHandler)
import { describe, it, expect, vi } from 'vitest';

const http = vi.fn();
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  registerPlugin: () => ({ http }),
}));

const { apkHinweis, apkUrl, newerApk, PLAY, hofFetch, hofFehler, PIN_FREMD } = await import('./native');
const st = { android: { version: '9.9.9', name: 'AgrarOpen-9.9.9.apk' } };

describe('APK-Hinweis', () => {
  it('GitHub-APK (Standard-Build): Hinweis und Download-Link', () => {
    expect(PLAY).toBe(false);
    expect(newerApk(st)).toEqual(st.android);
    expect(apkUrl('9.9.9', 'AgrarOpen-9.9.9.apk')).toBe('https://github.com/SkaFUU/AgrarOpen/releases/download/v9.9.9/AgrarOpen-9.9.9.apk');
  });
  it('Play-Variante: nie ein APK-Hinweis', () => {
    expect(apkHinweis(st, { native:true, play:true, version:'0.1.0' })).toBeNull();
  });
  it('sonst nur bei neuerer Version in der Handy-App', () => {
    expect(apkHinweis(st, { native:true, play:false, version:'0.1.0' })).toEqual(st.android);
    expect(apkHinweis(st, { native:true, play:false, version:'9.9.9' })).toBeNull();
    expect(apkHinweis(st, { native:false, play:false, version:'0.1.0' })).toBeNull();
    expect(apkHinweis({ android:null }, { native:true, play:false, version:'0.1.0' })).toBeNull();
  });
});

describe('hofFetch in der Handy-App', () => {
  it('geht über HofPin.http, nicht über fetch der WebView', async () => {
    const f = vi.spyOn(globalThis, 'fetch');
    http.mockResolvedValueOnce({ status:200, body:'{"ok":true}' });
    const r = await hofFetch('https://10.0.0.5:8443/api/x', { method:'POST', headers:{ a:'b' }, body:'{}' });
    expect(f).not.toHaveBeenCalled();
    expect(http).toHaveBeenCalledWith({ url:'https://10.0.0.5:8443/api/x', method:'POST', headers:{ a:'b' }, body:'{}', timeout:60000 });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok:true });
    f.mockRestore();
  });
  it('Fehler (z. B. fremder Fingerabdruck) kommt als Error', async () => {
    http.mockImplementationOnce(async () => { throw 'Hof-Server nicht erreichbar: Fingerabdruck unbekannt'; });
    const e = await hofFetch('https://10.0.0.5:8443/api/x').then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toContain('Fingerabdruck unbekannt');
  });
  it('Pin-Abweisung (HofPin code PIN_FREMD) bleibt als code erhalten', async () => {
    http.mockImplementationOnce(async () => { throw Object.assign(new Error('Fingerabdruck des Hof-Servers ist nicht gemerkt'), { code:'PIN_FREMD' }); });
    const e = await hofFetch('https://10.0.0.5:8443/api/x').then(() => null, (x: unknown) => x) as Error & { code?: string };
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe(PIN_FREMD);
  });
  it('Netzfehler bekommt keinen Pin-Code; PC-Text aus hof.rs wird erkannt', () => {
    expect(hofFehler('Hof-Server nicht erreichbar: connect timed out').code).toBeUndefined();
    expect(hofFehler({ message:'Hof-Server nicht erreichbar: ECONNREFUSED', code:'UNAVAILABLE' }).code).toBeUndefined();
    expect(hofFehler('error sending request: Unbekannter Hof-Server (Fingerabdruck nicht gemerkt)').code).toBe(PIN_FREMD);
  });
  it('HTTP-Fehlerstatus bleibt erhalten', async () => {
    http.mockResolvedValueOnce({ status:401, body:'{"error":"x"}' });
    expect((await hofFetch('https://10.0.0.5:8443/api/x')).status).toBe(401);
  });
});
