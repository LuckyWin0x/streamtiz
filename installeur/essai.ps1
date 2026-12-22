# Essaie le setup comme une vraie personne, sur un PC de GitHub : mise à jour depuis une ancienne version,
# installation à la souris, désinstallation. Une étape ratée arrête tout, et rien n'est publié.
param([string]$Setup, [string]$Images)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class W {
  public struct R { public int L, T, X, B; }
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint c);
  // La fenêtre ouverte par le setup, comme le choix du dossier
  public static IntPtr Fille() { IntPtr s = Setup(), f = IntPtr.Zero; EnumWindows((h, l) => { if (s != IntPtr.Zero && IsWindowVisible(h) && GetWindow(h, 4) == s) { f = h; return false; } return true; }, IntPtr.Zero); return f; }
  // La fenêtre du setup : une boîte de 800 sur 500
  public static IntPtr Setup() { IntPtr f = IntPtr.Zero; EnumWindows((h, l) => { var c = new StringBuilder(64); GetClassName(h, c, 64); R r; GetWindowRect(h, out r);
    if (IsWindowVisible(h) && c.ToString() == "#32770" && r.X - r.L == 800 && r.B - r.T == 500) { f = h; return false; } return true; }, IntPtr.Zero); return f; }
}
"@
New-Item -ItemType Directory -Force $Images | Out-Null
$programmes = "$env:LOCALAPPDATA\Programs"
$bureau = [Environment]::GetFolderPath('Desktop')
$voulue = (Get-Content package.json -Raw | ConvertFrom-Json).version

function Dis($t) { Write-Host $t; Add-Content "$Images\resultat.txt" $t -Encoding utf8 }
function Exige($ok, $t) { if ($ok) { Dis "OK    $t" } else { Dis "RATE  $t"; Photo 'rate'; throw $t } }
function Photo($nom) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0, 0, 0, 0, $i.Size); $i.Save("$Images\$nom.png"); $g.Dispose(); $i.Dispose()
}
function Attends($t, [scriptblock]$si, $s = 60) { for ($i = 0; $i -lt $s * 5; $i++) { if (& $si) { return }; Start-Sleep -Milliseconds 200 }; Exige $false $t }
function Clique($x, $y) {
  $h = [W]::Setup(); $r = New-Object W+R; [void][W]::GetWindowRect($h, [ref]$r)
  [void][W]::SetCursorPos($r.L + $x, $r.T + $y); Start-Sleep -Milliseconds 250
  [W]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); [W]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 400
}
function Installee { Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue | Where-Object DisplayName -like 'Streamtiz*' }
function Dossier { $u = (Installee).UninstallString; if ($u) { Split-Path ($u -split '"')[1] } }
function Version($d) { (Get-Content "$d\resources\app\package.json" -Raw | ConvertFrom-Json).version }
function Ferme { Get-Process Streamtiz -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 2 }

# 1. Mise à jour, telle que l'appli la lance, depuis la version précédente
Invoke-WebRequest 'https://github.com/LuckyWin0x/streamtiz/releases/download/v1.5.0/Streamtiz-Setup.exe' -OutFile "$env:TEMP\ancien.exe"
Start-Process "$env:TEMP\ancien.exe" '/S' -Wait
$avant = Dossier
Exige ((Version $avant) -eq '1.5.0') "la 1.5.0 est là, dans $avant"
$t = Get-Date
Start-Process $Setup '--updated', '/S', '--force-run' -Wait
Exige ((Version (Dossier)) -eq $voulue) "mise à jour invisible vers $voulue en $([int]((Get-Date) - $t).TotalSeconds) s"
Exige ((Dossier) -eq $avant) 'elle reste dans le même dossier'
Exige (@(Installee).Count -eq 1) 'une seule Streamtiz dans la liste de Windows'
Exige (Test-Path "$bureau\Streamtiz.lnk") 'le raccourci du bureau est gardé'
Attends "l'appli ne revient pas après la mise à jour" { Get-Process Streamtiz -ErrorAction SilentlyContinue } 20
Dis "OK    l'appli revient toute seule"; Ferme

# 2. Le setup reconnaît une appli déjà là, et la croix ferme
$p = Start-Process $Setup -PassThru
Attends 'la fenêtre du setup ne vient pas' { [W]::Setup() -ne [IntPtr]::Zero }
Start-Sleep 1; Photo '1-mise-a-jour'; Clique 768 32
Attends 'la croix ne ferme pas' { $p.HasExited } 10; Dis 'OK    la croix ferme le setup'

# 3. Désinstallation à la souris
function Desinstalle($n) {
  $d = Dossier; Start-Process "$d\Uninstall Streamtiz.exe"
  Attends 'la fenêtre de désinstallation ne vient pas' { [W]::Setup() -ne [IntPtr]::Zero }
  Start-Sleep 1; Photo "$n-desinstaller"; Clique 129 353
  Attends 'la désinstallation ne finit pas' { -not (Test-Path "$d\Streamtiz.exe") -and -not (Installee) } 60
  Start-Sleep 2; Photo "$n-desinstallee"; Clique 109 353
  Attends 'la fenêtre reste ouverte' { [W]::Setup() -eq [IntPtr]::Zero } 10
  Exige (-not (Test-Path $d)) "dossier effacé : $d"
  Exige (-not (Test-Path "$bureau\Streamtiz.lnk")) 'raccourci effacé'
}
Desinstalle 2

# 4. Première installation, à la souris
Start-Process $Setup
Attends 'la fenêtre du setup ne vient pas' { [W]::Setup() -ne [IntPtr]::Zero }
Start-Sleep 1; Photo '3-accueil'; $t = Get-Date; Clique 120 353
foreach ($i in 1..4) { Start-Sleep -Milliseconds 1500; if ([W]::Setup() -ne [IntPtr]::Zero) { Photo "4-cours-$i" } }
Attends "l'appli ne s'ouvre pas à la fin" { Get-Process Streamtiz -ErrorAction SilentlyContinue } 90
Dis "OK    l'appli s'ouvre toute seule après $([int]((Get-Date) - $t).TotalSeconds) s"
Exige ((Dossier) -eq "$programmes\Streamtiz") "installée dans $(Dossier)"
Exige (Test-Path "$bureau\Streamtiz.lnk") 'raccourci sur le bureau'
Exige ([W]::Setup() -eq [IntPtr]::Zero) 'le setup est parti'
Start-Sleep 5; Photo '5-appli'; Ferme; Desinstalle 6

# 5. Sans raccourci, et dans un autre dossier
Start-Process $Setup
Attends 'la fenêtre du setup ne vient pas' { [W]::Setup() -ne [IntPtr]::Zero }
Start-Sleep 1; Clique 233 353; Clique 700 446
Attends 'le choix du dossier ne vient pas' { [W]::Fille() -ne [IntPtr]::Zero } 30
Start-Sleep 2; Photo '7-dossier'; [void][W]::SetForegroundWindow([W]::Fille()); [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Attends 'le choix du dossier reste ouvert' { [W]::Fille() -eq [IntPtr]::Zero } 10
Start-Sleep 1; Photo '8-choisi'; Clique 120 353
Attends "l'appli ne s'ouvre pas" { Get-Process Streamtiz -ErrorAction SilentlyContinue } 90
$d = Dossier
Exige ($d -ne "$programmes\Streamtiz" -and $d -like '*\Streamtiz') "installée ailleurs : $d"
Exige (-not (Test-Path "$bureau\Streamtiz.lnk")) 'aucun raccourci, comme demandé'
Start-Sleep 2; Ferme; Desinstalle 9

# 6. Sur un écran agrandi à 125 %
$env:STREAMTIZ_DPI = '120'; $p = Start-Process $Setup -PassThru; Start-Sleep 4; Photo '10-agrandi'
Exige (-not $p.HasExited) "le setup s'ouvre aussi sur un écran agrandi"; Stop-Process -Id $p.Id -Force
Dis 'TOUT EST BON'
