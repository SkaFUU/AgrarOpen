package io.github.skafuu.agraropen;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

/**
 * Datei im passenden Programm des Handys öffnen (z. B. Beleg-PDF) – der WebView kann keine PDF anzeigen.
 *   oeffnen({ name, mime, data })  data = Inhalt als Base64. Die Datei kommt in den Cache-Ordner der App (cache/belege,
 *   wird beim nächsten Öffnen ersetzt) und wird über den FileProvider nur zum Lesen freigegeben.
 */
@CapacitorPlugin(name = "Datei")
public class Datei extends Plugin {
  @PluginMethod
  public void oeffnen(PluginCall call) {
    String name = call.getString("name", "Beleg.pdf").replaceAll("[\\\\/:*?\"<>|]", "_");
    String mime = call.getString("mime", "application/pdf");
    String data = call.getString("data", "");
    try {
      File dir = new File(getContext().getCacheDir(), "belege");
      if (dir.exists()) { File[] alt = dir.listFiles(); if (alt != null) for (File f : alt) f.delete(); }
      else dir.mkdirs();
      File f = new File(dir, name);
      try (FileOutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(data, Base64.DEFAULT)); }
      Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
      Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      getActivity().startActivity(Intent.createChooser(i, name).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
      call.resolve();
    } catch (ActivityNotFoundException e) {
      call.reject("Kein Programm zum Öffnen von PDF-Dateien auf diesem Handy.");
    } catch (Exception e) {
      call.reject("Öffnen ging nicht: " + e.getMessage());
    }
  }
}
