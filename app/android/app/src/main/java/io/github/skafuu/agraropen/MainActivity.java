package io.github.skafuu.agraropen;

import android.os.Bundle;
import android.provider.Settings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

/**
 * AgrarOpen für Android: die App-Dateien stecken in der APK, abgeglichen wird mit dem eigenen Hof-Server.
 * Der Hof-Server hat ein selbst ausgestelltes Zertifikat. Die App vertraut ihm nur, wenn sein Fingerabdruck
 * (SHA-256 des öffentlichen Schlüssels) gemerkt ist – aus dem QR-Code oder beim ersten Verbinden (siehe HofPin, HofTrust).
 */
public class MainActivity extends BridgeActivity {
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    registerPlugin(HofPin.class);
    registerPlugin(Leisten.class);
    registerPlugin(Drucken.class);
    registerPlugin(Datei.class);
    super.onCreate(savedInstanceState);
    // Fehlersuche am echten Handy (chrome://inspect bzw. adb): nur wenn am Handy USB-/WLAN-Debugging eingeschaltet ist.
    // Dafür braucht es die Entwickleroptionen und eine bestätigte Kopplung mit dem PC – für alle anderen bleibt es zu.
    WebView.setWebContentsDebuggingEnabled(Settings.Global.getInt(getContentResolver(), Settings.Global.ADB_ENABLED, 0) == 1
      || Settings.Global.getInt(getContentResolver(), "adb_wifi_enabled", 0) == 1);
    // Zurück-Taste: zuerst die App fragen (Foto schließen, Assistent einen Schritt zurück, Unterseite → Hauptseite …).
    // Nur wenn dort nichts mehr zurück geht, das Übliche (App in den Hintergrund). Vorher beendete „Zurück“ sofort die App.
    getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
      @Override
      public void handleOnBackPressed() {
        bridge.getWebView().evaluateJavascript("window.agraropenBack ? window.agraropenBack() : false", r -> {
          if ("true".equals(r)) return;
          setEnabled(false);
          getOnBackPressedDispatcher().onBackPressed();
          setEnabled(true);
        });
      }
    });
    // Kein eigenes onReceivedSslError: die WebView nimmt selbst ausgestellte Zertifikate NICHT an.
    // Anfragen an den Hof-Server laufen über HofPin.http (vertraut nur dem gemerkten Fingerabdruck).
  }
}
