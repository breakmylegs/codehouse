using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

/// <summary>
/// E-041: the taskbar button's jump list (right-click). Tasks: New session, Open the next decision, Pause every
/// session; and two lists the page sends: recent folders (a new session there) and launch profiles. Each item starts
/// Codehouse.exe again with a folder or "--menu action", which the running Codehouse hands to the page. Nothing in it
/// can allow anything: the actions open, start or pause, and starting a profile still shows its form.
/// </summary>
static class JumpMenu
{
    public const int MaxEach = 8;
    static readonly Regex Id = new Regex("^[A-Za-z0-9_-]{1,64}$");

    /// <summary>Whether "--menu" was given an action Codehouse knows.</summary>
    public static bool ValidAction(string a)
    {
        if (a == null) return false;
        if (a == "new" || a == "next" || a == "pause") return true;
        return a.StartsWith("profile:", StringComparison.Ordinal) && Id.IsMatch(a.Substring("profile:".Length));
    }

    public sealed class Entry
    {
        public string Kind;
        public string Value;
        public string Name;
        /// <summary>The arguments the item starts Codehouse.exe with.</summary>
        public string Arguments { get { return Kind == "folder" ? "\"" + Value + "\"" : "--menu profile:" + Value; } }
    }

    /// <summary>
    /// The page's "jumplist:" message: lines of kind, value and name, separated by tabs. A folder must be a full path
    /// that is there; a profile an id of letters, digits, _ and -; a name is 80 characters at most, with no control
    /// characters. Anything else is left out, and at most eight of each are kept. Null when it is not the message.
    /// </summary>
    public static List<Entry> Parse(string m, Func<string, bool> folderExists)
    {
        if (m == null || !m.StartsWith("jumplist:", StringComparison.Ordinal) || m.Length > 64000) return null;
        List<Entry> list = new List<Entry>();
        int folders = 0, profiles = 0;
        foreach (string line in m.Substring("jumplist:".Length).Split('\n'))
        {
            string[] p = line.Split('\t');
            if (p.Length != 3) continue;
            string name = p[2].Trim();
            if (name.Length == 0 || name.Length > 80 || HasControl(name)) continue;
            if (p[0] == "folder" && folders < MaxEach)
            {
                string f = p[1];
                if (f.Length > 1000 || HasControl(f) || f.IndexOf('"') >= 0 || !Path.IsPathRooted(f) || f.StartsWith("\\\\", StringComparison.Ordinal) || !folderExists(f)) continue;
                list.Add(new Entry { Kind = "folder", Value = f, Name = name });
                folders++;
            }
            else if (p[0] == "profile" && profiles < MaxEach && Id.IsMatch(p[1]))
            {
                list.Add(new Entry { Kind = "profile", Value = p[1], Name = name });
                profiles++;
            }
        }
        return list;
    }

    static bool HasControl(string s)
    {
        foreach (char c in s) if (char.IsControl(c)) return true;
        return false;
    }

#if JUMPLIST_CLI
    static int Main(string[] args)
    {
        if (args.Length == 2 && args[0] == "--action") { Console.WriteLine(ValidAction(args[1]) ? "valid" : "invalid"); return 0; }
        List<Entry> list = Parse(args.Length > 0 ? args[0].Replace("\\n", "\n").Replace("\\t", "\t") : null, Directory.Exists);
        if (list == null) { Console.WriteLine("none"); return 0; }
        foreach (Entry e in list) Console.WriteLine(e.Kind + "|" + e.Name + "|" + e.Arguments);
        return 0;
    }
#else
    // The shell's jump list, through its COM interfaces (no extra library).
    [ComImport, Guid("6332debf-87b5-4670-90c0-5e57b408a49e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICustomDestinationList
    {
        void SetAppID([MarshalAs(UnmanagedType.LPWStr)] string id);
        void BeginList(out uint minSlots, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object removed);
        void AppendCategory([MarshalAs(UnmanagedType.LPWStr)] string category, [MarshalAs(UnmanagedType.Interface)] IObjectArray items);
        void AppendKnownCategory(int category);
        void AddUserTasks([MarshalAs(UnmanagedType.Interface)] IObjectArray tasks);
        void CommitList();
        void GetRemovedDestinations(ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object removed);
        void DeleteList([MarshalAs(UnmanagedType.LPWStr)] string id);
        void AbortList();
    }

    [ComImport, Guid("92ca9dcd-5622-4bba-a805-5e9f541bd8c9"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IObjectArray
    {
        void GetCount(out uint n);
        void GetAt(uint i, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object o);
    }

    [ComImport, Guid("5632b1a4-e38a-400a-928a-d4cd63230295"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IObjectCollection
    {
        void GetCount(out uint n);
        void GetAt(uint i, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out object o);
        void AddObject([MarshalAs(UnmanagedType.Interface)] object o);
        void AddFromArray([MarshalAs(UnmanagedType.Interface)] IObjectArray a);
        void RemoveObjectAt(uint i);
        void Clear();
    }

    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellLinkW
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int max, IntPtr data, uint flags);
        void GetIDList(out IntPtr pidl);
        void SetIDList(IntPtr pidl);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int max);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder dir, int max);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string dir);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder args, int max);
        void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string args);
        void GetHotkey(out short key);
        void SetHotkey(short key);
        void GetShowCmd(out int cmd);
        void SetShowCmd(int cmd);
        void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder path, int max, out int icon);
        void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path, int icon);
        void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path, uint reserved);
        void Resolve(IntPtr hwnd, uint flags);
        void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
    }

    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        void GetCount(out uint n);
        void GetAt(uint i, out PropertyKey key);
        void GetValue(ref PropertyKey key, out PropVariant value);
        void SetValue(ref PropertyKey key, ref PropVariant value);
        void Commit();
    }

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    struct PropertyKey
    {
        public Guid Format;
        public uint Id;
    }

    [StructLayout(LayoutKind.Explicit)]
    struct PropVariant
    {
        [FieldOffset(0)] public ushort Vt;
        [FieldOffset(8)] public IntPtr Value;
        [FieldOffset(16)] public IntPtr Spare;
    }

    [DllImport("ole32.dll")]
    static extern int PropVariantClear(ref PropVariant pv);

    static readonly Guid DestinationList = new Guid("77f10cf0-3db5-4966-b520-b7c54fd35ed6");
    static readonly Guid Collection = new Guid("2d3468c1-36a7-43b6-ac24-d3f02fd9607a");
    static readonly Guid ShellLink = new Guid("00021401-0000-0000-C000-000000000046");
    static PropertyKey Title = new PropertyKey { Format = new Guid("F29F85E0-4FF9-1068-AB91-08002B27B3D9"), Id = 2 };

    static object Create(Guid clsid) { return Activator.CreateInstance(Type.GetTypeFromCLSID(clsid)); }

    static IShellLinkW Link(string exe, string args, string title)
    {
        IShellLinkW link = (IShellLinkW)Create(ShellLink);
        link.SetPath(exe);
        link.SetArguments(args);
        link.SetIconLocation(exe, 0);
        IPropertyStore store = (IPropertyStore)link;
        PropVariant v = new PropVariant { Vt = 31, Value = Marshal.StringToCoTaskMemUni(title) };
        try
        {
            store.SetValue(ref Title, ref v);
            store.Commit();
        }
        finally { PropVariantClear(ref v); }
        return link;
    }

    /// <summary>Writes the jump list: the three tasks, then the folders and the profiles. Errors are ignored.</summary>
    public static void Apply(string exe, List<Entry> entries)
    {
        try
        {
            ICustomDestinationList list = (ICustomDestinationList)Create(DestinationList);
            uint slots;
            object removed;
            Guid arr = typeof(IObjectArray).GUID;
            list.BeginList(out slots, ref arr, out removed);
            foreach (string kind in new[] { "folder", "profile" })
            {
                IObjectCollection items = (IObjectCollection)Create(Collection);
                int n = 0;
                foreach (Entry e in entries)
                    if (e.Kind == kind) { items.AddObject(Link(exe, e.Arguments, e.Name)); n++; }
                // One you removed from the list by hand is refused by Windows; the rest of the list still goes in.
                if (n > 0)
                    try { list.AppendCategory(kind == "folder" ? "Recent folders" : "Launch profiles", (IObjectArray)items); }
                    catch (Exception) { }
            }
            IObjectCollection tasks = (IObjectCollection)Create(Collection);
            tasks.AddObject(Link(exe, "--menu new", "New session"));
            tasks.AddObject(Link(exe, "--menu next", "Open the next decision"));
            tasks.AddObject(Link(exe, "--menu pause", "Pause every session"));
            list.AddUserTasks((IObjectArray)tasks);
            list.CommitList();
        }
        catch (Exception) { }
    }
#endif
}
