package io.github.skafuu.agraropen;

import android.net.http.SslCertificate;
import android.net.http.SslError;
import android.os.Bundle;
import android.provider.Settings;
import android.webkit.SslErrorHandler;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;

/**
 * AgrarOpen für Android: die App-Dateien stecken in der APK, abgeglichen wird mit dem eigenen Hof-Server.
 * Der Hof-Server hat ein selbst ausgestelltes Zertifikat. Die App vertraut ihm nur, wenn sein Fingerabdruck
 * (SHA-256 des öffentlichen Schlüssels) gemerkt ist – aus dem QR-Code oder beim ersten Verbinden (siehe HofPin).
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
    bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
      @Override
      public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
        X509Certificate cert = x509(error.getCertificate());
        if (cert != null && HofPin.trusted(MainActivity.this, HofPin.pinOf(cert))) handler.proceed();
        else handler.cancel();
      }
    });
  }

  /** SslCertificate → X509 (getX509Certificate gibt es erst ab Android 10, saveState überall) */
  static X509Certificate x509(SslCertificate c) {
    try {
      byte[] der = SslCertificate.saveState(c).getByteArray("x509-certificate");
      return der == null ? null : (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(der));
    } catch (Exception e) { return null; }
  }
}
