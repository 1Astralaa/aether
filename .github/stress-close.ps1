param([string] $Old, [int] $Runner)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Win -Name All -MemberDefinition @'
[DllImport("user32.dll")] static extern bool EnumWindows(Look look, IntPtr with);
[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint id);
[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
[DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr window);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, System.Text.StringBuilder text, int most);
delegate bool Look(IntPtr window, IntPtr with);
public static string Of(uint mine) {
    var all = new System.Collections.Generic.List<string>();
    EnumWindows((window, _) => {
        uint id; GetWindowThreadProcessId(window, out id);
        var text = new System.Text.StringBuilder(200); GetWindowText(window, text, 200);
        if (id == mine && text.Length > 0) all.Add("[" + text + (IsWindowVisible(window) ? " visible" : " hidden") + (IsHungAppWindow(window) ? " hung" : "") + "]");
        return true;
    }, IntPtr.Zero);
    return string.Join(" ", all);
}
'@
$app = Join-Path $env:LOCALAPPDATA 'Aether\aether.exe'
Start-Process (Resolve-Path $Old).Path -ArgumentList '/S' -Wait
$env:AETHER_REHEARSAL_STORE = 'https://store.steampowered.com/app/620/'
$title = 'Steam: store.steampowered.com'
function Find-Store { [System.Windows.Automation.AutomationElement]::RootElement.FindFirst('Children', (New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty), $title)) }
function Find-Main($Process) { [Win.All]::Of($Process.Id) -match '\[Aether v[\d.]+ visible' }
# Once, to make the database. Then without the tray, so that closing Aether quits it.
$first = Start-Process $app -PassThru
Start-Sleep -Seconds 8
Stop-Process $first
$first.WaitForExit()
Start-Sleep -Seconds 1
python -c "import sqlite3, sys; db = sqlite3.connect(sys.argv[1]); db.execute('INSERT OR REPLACE INTO setting VALUES (?, ?)', ('stay_in_tray', 'false')); db.commit()" (Join-Path $env:APPDATA 'aether.launcher\aether.db')
$count = @{ store = 0; main = 0; tries = 0 }
$stop = (Get-Date).AddMinutes(5)
for ($try = 1; (Get-Date) -lt $stop; $try++) {
    $count.tries++
    $shop = Start-Process $app -PassThru
    $end = (Get-Date).AddSeconds(30)
    while (-not ($store = Find-Store) -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 2 }
    if (-not $store) { Write-Host "$try the store never opened. $([Win.All]::Of($shop.Id))"; Stop-Process $shop -ErrorAction SilentlyContinue; continue }
    $wait = (($try + $Runner) % 8) * 10
    Start-Sleep -Milliseconds $wait
    $store.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
    $pressed = Get-Date
    while (((Find-Store) -or -not (Find-Main $shop)) -and (Get-Date) -lt $pressed.AddSeconds(8)) { Start-Sleep -Milliseconds 30 }
    $left, $main = [bool] (Find-Store), (Find-Main $shop)
    if ($left -or -not $main) {
        if ($left) { $count.store++ }
        if (-not $main) { $count.main++ }
        Write-Host "$try MISSED (waited $wait ms). Store window left: $left. Aether shows: $main. Windows: $([Win.All]::Of($shop.Id))"
        Start-Sleep -Seconds 5
        if ($again = Find-Store) { $again.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close(); Start-Sleep -Seconds 2 }
        Write-Host "    later: $([Win.All]::Of($shop.Id))"
    }
    # Quits as the owner would, or is stopped. The next one starts straight away or a moment later.
    if ($try % 3 -and $main) { $shop.Refresh(); $shop.CloseMainWindow() | Out-Null; if (-not $shop.WaitForExit(8000)) { Write-Host "$try did not quit. $([Win.All]::Of($shop.Id))" } }
    if (-not $shop.HasExited) { Stop-Process $shop; $shop.WaitForExit() }
    Start-Sleep -Milliseconds (@(0, 100, 300, 600)[$try % 4])
}
Write-Host "Of $($count.tries) tries, the store window stayed $($count.store) times and Aether never showed $($count.main) times."
