package io.github.skafuu.agraropen;

import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Base64;
import java.util.function.Predicate;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.SSLSession;
import javax.net.ssl.X509TrustManager;

/**
 * Vertrauen zum eigenen Hof-Server allein über den Fingerabdruck (SHA-256 des öffentlichen Schlüssels, base64url wie im QR-Code).
 * Ohne Android-Abhängigkeit, damit es als JVM-Test läuft (app/src/test/.../HofTrustTest.java).
 *
 * Es gibt hier bewusst KEINEN TrustManager, der alles annimmt: unbekannte Zertifikate werfen immer eine CertificateException.
 */
final class HofTrust {
  private HofTrust() { }

  static String pinOf(X509Certificate cert) {
    try {
      byte[] h = MessageDigest.getInstance("SHA-256").digest(cert.getPublicKey().getEncoded());
      return Base64.getUrlEncoder().withoutPadding().encodeToString(h);
    } catch (Exception e) { return ""; }
  }

  /** Fehlercode an die App, wenn der Server sich mit einem fremden Zertifikat meldet (statt „nicht erreichbar“) */
  static final String CODE_PIN = "PIN_FREMD";
  static final String TEXT_PIN = "Fingerabdruck des Hof-Servers ist nicht gemerkt";

  /** Abweisung durch {@link Pinned}: eigener Typ, damit sie sich von Netzfehlern unterscheiden lässt */
  static final class PinAbgelehnt extends CertificateException {
    PinAbgelehnt() { super(TEXT_PIN); }
  }

  /** Steckt in der Ursachenkette eine Pin-Abweisung? (Android verpackt sie in eine SSLHandshakeException) */
  static boolean pinAbgelehnt(Throwable t) {
    for (int i = 0; t != null && i < 10; i++, t = t.getCause()) {
      if (t instanceof PinAbgelehnt) return true;
      String m = t.getMessage();
      if (m != null && m.contains(TEXT_PIN)) return true;
    }
    return false;
  }

  /** Lässt nur Server durch, deren Fingerabdruck gemerkt ist; alles andere wirft. */
  static final class Pinned implements X509TrustManager {
    private final Predicate<String> known;
    Pinned(Predicate<String> known) { this.known = known; }

    @Override public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
      if (chain == null || chain.length == 0) throw new CertificateException("Kein Zertifikat");
      String pin = pinOf(chain[0]);
      if (pin.isEmpty() || !known.test(pin)) throw new PinAbgelehnt();
    }
    @Override public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
      throw new CertificateException("Client-Zertifikate werden nicht verwendet");
    }
    @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }

    /** Hostname: der Hof-Server wird über IP oder einen beliebigen Namen erreicht – die Identität ist der Fingerabdruck der Sitzung. */
    HostnameVerifier hostnames() {
      return (String host, SSLSession s) -> {
        try {
          java.security.cert.Certificate[] c = s.getPeerCertificates();
          if (c.length == 0 || !(c[0] instanceof X509Certificate)) return false;
          String pin = pinOf((X509Certificate) c[0]);
          return !pin.isEmpty() && known.test(pin);
        } catch (Exception e) { return false; }
      };
    }
  }

  /**
   * Nur lesen: merkt sich das Zertifikat des Servers und lehnt es danach IMMER ab. Der Handshake bricht ab,
   * es werden keine Daten geschickt – übrig bleibt nur der Fingerabdruck (zum Abtippen ohne QR-Code).
   */
  static final class Reader implements X509TrustManager {
    volatile X509Certificate seen;

    @Override public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
      if (chain != null && chain.length > 0) seen = chain[0];
      throw new CertificateException("Zertifikat nur gelesen");
    }
    @Override public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
      throw new CertificateException("Client-Zertifikate werden nicht verwendet");
    }
    @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
  }
}
