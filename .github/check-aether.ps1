# Updates the Aether that is out now to this one and checks that everything saved is still there. Then uses this one
# Offline with 1,000 games, and has Windows itself write down every connection, to show that Aether makes none.
# It runs on GitHub's own Windows PC. Don't run it on yours: it replaces your Aether and what it has saved.
param([Parameter(Mandatory)] [string] $Released, [Parameter(Mandatory)] [string] $New)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing

if (-not $env:GITHUB_ACTIONS) { throw 'This only runs on GitHub.' }
$app = Join-Path $env:LOCALAPPDATA 'Aether\aether.exe'
$data = Join-Path $env:APPDATA 'aether.launcher'
$database = Join-Path $data 'aether.db'
$Released, $New = (Resolve-Path $Released).Path, (Resolve-Path $New).Path
$pictures = New-Item -ItemType Directory checked -Force

function Save-Screen([string] $Name) {
    $size = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $picture = New-Object System.Drawing.Bitmap $size.Width, $size.Height
    [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen(0, 0, 0, 0, $picture.Size)
    $picture.Save((Join-Path $pictures "$Name.png"))
}

function Wait-For([string] $What, [int] $Seconds, [scriptblock] $Test) {
    $end = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $end) {
        $found = & $Test
        if ($found) { Write-Host "OK: $What"; return $found }
        Start-Sleep -Milliseconds 200
    }
    Save-Screen 'failed'
    Show-Buttons
    throw "This didn't happen within $Seconds seconds: $What"
}

function Find-Main { Get-Process aether -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like 'Aether v*' } | Select-Object -First 1 }

# Something in Aether's window, by what a screen reader would call it.
function Find-Named([string] $Name) {
    $main = Find-Main
    if (-not $main) { return }
    $named = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty), $Name
    $button = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::ControlTypeProperty), ([System.Windows.Automation.ControlType]::Button)
    [System.Windows.Automation.AutomationElement]::FromHandle($main.MainWindowHandle).FindFirst([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.AndCondition $named, $button))
}

function Press([string] $Name) {
    $button = Wait-For "there is a button called $Name" 60 { Find-Named $Name }
    $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}

# What was on the page when something didn't happen, for the log.
function Show-Buttons {
    try {
        $main = Find-Main
        if (-not $main) { return Write-Host 'Aether has no window.' }
        $button = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::ControlTypeProperty), ([System.Windows.Automation.ControlType]::Button)
        $all = [System.Windows.Automation.AutomationElement]::FromHandle($main.MainWindowHandle).FindAll([System.Windows.Automation.TreeScope]::Descendants, $button)
        Write-Host "The first buttons of $($all.Count) in the window: $(($all | Select-Object -First 40 | ForEach-Object { $_.Current.Name }) -join ' | ')"
    } catch { Write-Host "The buttons in the window couldn't be read: $_" }
}

# Presses a button that opens a page, and again every 5 seconds until the page shows. This is for the first press after Aether
# opens, which comes the moment the button appears. In 2 of 46 runs nothing had happened 30 seconds later, and why isn't known.
function Press-Until([string] $Name, [string] $What, [scriptblock] $Test) {
    foreach ($try in 1..6) {
        Press $Name
        $end = (Get-Date).AddSeconds(5)
        while ((Get-Date) -lt $end) {
            if (& $Test) {
                Write-Host "OK: $What"
                if ($try -gt 1) { Write-Host "::warning::$Name had to be pressed $try times before its page showed." }
                return
            }
            Start-Sleep -Milliseconds 200
        }
        Show-Buttons
    }
    Save-Screen 'failed'
    throw "This didn't happen after pressing $Name 6 times: $What"
}

function Open-Aether([string] $What) {
    $opened = Start-Process $app -PassThru
    Wait-For $What 60 { Find-Main } | Out-Null
    $opened
}

function Stop-Aether($Process) {
    Stop-Process $Process
    $Process.WaitForExit()
    # Its web engine closes a moment later.
    Wait-For 'everything of Aether''s has closed' 30 { (Get-Mine).Count -eq 0 } | Out-Null
}

# Aether and the web engine that draws it.
function Get-Mine {
    @(Get-CimInstance Win32_Process -Filter "Name = 'aether.exe' OR Name = 'msedgewebview2.exe'" | Where-Object { $_.Name -eq 'aether.exe' -or $_.CommandLine -like '*aether.launcher*' })
}

# A made-up Steam with 1,000 installed games.
$steam = Join-Path $env:RUNNER_TEMP 'Steam'
$apps = New-Item -ItemType Directory (Join-Path $steam 'steamapps\common')
foreach ($number in 1..1000) {
    $id = $number * 10
    New-Item -ItemType Directory (Join-Path $apps "Game $number") | Out-Null
    [IO.File]::WriteAllText((Join-Path $steam "steamapps\appmanifest_$id.acf"), "`"AppState`" { `"appid`" `"$id`" `"name`" `"Made-up game $number`" `"StateFlags`" `"4`" `"installdir`" `"Game $number`" `"LastPlayed`" `"$(1790000000 + $number)`" }")
}
New-Item 'HKCU:\Software\Valve\Steam' -Force | Set-ItemProperty -Name SteamPath -Value $steam

# The update.
Start-Process $Released -ArgumentList '/S' -Wait
$aether = Open-Aether 'the Aether that is out now opens'
Wait-For 'it has made its database' 30 { Test-Path $database } | Out-Null
Start-Sleep -Seconds 5
Stop-Aether $aether
python .github/saved-data.py fill $database
if ($LASTEXITCODE) { throw 'The made-up data could not be saved.' }
$theirs = 'own-picture.webp', 'own-covers\made-up-cover' | ForEach-Object { Join-Path $data $_ }
New-Item -ItemType Directory (Join-Path $data 'own-covers') -Force | Out-Null
$theirs | ForEach-Object { Set-Content $_ 'a made-up picture' }
$before = Join-Path $env:RUNNER_TEMP 'before.db'
Copy-Item $database $before
Start-Process $New -ArgumentList '/S', '/UPDATE' -Wait
$aether = Open-Aether 'the new Aether opens after the update'
Press-Until 'Library' 'it shows the collection made before the update' { Find-Named 'Kept through updates 1' }
Save-Screen 'after-update'
Stop-Aether $aether
python .github/saved-data.py check $before $database
if ($LASTEXITCODE) { throw 'The update did not keep everything.' }
foreach ($file in $theirs) { if ((Get-Content $file) -ne 'a made-up picture') { throw "The update changed $file." } }

# Windows writes down each connection a program makes, including one that is refused, with the program and where it went.
auditpol /set /subcategory:"{0CCE9226-69AE-11D9-BED3-505054503030}" /success:enable /failure:enable | Out-Host
wevtutil sl Security /ms:1073741824
# This one says who asked for a website's address.
wevtutil sl Microsoft-Windows-DNS-Client/Operational /e:true
$ours = @{}
function Remember-Mine { foreach ($one in Get-Mine) { $ours["$($one.ProcessId)"] = $one.Name } }

# Everything Aether and its web engine connected to since then. An address that only leads back to this PC never leaves it: the
# web engine probably tries tauri.localhost, which is what Aether's own page is called.
function Get-Connections([DateTime] $Since) {
    $all = @()
    foreach ($event in Get-WinEvent -FilterHashtable @{ LogName = 'Security'; Id = 5154, 5155, 5156, 5157; StartTime = $Since } -ErrorAction SilentlyContinue) {
        $values = @{}
        foreach ($value in ([xml] $event.ToXml()).Event.EventData.Data) { $values[$value.Name] = $value.'#text' }
        $file = Split-Path $values.Application -Leaf
        $id = $values.ProcessID ?? $values.ProcessId
        if ($file -eq 'aether.exe' -or $ours.ContainsKey("$id")) { $all += [pscustomobject] @{ Program = $file; What = "$($values.DestAddress):$($values.DestPort)"; Leaves = $values.DestAddress -notin '127.0.0.1', '::1' } }
    }
    foreach ($event in Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-DNS-Client/Operational'; Id = 3006; StartTime = $Since } -ErrorAction SilentlyContinue) {
        if ($ours.ContainsKey("$($event.ProcessId)")) { $all += [pscustomobject] @{ Program = $ours["$($event.ProcessId)"]; What = "asked where $($event.Properties[0].Value) is"; Leaves = $true } }
    }
    $all
}

# First Online, to show that a connection would be seen.
$since = Get-Date
$aether = Open-Aether 'Aether opens, still Offline from before'
Remember-Mine
Press 'Offline. Press to allow connections'
Wait-For 'it is Online' 30 { Find-Named 'Online. Press to block all connections' } | Out-Null
Press 'News'
Start-Sleep -Seconds 15
Remember-Mine
$seen = @(Get-Connections $since)
Write-Host 'While Online:'
$seen | Group-Object Program, What -NoElement | Format-Table Count, Name -AutoSize | Out-Host
if (-not ($seen | Where-Object Program -eq 'aether.exe')) { throw 'Windows saw no connections while Online, so this can''t tell whether there are any while Offline.' }
# A connection can stay open after it was used, which nobody would see above. Going Offline has to close those too.
function Get-Open { @(Get-NetTCPConnection -OwningProcess $aether.Id -State Established, CloseWait -ErrorAction SilentlyContinue | Where-Object RemoteAddress -notin '127.0.0.1', '::1') }
Write-Host "Aether has $((Get-Open).Count) connections open just before going Offline."
Press 'Online. Press to block all connections'
Wait-For 'it is Offline' 30 { Find-Named 'Offline. Press to allow connections' } | Out-Null
Wait-For 'going Offline closed every connection' 5 { (Get-Open).Count -eq 0 } | Out-Null
Stop-Aether $aether

# Then a whole session Offline, from opening to closing.
Start-Sleep -Seconds 5
$since = Get-Date
$ours.Clear()
$aether = Open-Aether 'Aether opens Offline'
Remember-Mine
foreach ($page in 'Library', 'Store', 'News', 'Home', 'Changelog', 'Profile, Marlowe') {
    Press $page
    Start-Sleep -Seconds 4
    Save-Screen "offline-$($page.Split(',')[0])"
}
foreach ($page in 'Stores and games', 'Themes and zoom', 'Achievements', 'In-game overlay', 'Tray', 'Updates', 'Activity') {
    Press 'Settings'
    Press $page
    Start-Sleep -Seconds 1
    Press 'Back to Settings'
}
Press 'Library'
Start-Sleep -Seconds 2
Remember-Mine

# How much memory is Aether's alone, in MB, and how many seconds the processor has worked for it.
function Measure-Aether([string] $When) {
    $ids = (Get-Mine).ProcessId
    $memory = (Get-CimInstance Win32_PerfRawData_PerfProc_Process | Where-Object { $_.IDProcess -in $ids } | Measure-Object WorkingSetPrivate -Sum).Sum / 1MB
    $work = (Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object CPU -Sum).Sum
    Write-Host ('{0}: {1:n0} MB in {2} programs' -f $When, $memory, $ids.Count)
    [pscustomobject] @{ Memory = $memory; Work = $work }
}
$open = Measure-Aether 'Open on the Library with 1,000 games'
(Find-Main).CloseMainWindow() | Out-Null
Wait-For 'closing it leaves it in the tray' 20 { -not (Find-Main) } | Out-Null
# Longer than a minute, so that everything Aether does by itself every few seconds or every minute has happened.
Start-Sleep -Seconds 30
$start = Measure-Aether 'In the tray after 30 seconds'
Start-Sleep -Seconds 60
$end = Measure-Aether 'In the tray after 90 seconds'
$busy = ($end.Work - $start.Work) / 60 * 100
Write-Host ('In the tray it used {0:n1}% of one processor core.' -f $busy)
if ($aether.HasExited) { throw 'Aether stopped while it was in the tray.' }
Remember-Mine
Stop-Aether $aether
$seen = @(Get-Connections $since)
$out = @($seen | Where-Object Leaves)
Write-Host "While Offline, Aether and its web engine made $($out.Count) connections to anywhere outside this PC, and $($seen.Count - $out.Count) inside it."
$seen | Group-Object Program, What -NoElement | Format-Table Count, Name -AutoSize | Out-Host
if ($seen | Where-Object Program -eq 'aether.exe') { throw 'Aether connected to something while Offline.' }
# Microsoft's web engine can send diagnostics that no app can turn off, which the owner allowed. This says so if it ever does.
if ($out) { Write-Host '::warning::The web engine that draws Aether connected to something while Aether was Offline. See the list above.' }
Write-Host 'Everything was checked.'
