package io.github.skafuu.agraropen;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Set;
import javax.net.ssl.SSLPeerUnverifiedException;
import javax.net.ssl.SSLSession;
import org.junit.Test;

/** A24: Fingerabdruck-Vertrauen ohne TrustManager, der alles annimmt (Wegwerf-Testzertifikate, kein echter Hof). */
public class HofTrustTest {
  static final String A = "-----BEGIN CERTIFICATE-----\n"
      + "MIIBTjCB9aADAgECAggjzfoCgvmzQDAKBggqhkjOPQQDAzAbMRkwFwYDVQQDExBN\n"
      + "dXN0ZXJob2YtVGVzdC1hMCAXDTI2MTIxNTEzMDMyN1oYDzIxMjYxMTIxMTMwMzI3\n"
      + "WjAbMRkwFwYDVQQDExBNdXN0ZXJob2YtVGVzdC1hMFkwEwYHKoZIzj0CAQYIKoZI\n"
      + "zj0DAQcDQgAEIjCxBuUcYxD/IKmM9GC0cYL+zyqA3VxV37zNHcBRQO+kGiF9NRrR\n"
      + "1ADJSqVtlopQN2U7G5eevsp/1KlXeuC9YKMhMB8wHQYDVR0OBBYEFH1Bcaa4wcfT\n"
      + "3rF5vnk0vRGHfByOMAoGCCqGSM49BAMDA0gAMEUCIQDkbKsosHAIh5YqEqo8FAnP\n"
      + "9QD7/AkogEw7wGGGp3w8GQIgEnE+MsAT8uUKHiferN5gRyj+3P1zlH+C4+sJDMqO\n"
      + "HNo=\n"
      + "-----END CERTIFICATE-----\n";
  static final String B = "-----BEGIN CERTIFICATE-----\n"
      + "MIIBTjCB9aADAgECAghoyIFCaAadVTAKBggqhkjOPQQDAzAbMRkwFwYDVQQDExBN\n"
      + "dXN0ZXJob2YtVGVzdC1iMCAXDTI2MTIxNTEzMDMyN1oYDzIxMjYxMTIxMTMwMzI3\n"
      + "WjAbMRkwFwYDVQQDExBNdXN0ZXJob2YtVGVzdC1iMFkwEwYHKoZIzj0CAQYIKoZI\n"
      + "zj0DAQcDQgAE4pLT8QE2oAiMYtyySDoIkb08Lmf1E9RmU3hVSws70UkTaKKqa2yy\n"
      + "vzJNbzQSMU/izwkQ6VpanCiOY5B7HYU836MhMB8wHQYDVR0OBBYEFBSRBzSqjjML\n"
      + "sNXAObQTqwRwqoHiMAoGCCqGSM49BAMDA0gAMEUCIA9/4xcABMqGNVkUG2Wn2CN7\n"
      + "jQ9UpLFqXn6R/G3yO+J2AiEAr4Bo/Ofbo5lRsI8vLSaAGPzyRSYqSva9cxOo+pYd\n"
      + "8Sw=\n"
      + "-----END CERTIFICATE-----\n";
  // mit Node berechnet: sha256(SPKI) als base64url ohne Auffüllung – wie Hof-Server und QR-Code
  static final String PIN_A = "0S41vixfsSJ6KSsGyWIkVi-t3xaS_BCqvTBsucLBEUI";
  static final String PIN_B = "t1wLza_1ohCwhR-I3K06vkX7GJpnkuN5hjYcXb6h79c";

  static X509Certificate cert(String pem) throws Exception {
    return (X509Certificate) CertificateFactory.getInstance("X.509")
        .generateCertificate(new ByteArrayInputStream(pem.getBytes(StandardCharsets.US_ASCII)));
  }

  static SSLSession session(X509Certificate c) {
    return (SSLSession) Proxy.newProxyInstance(HofTrustTest.class.getClassLoader(), new Class<?>[] { SSLSession.class }, (p, m, args) -> {
      if (m.getName().equals("getPeerCertificates")) {
        if (c == null) throw new SSLPeerUnverifiedException("keins");
        return new Certificate[] { c };
      }
      return null;
    });
  }

  @Test public void pinWieImQrCode() throws Exception {
    assertEquals(PIN_A, HofTrust.pinOf(cert(A)));
    assertEquals(PIN_B, HofTrust.pinOf(cert(B)));
  }

  @Test public void gemerkterFingerabdruckGehtDurch() throws Exception {
    HofTrust.Pinned t = new HofTrust.Pinned(Set.of(PIN_A)::contains);
    t.checkServerTrusted(new X509Certificate[] { cert(A) }, "ECDHE_ECDSA");
    assertTrue(t.hostnames().verify("192.0.2.10", session(cert(A))));
    assertTrue(t.hostnames().verify("irgendein-name", session(cert(A))));
  }

  @Test public void fremderFingerabdruckWirdAbgelehnt() throws Exception {
    HofTrust.Pinned t = new HofTrust.Pinned(Set.of(PIN_A)::contains);
    assertThrows(CertificateException.class, () -> t.checkServerTrusted(new X509Certificate[] { cert(B) }, "ECDHE_ECDSA"));
    assertThrows(CertificateException.class, () -> t.checkServerTrusted(new X509Certificate[0], "ECDHE_ECDSA"));
    assertThrows(CertificateException.class, () -> t.checkServerTrusted(null, "ECDHE_ECDSA"));
    assertThrows(CertificateException.class, () -> t.checkClientTrusted(new X509Certificate[] { cert(A) }, "RSA"));
    assertFalse(t.hostnames().verify("192.0.2.10", session(cert(B))));
    assertFalse(t.hostnames().verify("192.0.2.10", session(null)));
    assertEquals(0, t.getAcceptedIssuers().length);
  }

  @Test public void pinAbweisungIstErkennbar() throws Exception {
    HofTrust.Pinned t = new HofTrust.Pinned(Set.of(PIN_A)::contains);
    CertificateException ce = assertThrows(CertificateException.class, () -> t.checkServerTrusted(new X509Certificate[] { cert(B) }, "ECDHE_ECDSA"));
    assertTrue(ce instanceof HofTrust.PinAbgelehnt);
    // so kommt sie bei HttpsURLConnection an: verpackt in eine SSLHandshakeException
    javax.net.ssl.SSLHandshakeException h = new javax.net.ssl.SSLHandshakeException("Handshake failed");
    h.initCause(ce);
    assertTrue(HofTrust.pinAbgelehnt(h));
    assertTrue(HofTrust.pinAbgelehnt(new javax.net.ssl.SSLHandshakeException("java.security.cert.CertificateException: " + HofTrust.TEXT_PIN)));
    // Netzfehler und der Leser sind KEINE Pin-Abweisung
    assertFalse(HofTrust.pinAbgelehnt(new java.net.SocketTimeoutException("connect timed out")));
    assertFalse(HofTrust.pinAbgelehnt(new java.net.ConnectException("ECONNREFUSED")));
    assertFalse(HofTrust.pinAbgelehnt(new javax.net.ssl.SSLHandshakeException("x")));
    HofTrust.Reader r = new HofTrust.Reader();
    CertificateException gelesen = assertThrows(CertificateException.class, () -> r.checkServerTrusted(new X509Certificate[] { cert(A) }, "ECDHE_ECDSA"));
    assertFalse(HofTrust.pinAbgelehnt(gelesen));
    assertFalse(HofTrust.pinAbgelehnt(null));
  }

  @Test public void ohneGemerktenFingerabdruckNiemand() throws Exception {
    HofTrust.Pinned t = new HofTrust.Pinned(pin -> false);
    assertThrows(CertificateException.class, () -> t.checkServerTrusted(new X509Certificate[] { cert(A) }, "ECDHE_ECDSA"));
  }

  @Test public void leserLehntImmerAbMerktSichAberDasZertifikat() throws Exception {
    HofTrust.Reader r = new HofTrust.Reader();
    X509Certificate a = cert(A);
    assertThrows(CertificateException.class, () -> r.checkServerTrusted(new X509Certificate[] { a }, "ECDHE_ECDSA"));
    assertSame(a, r.seen);
    assertEquals(PIN_A, HofTrust.pinOf(r.seen));
    assertThrows(CertificateException.class, () -> r.checkClientTrusted(new X509Certificate[] { a }, "RSA"));
  }
}
