// Codehouse.exe: the Gatehouse window. A native Windows window that shows the Gatehouse interface with
// Microsoft's WebView2 (the same engine Edge uses, installed with Windows 11). It is not a browser tab: it has
// its own icon, its own taskbar button, no address bar, and a tray icon so approvals still reach you when the
// window is closed.
//
// It starts the Host (which starts the Approver) from the folder around it:
//   Codehouse.exe, runtime\node.exe, app\  (see docs/packaging.md)
//
// Options: --check (start, check, stop, exit code), --browser (use the default browser instead of this
// window), --relay [--public-url URL], --help.
//
// Written in C# 5 so the compiler that ships with Windows can build it (no SDK needed).

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class MainForm : Form
{
    [StructLayout(LayoutKind.Sequential)]
    private struct FlashInfo
    {
        public uint cbSize;
        public IntPtr hwnd;
        public uint dwFlags;
        public uint uCount;
        public uint dwTimeout;
    }

    [DllImport("user32.dll")]
    private static extern bool FlashWindowEx(ref FlashInfo info);

    // Keep the computer awake while a session works (owner, 4 Nov). ES_CONTINUOUS | ES_SYSTEM_REQUIRED keeps it from
    // sleeping; ES_CONTINUOUS alone lets it sleep again. The lid still sleeps. Owner, 25 Dec: ES_DISPLAY_REQUIRED too,
    // unless switched off, so the display does not turn off for being idle and the screen does not lock.
    [DllImport("kernel32.dll")]
    private static extern uint SetThreadExecutionState(uint flags);
    private const uint EsContinuous = 0x80000000;
    private const uint EsSystemRequired = 0x00000001;
    private const uint EsDisplayRequired = 0x00000002;

    private void KeepAwake(bool on, bool screen)
    {
        SetThreadExecutionState(on ? EsContinuous | EsSystemRequired | (screen ? EsDisplayRequired : 0) : EsContinuous);
    }

    private readonly bool check;
    private readonly bool withRelay;
    private readonly bool startInTray;
    private readonly string relayArgs;
    private readonly WebView2 web = new WebView2();
    private readonly Panel splash = new Panel();
    private readonly Label splashTitle = new Label();
    private readonly Label splashText = new Label();
    // The start-up progress: a band across the foot of the picture with what is happening and a moving bar.
    private readonly Panel splashBand = new Panel();
    private readonly ProgressBar splashBar = new ProgressBar();
    private readonly System.Windows.Forms.Timer splashClock = new System.Windows.Forms.Timer();
    private readonly DateTime startedAt = DateTime.Now;
    // What it is doing now and since when, and the steps already done with how long each took. UI thread only.
    private string stage = "Starting Codehouse";
    private DateTime stageSince = DateTime.Now;
    private readonly System.Collections.Generic.List<string> stepsDone = new System.Collections.Generic.List<string>();
    private readonly NotifyIcon tray = new NotifyIcon();
    private readonly StringBuilder log = new StringBuilder();
    private readonly string dataDir;
    private Process host;
    private Process relay;
    private string url;
    private string hostOrigin;
    private bool hostReady;
    private bool webReady;
    private bool navigated;
    private bool quitting;
    private bool toldAboutTray;
    private int checkExit = 1;
    private System.Windows.Forms.Timer timeout;
    // The quick prompt (W1-15): its window, made hidden once the interface has loaded, and its shortcut.
    private CoreWebView2Environment env;
    private QuickOverlay quick;
    // O37: the wing at the top of the screen with what waits on you (Wing.cs).
    private RequestWing wing;
    private ToolStripMenuItem wingItem;
    /// <summary>Sessions in windows of their own (B16), by session id.</summary>
    private readonly System.Collections.Generic.Dictionary<string, PopoutWindow> popouts =
        new System.Collections.Generic.Dictionary<string, PopoutWindow>();
    private ToolStripMenuItem quickItem;
    // E-091: screen-share safe mode; while it is on the quick prompt and the pop-out windows are kept out of captures.
    private ToolStripMenuItem shareItem;
    private bool screenShare;
    private uint hotkeyMods, hotkeyVk;
    private bool hotkeyOn;
    private const int HotkeyId = 1;
    /// <summary>T-137: the same shortcut with Shift added opens the quick prompt with the window you were in pictured.</summary>
    private const int SnapHotkeyId = 2;
    private bool snapOn;
    private const int WM_HOTKEY = 0x0312;

    internal MainForm(bool check, bool withRelay, string relayArgs, bool startInTray)
    {
        this.check = check;
        this.startInTray = startInTray && !check;
        this.withRelay = withRelay;
        this.relayArgs = relayArgs;
        dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Gatehouse");
        Text = "Codehouse";
        MinimumSize = new Size(900, 600);
        Size = new Size(1360, 860);
        StartPosition = FormStartPosition.CenterScreen;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { }
        BackColor = Color.FromArgb(244, 246, 249);

        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = Color.FromArgb(244, 246, 249);
        Controls.Add(web);

        splash.Dock = DockStyle.Fill;
        splash.BackColor = Color.FromArgb(10, 11, 30);
        try
        {
            string pic = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "splash.png");
            if (File.Exists(pic))
            {
                using (MemoryStream ms = new MemoryStream(File.ReadAllBytes(pic))) splash.BackgroundImage = Image.FromStream(ms);
                splash.BackgroundImageLayout = ImageLayout.Zoom;
            }
        }
        catch (Exception) { }
        splashBand.Dock = DockStyle.Bottom;
        splashBand.Height = 176;
        splashBand.BackColor = Color.FromArgb(18, 22, 30);
        splashBand.Padding = new Padding(28, 16, 28, 18);
        splashTitle.Text = "Codehouse";
        splashTitle.Font = new Font("Bahnschrift", 20f, FontStyle.Bold);
        splashTitle.ForeColor = Color.White;
        splashTitle.BackColor = Color.Transparent;
        splashTitle.AutoSize = false;
        splashTitle.Dock = DockStyle.Top;
        splashTitle.Height = 38;
        splashText.Text = "Starting Codehouse. The first start can take a minute.";
        splashText.Font = new Font("Segoe UI", 11f);
        splashText.ForeColor = Color.FromArgb(214, 220, 232);
        splashText.BackColor = Color.Transparent;
        splashText.AutoSize = false;
        splashText.Dock = DockStyle.Fill;
        splashBar.Style = ProgressBarStyle.Marquee;
        splashBar.MarqueeAnimationSpeed = 28;
        splashBar.Dock = DockStyle.Bottom;
        splashBar.Height = 10;
        splashBand.Controls.Add(splashText);
        splashBand.Controls.Add(splashBar);
        splashBand.Controls.Add(splashTitle);
        splash.Controls.Add(splashBand);
        // Each second: what it is doing now, and for how long, so a slow first start never looks stuck.
        splashClock.Interval = 1000;
        splashClock.Tick += delegate
        {
            splashText.Text = SplashText();
        };
        splashClock.Start();
        Controls.Add(splash);
        splash.BringToFront();

        // The tray marks from the Codehouse pack: the normal one, and the one with the amber dot while a decision waits.
        trayNormal = TrayIcon("normal");
        trayAttention = TrayIcon("attention");
        taskbar = new TaskbarButton(this);
        tray.Icon = trayNormal ?? Icon;
        tray.Text = "Codehouse";
        Activated += delegate { tray.Icon = trayNormal ?? Icon; };
        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add("Open Codehouse", null, delegate { ShowWindow(); });
        quickItem = new ToolStripMenuItem("Quick prompt", null, delegate { OpenQuick(); });
        menu.Items.Add(quickItem);
        // Owner, 25 Nov: the Mac's menu layout (AppDelegate.swift's status menu): open and the quick prompt; what shows
        // and how Codehouse starts; then quit.
        menu.Items.Add(new ToolStripSeparator());
        wingItem = new ToolStripMenuItem("Show requests at the top of the screen", null, delegate { SetWingOn(!wingItem.Checked); });
        wingItem.Checked = !File.Exists(WingOffMarker);
        menu.Items.Add(wingItem);
        // As the Mac's Open at Login: the shortcut in your Startup folder the installer makes when you ask it to.
        signInItem = new ToolStripMenuItem("Open at sign-in", null, delegate { SetSignIn(!signInItem.Checked); });
        signInItem.Checked = File.Exists(SignInShortcut);
        menu.Items.Add(signInItem);
        // The page holds the mode (it masks and hides what it shows); the tray only asks it to switch.
        shareItem = new ToolStripMenuItem("Screen-share safe mode", null, delegate { Tell("screenshare-toggle"); });
        menu.Items.Add(shareItem);
        // E-096: start again in safe mode (nothing restored or started, the banner says why); leaving it is on the desktop.
        menu.Items.Add("Start in safe mode", null, delegate { Restart(true); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Quit Codehouse", null, delegate { Quit(); });
        tray.ContextMenuStrip = menu;
        tray.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) ShowWindow(); };
        tray.BalloonTipClicked += delegate { ShowWindow(); };
        tray.Visible = !check;

        if (check)
        {
            // Check mode shows nothing: a window that exists but is off screen and not in the taskbar.
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            Location = new Point(-32000, -32000);
            timeout = new System.Windows.Forms.Timer();
            timeout.Interval = 240000;
            timeout.Tick += delegate { Say("Check failed: it did not finish in 4 minutes."); Finish(1); };
            timeout.Start();
        }
        else LoadBounds();
    }

    private static void Say(string text)
    {
        try { Console.WriteLine("[gatehouse] " + text); } catch (Exception) { }
    }

    // ---- window position ----

    private string BoundsFile { get { return Path.Combine(dataDir, "window.txt"); } }

    private void LoadBounds()
    {
        try
        {
            if (!File.Exists(BoundsFile)) return;
            string[] p = File.ReadAllText(BoundsFile).Trim().Split(' ');
            Rectangle r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
            bool visible = false;
            foreach (Screen s in Screen.AllScreens) if (s.WorkingArea.IntersectsWith(r)) visible = true;
            if (!visible || r.Width < 600 || r.Height < 400) return;
            StartPosition = FormStartPosition.Manual;
            Bounds = r;
            if (p.Length > 4 && p[4] == "1") WindowState = FormWindowState.Maximized;
        }
        catch (Exception) { }
    }

    private void SaveBounds()
    {
        try
        {
            if (check || WindowState == FormWindowState.Minimized) return;
            Rectangle r = WindowState == FormWindowState.Normal ? Bounds : base.RestoreBounds;
            Directory.CreateDirectory(dataDir);
            File.WriteAllText(BoundsFile, r.X + " " + r.Y + " " + r.Width + " " + r.Height + " " + (WindowState == FormWindowState.Maximized ? "1" : "0"));
        }
        catch (Exception) { }
    }

    // ---- starting ----

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        // Started at sign-in: sit in the tray until a request needs you or you open it.
        if (startInTray) Hide();
        string root = Hosting.Root();
        string appDir = Hosting.AppDir(root);
        string hostEntry = Hosting.Entry(appDir, "host");
        string node = Hosting.FindNode(root);
        if (!File.Exists(hostEntry)) { Fail("The application files were not found at " + appDir + ". Keep Codehouse.exe next to its app folder."); return; }
        if (node == null) { Fail("No Node was found. Codehouse needs runtime\\node.exe next to it."); return; }

        Step("Checking Codehouse's files");
        // Off the window's thread, so the picture and its bar keep moving while it runs.
        string linkNote = await System.Threading.Tasks.Task.Run(() => Hosting.FixLinks(node, appDir));
        if (linkNote != null) Remember(linkNote);
        Step("Loading Codehouse's code");
        try
        {
            host = Hosting.StartChild(node, appDir, hostEntry, "", true);
            host.OutputDataReceived += delegate(object s, DataReceivedEventArgs ev)
            {
                if (ev.Data == null) return;
                Match m = Hosting.ReadyLine.Match(ev.Data);
                if (m.Success) OnUi(delegate { OnHostReady(m.Groups[1].Value); });
                else if (ev.Data.Contains("\"event\":\"attention\""))
                {
                    // O34: a chat's offer carries a redacted summary for the balloon.
                    string summary = TaskbarMessage.Summary(ev.Data);
                    OnUi(delegate { Attention(summary); });
                }
                else if (Hosting.ApplyLine.IsMatch(ev.Data)) { string line = ev.Data; OnUi(delegate { ApplyUpdate(line); }); }
                else if (Hosting.RestartLine.IsMatch(ev.Data)) OnUi(delegate { Restart(); });
                else if (Hosting.ProgressLine.IsMatch(ev.Data)) { string text = Hosting.JsonField(ev.Data, "text"); OnUi(delegate { Step(text); }); }
                else if (Hosting.AwakeLine.IsMatch(ev.Data)) { bool on = Hosting.AwakeLine.Match(ev.Data).Groups[1].Value == "true"; bool screen = on && Hosting.AwakeScreen.IsMatch(ev.Data); OnUi(delegate { KeepAwake(on, screen); }); }
                else Remember(ev.Data);
            };
            host.ErrorDataReceived += delegate(object s, DataReceivedEventArgs ev) { if (ev.Data != null) { Remember(ev.Data); KeepError(ev.Data); } };
            host.Exited += delegate { OnUi(delegate { OnHostExited(); }); };
            host.EnableRaisingEvents = true;
            host.BeginOutputReadLine();
            host.BeginErrorReadLine();
            if (withRelay)
            {
                relay = Hosting.StartChild(node, appDir, Hosting.Entry(appDir, "relay"), relayArgs);
                relay.OutputDataReceived += delegate(object s, DataReceivedEventArgs ev) { if (ev.Data != null) Remember("[relay] " + ev.Data); };
                relay.ErrorDataReceived += delegate(object s, DataReceivedEventArgs ev) { if (ev.Data != null) Remember("[relay] " + ev.Data); };
                relay.BeginOutputReadLine();
                relay.BeginErrorReadLine();
            }
        }
        catch (Exception ex) { Fail("Could not start the Host: " + ex.Message); return; }

        try
        {
            string userData = Path.Combine(dataDir, "webview");
            Directory.CreateDirectory(userData);
            env = await CoreWebView2Environment.CreateAsync(null, userData, null);
            await web.EnsureCoreWebView2Async(env);
            OnWebReady();
        }
        catch (Exception ex) { WebViewMissing(ex.Message); }
    }

    private void OnUi(Action a)
    {
        if (IsDisposed) return;
        if (InvokeRequired) { try { BeginInvoke(a); } catch (Exception) { } }
        else a();
    }

    /// <summary>Starts a new step on the start-up picture; the one before goes on the done list with its time.</summary>
    private void Step(string text)
    {
        if (string.IsNullOrEmpty(text) || text == stage) return;
        int took = (int)Math.Round((DateTime.Now - stageSince).TotalSeconds);
        if (stage != "Starting Codehouse") stepsDone.Add(stage + " (" + took + " s)");
        stage = text;
        stageSince = DateTime.Now;
        splashText.Text = SplashText();
    }

    private string SplashText()
    {
        int secs = (int)(DateTime.Now - startedAt).TotalSeconds;
        int now = (int)(DateTime.Now - stageSince).TotalSeconds;
        string text = stage + "  (" + now + " s)";
        if (stepsDone.Count > 0) text += "\r\nDone: " + string.Join(", ", stepsDone.ToArray());
        text += "\r\n" + secs + " second" + (secs == 1 ? "" : "s") + " so far.";
        if (secs > 15) text += " The first start after installing or updating is the slowest: Windows checks each of Codehouse's files once.";
        return text;
    }

    private void Remember(string line)
    {
        string l = line.ToLowerInvariant();
        lock (log)
        {
            log.AppendLine(line);
            if (log.Length > 6000) log.Remove(0, log.Length - 4000);
        }
        if (check) Say(line);
    }

    // What the Host last wrote to its error output: Node says there why it stopped (a fatal error, an assertion) just before
    // a crash that leaves only an exit code. Kept for the Host to read, redact and log when it starts again.
    private readonly System.Collections.Generic.Queue<string> errors = new System.Collections.Generic.Queue<string>();

    private void KeepError(string line)
    {
        lock (errors)
        {
            errors.Enqueue(line.Length > 300 ? line.Substring(0, 300) : line);
            while (errors.Count > 40) errors.Dequeue();
        }
    }

    private string LastStopFile { get { return Path.Combine(dataDir, "last-stop.txt"); } }

    private string Tail()
    {
        lock (log)
        {
            string[] lines = log.ToString().Split(new char[] { '\n' }, StringSplitOptions.RemoveEmptyEntries);
            int from = Math.Max(0, lines.Length - 12);
            return string.Join(Environment.NewLine, lines, from, lines.Length - from).Trim();
        }
    }

    private void OnHostReady(string readyUrl)
    {
        url = readyUrl;
        hostReady = true;
        Step("Opening the window");
        try { hostOrigin = new Uri(url).GetLeftPart(UriPartial.Authority); } catch (Exception) { hostOrigin = null; }
        Say("Ready: " + hostOrigin);
        if (check)
        {
            string msg;
            bool ok = Hosting.CheckHost(url, out msg);
            if (!ok) { Say("Check failed: " + msg + "."); Finish(1); return; }
            Say("Host check passed: " + msg + ".");
        }
        TryNavigate();
    }

    private void OnWebReady()
    {
        webReady = true;
        CoreWebView2 core = web.CoreWebView2;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = true;
        core.Settings.IsBuiltInErrorPageEnabled = false;
        Guard(core);
        core.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs e)
        {
            // Only our own page is ever loaded, so notifications are what it may ask for, and (T-136) the microphone,
            // which it asks for only when you press it with a speech server on this computer named in Settings.
            bool ownPage = url != null && e.Uri != null && e.Uri.StartsWith(new Uri(url).GetLeftPart(UriPartial.Authority) + "/", StringComparison.OrdinalIgnoreCase);
            e.State = e.PermissionKind == CoreWebView2PermissionKind.Notifications
                || (e.PermissionKind == CoreWebView2PermissionKind.Microphone && ownPage)
                ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
        };
        core.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string m = null;
            try { m = e.TryGetWebMessageAsString(); } catch (Exception) { }
            if (m == "attention") Attention();
            else if (TaskbarMessage.Badge(m) >= 0) taskbar.SetCount(TaskbarMessage.Badge(m));
            else if (m == "progress:on" || m == "progress:off") taskbar.SetBusy(m == "progress:on");
            else if (m == "voice") VoiceTyping();
            else if (m != null && m.StartsWith("hotkey:")) SetHotkey(m.Substring("hotkey:".Length));
            else if (m != null && m.StartsWith("popout:")) PopOut(m.Substring("popout:".Length));
            else if (m == "folder-drop") FolderDropped(e);
            else if (m == "screenshare:on" || m == "screenshare:off") ScreenShare(m == "screenshare:on");
            else if (m != null && m.StartsWith("jumplist:", StringComparison.Ordinal)) SetJumpList(m);
        };
        // Only the window's own loads of its page count: a link the guard cancelled, and opened in your browser, also
        // finishes as a failure (OperationCanceled) and must leave the interface as it is (owner, 18 Nov).
        HashSet<ulong> own = OwnLoads(core);
        bool loaded = false;
        core.NavigationCompleted += delegate(object s, CoreWebView2NavigationCompletedEventArgs e)
        {
            LoadOutcome o = NavGuard.Completed(e.IsSuccess, e.WebErrorStatus.ToString(), own.Remove(e.NavigationId), loaded);
            if (o == LoadOutcome.Ignore) return;
            if (o == LoadOutcome.Fatal) { Fail("The window could not load the Codehouse interface (" + e.WebErrorStatus + ")."); return; }
            loaded = true;
            splash.Visible = false;
            splashClock.Stop();
            if (check) CheckPage();
            else
            {
                PrepareQuick();
                PrepareWing();
                OpenPendingFolder();
                OpenPendingLink();
                OpenPendingMenu();
                RegisterLinks();
                SayIfRestarted();
            }
        };
        TryNavigate();
    }

    /// <summary>CH-01: a Codehouse window (this one, a pop-out or the quick prompt) shows only our own page
    /// (packaging/NavGuard.cs). Anything else is cancelled, a web link opens in your browser, and the Host audits it.</summary>
    internal void Guard(CoreWebView2 core)
    {
        core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e)
        {
            if (Refused(e.Uri, "window")) e.Cancel = true;
        };
        core.FrameNavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e)
        {
            if (Refused(e.Uri, "frame")) e.Cancel = true;
        };
        core.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            Refused(e.Uri, "new-window");
        };
    }

    /// <summary>A window's navigations to Codehouse's own page, by id, noted as they start (after the guard, which
    /// never cancels our own page). Each is taken off when it finishes.</summary>
    internal HashSet<ulong> OwnLoads(CoreWebView2 core)
    {
        HashSet<ulong> ids = new HashSet<ulong>();
        core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e)
        {
            if (!e.Cancel && NavGuard.SameOrigin(e.Uri, hostOrigin)) ids.Add(e.NavigationId);
        };
        return ids;
    }

    private bool Refused(string uri, string where)
    {
        NavAction a = NavGuard.Decide(uri, hostOrigin, where);
        if (a == NavAction.Allow) return false;
        if (a == NavAction.External) OpenExternal(uri);
        string at = url;
        string body = NavGuard.Report(where, uri, a);
        if (at != null)
            System.Threading.ThreadPool.QueueUserWorkItem(delegate { Hosting.Post(at, "/api/shell/navigation", body); });
        return true;
    }

    internal static void OpenExternal(string uri)
    {
        try
        {
            Uri u = new Uri(uri);
            if (u.Scheme != "http" && u.Scheme != "https") return;
            ProcessStartInfo psi = new ProcessStartInfo(u.AbsoluteUri);
            psi.UseShellExecute = true;
            Process.Start(psi);
        }
        catch (Exception) { }
    }

    private void TryNavigate()
    {
        if (!hostReady || !webReady || navigated) return;
        navigated = true;
        Step("Opening the window");
        web.CoreWebView2.Navigate(url);
    }

    private async void CheckPage()
    {
        try
        {
            await System.Threading.Tasks.Task.Delay(1500);
            string result = await web.CoreWebView2.ExecuteScriptAsync(
                "JSON.stringify({title: document.title, children: (document.getElementById('root')||{children:[]}).children.length, text: document.body.innerText.slice(0,80)})");
            Say("Window page: " + result);
            bool ok = result.Contains("Codehouse") && !result.Contains("\\\"children\\\":0");
            Say(ok ? "Check passed: the window loaded the interface from the packaged Host." : "Check failed: the window did not show the interface.");
            Finish(ok ? 0 : 1);
        }
        catch (Exception ex)
        {
            Say("Check failed: " + ex.Message);
            Finish(1);
        }
    }

    private void WebViewMissing(string why)
    {
        // Without the WebView2 runtime the interface still works in the default browser. Say so, rather than doing it silently.
        Say("WebView2 is not available (" + why + ")");
        if (check) { Finish(1); return; }
        splashClock.Stop();
        splashBar.Visible = false;
        splashText.Text = "The Microsoft Edge WebView2 runtime is not available on this computer, so Codehouse opened in your default browser instead. You can install the runtime from microsoft.com/edge/webview2 to get this window.";
        if (url != null) OpenExternal(url);
        else
        {
            System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
            t.Interval = 500;
            t.Tick += delegate { if (url != null) { t.Stop(); OpenExternal(url); } };
            t.Start();
        }
    }

    private void OnHostExited()
    {
        // Whatever the Host last said, nothing is working now.
        KeepAwake(false, false);
        if (quitting) return;
        if (check) { Say("Check failed: the Host stopped.\r\n" + Tail()); Finish(1); return; }
        // How it ended, kept in host.log: a process ended by Windows (out of memory, a native crash) leaves no line of
        // its own there (owner, 2 Nov: it stopped with nothing to say why).
        int code = int.MinValue;
        try { code = host.ExitCode; } catch (Exception) { }
        // Owner, 15 Dec: one Codehouse at a time. The Host stops with this code when another Codehouse already runs on this
        // data folder (instance-lock.ts): not a crash, so it is never started again, and the window does not stay.
        if (code == AlreadyRunningExit) { AlreadyRunning(); return; }
        string how = code == int.MinValue ? "an unknown code" : "code " + code + " (0x" + code.ToString("X8") + ")";
        try
        {
            File.AppendAllText(Path.Combine(dataDir, "host.log"),
                DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'") + " the Host stopped unexpectedly with " + how + "\r\n");
        }
        catch (Exception) { }
        // Its last error lines, unredacted, for the Host to redact into host.log and delete when it starts (last-stop.ts).
        try
        {
            string said;
            lock (errors) { said = string.Join("\n", errors.ToArray()); }
            if (said.Trim().Length > 0) File.WriteAllText(LastStopFile, how + "\n" + said);
        }
        catch (Exception) { }
        // Started again by itself, at most three times in ten minutes: open sessions come back as after an update.
        bool again = TakeRestart();
        if (again)
        {
            try { File.WriteAllText(RestartedMarker, how); } catch (Exception) { }
            Restart();
            // Restart closes this window when the new one has started; if it could not start, say so here.
            if (quitting) return;
        }
        Fail("Codehouse stopped unexpectedly, with " + how + "." + (again
            ? " It could not start again by itself."
            : " It started again by itself three times in ten minutes, so it is waiting for you now."));
    }

    /// <summary>The Host's exit code for "another Codehouse is running" (ALREADY_RUNNING_EXIT in instance-lock.ts).</summary>
    internal const int AlreadyRunningExit = 3;

    /// <summary>
    /// Another Codehouse runs on this data folder (one started some other way, since this window's own lock lets only one
    /// window run): close this one. Said in host.log and once in the tray, never as a failure, and nothing is restarted.
    /// </summary>
    private void AlreadyRunning()
    {
        try
        {
            File.AppendAllText(Path.Combine(dataDir, "host.log"),
                DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'") + " this window closed: another Codehouse is already running\r\n");
        }
        catch (Exception) { }
        try { tray.ShowBalloonTip(6000, "Codehouse is already running", "Only one Codehouse runs at a time, so this one closed. The one already running carries on.", ToolTipIcon.Info); }
        catch (Exception) { }
        Quit();
    }

    private string RestartedMarker { get { return Path.Combine(dataDir, "restarted-after-stop.txt"); } }

    /// <summary>True, and noted, when fewer than three restarts after a stop happened in the last ten minutes.</summary>
    private bool TakeRestart()
    {
        try
        {
            string file = Path.Combine(dataDir, "host-restarts.txt");
            DateTime now = DateTime.UtcNow;
            System.Collections.Generic.List<string> recent = new System.Collections.Generic.List<string>();
            if (File.Exists(file))
                foreach (string line in File.ReadAllLines(file))
                {
                    DateTime t;
                    if (DateTime.TryParse(line, null, System.Globalization.DateTimeStyles.RoundtripKind, out t) && (now - t).TotalMinutes < 10)
                        recent.Add(line);
                }
            if (recent.Count >= 3) return false;
            recent.Add(now.ToString("o"));
            Directory.CreateDirectory(dataDir);
            File.WriteAllLines(file, recent.ToArray());
            return true;
        }
        catch (Exception) { return false; }
    }

    /// <summary>After starting again by itself: says so once, in the tray.</summary>
    private void SayIfRestarted()
    {
        try
        {
            if (!File.Exists(RestartedMarker)) return;
            string how = File.ReadAllText(RestartedMarker).Trim();
            File.Delete(RestartedMarker);
            tray.ShowBalloonTip(8000, "Codehouse started again",
                "It stopped unexpectedly (" + how + ") and started again by itself. Open sessions came back.", ToolTipIcon.Info);
        }
        catch (Exception) { }
    }

    private void Fail(string message)
    {
        string t = Tail();
        Say(message + (t.Length > 0 ? "\r\n" + t : ""));
        if (check) { Finish(1); return; }
        splash.Visible = true;
        splash.BringToFront();
        splashClock.Stop();
        splashBar.Visible = false;
        splashBand.Height = Math.Max(260, ClientSize.Height / 2);
        splashTitle.ForeColor = Color.FromArgb(255, 150, 140);
        splashText.Text = message + (t.Length > 0 ? "\r\n\r\nWhat it said:\r\n" + t : "") + "\r\n\r\nClose this window to leave.";
        if (!Visible) ShowWindow();
        quitting = true; // closing now really closes
    }

    private void Finish(int code)
    {
        checkExit = code;
        quitting = true;
        Hosting.StopChildren(relay, host);
        Application.Exit();
    }

    // ---- a folder opened from a terminal (T-002) ----

    /// <summary>Where Codehouse.exe &lt;folder&gt; leaves the folder for the window: read once, then removed.</summary>
    internal static string OpenFolderFile { get { return Path.Combine(Hosting.DataDir(), "open-folder.txt"); } }

    /// <summary>The start-session form with that folder filled in, once the page is up. Nothing starts until you say what to do.</summary>
    internal void OpenPendingFolder()
    {
        if (env == null || url == null) return; // the page is not up yet; it looks again when it is
        string folder = null;
        try
        {
            if (!File.Exists(OpenFolderFile)) return;
            folder = File.ReadAllText(OpenFolderFile).Trim();
            File.Delete(OpenFolderFile);
        }
        catch (Exception ex) { Remember("[open] the folder could not be read: " + ex.Message); return; }
        if (folder.Length == 0 || folder.Length > 1000 || folder.IndexOfAny(new[] { '\r', '\n' }) >= 0 || !Directory.Exists(folder)) return;
        ShowWindow();
        Tell("open-folder:" + folder);
    }

    /// <summary>T-005: a folder dropped on the sidebar. The page cannot know its path; WebView2 gives the window the
    /// dropped item (CoreWebView2File), whose path opens the start-session form as a folder from a terminal does.
    /// Nothing starts until you say what to do. A file is answered "drop-not-folder".</summary>
    private void FolderDropped(CoreWebView2WebMessageReceivedEventArgs e)
    {
        string path = null;
        try
        {
            foreach (object o in e.AdditionalObjects)
            {
                CoreWebView2File f = o as CoreWebView2File;
                if (f != null) { path = f.Path; break; }
            }
        }
        catch (Exception ex) { Remember("[drop] the dropped item could not be read: " + ex.Message); return; }
        string what = NavGuard.Dropped(path, path != null && Directory.Exists(path), path != null && File.Exists(path));
        if (what == "folder") Tell("open-folder:" + path);
        else if (what == "not-folder") Tell("drop-not-folder");
    }

    // ---- the jump list (E-041) ----

    /// <summary>Where Codehouse.exe --menu leaves its action for the window: read once, then removed.</summary>
    internal static string MenuFile { get { return Path.Combine(Hosting.DataDir(), "menu-action.txt"); } }

    /// <summary>The page's recent folders and launch profiles, as the taskbar button's jump list.</summary>
    private void SetJumpList(string m)
    {
        List<JumpMenu.Entry> entries = JumpMenu.Parse(m, Directory.Exists);
        if (entries != null) JumpMenu.Apply(Application.ExecutablePath, entries);
    }

    /// <summary>A jump list item's action, handed to the page: open, start or pause, never an allow.</summary>
    internal void OpenPendingMenu()
    {
        if (env == null || url == null) return; // the page is not up yet; it looks again when it is
        string action;
        try
        {
            if (!File.Exists(MenuFile)) return;
            action = File.ReadAllText(MenuFile).Trim();
            File.Delete(MenuFile);
        }
        catch (Exception ex) { Remember("[menu] the action could not be read: " + ex.Message); return; }
        if (!JumpMenu.ValidAction(action)) return;
        ShowWindow();
        Tell("menu:" + action);
    }

    // ---- prompt links (T-087) ----

    /// <summary>Where Codehouse.exe codehouse://... leaves the link for the window: read once, then removed.</summary>
    internal static string OpenLinkFile { get { return Path.Combine(Hosting.DataDir(), "open-link.txt"); } }

    /// <summary>The link to the page, which opens a draft from it: never a mode, a folder, an account, or a send.</summary>
    internal void OpenPendingLink()
    {
        if (env == null || url == null) return; // the page is not up yet; it looks again when it is
        string link = null;
        try
        {
            if (!File.Exists(OpenLinkFile)) return;
            link = File.ReadAllText(OpenLinkFile).Trim();
            File.Delete(OpenLinkFile);
        }
        catch (Exception ex) { Remember("[link] the link could not be read: " + ex.Message); return; }
        if (!IsLink(link)) return;
        ShowWindow();
        Tell("open-link:" + link);
    }

    /// <summary>A codehouse: link of a size a prompt can be, on one line.</summary>
    internal static bool IsLink(string link)
    {
        return link != null && link.Length <= 20000 && link.StartsWith("codehouse:", StringComparison.OrdinalIgnoreCase)
            && link.IndexOfAny(new[] { '\r', '\n', '\0' }) < 0;
    }

    /// <summary>
    /// codehouse: links open this Codehouse, for you only (HKCU). Written at each start, so an in-app update keeps it
    /// pointing here; only from the installed copy under your Programs folder, so a copy built from source never takes
    /// it over. The installer writes the same key and its uninstaller removes it.
    /// </summary>
    private void RegisterLinks()
    {
        try
        {
            string exe = Application.ExecutablePath;
            string programs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs") + "\\";
            if (!exe.StartsWith(programs, StringComparison.OrdinalIgnoreCase)) return;
            string command = "\"" + exe + "\" --link \"%1\"";
            using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey("Software\\Classes\\codehouse"))
            {
                k.SetValue("", "URL:Codehouse prompt link");
                k.SetValue("URL Protocol", "");
            }
            using (Microsoft.Win32.RegistryKey k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey("Software\\Classes\\codehouse\\shell\\open\\command"))
                if ((k.GetValue("") as string) != command) k.SetValue("", command);
        }
        catch (Exception ex) { Remember("[link] codehouse: links could not be registered: " + ex.Message); }
    }

    // ---- the wing at the top of the screen (O37, the Windows version of the Mac's beside the notch) ----

    /// <summary>Its presence turns the wing off (the tray's switch), so the choice outlasts a restart and an update.</summary>
    private string WingOffMarker { get { return Path.Combine(dataDir, "wing-off"); } }

    private async void PrepareWing()
    {
        if (wing != null || env == null || url == null) return;
        int hash = url.IndexOf('#');
        string wingUrl = hash < 0 ? url + "?view=notch" : url.Substring(0, hash) + "?view=notch" + url.Substring(hash);
        wing = new RequestWing(Guard, delegate(string id)
        {
            // A request to see in full: the main window, on Approvals, with it chosen.
            ShowWindow();
            try { web.CoreWebView2.PostWebMessageAsString("open-request:" + id); } catch (Exception) { }
        });
        wing.On = wingItem == null || wingItem.Checked;
        try { await wing.Prepare(env, wingUrl); }
        catch (Exception ex) { Remember("[wing] the requests wing could not load: " + ex.Message); }
    }

    private void SetWingOn(bool value)
    {
        if (wingItem != null) wingItem.Checked = value;
        try
        {
            if (value) { if (File.Exists(WingOffMarker)) File.Delete(WingOffMarker); }
            else File.WriteAllText(WingOffMarker, "off");
        }
        catch (Exception ex) { Remember("[wing] the choice could not be saved: " + ex.Message); }
        if (wing != null) wing.On = value;
    }

    // ---- the quick prompt ----

    private async void PrepareQuick()
    {
        if (quick != null || env == null || url == null) return;
        int hash = url.IndexOf('#');
        string quickUrl = hash < 0 ? url + "?view=quick" : url.Substring(0, hash) + "?view=quick" + url.Substring(hash);
        quick = new QuickOverlay(Guard, OwnLoads, delegate(string sent)
        {
            // What the quick prompt sent: show the main window on that session, with your words in it.
            ShowWindow();
            try { web.CoreWebView2.PostWebMessageAsString("open-session:" + sent); } catch (Exception) { }
        });
        if (screenShare) CaptureGuard.Exclude(quick.Handle, true);
        try { await quick.Prepare(env, quickUrl); }
        catch (Exception ex) { Remember("[quick] the quick prompt could not load: " + ex.Message); }
    }

    // ---- screen-share safe mode (E-091) ----

    /// <summary>Keeps the quick prompt and every pop-out window out of screen captures while the mode is on.</summary>
    private void ScreenShare(bool on)
    {
        screenShare = on;
        if (shareItem != null) shareItem.Checked = on;
        if (quick != null) CaptureGuard.Exclude(quick.Handle, on);
        foreach (PopoutWindow p in popouts.Values) CaptureGuard.Exclude(p.Handle, on);
        Remember("[screenshare] " + (on ? "on: the quick prompt and pop-outs are kept out of captures" : "off"));
    }

    // ---- a session in its own window (B16) ----

    /// <summary>
    /// Opens a session in a window of its own, or brings its window forward if it has one. Only a session id becomes part
    /// of the address. When the window closes, the main window is told, and shows the session again.
    /// </summary>
    private async void PopOut(string session)
    {
        if (env == null || url == null || !PopoutWindow.SessionId.IsMatch(session)) return;
        PopoutWindow open;
        if (popouts.TryGetValue(session, out open)) { open.Raise(); return; }
        int hash = url.IndexOf('#');
        string query = "?view=pane&session=" + session;
        string paneUrl = hash < 0 ? url + query : url.Substring(0, hash) + query + url.Substring(hash);
        PopoutWindow w = new PopoutWindow(session, Guard);
        popouts[session] = w;
        if (screenShare) CaptureGuard.Exclude(w.Handle, true);
        w.FormClosed += delegate
        {
            popouts.Remove(session);
            Tell("popin:" + session);
        };
        try { await w.Open(env, paneUrl); }
        catch (Exception ex)
        {
            Remember("[popout] the window could not load: " + ex.Message);
            try { w.Close(); } catch (Exception) { }
        }
    }

    /// <summary>The shortcut or the tray: the quick prompt over what you are doing, or the window if it is not ready yet.</summary>
    private void OpenQuick()
    {
        if (quick != null && quick.Ready) quick.Open();
        else ShowWindow();
    }

    /// <summary>T-137: the quick prompt with the window you were in already pictured.</summary>
    private void OpenQuickWithPicture()
    {
        if (quick != null && quick.Ready) quick.OpenWithPicture();
        else ShowWindow();
    }

    /// <summary>T-137: Shift added to the quick prompt's shortcut, when it has none and nothing else holds it.</summary>
    private void SetSnapHotkey()
    {
        if (snapOn) Hotkey.UnregisterHotKey(Handle, SnapHotkeyId);
        snapOn = hotkeyOn && (hotkeyMods & Hotkey.ModShift) == 0
            && Hotkey.RegisterHotKey(Handle, SnapHotkeyId, hotkeyMods | Hotkey.ModShift | Hotkey.ModNoRepeat, hotkeyVk);
        Tell(snapOn ? "hotkey-snap:" + Hotkey.Format(hotkeyMods | Hotkey.ModShift, hotkeyVk) : "hotkey-snap-none");
    }

    private void Tell(string message)
    {
        try { web.CoreWebView2.PostWebMessageAsString(message); } catch (Exception) { }
    }

    /// <summary>
    /// The page says which shortcut you chose (empty for none). It is registered with Windows; if another program has
    /// it, the one before stays and the page is offered three free ones.
    /// </summary>
    private void SetHotkey(string text)
    {
        if (text.Trim().Length == 0)
        {
            if (hotkeyOn) Hotkey.UnregisterHotKey(Handle, HotkeyId);
            hotkeyOn = false;
            SetSnapHotkey();
            quickItem.Text = "Quick prompt";
            Tell("hotkey-off");
            return;
        }
        uint mods, vk;
        string error;
        if (!Hotkey.Parse(text, out mods, out vk, out error)) { Tell("hotkey-bad:" + error); return; }
        if (hotkeyOn && mods == hotkeyMods && vk == hotkeyVk) { Tell("hotkey-ok:" + Hotkey.Format(mods, vk)); return; }
        if (hotkeyOn) Hotkey.UnregisterHotKey(Handle, HotkeyId);
        if (Hotkey.RegisterHotKey(Handle, HotkeyId, mods | Hotkey.ModNoRepeat, vk))
        {
            hotkeyOn = true;
            hotkeyMods = mods;
            hotkeyVk = vk;
            quickItem.Text = "Quick prompt (" + Hotkey.Format(mods, vk) + ")";
            Tell("hotkey-ok:" + Hotkey.Format(mods, vk));
            SetSnapHotkey();
            return;
        }
        if (hotkeyOn) hotkeyOn = Hotkey.RegisterHotKey(Handle, HotkeyId, hotkeyMods | Hotkey.ModNoRepeat, hotkeyVk);
        Tell("hotkey-clash:" + Hotkey.Format(mods, vk) + "|" + string.Join("|", Hotkey.Alternatives(text, Hotkey.IsFree)));
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WM_HOTKEY && m.WParam.ToInt32() == HotkeyId) OpenQuick();
        if (m.Msg == WM_HOTKEY && m.WParam.ToInt32() == SnapHotkeyId) OpenQuickWithPicture();
        base.WndProc(ref m);
    }

    // A shortcut belongs to the window handle; if Windows makes the handle again, register it again.
    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        if (hotkeyOn) Hotkey.RegisterHotKey(Handle, HotkeyId, hotkeyMods | Hotkey.ModNoRepeat, hotkeyVk);
        if (snapOn) Hotkey.RegisterHotKey(Handle, SnapHotkeyId, hotkeyMods | Hotkey.ModShift | Hotkey.ModNoRepeat, hotkeyVk);
        // Backlog U16: Mica behind the title bar where Windows draws it; otherwise the window stays opaque.
        Backdrop.Apply(Handle);
    }

    // ---- voice typing (W1-16) ----

    [DllImport("user32.dll")]
    private static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);

    /// <summary>
    /// The microphone button: presses Win+H for you, which starts Windows voice typing in the box that has the focus
    /// (the page focuses the prompt box first). Windows does the listening and typing; Codehouse hears nothing.
    /// </summary>
    private void VoiceTyping()
    {
        if (!ContainsFocus) return; // only for this window, never typed into another program
        const byte win = 0x5B, h = 0x48;
        const uint up = 0x2;
        keybd_event(win, 0, 0, UIntPtr.Zero);
        keybd_event(h, 0, 0, UIntPtr.Zero);
        keybd_event(h, 0, up, UIntPtr.Zero);
        keybd_event(win, 0, up, UIntPtr.Zero);
    }

    // ---- being a good Windows citizen ----

    internal void ShowWindow()
    {
        if (!Visible) Show();
        ShowInTaskbar = true;
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
        TopMost = true;
        TopMost = false;
    }

    private DateTime lastAttention = DateTime.MinValue;
    private Icon trayNormal;
    private Icon trayAttention;
    // E-025: the taskbar button's count of waiting decisions, and its bar while a session carries on.
    private TaskbarButton taskbar;

    /// <summary>A tray mark from the pack (tray-normal-16.png and the rest, next to the exe), sized for the screen.</summary>
    private static Icon TrayIcon(string state)
    {
        try
        {
            int size = SystemInformation.SmallIconSize.Width > 16 ? 32 : 16;
            string file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "tray-" + state + "-" + size + ".png");
            if (!File.Exists(file)) return null;
            using (Bitmap b = new Bitmap(file)) return Icon.FromHandle(b.GetHicon());
        }
        catch (Exception) { return null; }
    }

    private void Attention(string summary = null)
    {
        if (ContainsFocus && Visible && WindowState != FormWindowState.Minimized) return;
        if (trayAttention != null) tray.Icon = trayAttention;
        // O34: a chat's offer says what it is (redacted by the Host), so it can be judged; it is decided in the window.
        if (summary != null)
        {
            lastAttention = DateTime.UtcNow;
            tray.ShowBalloonTip(8000, "Codehouse: a chat offers a prompt", summary + " Open Codehouse to read it in full and decide.", ToolTipIcon.Warning);
            return;
        }
        // The Host's line and the page can both report the same request; show one notification for it.
        if ((DateTime.UtcNow - lastAttention).TotalSeconds < 3) return;
        lastAttention = DateTime.UtcNow;
        try
        {
            FlashInfo fi = new FlashInfo();
            fi.cbSize = (uint)Marshal.SizeOf(typeof(FlashInfo));
            fi.hwnd = Handle;
            fi.dwFlags = 0x0000000F; // FLASHW_ALL | FLASHW_TIMERNOFG
            fi.uCount = 5;
            if (Visible) FlashWindowEx(ref fi);
        }
        catch (Exception) { }
        // No detail in the balloon: it can show on a locked screen or be mirrored.
        tray.ShowBalloonTip(8000, "Codehouse: a decision is waiting", "Open Codehouse from the tray icon to decide. Your phone was told too if one is paired.", ToolTipIcon.Warning);
    }

    // The Host has the new version ready and you chose to switch: hand over to Codehouse-Update.exe and close.
    private void ApplyUpdate(string line)
    {
        string message;
        if (Hosting.StartUpdater(line, out message)) Quit();
        else Remember("[update] " + message);
    }

    /// <summary>
    /// Restart now, after a setting that needs it: a fresh Codehouse starts, waits for this one to close (--after), and
    /// opens as usual. If it cannot start, this one keeps running and says why.
    /// </summary>
    private void Restart() { Restart(false); }

    /// <summary>E-096: with safe, the new Codehouse starts in safe mode; without it, never, whatever this one was started with.</summary>
    private ToolStripMenuItem signInItem;

    /// <summary>The shortcut that starts Codehouse in the tray when you sign in: the one the installer makes.</summary>
    private static string SignInShortcut
    {
        get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup), "Codehouse.lnk"); }
    }

    /// <summary>Open at sign-in, as the Mac's Open at Login: makes or removes that shortcut, through Windows' own Shell.</summary>
    private void SetSignIn(bool on)
    {
        try
        {
            if (!on)
            {
                if (File.Exists(SignInShortcut)) File.Delete(SignInShortcut);
            }
            else
            {
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                object shell = Activator.CreateInstance(shellType);
                object link = shellType.InvokeMember("CreateShortcut", System.Reflection.BindingFlags.InvokeMethod, null, shell, new object[] { SignInShortcut });
                Type linkType = link.GetType();
                linkType.InvokeMember("TargetPath", System.Reflection.BindingFlags.SetProperty, null, link, new object[] { Application.ExecutablePath });
                linkType.InvokeMember("Arguments", System.Reflection.BindingFlags.SetProperty, null, link, new object[] { "--tray" });
                linkType.InvokeMember("WorkingDirectory", System.Reflection.BindingFlags.SetProperty, null, link, new object[] { Path.GetDirectoryName(Application.ExecutablePath) });
                linkType.InvokeMember("Save", System.Reflection.BindingFlags.InvokeMethod, null, link, null);
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show("Codehouse could not change whether it opens when you sign in: " + ex.Message, "Codehouse");
        }
        signInItem.Checked = File.Exists(SignInShortcut);
    }

    private void Restart(bool safe)
    {
        try
        {
            string args = "--after " + Process.GetCurrentProcess().Id + (withRelay ? " --relay " + relayArgs : "");
            ProcessStartInfo psi = new ProcessStartInfo(Application.ExecutablePath, args);
            psi.UseShellExecute = false;
            if (safe) psi.EnvironmentVariables["GATEHOUSE_SAFE_MODE"] = "1";
            else psi.EnvironmentVariables.Remove("GATEHOUSE_SAFE_MODE");
            psi.WorkingDirectory = Path.GetDirectoryName(Application.ExecutablePath);
            Process.Start(psi);
            Quit();
        }
        catch (Exception ex)
        {
            Remember("[restart] Codehouse could not start again: " + ex.Message);
        }
    }

    private void Quit()
    {
        quitting = true;
        SaveBounds();
        tray.Visible = false;
        Hosting.StopChildren(relay, host);
        Application.Exit();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!quitting && e.CloseReason == CloseReason.UserClosing && !check)
        {
            // Closing the window keeps Gatehouse running in the tray so approvals still reach you.
            e.Cancel = true;
            SaveBounds();
            Hide();
            if (!toldAboutTray)
            {
                toldAboutTray = true;
                tray.ShowBalloonTip(5000, "Codehouse is still running", "Approvals still reach you. Use the tray icon to open it or quit.", ToolTipIcon.Info);
            }
            return;
        }
        base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        if (hotkeyOn) Hotkey.UnregisterHotKey(Handle, HotkeyId);
        if (snapOn) Hotkey.UnregisterHotKey(Handle, SnapHotkeyId);
        tray.Visible = false;
        tray.Dispose();
        Hosting.StopChildren(relay, host);
        base.OnFormClosed(e);
    }

    internal int CheckExit { get { return checkExit; } }
}

internal static class Program
{
    [DllImport("kernel32.dll")]
    private static extern bool AttachConsole(int pid);

    /// <summary>
    /// One Codehouse per data folder. A real install uses the usual data folder and the usual lock, the same in every
    /// version, so an older and a newer copy always see each other. A copy given its own data folder (the update
    /// checks do this) has a lock of its own, so it can never bring forward, or be blocked by, the Codehouse you use.
    /// </summary>
    internal static string SingleInstanceName()
    {
        string data = Environment.GetEnvironmentVariable("GATEHOUSE_DATA_DIR");
        if (string.IsNullOrEmpty(data)) return "";
        string usual = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Gatehouse");
        string full;
        try { full = Path.GetFullPath(data).TrimEnd(Path.DirectorySeparatorChar); }
        catch (Exception) { full = data; }
        if (string.Equals(full, usual, StringComparison.OrdinalIgnoreCase)) return "";
        using (System.Security.Cryptography.SHA256 sha = System.Security.Cryptography.SHA256.Create())
        {
            byte[] h = sha.ComputeHash(Encoding.UTF8.GetBytes(full.ToLowerInvariant()));
            return "." + BitConverter.ToString(h, 0, 8).Replace("-", "");
        }
    }

    [STAThread]
    private static int Main(string[] args)
    {
        AttachConsole(-1); // so --check and --help print in the terminal you ran them from
        bool check = false, browser = false, relay = false, help = false, inTray = false;
        int afterPid = 0;
        string relayArgs = "";
        string openFolder = null;
        string openLink = null;
        string menuAction = null;
        for (int i = 0; i < args.Length; i++)
        {
            string a = args[i];
            if (a == "--check") check = true;
            else if (a == "--browser") browser = true;
            else if (a == "--relay") relay = true;
            else if (a == "--help" || a == "-h" || a == "/?") help = true;
            else if (a == "--tray") inTray = true;
            else if (a == "--no-browser") { }
            else if (a == "--after" && i + 1 < args.Length) int.TryParse(args[++i], out afterPid);
            else if (a == "--public-url" && i + 1 < args.Length) relayArgs = "--public-url \"" + args[++i] + "\"";
            // T-002: a folder to open in Codehouse, from a terminal: --open <folder>, or the folder on its own.
            else if (a == "--open" && i + 1 < args.Length) openFolder = args[++i];
            // T-087: a prompt link, from the browser or another program: --link codehouse://new?prompt=...
            else if (a == "--link" && i + 1 < args.Length) openLink = args[++i];
            // E-041: a jump list item: --menu new, next, pause or profile:<id>.
            else if (a == "--menu" && i + 1 < args.Length) menuAction = args[++i];
            else if (a.StartsWith("codehouse:", StringComparison.OrdinalIgnoreCase) && openLink == null) openLink = a;
            else if (!a.StartsWith("-") && openFolder == null && Directory.Exists(a)) openFolder = a;
            else
            {
                Console.WriteLine("[gatehouse] Unknown option " + a + ". Try --help.");
                return 2;
            }
        }
        if (help)
        {
            Console.WriteLine("Codehouse");
            Console.WriteLine("  Codehouse.exe                 open the Codehouse window");
            Console.WriteLine("  --check                       start, check the window and Host, stop (exit code 0 or 1)");
            Console.WriteLine("  --relay [--public-url URL]    also start the phone Relay (docs\\relay-local.md)");
            Console.WriteLine("  Codehouse.exe <folder>        open Codehouse on a new session in that folder (--open <folder> too)");
            Console.WriteLine("  --link codehouse://new?prompt=...   open a draft of that prompt (nothing is sent)");
            Console.WriteLine("  --menu new|next|pause|profile:<id>   what the taskbar button's jump list does");
            Console.WriteLine("  --tray                        start hidden in the tray (what start at sign-in uses)");
            Console.WriteLine("  --browser                     use the default browser instead of this window");
            Console.WriteLine("Use Codehouse-Console.exe for a console window with the Host's messages.");
            return 0;
        }
        if (browser)
        {
            // The console launcher does exactly this.
            string console = Path.Combine(Hosting.Root(), "Codehouse-Console.exe");
            if (!File.Exists(console)) { Console.WriteLine("[gatehouse] Codehouse-Console.exe was not found."); return 1; }
            Process p = Process.Start(console, relay ? "--relay " + relayArgs : "");
            p.WaitForExit();
            return p.ExitCode;
        }

        // Restarting: the Codehouse that started this one is closing. Wait for it, so this one is the only one.
        if (afterPid > 0)
        {
            try { Process.GetProcessById(afterPid).WaitForExit(30000); }
            catch (Exception) { }
        }
        if (openFolder != null)
        {
            // A folder that is there, as a full path, left for the window (this one or the one already running) to open.
            string full;
            try { full = Path.GetFullPath(openFolder); } catch (Exception) { full = null; }
            if (full == null || !Directory.Exists(full)) { Console.WriteLine("[gatehouse] There is no folder " + openFolder + "."); return 2; }
            try { Directory.CreateDirectory(Hosting.DataDir()); File.WriteAllText(MainForm.OpenFolderFile, full); }
            catch (Exception ex) { Console.WriteLine("[gatehouse] The folder could not be passed on: " + ex.Message); return 1; }
        }
        if (openLink != null)
        {
            // Left for the window (this one or the one already running), which hands it to the page as a draft.
            if (!MainForm.IsLink(openLink)) { Console.WriteLine("[gatehouse] That is not a codehouse: link."); return 2; }
            try { Directory.CreateDirectory(Hosting.DataDir()); File.WriteAllText(MainForm.OpenLinkFile, openLink); }
            catch (Exception ex) { Console.WriteLine("[gatehouse] The link could not be passed on: " + ex.Message); return 1; }
        }
        if (menuAction != null)
        {
            if (!JumpMenu.ValidAction(menuAction)) { Console.WriteLine("[gatehouse] That is not a menu action."); return 2; }
            try { Directory.CreateDirectory(Hosting.DataDir()); File.WriteAllText(MainForm.MenuFile, menuAction); }
            catch (Exception ex) { Console.WriteLine("[gatehouse] The action could not be passed on: " + ex.Message); return 1; }
        }
        bool created;
        string lockName = SingleInstanceName();
        Mutex single = new Mutex(true, "Local\\Gatehouse.App" + lockName, out created);
        if (!created && !check)
        {
            // Already running: bring that window forward instead of starting a second Host.
            try { EventWaitHandle.OpenExisting("Local\\Gatehouse.Show" + lockName).Set(); } catch (Exception) { }
            return 0;
        }
        EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\Gatehouse.Show" + lockName);

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        MainForm form = new MainForm(check, relay, relayArgs, inTray);
        Thread watcher = new Thread(delegate()
        {
            while (show.WaitOne())
            {
                try { form.BeginInvoke((Action)delegate { form.ShowWindow(); form.OpenPendingFolder(); form.OpenPendingLink(); form.OpenPendingMenu(); }); } catch (Exception) { }
            }
        });
        watcher.IsBackground = true;
        watcher.Start();
        Application.Run(form);
        return check ? form.CheckExit : 0;
    }
}
