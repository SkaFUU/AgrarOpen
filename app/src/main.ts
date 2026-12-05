import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { applyTheme } from './lib/theme.svelte'
import { isNative, isDesktop } from './lib/native'

applyTheme()
const app = mount(App, { target: document.getElementById('app')! })

// Offline und „Zum Startbildschirm hinzufügen“: nur in der fertig gebauten App, nicht im Testserver
if (import.meta.env.PROD && 'serviceWorker' in navigator && !isNative && !isDesktop) {   // Android-App und Desktop-Programm: Dateien stecken ohnehin im Programm
  navigator.serviceWorker.register('./sw.js').catch(e => console.warn('Offline-Speicher nicht verfügbar:', e))
}

export default app
