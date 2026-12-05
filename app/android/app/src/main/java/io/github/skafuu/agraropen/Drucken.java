package io.github.skafuu.agraropen;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintJob;
import android.print.PrintManager;
import android.webkit.WebView;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Drucken bzw. „Als PDF speichern“ über den Android-Druckdienst – window.print() tut im WebView nichts.
 *   seite({ titel })  – druckt die aktuelle Seite (Druck-Ansicht wie im Browser, @media print);
 *                       kommt erst zurück, wenn der Druck fertig oder abgebrochen ist (die Seite muss bis dahin so bleiben)
 */
@CapacitorPlugin(name = "Drucken")
public class Drucken extends Plugin {
  @PluginMethod
  public void seite(PluginCall call) {
    String titel = call.getString("titel", "AgrarOpen");
    getActivity().runOnUiThread(() -> {
      try {
        WebView w = getBridge().getWebView();
        PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
        PrintJob job = pm.print(titel, w.createPrintDocumentAdapter(titel), new PrintAttributes.Builder().build());
        Handler h = new Handler(Looper.getMainLooper());
        h.postDelayed(new Runnable() {
          @Override public void run() {
            if (job.isCompleted() || job.isCancelled() || job.isFailed() || job.isBlocked()) call.resolve();
            else h.postDelayed(this, 700);
          }
        }, 1500);
      } catch (Exception e) { call.reject("Drucken geht nicht: " + e.getMessage()); }
    });
  }
}
