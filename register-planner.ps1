param([Parameter(Mandatory)][uri]$Url)
$ErrorActionPreference = 'Stop'
if ($Url.Scheme -ne 'https' -and -not ($Url.Scheme -eq 'http' -and $Url.IsLoopback)) {
    throw 'Use an HTTPS deployment URL or a local HTTP preview URL.'
}
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\App Paths\planner.exe'
$launcher = Join-Path $env:LOCALAPPDATA 'Harugyeol\planner.exe'
if ((Test-Path $key) -and (Get-Item $key).GetValue('') -ne $launcher) {
    throw 'Another application already owns the planner command.'
}
New-Item -ItemType Directory -Path (Split-Path $launcher) -Force | Out-Null
if (!(Test-Path $launcher)) {
    Add-Type -OutputType WindowsApplication -OutputAssembly $launcher -TypeDefinition @'
using System;
using System.Diagnostics;
using System.IO;
class PlannerLauncher {
    [STAThread]
    static void Main() {
        string path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "url.txt");
        string url = File.ReadAllText(path).Trim();
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    }
}
'@
}
[IO.File]::WriteAllText((Join-Path (Split-Path $launcher) 'url.txt'), $Url.AbsoluteUri)
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $launcher
Write-Output "Win + R -> planner -> Enter"