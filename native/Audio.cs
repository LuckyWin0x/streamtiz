// Son du PC via le "process loopback" de Windows (10 version 2004 et plus). On capte chaque programme à part,
// sauf l'appli (ses petits sons) et Discord (sinon les amis en vocal s'entendraient en écho), puis on mélange.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;

static unsafe class Audio
{
    [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICompletionHandler { void ActivateCompleted(IAsyncOp op); }
    [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAsyncOp { void GetActivateResult(out int hr, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [ComImport, Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAgile { }
    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        void Initialize(int mode, uint flags, long buffer, long period, WaveFormat* fmt, IntPtr session);
        void GetBufferSize(out uint n); void GetStreamLatency(out long l); void GetCurrentPadding(out uint n);
        void IsFormatSupported(int m, IntPtr f, IntPtr c); void GetMixFormat(out IntPtr f); void GetDevicePeriod(out long a, out long b);
        void Start(); void Stop(); void Reset(); void SetEventHandle(IntPtr h);
        void GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o);
    }
    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICapture
    {
        void GetBuffer(out byte* data, out uint frames, out uint flags, out ulong pos, out ulong qpc);
        void ReleaseBuffer(uint frames); void GetNextPacketSize(out uint frames);
    }
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    struct WaveFormat { public ushort Tag, Channels; public uint Rate, Bytes; public ushort Align, Bits, Extra; }
    [StructLayout(LayoutKind.Sequential)] struct Params { public int Type; public uint Pid; public int Mode; }
    [StructLayout(LayoutKind.Sequential)] struct PropBlob { public ushort Vt, a, b, c; public uint Size; public IntPtr Data; }

    [DllImport("Mmdevapi.dll", ExactSpelling = true, PreserveSig = false)]
    static extern void ActivateAudioInterfaceAsync([MarshalAs(UnmanagedType.LPWStr)] string path, ref Guid iid, PropBlob* p, ICompletionHandler h, out IAsyncOp op);

    class Handler : ICompletionHandler, IAgile
    {
        public readonly ManualResetEvent Done = new(false); public object Client; public int Hr;
        public void ActivateCompleted(IAsyncOp op) { op.GetActivateResult(out Hr, out Client); Done.Set(); }
    }

    // ---- Quels programmes jouent du son ? ----
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class DeviceEnum { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDeviceEnum { void EnumAudioEndpoints(int flow, int state, out IDevices c); }
    [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevices { void GetCount(out int n); void Item(int i, out IDevice d); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDevice { void Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
    [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISessionManager { void a(); void b(); void GetSessionEnumerator(out ISessions s); }
    [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISessions { void GetCount(out int n); void GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
    [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISession { void GetState(out int st); void c1(); void c2(); void c3(); void c4(); void c5(); void c6(); void c7(); void c8(); void c9(); void c10(); [PreserveSig] int GetProcessId(out uint pid); }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Proc { public uint Size, a, Pid; public IntPtr b; public uint c, d, Parent; public int e; public uint f; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Exe; }
    [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint f, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr h, ref Proc p);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr h, ref Proc p);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

    /// Programmes à capter : ceux qui ont un son ouvert, sauf l'appli <app> et Discord.
    static HashSet<uint> Players(uint app)
    {
        var procs = new Dictionary<uint, (uint Parent, string Exe)>();
        var snap = CreateToolhelp32Snapshot(2, 0); var e = new Proc { Size = (uint)Marshal.SizeOf<Proc>() };
        for (var ok = Process32FirstW(snap, ref e); ok; ok = Process32NextW(snap, ref e)) procs[e.Pid] = (e.Parent, e.Exe);
        CloseHandle(snap);
        var births = new Dictionary<uint, DateTime?>();
        DateTime? Born(uint pid)
        {
            if (!births.TryGetValue(pid, out var t)) { try { using var p = System.Diagnostics.Process.GetProcessById((int)pid); t = p.StartTime; } catch { } births[pid] = t; }
            return t;
        }
        // Le programme et ses parents. Windows réutilise les numéros : un "parent" né après son enfant n'est pas le sien.
        IEnumerable<uint> Line(uint pid)
        {
            for (int i = 0; i < 20 && pid != 0 && procs.TryGetValue(pid, out var p); i++)
            {
                yield return pid;
                if (Born(p.Parent) > Born(pid)) yield break;
                pid = p.Parent;
            }
        }

        var found = new HashSet<uint>(); var iid = typeof(ISessionManager).GUID;
        ((IDeviceEnum)new DeviceEnum()).EnumAudioEndpoints(0, 1, out var devs); devs.GetCount(out var nd);
        for (int d = 0; d < nd; d++)
        {
            devs.Item(d, out var dev); dev.Activate(ref iid, 23, 0, out var o);
            ((ISessionManager)o).GetSessionEnumerator(out var list); list.GetCount(out var n);
            for (int i = 0; i < n; i++) { list.GetSession(i, out var s); if (((ISession)s).GetProcessId(out var pid) >= 0 && pid != 0) found.Add(pid); }
        }
        // La capture d'un programme inclut ses enfants : on ne garde que le plus haut de chaque famille
        found.RemoveWhere(p => !procs.ContainsKey(p) || Line(p).Any(x => x == app || procs[x].Exe.StartsWith("Discord", StringComparison.OrdinalIgnoreCase)));
        // ... et jamais un parent de Discord ou de l'appli (l'Explorateur, par exemple), sinon ils reviendraient par lui
        foreach (var p in procs.Where(p => p.Key == app || p.Value.Exe.StartsWith("Discord", StringComparison.OrdinalIgnoreCase)))
            foreach (var x in Line(p.Key)) found.Remove(x);
        var all = new HashSet<uint>(found);
        found.RemoveWhere(p => Line(p).Skip(1).Any(all.Contains));
        return found;
    }

    /// Pour vérifier : les programmes qui seraient captés
    public static void List(uint app) { foreach (var p in Players(app)) Console.WriteLine(p + " " + System.Diagnostics.Process.GetProcessById((int)p).ProcessName); }

    /// Un programme capté, avec sa petite file d'attente
    class Source
    {
        public volatile bool Stop; public readonly Queue<float> Q = new(); public bool Playing;
    }

    public static void Run(uint app)
    {
        var sources = new Dictionary<uint, Source>();
        // Repère les nouveaux programmes deux fois par seconde
        void Scan()
        {
            var now = Players(app);
            lock (sources)
            {
                foreach (var p in sources.Keys.Where(p => !now.Contains(p) || sources[p].Stop).ToList()) { sources[p].Stop = true; sources.Remove(p); }
                foreach (var p in now) if (!sources.ContainsKey(p))
                {
                    var src = sources[p] = new Source();
                    var t = new Thread(() => { try { Loop(p, src); } catch { } src.Stop = true; }) { IsBackground = true, Priority = ThreadPriority.Highest };
                    t.SetApartmentState(ApartmentState.MTA); t.Start();
                }
            }
        }
        Exception err = null; var first = new ManualResetEvent(false);
        var scan = new Thread(() =>
        {
            try { Scan(); } catch (Exception e) { err = e; }
            first.Set();
            while (err == null) { Thread.Sleep(500); try { Scan(); } catch { } }
        }) { IsBackground = true };
        scan.SetApartmentState(ApartmentState.MTA); scan.Start(); first.WaitOne();
        if (err != null) throw err;
        Console.Error.WriteLine("PRET");

        // Mélange : 10 ms à la fois, à cadence fixe
        const int N = 480 * 2; var mix = new float[N]; using var stdout = Console.OpenStandardOutput();
        var clock = System.Diagnostics.Stopwatch.StartNew(); long block = 0;
        while (true)
        {
            Array.Clear(mix); Source[] list; lock (sources) list = sources.Values.ToArray();
            foreach (var s in list) lock (s.Q)
            {
                if (!s.Playing && s.Q.Count >= N * 2) s.Playing = true; // 20 ms d'avance contre les coupures
                if (s.Q.Count > N * 12) while (s.Q.Count > N * 3) s.Q.Dequeue(); // trop de retard : on rattrape
                if (!s.Playing) continue;
                if (s.Q.Count < N) { s.Playing = false; continue; }
                for (int i = 0; i < N; i++) mix[i] += s.Q.Dequeue();
            }
            for (int i = 0; i < N; i++) mix[i] = Math.Clamp(mix[i], -1f, 1f);
            stdout.Write(MemoryMarshal.AsBytes<float>(mix)); stdout.Flush();
            block++;
            var wait = block * 10 - clock.ElapsedMilliseconds;
            if (wait > 0) Thread.Sleep((int)wait); else if (wait < -500) { clock.Restart(); block = 0; }
        }
    }

    static void Loop(uint pid, Source src)
    {
        var pars = new Params { Type = 1, Pid = pid, Mode = 0 }; // 0 = ce programme et ses enfants
        var prop = new PropBlob { Vt = 65, Size = (uint)sizeof(Params), Data = (IntPtr)(&pars) };
        var iid = typeof(IAudioClient).GUID; var h = new Handler();
        ActivateAudioInterfaceAsync("VAD\\Process_Loopback", ref iid, &prop, h, out _);
        if (!h.Done.WaitOne(5000)) throw new Exception("activation du son trop longue");
        Marshal.ThrowExceptionForHR(h.Hr);
        var client = (IAudioClient)h.Client;
        var fmt = new WaveFormat { Tag = 3, Channels = 2, Rate = 48000, Bits = 32, Align = 8, Bytes = 48000 * 8 };
        client.Initialize(0, 0x00020000 | 0x00040000 | 0x80000000 | 0x08000000, 200000, 0, &fmt, IntPtr.Zero);
        var ev = new AutoResetEvent(false); client.SetEventHandle(ev.SafeWaitHandle.DangerousGetHandle());
        var iidCap = typeof(ICapture).GUID; client.GetService(ref iidCap, out var o); var cap = (ICapture)o;
        client.Start();
        while (!src.Stop)
        {
            ev.WaitOne(200);
            for (cap.GetNextPacketSize(out var n); n > 0; cap.GetNextPacketSize(out n))
            {
                cap.GetBuffer(out var data, out var frames, out var flags, out _, out _);
                lock (src.Q)
                {
                    var f = (float*)data; bool silent = (flags & 2) != 0;
                    for (int i = 0; i < frames * 2; i++) src.Q.Enqueue(silent ? 0 : f[i]);
                }
                cap.ReleaseBuffer(frames);
            }
        }
        client.Stop();
    }
}
