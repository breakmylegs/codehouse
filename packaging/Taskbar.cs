// E-025 (enhancements rank 25, 2 Dec; ADR 0061): the taskbar button shows how many decisions are waiting, as a small
// overlay on Codehouse's icon, and moves while a Max approval session carries on by itself. A number only, never what
// is waiting (the taskbar can be mirrored or seen over a shoulder). The page says, with "badge:N" and "progress:on" or
// "progress:off"; the Mac's Dock does its own (packaging/mac).
using System;
using System.Runtime.InteropServices;
#if !TASKBAR_CLI
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Windows.Forms;
#endif

static class TaskbarMessage
{
    /// <summary>The count in "badge:N" (0 to 999), or -1 when the message is not one.</summary>
    public static int Badge(string m)
    {
        if (m == null || !m.StartsWith("badge:", StringComparison.Ordinal)) return -1;
        string n = m.Substring("badge:".Length);
        if (n.Length == 0 || n.Length > 3) return -1;
        foreach (char c in n) if (c < '0' || c > '9') return -1;
        return int.Parse(n);
    }

    /// <summary>What the overlay says: nothing at none, the number up to 9, then 9+.</summary>
    public static string Label(int n)
    {
        if (n <= 0) return null;
        return n > 9 ? "9+" : n.ToString();
    }

    /// <summary>
    /// O34: the redacted summary on the Host's "attention" line, which only a chat's offer to its code session carries
    /// (who offers it, to whom, its first line and why), for the tray's balloon. At most 200 characters (a balloon takes 255), on one line,
    /// with no control characters. Null when the line has none.
    /// </summary>
    public static string Summary(string line)
    {
        if (line == null) return null;
        System.Text.RegularExpressions.Match m = System.Text.RegularExpressions.Regex.Match(line, "\"summary\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
        if (!m.Success) return null;
        string s;
        try { s = System.Text.RegularExpressions.Regex.Unescape(m.Groups[1].Value); }
        catch (ArgumentException) { return null; }
        System.Text.StringBuilder b = new System.Text.StringBuilder();
        foreach (char c in s) b.Append(char.IsControl(c) ? ' ' : c);
        s = b.ToString().Trim();
        if (s.Length == 0) return null;
        return s.Length > 200 ? s.Substring(0, 197) + "..." : s;
    }

#if TASKBAR_CLI
    static int Main(string[] args)
    {
        if (args.Length == 2 && args[0] == "--summary") { Console.WriteLine(Summary(args[1]) ?? "none"); return 0; }
        int n = Badge(args.Length > 0 ? args[0] : null);
        Console.WriteLine(n < 0 ? "none" : (Label(n) ?? "clear"));
        return 0;
    }
#endif
}

#if !TASKBAR_CLI
/// <summary>The taskbar button of one window: its overlay and its progress. A failure leaves the button as it was.</summary>
sealed class TaskbarButton
{
    [ComImport, Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ITaskbarList3
    {
        void HrInit();
        void AddTab(IntPtr hwnd);
        void DeleteTab(IntPtr hwnd);
        void ActivateTab(IntPtr hwnd);
        void SetActiveAlt(IntPtr hwnd);
        void MarkFullscreenWindow(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool fullscreen);
        void SetProgressValue(IntPtr hwnd, ulong completed, ulong total);
        void SetProgressState(IntPtr hwnd, int flags);
        void RegisterTab(IntPtr tab, IntPtr main);
        void UnregisterTab(IntPtr tab);
        void SetTabOrder(IntPtr tab, IntPtr before);
        void SetTabActive(IntPtr tab, IntPtr main, uint reserved);
        void ThumbBarAddButtons(IntPtr hwnd, uint count, IntPtr buttons);
        void ThumbBarUpdateButtons(IntPtr hwnd, uint count, IntPtr buttons);
        void ThumbBarSetImageList(IntPtr hwnd, IntPtr images);
        void SetOverlayIcon(IntPtr hwnd, IntPtr icon, [MarshalAs(UnmanagedType.LPWStr)] string description);
    }

    [ComImport, Guid("56FDF344-FD6D-11d0-958A-006097C9A090"), ClassInterface(ClassInterfaceType.None)]
    private class TaskbarList { }

    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr icon);

    private const int NoProgress = 0;
    private const int Indeterminate = 1;

    private readonly Form form;
    private ITaskbarList3 list;
    private IntPtr icon = IntPtr.Zero;
    private string shown;

    public TaskbarButton(Form form)
    {
        this.form = form;
    }

    private ITaskbarList3 List()
    {
        if (list != null) return list;
        try
        {
            ITaskbarList3 l = (ITaskbarList3)new TaskbarList();
            l.HrInit();
            list = l;
        }
        catch (Exception) { }
        return list;
    }

    /// <summary>Shows the count on the button, or clears it at none.</summary>
    public void SetCount(int n)
    {
        string label = TaskbarMessage.Label(n);
        if (label == shown) return;
        ITaskbarList3 l = List();
        if (l == null || !form.IsHandleCreated) return;
        IntPtr next = label == null ? IntPtr.Zero : Draw(label);
        try
        {
            l.SetOverlayIcon(form.Handle, next, label == null ? "" : (n == 1 ? "1 decision waiting" : n + " decisions waiting"));
            shown = label;
            if (icon != IntPtr.Zero) DestroyIcon(icon);
            icon = next;
        }
        catch (Exception)
        {
            if (next != IntPtr.Zero) DestroyIcon(next);
        }
    }

    /// <summary>Moves the button's bar while a session carries on by itself, and stops it.</summary>
    public void SetBusy(bool busy)
    {
        ITaskbarList3 l = List();
        if (l == null || !form.IsHandleCreated) return;
        try { l.SetProgressState(form.Handle, busy ? Indeterminate : NoProgress); }
        catch (Exception) { }
    }

    /// <summary>A small round badge with the number, in the system's highlight colour so it follows high contrast.</summary>
    private static IntPtr Draw(string label)
    {
        using (Bitmap b = new Bitmap(16, 16))
        using (Graphics g = Graphics.FromImage(b))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.Clear(Color.Transparent);
            using (Brush fill = new SolidBrush(SystemColors.Highlight)) g.FillEllipse(fill, 0, 0, 15, 15);
            using (Font f = new Font("Segoe UI", label.Length > 1 ? 6.5f : 8f, FontStyle.Bold, GraphicsUnit.Point))
            using (Brush text = new SolidBrush(SystemColors.HighlightText))
            using (StringFormat sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
                g.DrawString(label, f, text, new RectangleF(0, 0, 16, 16), sf);
            return b.GetHicon();
        }
    }
}
#endif
