// AgrarOpen für Windows: Symbol neben der Uhr, startet den Hof-Server unsichtbar und hält ihn am Laufen.
// Übersetzt mit dem C#-Compiler, der in jedem Windows steckt (.NET Framework 4) – siehe tools/build-windows.mjs.
// Bewusst C# 5 (ohne neuere Sprachmittel), damit csc.exe aus Windows reicht.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

static class Program {
  /// Port für Handys und andere PCs (https); am eigenen PC zusätzlich Port+1 (http, nur 127.0.0.1). Änderbar im Menü.
  public static int Port { get {
    int p; if (int.TryParse(Environment.GetEnvironmentVariable("AGRAROPEN_TEST_PORT"), out p)) return p;   // nur zum Testen
    p = Settings.Get("Port", 8443); return p >= 1024 && p <= 65534 ? p : 8443; } }
  public static int Local { get { return Port + 1; } }
  public static string AppUrl { get { return "http://127.0.0.1:" + Local; } }
  public static readonly string Dir = AppDomain.CurrentDomain.BaseDirectory;
  public static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AgrarOpen", "Server");

  [STAThread]
  static void Main(string[] args) {
    Application.EnableVisualStyles();
    Application.SetCompatibleTextRenderingDefault(false);
    if (args.Contains("--verbinden")) { Application.Run(new ConnectForm()); return; }   // Startmenü: "AgrarOpen – Handy verbinden"
    bool auto = args.Contains("--autostart"), created;
    using (var one = new Mutex(true, "AgrarOpen-Hof-Server", out created)) {
      if (!created) { if (!auto) OpenApp(); return; }   // läuft schon → nur das Fenster öffnen
      Application.Run(new Tray(auto));
    }
  }

  /// App im eigenen Fenster öffnen (Edge im App-Modus), sonst im Standard-Browser
  public static void OpenApp() {
    string edge = FindEdge();
    try {
      if (edge != null) Process.Start(edge, "--app=" + AppUrl);
      else Process.Start(AppUrl);
    } catch { try { Process.Start(AppUrl); } catch { } }
  }
  static string FindEdge() {
    const string key = @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe";
    foreach (var root in new[] { Registry.CurrentUser, Registry.LocalMachine }) {
      using (var k = root.OpenSubKey(key)) { var p = k == null ? null : k.GetValue("") as string; if (p != null && File.Exists(p)) return p; }
    }
    foreach (var pf in new[] { Environment.GetEnvironmentVariable("ProgramFiles(x86)"), Environment.GetEnvironmentVariable("ProgramFiles") }) {
      if (pf == null) continue;
      var p = Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe");
      if (File.Exists(p)) return p;
    }
    return null;
  }

  /// Hof-Code aus server.json (legt der Server beim ersten Start an)
  public static string Code() {
    try { var m = Regex.Match(File.ReadAllText(Path.Combine(Data, "server.json")), "\"code\"\\s*:\\s*\"([^\"]+)\""); if (m.Success) return m.Groups[1].Value; } catch { }
    return null;
  }

  /// Adressen im Heimnetz – zuerst die Netzwerke mit Router (echtes WLAN/LAN), virtuelle danach
  public static string[] Addresses() {
    var main = new System.Collections.Generic.List<string>(); var other = new System.Collections.Generic.List<string>();
    foreach (var ni in NetworkInterface.GetAllNetworkInterfaces()) {
      if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback || ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
      var ip = ni.GetIPProperties();
      bool gw = ip.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any));
      foreach (var a in ip.UnicastAddresses) {
        if (a.Address.AddressFamily != AddressFamily.InterNetwork || a.Address.ToString().StartsWith("169.254.")) continue;
        (gw ? main : other).Add("https://" + a.Address + ":" + Port);
      }
    }
    return (main.Count > 0 ? main : other).ToArray();   // virtuelle Netze (VirtualBox, Hyper-V) nur, wenn es nichts anderes gibt
  }
}

class Tray : ApplicationContext {
  readonly NotifyIcon icon = new NotifyIcon();
  readonly Control ui = new Control();
  readonly IntPtr job = Job.Create();
  bool auto;
  Process proc;
  bool quitting, ready, warnedCrash, restarting;
  int fails;
  DateTime started;
  StreamWriter log;
  ToolStripMenuItem miAuto, miAwake;

  public Tray(bool autostart) {
    auto = autostart;
    ui.CreateControl();
    var ico = Path.Combine(Program.Dir, "agraropen.ico");
    icon.Icon = File.Exists(ico) ? new Icon(ico, SystemInformation.SmallIconSize) : SystemIcons.Application;
    icon.Text = "AgrarOpen – Hof-Server startet …";
    icon.ContextMenuStrip = Menu();
    icon.DoubleClick += delegate { Program.OpenApp(); };
    icon.Visible = true;
    Awake(Settings.Get("KeepAwake", 1) == 1);
    Directory.CreateDirectory(Program.Data);
    OpenLog();
    StartServer();
    var t = new System.Windows.Forms.Timer { Interval = 3000 };
    t.Tick += delegate { CheckUpdate(); };
    t.Start();
  }

  // Update: der Hof-Server hat das Installationsprogramm geladen und geprüft (Signatur + Prüfsumme) → hier starten.
  // Windows fragt dabei einmal nach (Administrator), das Installationsprogramm beendet dieses Programm und startet es danach neu.
  void CheckUpdate() {
    var dir = Path.Combine(Program.Data, "update"); var ready = Path.Combine(dir, "ready.json");
    if (quitting || !File.Exists(ready)) return;
    string file = null;
    try { var m = Regex.Match(File.ReadAllText(ready), "\"file\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\""); if (m.Success) file = Regex.Unescape(m.Groups[1].Value); } catch { }
    try { File.Delete(ready); } catch { return; }
    if (file == null || !File.Exists(file) || !Path.GetFullPath(file).StartsWith(Path.GetFullPath(dir), StringComparison.OrdinalIgnoreCase)) return;
    Log("Update wird installiert: " + file);
    icon.ShowBalloonTip(10000, "AgrarOpen", "Update wird installiert – bitte die Windows-Rückfrage mit Ja bestätigen.", ToolTipIcon.Info);
    try {
      Process.Start(new ProcessStartInfo(file, "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-") { UseShellExecute = true });
    } catch (Exception ex) {
      Log("Update nicht gestartet: " + ex.Message);
      var why = ex is System.ComponentModel.Win32Exception && ((System.ComponentModel.Win32Exception)ex).NativeErrorCode == 1223
        ? "Abgebrochen – die Windows-Rückfrage wurde mit Nein beantwortet." : ex.Message;
      try { File.WriteAllText(Path.Combine(dir, "result.json"), "{\"ok\":false,\"error\":\"" + why.Replace("\\", "\\\\").Replace("\"", "'") + "\"}", new UTF8Encoding(false)); } catch { }
    }
  }

  ContextMenuStrip Menu() {
    var m = new ContextMenuStrip();
    var open = new ToolStripMenuItem("AgrarOpen öffnen", null, delegate { Program.OpenApp(); });
    open.Font = new Font(open.Font, FontStyle.Bold);
    m.Items.Add(open);
    m.Items.Add("Andere Geräte verbinden …", null, delegate { new ConnectForm().Show(); });
    m.Items.Add(new ToolStripSeparator());
    miAuto = new ToolStripMenuItem("Mit Windows starten", null, delegate { Autostart.Set(!miAuto.Checked); miAuto.Checked = Autostart.On(); });
    miAwake = new ToolStripMenuItem("PC nicht einschlafen lassen", null, delegate { Awake(!miAwake.Checked); Settings.Set("KeepAwake", miAwake.Checked ? 1 : 0); });
    m.Items.Add(miAuto); m.Items.Add(miAwake);
    m.Items.Add("Port ändern …", null, delegate { ChangePort(); });
    m.Items.Add("Datenordner öffnen", null, delegate { Process.Start("explorer.exe", "\"" + Program.Data + "\""); });
    m.Items.Add("Protokoll anzeigen", null, delegate { if (log != null) log.Flush(); Process.Start("notepad.exe", "\"" + LogPath + "\""); });
    m.Items.Add(new ToolStripSeparator());
    m.Items.Add("Hof-Server beenden", null, delegate { Quit(); });
    m.Opening += delegate { miAuto.Checked = Autostart.On(); };
    return m;
  }

  // Ohne das schläft der PC nach der eingestellten Zeit ein – dann erreicht das Handy den Server nicht mehr.
  // Bildschirm darf trotzdem ausgehen.
  [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
  void Awake(bool on) {
    SetThreadExecutionState(on ? 0x80000001u : 0x80000000u);   // ES_CONTINUOUS | ES_SYSTEM_REQUIRED
    if (miAwake != null) miAwake.Checked = on;
  }

  string LogPath { get { return Path.Combine(Program.Data, "server.log"); } }
  void OpenLog() {
    try {
      if (File.Exists(LogPath) && new FileInfo(LogPath).Length > 1000000) File.Copy(LogPath, LogPath + ".alt", true);
      var fs = new FileStream(LogPath, File.Exists(LogPath) && new FileInfo(LogPath).Length <= 1000000 ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.ReadWrite);
      log = new StreamWriter(fs, new UTF8Encoding(false)); log.AutoFlush = true;
    } catch { log = null; }
  }
  void Log(string s) { if (s == null || log == null) return; lock (log) { try { log.WriteLine(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + s); } catch { } } }

  void StartServer() {
    var node = Path.Combine(Program.Dir, "node.exe");
    var si = new ProcessStartInfo(node, "--no-warnings \"" + Path.Combine(Program.Dir, "server.mjs") + "\"") {
      UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Program.Dir,
      RedirectStandardOutput = true, RedirectStandardError = true,
      StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
    };
    si.EnvironmentVariables["AGRAROPEN_DATA"] = Program.Data;
    si.EnvironmentVariables["AGRAROPEN_KIND"] = "windows";
    si.EnvironmentVariables["AGRAROPEN_PORT"] = Program.Port.ToString();
    si.EnvironmentVariables["AGRAROPEN_LOCAL_PORT"] = Program.Local.ToString();
    try {
      proc = new Process { StartInfo = si, EnableRaisingEvents = true };
      proc.OutputDataReceived += (s, e) => Log(e.Data);
      proc.ErrorDataReceived += (s, e) => Log(e.Data);
      proc.Exited += (s, e) => ui.BeginInvoke(new Action(Stopped));
      proc.Start();
      Job.Add(job, proc.Handle);   // stirbt dieses Programm, stirbt der Server mit
      proc.BeginOutputReadLine(); proc.BeginErrorReadLine();
      started = DateTime.Now;
      Log("Hof-Server gestartet");
      ThreadPool.QueueUserWorkItem(delegate { WaitReady(); });
    } catch (Exception ex) {
      Log("Start fehlgeschlagen: " + ex.Message);
      icon.ShowBalloonTip(10000, "AgrarOpen", "Hof-Server konnte nicht starten: " + ex.Message, ToolTipIcon.Error);
    }
  }

  void WaitReady() {
    for (int i = 0; i < 60 && !quitting; i++) {
      try {
        using (var wc = new WebClient()) wc.DownloadString(Program.AppUrl + "/api/info");
        ui.BeginInvoke(new Action(delegate {
          bool first = !ready; ready = true; fails = 0;
          icon.Text = "AgrarOpen – Hof-Server läuft";
          if (first && !auto) Program.OpenApp();
        }));
        return;
      } catch { Thread.Sleep(500); }
    }
  }

  void ChangePort() {
    var f = new Form { Text = "Port ändern – AgrarOpen", Font = new Font("Segoe UI", 11f), FormBorderStyle = FormBorderStyle.FixedDialog,
      MaximizeBox = false, MinimizeBox = false, StartPosition = FormStartPosition.CenterScreen, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, TopMost = true };
    var p = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, AutoSize = true, WrapContents = false, Padding = new Padding(18, 14, 24, 16) };
    p.Controls.Add(new Label { AutoSize = true, MaximumSize = new Size(460, 0), Text =
      "Nur ändern, wenn ein anderes Programm den Port schon belegt.\n\nDanach ändert sich die Adresse: Handys und andere PCs einmal neu verbinden " +
      "(Einrichten → Geräte & Hof-Server → Hof-Server). Auf diesem PC holt sich die App die Daten neu vom Hof-Server." });
    var num = new NumericUpDown { Minimum = 1024, Maximum = 65534, Value = Program.Port, Width = 120, Margin = new Padding(0, 12, 0, 0) };
    p.Controls.Add(num);
    p.Controls.Add(new Label { AutoSize = true, ForeColor = Color.DimGray, Font = new Font("Segoe UI", 9.5f), Text = "Üblich: 8443. Am eigenen PC wird zusätzlich der Port danach verwendet." });
    var row = new FlowLayoutPanel { AutoSize = true, Margin = new Padding(0, 14, 0, 0) };
    var ok = new Button { Text = "Übernehmen", AutoSize = true, Padding = new Padding(8, 4, 8, 4), DialogResult = DialogResult.OK };
    var no = new Button { Text = "Abbrechen", AutoSize = true, Padding = new Padding(8, 4, 8, 4), DialogResult = DialogResult.Cancel };
    row.Controls.Add(ok); row.Controls.Add(no); p.Controls.Add(row);
    f.Controls.Add(p); f.AcceptButton = ok; f.CancelButton = no;
    if (f.ShowDialog() != DialogResult.OK || (int)num.Value == Program.Port) return;
    Settings.Set("Port", (int)num.Value);
    Log("Port geändert auf " + num.Value);
    restarting = true; ready = false;
    try { if (proc != null && !proc.HasExited) proc.Kill(); else { restarting = false; StartServer(); } } catch { }
  }

  void Stopped() {
    if (quitting) return;
    if (restarting) { restarting = false; auto = false; StartServer(); return; }   // neuer Port → neu starten und App unter neuer Adresse öffnen
    int code = -1; try { code = proc.ExitCode; } catch { }
    Log("Hof-Server beendet (Code " + code + ")");
    icon.Text = "AgrarOpen – Hof-Server gestoppt";
    if (code == 2) {   // Port belegt – meist läuft schon ein Hof-Server (z. B. aus "Hof-Server starten.cmd")
      icon.ShowBalloonTip(15000, "AgrarOpen", "Port " + Program.Port + " oder " + Program.Local + " ist belegt – läuft schon ein anderer Hof-Server? Sonst im Menü „Port ändern“. Neuer Versuch in einer Minute.", ToolTipIcon.Warning);
      Later(60);
      return;
    }
    if ((DateTime.Now - started).TotalSeconds > 120) fails = 0;
    fails++;
    if (!warnedCrash) { warnedCrash = true; icon.ShowBalloonTip(8000, "AgrarOpen", "Der Hof-Server ist abgestürzt und wird neu gestartet. Details unter „Protokoll anzeigen“.", ToolTipIcon.Warning); }
    Later(Math.Min(60, 1 << Math.Min(fails, 6)));
  }
  void Later(int seconds) {
    var t = new System.Windows.Forms.Timer { Interval = seconds * 1000 };
    t.Tick += delegate { t.Stop(); t.Dispose(); if (!quitting) StartServer(); };
    t.Start();
  }

  void Quit() {
    if (MessageBox.Show("Hof-Server wirklich beenden?\n\nHandys und andere PCs können dann nicht mehr abgleichen, bis AgrarOpen wieder gestartet wird. Ihre Änderungen gehen nicht verloren.",
        "AgrarOpen", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
    quitting = true;
    try { if (proc != null && !proc.HasExited) { proc.Kill(); proc.WaitForExit(3000); } } catch { }
    Log("Hof-Server von Hand beendet");
    icon.Visible = false;
    ExitThread();
  }
}

/// Fenster mit Adresse und Hof-Code für Handy und andere PCs
class ConnectForm : Form {
  public ConnectForm() {
    Text = "Andere Geräte verbinden – AgrarOpen";
    Font = new Font("Segoe UI", 11f);
    FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; MinimizeBox = false;
    StartPosition = FormStartPosition.CenterScreen; AutoSize = true; AutoSizeMode = AutoSizeMode.GrowAndShrink;
    TopMost = true;
    var ico = Path.Combine(Program.Dir, "agraropen.ico"); if (File.Exists(ico)) Icon = new Icon(ico);
    var p = new FlowLayoutPanel { FlowDirection = FlowDirection.TopDown, AutoSize = true, WrapContents = false, Padding = new Padding(18, 14, 24, 16) };
    var addr = Program.Addresses();
    var qr = Qr(addr);
    if (qr != null) {
      p.Controls.Add(L("Handy: Kamera auf den QR-Code richten und den Link öffnen.", true, 12f));
      p.Controls.Add(new PictureBox { Image = qr, SizeMode = PictureBoxSizeMode.AutoSize, Margin = new Padding(0, 8, 0, 8) });
      p.Controls.Add(L("Dann die Zertifikatswarnung bestätigen (Erweitert → Weiter) und „Mit Code verbinden“ tippen.", false));
      p.Controls.Add(L("Ohne Kamera, z. B. an einem anderen PC:", true, 11f));
    } else p.Controls.Add(L("Handy oder anderer PC im selben WLAN:", false));
    p.Controls.Add(L("1.  Im Browser diese Adresse öffnen:", false));
    if (addr.Length == 0) p.Controls.Add(L("     (kein Netzwerk gefunden – ist der PC mit dem WLAN/LAN verbunden?)", false));
    foreach (var a in addr) p.Controls.Add(L("     " + a, true, 16f));
    p.Controls.Add(L("2.  Die Zertifikatswarnung bestätigen (Erweitert → Weiter).", false));
    p.Controls.Add(L("3.  „Mit dem Hof-Server verbinden“ wählen und den Hof-Code eingeben:", false));
    var code = qrCode ?? Program.Code();
    p.Controls.Add(code != null ? L("     " + code, true, 22f) : L("     (noch keiner – den Hof-Server einmal starten: AgrarOpen im Startmenü)", false));
    p.Controls.Add(L("Den Hof-Code nicht weitergeben – wer ihn hat, sieht alle Daten des Betriebs.", false, 9.5f, true));
    var row = new FlowLayoutPanel { AutoSize = true, Margin = new Padding(0, 14, 0, 0) };
    var copy = new Button { Text = "Adresse kopieren", AutoSize = true, Padding = new Padding(8, 4, 8, 4), Enabled = addr.Length > 0 };
    copy.Click += delegate { Clipboard.SetText(addr[0]); copy.Text = "Kopiert ✓"; };
    var close = new Button { Text = "Schließen", AutoSize = true, Padding = new Padding(8, 4, 8, 4) };
    close.Click += delegate { Close(); };
    row.Controls.Add(copy); row.Controls.Add(close);
    p.Controls.Add(row);
    Controls.Add(p);
    AcceptButton = close; CancelButton = close;
  }
  /// QR-Code vom Hof-Server holen (enthält Adresse, Hof-Code und Fingerabdruck des Zertifikats) und zeichnen.
  /// Läuft der Server nicht, gibt es keinen QR-Code – dann bleibt es bei Adresse und Hof-Code zum Abtippen.
  string qrCode;
  Bitmap Qr(string[] addr) {
    if (addr.Length == 0) return null;
    try {
      var q = string.Join("&", addr.Select(a => "a=" + Uri.EscapeDataString(new Uri(a).Host)));
      string json;
      using (var wc = new WebClient { Encoding = Encoding.UTF8 }) json = wc.DownloadString(Program.AppUrl + "/api/pair?" + q);
      var c = Regex.Match(json, "\"code\"\\s*:\\s*\"([^\"]+)\""); if (c.Success) qrCode = c.Groups[1].Value;
      var m = Regex.Match(json, "\"qr\"\\s*:\\s*\\[([^\\]]*)\\]");
      if (!m.Success) return null;
      var rows = Regex.Matches(m.Groups[1].Value, "\"([01]+)\"").Cast<Match>().Select(x => x.Groups[1].Value).ToArray();
      int n = rows.Length, s = n <= 37 ? 7 : 5, b = 4;
      if (n == 0) return null;
      var bmp = new Bitmap((n + 2 * b) * s, (n + 2 * b) * s);
      using (var g = Graphics.FromImage(bmp)) {
        g.Clear(Color.White);
        for (int y = 0; y < n; y++) for (int x = 0; x < rows[y].Length; x++) if (rows[y][x] == '1') g.FillRectangle(Brushes.Black, (x + b) * s, (y + b) * s, s, s);
      }
      return bmp;
    } catch { return null; }
  }
  static Label L(string t, bool bold, float size = 11f, bool muted = false) {
    return new Label { Text = t, AutoSize = true, Margin = new Padding(0, 4, 0, 4),
      Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular), ForeColor = muted ? Color.DimGray : SystemColors.ControlText };
  }
}

/// "Mit Windows starten": Eintrag unter HKCU\...\Run (so setzt ihn auch das Installationsprogramm)
static class Autostart {
  const string Key = @"Software\Microsoft\Windows\CurrentVersion\Run", Name = "AgrarOpen";
  public static bool On() { using (var k = Registry.CurrentUser.OpenSubKey(Key)) return k != null && k.GetValue(Name) != null; }
  public static void Set(bool on) {
    using (var k = Registry.CurrentUser.CreateSubKey(Key)) {
      if (on) k.SetValue(Name, "\"" + Application.ExecutablePath + "\" --autostart");
      else k.DeleteValue(Name, false);
    }
  }
}

static class Settings {
  const string Key = @"Software\AgrarOpen";
  public static int Get(string name, int def) { using (var k = Registry.CurrentUser.OpenSubKey(Key)) { var v = k == null ? null : k.GetValue(name); return v is int ? (int)v : def; } }
  public static void Set(string name, int v) { using (var k = Registry.CurrentUser.CreateSubKey(Key)) k.SetValue(name, v, RegistryValueKind.DWord); }
}

/// Windows-Job: Kinder-Prozesse werden beendet, sobald dieses Programm endet – auch bei Absturz oder Taskmanager
static class Job {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attr, string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int cls, ref EXT info, uint len);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
  [StructLayout(LayoutKind.Sequential)] struct BASIC {
    public long PerProcessUserTimeLimit, PerJobUserTimeLimit; public uint LimitFlags;
    public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize; public uint ActiveProcessLimit;
    public UIntPtr Affinity; public uint PriorityClass, SchedulingClass;
  }
  [StructLayout(LayoutKind.Sequential)] struct IO { public ulong A, B, C, D, E, F; }
  [StructLayout(LayoutKind.Sequential)] struct EXT {
    public BASIC Basic; public IO Io;
    public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
  }
  public static IntPtr Create() {
    var job = CreateJobObject(IntPtr.Zero, null);
    var info = new EXT(); info.Basic.LimitFlags = 0x2000;   // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    SetInformationJobObject(job, 9, ref info, (uint)Marshal.SizeOf(typeof(EXT)));
    return job;
  }
  public static void Add(IntPtr job, IntPtr proc) { AssignProcessToJobObject(job, proc); }
}
