// Petit programme natif lancé par l'appli (voir electron/native.cjs) :
//   capture probe                          -> liste les écrans HDR (JSON)
//   capture audio <pid>                    -> son du PC sauf celui de l'appli <pid> et de Discord, PCM float stéréo 48 kHz sur stdout
//   capture hdr screen|window <x,y|hwnd> <largeur> <hauteur> <fps>
//                                          -> image HDR convertie en SDR dans une fenêtre hors écran, que l'appli capture
//   capture rect <hwnd>                    -> place d'une fenêtre sur l'écran, en vrais pixels (JSON), pour y poser les repères des amis
//   capture shot <x,y> <largeur> <hauteur> -> une image fixe convertie (largeur, hauteur, puis BGRA) sur stdout
// Il s'arrête tout seul quand son entrée standard se ferme (donc quand l'appli se ferme).
using System;
using System.Runtime.InteropServices;
using System.Threading;

static class Program
{
    [STAThread]
    static int Main(string[] a)
    {
        try
        {
            switch (a.Length > 0 ? a[0] : "")
            {
                case "probe": Hdr.Probe(); return 0;
                case "audio": ExitWithParent(); Audio.Run(uint.Parse(a[1])); return 0;
                case "players": Audio.List(uint.Parse(a[1])); return 0;
                case "hdr": ExitWithParent(); if (a.Length > 6) KeepFast(a[6]); Hdr.Run(a[1], a[2], int.Parse(a[3]), int.Parse(a[4]), int.Parse(a[5])); return 0;
                case "rect": return Rect((IntPtr)long.Parse(a[1]));
                case "shot": Hdr.Run("screen", a[1], int.Parse(a[2]), int.Parse(a[3]), 60, true); return 0;
                default: Console.Error.WriteLine("usage: probe | audio | hdr"); return 2;
            }
        }
        catch (Exception e) { Console.Error.WriteLine("ERREUR " + e.Message); return 1; }
    }

    // Windows 11 ralentit les minuteurs des applis réduites ou cachées par un jeu : le stream tombait à 32 i/s.
    // On retire cette économie d'énergie aux processus de l'appli (réglage oublié dès qu'ils se ferment).
    [StructLayout(LayoutKind.Sequential)] struct Throttle { public uint Version, Control, State; }
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetProcessInformation(IntPtr h, int cls, ref Throttle t, int size);
    static void KeepFast(string pids)
    {
        foreach (var s in pids.Split(',', StringSplitOptions.RemoveEmptyEntries))
        {
            var h = OpenProcess(0x0200, false, uint.Parse(s)); if (h == 0) continue;
            var t = new Throttle { Version = 1, Control = 1 | 4, State = 0 }; // vitesse d'exécution + précision des minuteurs
            if (!SetProcessInformation(h, 4, ref t, Marshal.SizeOf<Throttle>())) Console.Error.WriteLine("minuteurs : " + Marshal.GetLastWin32Error());
            Hdr.Boost(h);
            CloseHandle(h);
        }
    }

    [StructLayout(LayoutKind.Sequential)] struct Box { public int L, T, R, B; }
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out Box b, int size);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
    static int Rect(IntPtr h)
    {
        SetProcessDpiAwarenessContext(-4); // vrais pixels, quel que soit le zoom de l'écran
        if (IsIconic(h) || DwmGetWindowAttribute(h, 9, out var b, Marshal.SizeOf<Box>()) != 0) return 1; // 9 = bords visibles, sans l'ombre
        Console.WriteLine("{\"x\":" + b.L + ",\"y\":" + b.T + ",\"width\":" + (b.R - b.L) + ",\"height\":" + (b.B - b.T) + "}");
        return 0;
    }

    static void ExitWithParent() => new Thread(() =>
    {
        var s = Console.OpenStandardInput(); var b = new byte[16];
        try { while (s.Read(b, 0, b.Length) > 0) { } } catch { }
        Environment.Exit(0);
    }) { IsBackground = true }.Start();
}
