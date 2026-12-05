package io.github.skafuu.agraropen;

import android.graphics.Color;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Hintergrund hinter Statusleiste (Uhr, Akku) und Gestenleiste in der Farbe der App.
 * Ältere System-WebViews (unter Version 140) können nicht bis an den Rand zeichnen: Capacitor rückt das WebView dann
 * von den Leisten ab, und dahinter wäre sonst ein grauer Standard-Hintergrund zu sehen. Neuere WebViews zeichnen selbst
 * bis an den Rand (CSS-Variablen --safe-area-inset-*), dort ist dieser Hintergrund verdeckt.
 *   farbe({ farbe: "#17191c" })
 */
@CapacitorPlugin(name = "Leisten")
public class Leisten extends Plugin {
  @PluginMethod
  public void farbe(PluginCall call) {
    String f = call.getString("farbe", "");
    int c;
    try { c = Color.parseColor(f.trim()); } catch (Exception e) { call.reject("Ungültige Farbe: " + f); return; }
    getActivity().runOnUiThread(() -> {
      View w = getBridge().getWebView();
      if (w.getParent() instanceof View) ((View) w.getParent()).setBackgroundColor(c);
      getActivity().getWindow().getDecorView().setBackgroundColor(c);
      call.resolve();
    });
  }
}
