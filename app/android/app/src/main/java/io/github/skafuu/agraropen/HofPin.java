package io.github.skafuu.agraropen;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.cert.Certificate;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Fingerabdrücke der eigenen Hof-Server merken (wie im QR-Code: SHA-256 des öffentlichen Schlüssels, base64url).
 *   trust({ pin })  – merken (aus dem QR-Code)
 *   probe({ url })  – Fingerabdruck des Servers unter der Adresse lesen, ohne etwas zu schicken (zum Abtippen ohne QR-Code)
 */
@CapacitorPlugin(name = "HofPin")
public class HofPin extends Plugin {
  private static final String PREFS = "hofpin", KEY = "pins";

  static String pinOf(X509Certificate cert) {
    try {
      byte[] h = MessageDigest.getInstance("SHA-256").digest(cert.getPublicKey().getEncoded());
      return Base64.encodeToString(h, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    } catch (Exception e) { return ""; }
  }

  static boolean trusted(Context c, String pin) {
    return !pin.isEmpty() && c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(KEY, new HashSet<String>()).contains(pin);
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
        TrustManager[] all = { new X509TrustManager() {   // nur zum Lesen des Zertifikats – es werden keine Daten geschickt
          public void checkClientTrusted(X509Certificate[] c, String a) { }
          public void checkServerTrusted(X509Certificate[] c, String a) { }
          public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        } };
        SSLContext ctx = SSLContext.getInstance("TLS");
        ctx.init(null, all, null);
        try (SSLSocket s = (SSLSocket) ctx.getSocketFactory().createSocket()) {
          s.connect(new InetSocketAddress(u.getHost(), u.getPort() > 0 ? u.getPort() : 443), 6000);
          s.setSoTimeout(6000);
          s.startHandshake();
          Certificate[] chain = s.getSession().getPeerCertificates();
          JSObject r = new JSObject();
          r.put("pin", pinOf((X509Certificate) chain[0]));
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
