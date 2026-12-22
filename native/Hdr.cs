// Écran HDR -> image normale (SDR) pour les amis.
// L'image est lue en précision complète (scRGB), puis les hautes lumières sont compressées en douceur.
// Quand rien ne dépasse le blanc normal (bureau, navigateur), l'image passe sans aucune modification.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using Vortice.D3DCompiler;
using Vortice.Direct3D;
using Vortice.Direct3D11;
using Vortice.DXGI;
using Vortice.Mathematics;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;

static unsafe class Hdr
{
    const string Shader = @"
Texture2D<float4> src : register(t0); SamplerState smp : register(s0);
cbuffer C : register(b0) { float white; float peak; float2 scale; };
struct V { float4 p : SV_Position; float2 uv : TEXCOORD; };
V vs(uint i : SV_VertexID) { V o; o.uv = float2((i << 1) & 2, i & 2); o.p = float4(o.uv * float2(2,-2) + float2(-1,1), 0, 1); return o; }
// Repère la lumière la plus forte de chaque zone
float4 psPeak(V i) : SV_Target {
  float m = 0; float2 cell = float2(1.0/64, 1.0/36);
  [unroll] for (int y = 0; y < 6; y++) [unroll] for (int x = 0; x < 6; x++) {
    float3 c = src.SampleLevel(smp, (i.uv + ((float2(x,y) + .5) / 6 - .5) * cell) * scale, 0).rgb; m = max(m, max(c.r, max(c.g, c.b))); }
  return m / white; }
float4 psMap(V i) : SV_Target {
  float3 c = max(src.SampleLevel(smp, i.uv * scale, 0).rgb / white, 0);
  if (peak > 1.02) {
    float m = max(c.r, max(c.g, c.b)), k = 1 - 0.35 * saturate(peak - 1);
    if (m > k) { float s = (peak - k) / (1 - k), t = saturate((m - k) / (peak - k)); c *= (k + (1 - k) * s * t / (1 + (s - 1) * t)) / m; }
  }
  c = saturate(c);
  return float4(c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1 / 2.4) - 0.055, 1); }";

    [StructLayout(LayoutKind.Sequential)] struct Consts { public float White, Peak, Sx, Sy; }

    // ---- Windows ----
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(System.Drawing.Point p, uint f);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateWindowExW(uint ex, string cls, string name, uint style, int x, int y, int w, int h, IntPtr parent, IntPtr menu, IntPtr inst, IntPtr p);
    [DllImport("user32.dll")] static extern int PeekMessageW(out Msg m, IntPtr h, uint a, uint b, uint r);
    [DllImport("user32.dll")] static extern IntPtr DispatchMessageW(ref Msg m);
    [DllImport("kernel32.dll")] static extern IntPtr CreateWaitableTimerExW(IntPtr a, IntPtr n, uint f, uint acc);
    [DllImport("kernel32.dll")] static extern bool SetWaitableTimer(IntPtr t, in long due, int period, IntPtr a, IntPtr b, bool r);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
    [DllImport("gdi32.dll")] static extern int D3DKMTSetProcessSchedulingPriorityClass(IntPtr process, int level);
    [DllImport("d3d11.dll", PreserveSig = false)] static extern void CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgi, out IntPtr dev);
    /// Un jeu occupe toute la carte graphique : sans priorité, nos petites tâches attendent et le stream saccade.
    public static int Boost(IntPtr process) => Environment.GetEnvironmentVariable("SANS_PRIORITE") == "1" ? -1 : D3DKMTSetProcessSchedulingPriorityClass(process, 4); // 4 = haute

    [StructLayout(LayoutKind.Sequential)] struct Msg { public IntPtr H; public uint M; public IntPtr W, L; public uint T; public int X, Y; public uint P; }
    [ComImport, Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IItemInterop { IntPtr CreateForWindow(IntPtr w, in Guid iid); IntPtr CreateForMonitor(IntPtr m, in Guid iid); }
    [ComImport, Guid("A9B3D012-3DF2-4EE3-B8D1-8695F457D3C1"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAccess { IntPtr GetInterface(in Guid iid); }

    // ---- Niveau du blanc SDR réglé dans Windows (1.0 = 80 nits) ----
    [StructLayout(LayoutKind.Sequential)] struct Luid { public uint Lo; public int Hi; }
    [StructLayout(LayoutKind.Explicit, Size = 72)] struct PathInfo { [FieldOffset(0)] public Luid SrcA; [FieldOffset(8)] public uint SrcId; [FieldOffset(20)] public Luid TgtA; [FieldOffset(28)] public uint TgtId; }
    [StructLayout(LayoutKind.Explicit, Size = 64)] struct ModeInfo { }
    [StructLayout(LayoutKind.Sequential)] struct Header { public uint Type, Size; public Luid A; public uint Id; }
    [StructLayout(LayoutKind.Sequential)] struct WhiteLevel { public Header H; public uint Level; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct SrcName { public Header H; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name; }
    [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint f, out uint p, out uint m);
    [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint f, ref uint np, [Out] PathInfo[] p, ref uint nm, [Out] ModeInfo[] m, IntPtr t);
    [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref WhiteLevel w);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int DisplayConfigGetDeviceInfo(ref SrcName w);

    static float White(string device)
    {
        if (GetDisplayConfigBufferSizes(2, out var np, out var nm) != 0) return 2.5f;
        var p = new PathInfo[np]; var m = new ModeInfo[nm];
        if (QueryDisplayConfig(2, ref np, p, ref nm, m, IntPtr.Zero) != 0) return 2.5f;
        for (int i = 0; i < np; i++)
        {
            var n = new SrcName { H = new Header { Type = 1, Size = (uint)Marshal.SizeOf<SrcName>(), A = p[i].SrcA, Id = p[i].SrcId } };
            if (DisplayConfigGetDeviceInfo(ref n) != 0 || n.Name != device) continue;
            var w = new WhiteLevel { H = new Header { Type = 11, Size = (uint)Marshal.SizeOf<WhiteLevel>(), A = p[i].TgtA, Id = p[i].TgtId } };
            if (DisplayConfigGetDeviceInfo(ref w) == 0 && w.Level > 0) return w.Level / 1000f;
        }
        return 2.5f;
    }

    record Screen(IntPtr Monitor, string Device, bool Hdr, int X, int Y, int W, int H, float White);
    static List<Screen> Screens()
    {
        var list = new List<Screen>();
        using var f = DXGI.CreateDXGIFactory1<IDXGIFactory1>();
        for (uint i = 0; f.EnumAdapters1(i, out var ad).Success; i++) using (ad)
            for (uint j = 0; ad.EnumOutputs(j, out var o).Success; j++) using (o)
            {
                using var o6 = o.QueryInterfaceOrNull<IDXGIOutput6>(); if (o6 == null) continue;
                var d = o6.Description1; var r = d.DesktopCoordinates;
                list.Add(new Screen(d.Monitor, d.DeviceName, d.ColorSpace == ColorSpaceType.RgbFullG2084NoneP2020, r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top, White(d.DeviceName)));
            }
        return list;
    }

    public static void Probe()
    {
        SetProcessDpiAwarenessContext(-4);
        var l = new List<object>();
        foreach (var s in Screens()) l.Add(new { hdr = s.Hdr, x = s.X, y = s.Y, w = s.W, h = s.H, white = s.White });
        Console.WriteLine(JsonSerializer.Serialize(l));
    }

    public static void Run(string kind, string target, int maxW, int maxH, int fps, bool shot = false)
    {
        SetProcessDpiAwarenessContext(-4);
        IntPtr hwndSrc = 0, mon;
        if (kind == "window") { hwndSrc = (nint)long.Parse(target); mon = MonitorFromWindow(hwndSrc, 2); }
        else { var xy = target.Split(','); mon = MonitorFromPoint(new System.Drawing.Point(int.Parse(xy[0]), int.Parse(xy[1])), 2); }
        var scr = Screens().Find(s => s.Monitor == mon) ?? throw new Exception("écran introuvable");

        D3D11.D3D11CreateDevice(null, DriverType.Hardware, DeviceCreationFlags.BgraSupport, new[] { FeatureLevel.Level_11_0 }, out ID3D11Device dev, out ID3D11DeviceContext ctx).CheckError();
        using (var mt = dev.QueryInterface<ID3D11Multithread>()) mt.SetMultithreadProtected(true);
        using var dxgi = dev.QueryInterface<IDXGIDevice>();
        if (!shot) Console.Error.WriteLine("priorite " + Boost(-1).ToString("x") + " " + BoostThread(dxgi));
        CreateDirect3D11DeviceFromDXGIDevice(dxgi.NativePointer, out var devPtr);
        var rtDev = WinRT.MarshalInterface<IDirect3DDevice>.FromAbi(devPtr);

        var interop = GraphicsCaptureItem.As<IItemInterop>();
        var iidItem = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760");
        var item = GraphicsCaptureItem.FromAbi(hwndSrc != 0 ? interop.CreateForWindow(hwndSrc, iidItem) : interop.CreateForMonitor(mon, iidItem));
        var size = item.Size;
        // Toujours une taille standard : les cartes graphiques refusent d'encoder les tailles quelconques d'une fenêtre
        int outW = maxW, outH = maxH;

        // Fenêtre de sortie : jamais activée, sans bouton dans la barre des tâches, hors de l'écran
        var hwnd = CreateWindowExW(0x08000000 | 0x00000080, "Static", "Stream entre amis (HDR)", 0x80000000 | 0x10000000, -32000 + 100, -32000 + 100, outW, outH, 0, 0, 0, 0);
        if (hwnd == 0) throw new Exception("fenêtre de sortie impossible");
        using var factory = DXGI.CreateDXGIFactory2<IDXGIFactory2>(false);
        using var swap = factory.CreateSwapChainForHwnd(dev, hwnd, new SwapChainDescription1 { Width = (uint)outW, Height = (uint)outH, Format = Format.B8G8R8A8_UNorm, BufferCount = 2, BufferUsage = Usage.RenderTargetOutput, SampleDescription = new SampleDescription(1, 0), SwapEffect = SwapEffect.FlipDiscard });
        using var back = swap.GetBuffer<ID3D11Texture2D>(0); using var backRtv = dev.CreateRenderTargetView(back);

        using var vs = dev.CreateVertexShader(Compiler.Compile(Shader, "vs", "", "vs_5_0").Span);
        using var psMap = dev.CreatePixelShader(Compiler.Compile(Shader, "psMap", "", "ps_5_0").Span);
        using var psPeak = dev.CreatePixelShader(Compiler.Compile(Shader, "psPeak", "", "ps_5_0").Span);
        using var smp = dev.CreateSamplerState(new SamplerDescription(Filter.MinMagMipLinear, TextureAddressMode.Clamp, TextureAddressMode.Clamp, TextureAddressMode.Clamp));
        using var cb = dev.CreateBuffer(new BufferDescription(16, BindFlags.ConstantBuffer));
        var pd = new Texture2DDescription(Format.R32_Float, 64, 36, 1, 1, BindFlags.RenderTarget);
        using var peakTex = dev.CreateTexture2D(pd); using var peakRtv = dev.CreateRenderTargetView(peakTex);
        using var peakRead = dev.CreateTexture2D(new Texture2DDescription(Format.R32_Float, 64, 36, 1, 1, BindFlags.None, ResourceUsage.Staging, CpuAccessFlags.Read));

        var fmt = DirectXPixelFormat.R16G16B16A16Float;
        var pool = Direct3D11CaptureFramePool.CreateFreeThreaded(rtDev, fmt, 3, size);
        var ses = pool.CreateCaptureSession(item);
        try { ses.IsBorderRequired = false; } catch { }
        try { ses.MinUpdateInterval = TimeSpan.FromMilliseconds(750.0 / fps); } catch { }
        item.Closed += (_, _) => Environment.Exit(0);
        ses.StartCapture();

        float peak = 1; var vals = new float[64 * 36]; bool first = true; var iidTex = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
        Direct3D11CaptureFrame frame = null;
        var timer = CreateWaitableTimerExW(0, 0, 2, 0x1F0003); // minuteur haute précision
        long next = System.Diagnostics.Stopwatch.GetTimestamp(), sent = 0;
        while (true)
        {
            while (PeekMessageW(out var msg, 0, 0, 0, 1) != 0) DispatchMessageW(ref msg);
            // Cadence fixe : à chaque battement on envoie l'image la plus récente, s'il y en a une nouvelle
            next += System.Diagnostics.Stopwatch.Frequency / fps;
            long now = System.Diagnostics.Stopwatch.GetTimestamp();
            if (next <= now) next = now;
            else { SetWaitableTimer(timer, -Math.Max(1, (next - now) * 10_000_000 / System.Diagnostics.Stopwatch.Frequency), 0, 0, 0, false); WaitForSingleObject(timer, 100); }
            bool fresh = false;
            for (var n = pool.TryGetNextFrame(); n != null; n = pool.TryGetNextFrame()) { frame?.Dispose(); frame = n; fresh = true; } // garde la plus récente
            // Rien de neuf : on ne refait pas le travail, la carte graphique reste au jeu. Une image toutes les 40 ms suffit à garder le live vivant.
            now = System.Diagnostics.Stopwatch.GetTimestamp();
            if (frame == null || (!fresh && now - sent < System.Diagnostics.Stopwatch.Frequency / 25)) continue;
            sent = now;
            {
                using var tex = new ID3D11Texture2D(WinRT.CastExtensions.As<IAccess>(frame.Surface).GetInterface(iidTex));
                using var srv = dev.CreateShaderResourceView(tex); var td = tex.Description;
                var c = new Consts { White = scr.Hdr ? scr.White : 1, Peak = peak, Sx = Math.Min(1f, frame.ContentSize.Width / (float)td.Width), Sy = Math.Min(1f, frame.ContentSize.Height / (float)td.Height) };
                ctx.UpdateSubresource(c, cb);
                ctx.IASetPrimitiveTopology(PrimitiveTopology.TriangleList); ctx.VSSetShader(vs);
                ctx.PSSetShaderResource(0, srv); ctx.PSSetSampler(0, smp); ctx.PSSetConstantBuffer(0, cb);
                if (scr.Hdr)
                {
                    ctx.PSSetShader(psPeak); ctx.OMSetRenderTargets(peakRtv); ctx.RSSetViewport(0, 0, 64, 36); ctx.Draw(3, 0);
                    ctx.CopyResource(peakRead, peakTex);
                    // Lecture sans bloquer la carte graphique : si ce n'est pas prêt, on garde la mesure précédente
                    var ok = ctx.Map(peakRead, 0, MapMode.Read, first ? Vortice.Direct3D11.MapFlags.None : Vortice.Direct3D11.MapFlags.DoNotWait, out var map).Success;
                    if (ok) {
                    for (int y = 0; y < 36; y++) new ReadOnlySpan<float>((byte*)map.DataPointer + y * map.RowPitch, 64).CopyTo(vals.AsSpan(y * 64));
                    ctx.Unmap(peakRead, 0);
                    Array.Sort(vals);
                    float want = Math.Clamp(vals[^4], 1, 40); // ignore quelques points isolés
                    // S'adapte vite aux éclairs, revient lentement : pas de scintillement
                    peak = first ? want : peak + (want - peak) * (want > peak ? 0.35f : 0.04f); first = false;
                    }
                    c.Peak = peak; ctx.UpdateSubresource(c, cb);
                }
                // Garde les proportions si la fenêtre partagée change de taille
                double fit = Math.Min((double)outW / frame.ContentSize.Width, (double)outH / frame.ContentSize.Height);
                float vw = (float)(frame.ContentSize.Width * fit), vh = (float)(frame.ContentSize.Height * fit);
                ctx.ClearRenderTargetView(backRtv, new Color4(0, 0, 0, 1));
                ctx.PSSetShader(psMap); ctx.OMSetRenderTargets(backRtv); ctx.RSSetViewport((outW - vw) / 2, (outH - vh) / 2, vw, vh); ctx.Draw(3, 0);
                if (shot)
                {
                    using var st = dev.CreateTexture2D(new Texture2DDescription(Format.B8G8R8A8_UNorm, (uint)outW, (uint)outH, 1, 1, BindFlags.None, ResourceUsage.Staging, CpuAccessFlags.Read));
                    ctx.CopyResource(st, back); var m = ctx.Map(st, 0, MapMode.Read);
                    using var so = Console.OpenStandardOutput(); so.Write(BitConverter.GetBytes(outW)); so.Write(BitConverter.GetBytes(outH));
                    for (int y = 0; y < outH; y++) so.Write(new ReadOnlySpan<byte>((byte*)m.DataPointer + y * m.RowPitch, outW * 4));
                    so.Flush(); Environment.Exit(0);
                }
                swap.Present(0, PresentFlags.None);
                if (hwnd != 0 && !ready) { ready = true; Console.WriteLine(JsonSerializer.Serialize(new { hwnd = (long)hwnd, w = outW, h = outH, hdr = scr.Hdr, white = scr.White })); Console.Out.Flush(); }
                if (frame.ContentSize.Width != size.Width || frame.ContentSize.Height != size.Height) { size = frame.ContentSize; pool.Recreate(rtDev, fmt, 3, size); }
            }
        }
    }
    static string BoostThread(IDXGIDevice d)
    {
        if (Environment.GetEnvironmentVariable("SANS_PRIORITE") == "1") return "non";
        try { d.SetGPUThreadPriority(7); return "ok"; } catch (Exception e) { return e.Message; }
    }
    static bool ready;
}
