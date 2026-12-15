package io.github.skafuu.agraropen;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;

/**
 * Fingerabdrücke der eigenen Hof-Server merken (wie im QR-Code: SHA-256 des öffentlichen Schlüssels, base64url).
 *   trust({ pin })  – merken (aus dem QR-Code)
 *   probe({ url })  – Fingerabdruck des Servers unter der Adresse lesen, ohne etwas zu schicken (zum Abtippen ohne QR-Code)
 *   http({ … })     – Anfrage an den Hof-Server, nur mit gemerktem Fingerabdruck
 */
@CapacitorPlugin(name = "HofPin")
public class HofPin extends Plugin {
  private static final String PREFS = "hofpin", KEY = "pins";

  static String pinOf(X509Certificate cert) { return HofTrust.pinOf(cert); }

  static boolean trusted(Context c, String pin) {
    return !pin.isEmpty() && c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(KEY, new HashSet<String>()).contains(pin);
  }

  private HofTrust.Pinned pinned;
  private SSLSocketFactory factory;
  /** einmal angelegt: Fabrik und Prüfer müssen gleich bleiben, sonst nimmt HttpsURLConnection keine Verbindung aus dem Pool */
  private HostnameVerifier verifier;

  @Override
  public void load() {
    try {
      pinned = new HofTrust.Pinned(pin -> trusted(getContext(), pin));
      verifier = pinned.hostnames();
      SSLContext ctx = SSLContext.getInstance("TLS");
      ctx.init(null, new TrustManager[] { pinned }, null);
      factory = ctx.getSocketFactory();
    } catch (Exception e) { factory = null; }
  }

  /**
   * Anfrage an den Hof-Server (Gegenstück am PC: desktop/src-tauri/src/hof.rs hof_http).
   * Vertraut NUR gemerkten Fingerabdrücken – die WebView selbst nimmt kein selbst ausgestelltes Zertifikat an.
   *   http({ url, method, headers, body, timeout }) → { status, body }
   */
  @PluginMethod
  public void http(PluginCall call) {
    String url = call.getString("url", ""), method = call.getString("method", "GET"), body = call.getString("body", null);
    int timeout = call.getInt("timeout", 60000);
    JSObject headers = call.getObject("headers", new JSObject());
    new Thread(() -> {
      HttpsURLConnection c = null;
      try {
        URI u = URI.create(url);
        if (!"https".equals(u.getScheme()) || u.getHost() == null) throw new Exception("Adresse muss mit https:// beginnen");
        if (factory == null) throw new Exception("TLS nicht verfügbar");
        c = (HttpsURLConnection) u.toURL().openConnection();
        c.setSSLSocketFactory(factory);
        c.setHostnameVerifier(verifier);
        c.setConnectTimeout(Math.min(timeout, 6000));
        c.setReadTimeout(timeout);
        c.setUseCaches(false);
        c.setInstanceFollowRedirects(false);
        c.setRequestMethod(method == null ? "GET" : method.toUpperCase(java.util.Locale.ROOT));
        Iterator<String> it = headers.keys();
        while (it.hasNext()) { String k = it.next(); c.setRequestProperty(k, headers.getString(k)); }
        if (body != null) {
          byte[] b = body.getBytes(StandardCharsets.UTF_8);
          c.setDoOutput(true);
          c.setFixedLengthStreamingMode(b.length);
          try (OutputStream o = c.getOutputStream()) { o.write(b); }
        }
        int status = c.getResponseCode();
        InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (in != null) try (InputStream i = in) { byte[] buf = new byte[65536]; int n; while ((n = i.read(buf)) > 0) out.write(buf, 0, n); }
        JSObject r = new JSObject();
        r.put("status", status);
        r.put("body", new String(out.toByteArray(), StandardCharsets.UTF_8));
        call.resolve(r);
      } catch (Exception e) {
        if (c != null) c.disconnect();
        // fremdes Zertifikat: eigener Code, damit die App „anderes Zertifikat – neu koppeln?“ zeigt statt „nicht erreichbar“
        if (HofTrust.pinAbgelehnt(e)) call.reject(HofTrust.TEXT_PIN, HofTrust.CODE_PIN);
        else call.reject("Hof-Server nicht erreichbar: " + e.getMessage());
      }
      // ohne disconnect(): die Verbindung bleibt im Pool (Keep-Alive), der nächste Abgleich spart den TLS-Handshake
    }).start();
  }

  @PluginMethod
  public void trust(PluginCall call) {
    String pin = call.getString("pin", "");
    if (pin == null || !pin.matches("[A-Za-z0-9_-]{43}")) { call.reject("Fingerabdruck ungültig"); return; }
    SharedPreferences p = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    Set<String> s = new HashSet<>(p.getStringSet(KEY, new HashSet<String>()));
    s.add(pin);
    p.edit().putStringSet(KEY, s).apply();
    call.resolve();
  }

  @PluginMethod
  public void probe(PluginCall call) {
    String url = call.getString("url", "");
    new Thread(() -> {
      try {
        URI u = URI.create(url);
        if (!"https".equals(u.getScheme()) || u.getHost() == null) throw new Exception("Adresse muss mit https:// beginnen");
        // nur lesen: der TrustManager merkt sich das Zertifikat und lehnt es ab – der Handshake bricht ab, es geht nichts weg
        HofTrust.Reader reader = new HofTrust.Reader();
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, new TrustManager[] { reader }, null);
        try (SSLSocket s = (SSLSocket) ctx.getSocketFactory().createSocket()) {
          s.connect(new InetSocketAddress(u.getHost(), u.getPort() > 0 ? u.getPort() : 443), 6000);
          s.setSoTimeout(6000);
          try { s.startHandshake(); } catch (SSLException expected) { /* gewollt: Zertifikat nur gelesen */ }
          if (reader.seen == null) throw new Exception("kein Zertifikat erhalten");
          JSObject r = new JSObject();
          r.put("pin", pinOf(reader.seen));
          call.resolve(r);
        }
      } catch (Exception e) { call.reject("Hof-Server nicht erreichbar: " + e.getMessage()); }
    }).start();
  }

  /**
   * Hof-Server im Heimnetz suchen: UDP-Rundruf, jeder Hof-Server antwortet mit Name, Port und Fingerabdruck
   * (Gegenstück: server/discover.ts). Ergebnis: { servers: [{ ip, port, name, id, pin, release }] }
   *   hosts – zusätzlich direkt fragen (zum Testen im Emulator: 10.0.2.2), port – Such-Port (Standard 8443), ms – wie lange warten
   */
  @PluginMethod
  public void discover(PluginCall call) {
    int port = call.getInt("port", 8443), ms = call.getInt("ms", 1500);
    JSArray extra = call.getArray("hosts", new JSArray());
    new Thread(() -> {
      JSArray found = new JSArray();
      Set<String> seen = new HashSet<>();
      try (DatagramSocket s = new DatagramSocket()) {
        s.setBroadcast(true);
        // aufgefüllt auf 512 Bytes: der Hof-Server antwortet nie mit mehr, als er bekommt
        byte[] ask = Arrays.copyOf("AGRAROPEN-SUCHE 1".getBytes(StandardCharsets.US_ASCII), 512);
        List<InetAddress> to = new ArrayList<>();
        to.add(InetAddress.getByName("255.255.255.255"));
        for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
          if (!ni.isUp() || ni.isLoopback()) continue;
          for (InterfaceAddress ia : ni.getInterfaceAddresses()) if (ia.getBroadcast() != null) to.add(ia.getBroadcast());
        }
        for (int i = 0; i < extra.length(); i++) to.add(InetAddress.getByName(extra.getString(i)));
        for (InetAddress a : to) try { s.send(new DatagramPacket(ask, ask.length, a, port)); } catch (Exception e) { /* Netz ohne Rundruf */ }
        long end = System.currentTimeMillis() + ms;
        byte[] buf = new byte[1024];
        while (true) {
          long left = end - System.currentTimeMillis();
          if (left <= 0) break;
          s.setSoTimeout((int) left);
          DatagramPacket p = new DatagramPacket(buf, buf.length);
          try { s.receive(p); } catch (SocketTimeoutException e) { break; }
          try {
            JSObject r = new JSObject(new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8));
            if (!"AgrarOpen".equals(r.getString("app")) || !seen.add(r.getString("id", "") + "")) continue;
            r.put("ip", p.getAddress().getHostAddress());
            r.remove("app");
            found.put(r);
          } catch (Exception e) { /* keine Antwort von AgrarOpen */ }
        }
        JSObject res = new JSObject();
        res.put("servers", found);
        call.resolve(res);
      } catch (Exception e) { call.reject("Suche im Heimnetz nicht möglich: " + e.getMessage()); }
    }).start();
  }
}
