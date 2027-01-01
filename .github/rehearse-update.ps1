# Installs an older Aether, opens a store's window in it, updates it as the owner would, and checks that the new one opens.
# It runs on GitHub's own Windows PC. Don't run it on yours: it replaces your Aether.
param([Parameter(Mandatory)] [string] $Old, [Parameter(Mandatory)] [string] $New)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing

if (-not $env:GITHUB_ACTIONS) { throw 'This only runs on GitHub.' }
$app = Join-Path $env:LOCALAPPDATA 'Aether\aether.exe'
$Old, $New = (Resolve-Path $Old).Path, (Resolve-Path $New).Path

function Wait-For([string] $What, [int] $Seconds, [scriptblock] $Test) {
    $end = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $end) {
        $found = & $Test
        if ($found) { Write-Host "OK: $What"; return $found }
        Start-Sleep -Milliseconds 200
    }
    Save-Screen 'failed'
    Get-Process aether -ErrorAction SilentlyContinue | Format-Table Id, StartTime, MainWindowTitle | Out-Host
    throw "This didn't happen within $Seconds seconds: $What"
}

# What the program is now. Get-FileHash would stop a setup from replacing the file while it reads it, and this doesn't.
function Get-Program {
    try {
        $file = [IO.File]::Open($app, 'Open', 'Read', 'ReadWrite, Delete')
        try { [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($file)) } finally { $file.Dispose() }
    } catch [IO.IOException] { $null }
}

# Runs some PowerShell by itself, with $app as the program.
function Start-Beside([string] $Code) {
    $all = "`$app = '$app'; $Code"
    $beside = Start-Process pwsh -ArgumentList '-NoProfile', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($all))) -PassThru -WindowStyle Hidden
    $null = $beside.Handle
    $beside
}

function Save-Screen([string] $Name) {
    $size = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $picture = New-Object System.Drawing.Bitmap $size.Width, $size.Height
    [System.Drawing.Graphics]::FromImage($picture).CopyFromScreen(0, 0, 0, 0, $picture.Size)
    $picture.Save((Join-Path (Split-Path $New) "$Name.png"))
}

function Find-Window([string] $Title) {
    Get-Process aether -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like $Title } | Select-Object -First 1
}

# Any of Aether's windows, or anything in one, by what a screen reader would call it.
function Find-Named([string] $Name, $In = [System.Windows.Automation.AutomationElement]::RootElement, $Scope = 'Children') {
    $In.FindFirst([System.Windows.Automation.TreeScope]::$Scope, (New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty), $Name))
}

function Press([string] $Name) {
    (Find-Button $Name).GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}

function Find-Button([string] $Name) {
    Wait-For "there is a button called $Name" 60 {
        $window = Find-Window 'Aether v*'
        if ($window) { Find-Named $Name ([System.Windows.Automation.AutomationElement]::FromHandle($window.MainWindowHandle)) 'Descendants' }
    }
}

function Test-Button([string] $Name) {
    $window = Find-Window 'Aether v*'
    $window -and (Find-Named $Name ([System.Windows.Automation.AutomationElement]::FromHandle($window.MainWindowHandle)) 'Descendants')
}

# A press just after another window has uncovered Aether sometimes only selects the button, and the page stays on Home.
# So this presses again, and says so. If the page still doesn't open, the wait for $Button fails as before.
# The gear opens a menu, and the button is on one of its pages.
function Open-Settings([string] $Page, [string] $Button) {
    foreach ($try in 1..3) {
        Press 'Settings'
        $end = (Get-Date).AddSeconds(10)
        $opened = $false
        while ((Get-Date) -lt $end) {
            if (Test-Button $Button) { return }
            if (-not $opened -and (Test-Button $Page)) { Press $Page; $opened = $true }
            Start-Sleep -Milliseconds 200
        }
        Write-Host "::warning::The $Page page of Settings didn't open within 10 seconds of press $try."
        Save-Screen "settings-$try"
    }
}

Start-Process $Old -ArgumentList '/S' -Wait

# A made-up Steam with one made-up game, which fills the screen like a real one.
$steam = Join-Path $env:RUNNER_TEMP 'Steam'
$gameFolder = New-Item -ItemType Directory (Join-Path $steam 'steamapps\common\Pretend')
Set-Content (Join-Path $steam 'steamapps\appmanifest_10.acf') '"AppState" { "appid" "10" "name" "Pretend game" "StateFlags" "4" "installdir" "Pretend" }'
New-Item 'HKCU:\Software\Valve\Steam' -Force | Set-ItemProperty -Name SteamPath -Value $steam
$source = Join-Path $env:RUNNER_TEMP 'pretend.cs'
Set-Content $source @'
using System.Drawing;
using System.Windows.Forms;
class Pretend : Form {
    Pretend() { Text = "Pretend"; FormBorderStyle = FormBorderStyle.None; WindowState = FormWindowState.Maximized; BackColor = Color.SteelBlue; }
    static void Main() { Application.Run(new Pretend()); }
}
'@
$game = Join-Path $gameFolder 'pretend.exe'
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe "/out:$game" $source
if ($LASTEXITCODE) { throw 'The made-up game could not be made.' }

# A store's window, which is the one part of Aether that shows a website.
$env:AETHER_REHEARSAL_STORE = 'https://store.steampowered.com/app/620/'
$shop = Start-Process $app -PassThru
$saved = Join-Path $env:LOCALAPPDATA 'aether.launcher\store-windows'
$title = 'Steam: store.steampowered.com'
Wait-For 'the store window opens and says which site it is on' 60 { Find-Named $title } | Out-Null
Wait-For 'the store window has its own files' 30 { Test-Path (Join-Path $saved 'steam\EBWebView') } | Out-Null
Start-Sleep -Seconds 10
Save-Screen 'store'
$window = Find-Named $title
$window.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
Wait-For 'the store window closes' 20 { -not (Find-Named $title) } | Out-Null
if ($shop.HasExited) { throw 'Aether closed with the store window.' }
Open-Settings 'Achievements' 'Show an example pop-up'

# The pop-up for an achievement, which must not take the keyboard from a game.
Add-Type -Namespace Win -Name Front -MemberDefinition @'
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr window);
[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);
'@
# Aether is in front before the button is pressed, so that pressing it changes nothing by itself.
(Find-Button 'Show an example pop-up').SetFocus()
Start-Sleep -Seconds 1
$front = [Win.Front]::GetForegroundWindow()
Press 'Show an example pop-up'
$popup = Wait-For 'the pop-up for an achievement opens' 30 { Find-Named 'Aether pop-up' }
Start-Sleep -Seconds 2
Save-Screen 'popup'
$place = $popup.Current.BoundingRectangle
$now = [Win.Front]::GetForegroundWindow()
Write-Host "The pop-up is window $($popup.Current.NativeWindowHandle) at $place. In front before: $front. Now: $now."
if ($now -ne $front) { throw 'The pop-up took the keyboard.' }
Wait-For 'the pop-up closes by itself' 20 { -not (Find-Named 'Aether pop-up') } | Out-Null
if ($shop.HasExited) { throw 'Aether closed with the pop-up.' }

# The overlay, opened over the made-up game with its shortcut.
function Send-Keys([byte[]] $Keys) {
    foreach ($key in $Keys) { [Win.Front]::keybd_event($key, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 30 }
    [array]::Reverse($Keys)
    foreach ($key in $Keys) { [Win.Front]::keybd_event($key, 0, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 30 }
}
function Wait-Overlay([string] $What) {
    Wait-For $What 30 {
        $found = Find-Named 'Aether overlay'
        if ($found -and [Win.Front]::GetForegroundWindow() -eq $found.Current.NativeWindowHandle) { $found }
    }
}
function Wait-Game([string] $What) {
    Wait-For $What 20 { -not (Find-Named 'Aether overlay') -and [Win.Front]::GetForegroundWindow() -eq $playing.Current.NativeWindowHandle } | Out-Null
}
$altO, $esc = @(0x12, 0x4F), @(0x1B)
$running = Start-Process $game -PassThru
$playing = Wait-For 'the made-up game opens' 20 { Find-Named 'Pretend' }
# Windows only lets a program that has just had a key press choose what is in front, so this presses Alt first.
Send-Keys 0x12
[Win.Front]::SetForegroundWindow($playing.Current.NativeWindowHandle) | Out-Null
Wait-Game 'the made-up game is in front'
Send-Keys $altO
$overlay = Wait-Overlay 'the shortcut opens the overlay, with the keyboard'
Wait-For 'the overlay names the game' 20 { Find-Named 'Pretend game' $overlay 'Descendants' } | Out-Null
Wait-For 'the overlay says how long it has been open' 20 { Find-Named 'Just started' $overlay 'Descendants' } | Out-Null
Start-Sleep -Seconds 1
Save-Screen 'overlay'
$picture = New-Object System.Drawing.Bitmap 1, 1
[System.Drawing.Graphics]::FromImage($picture).CopyFromScreen(20, 20, 0, 0, $picture.Size)
$corner = $picture.GetPixel(0, 0)
Write-Host "The game's blue is 70, 130, 180. Behind the overlay it is $($corner.R), $($corner.G), $($corner.B)."
if ($corner.B -lt 60 -or $corner.B -gt 110 -or $corner.B -le $corner.R) { throw 'The game does not show, darker, behind the overlay.' }
Send-Keys $esc
Wait-Game 'Esc goes back to the game'
Send-Keys $altO
Wait-Overlay 'the shortcut opens it again' | Out-Null
Send-Keys $altO
Wait-Game 'the shortcut also goes back to the game'
Send-Keys $altO
$overlay = Wait-Overlay 'the overlay opens a third time'
(Find-Named 'Go to Aether' $overlay 'Descendants').GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
Wait-For 'its button goes to Aether' 20 { -not (Find-Named 'Aether overlay') -and [Win.Front]::GetForegroundWindow() -eq (Find-Window 'Aether v*').MainWindowHandle } | Out-Null
if ($running.HasExited -or $shop.HasExited) { throw 'The overlay closed the game or Aether.' }

# Aether is in front, with the game still open behind it.
function Find-Playing {
    $all = [System.Windows.Automation.AutomationElement]::FromHandle((Find-Window 'Aether v*').MainWindowHandle).FindAll([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::ControlTypeProperty), ([System.Windows.Automation.ControlType]::Button)))
    $all | Where-Object { $_.Current.Name -like 'Pretend game: Playing *. Show its page' } | Select-Object -First 1
}
$bar = Wait-For 'Aether shows that the game is running' 20 { Find-Playing }
Save-Screen 'playing'
$bar.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
Wait-For 'its page says so too' 20 { Find-Named 'Playing' ([System.Windows.Automation.AutomationElement]::FromHandle((Find-Window 'Aether v*').MainWindowHandle)) 'Descendants' } | Out-Null
Start-Sleep -Seconds 1
Save-Screen 'playing-page'
Stop-Process $running
Wait-For 'it can be played again once the game closes' 20 { Find-Named 'Play' ([System.Windows.Automation.AutomationElement]::FromHandle((Find-Window 'Aether v*').MainWindowHandle)) 'Descendants' } | Out-Null
Open-Settings 'Stores and games' 'Sign out of store windows'

Press 'Sign out of store windows'
Wait-For 'signing out deletes what the store window saved' 20 { -not (Test-Path $saved) } | Out-Null
Stop-Process $shop
$shop.WaitForExit()

# Closing Aether leaves it in the tray, along with a store's window.
$shop = Start-Process $app -PassThru
Wait-For 'the store window opens again' 60 { Find-Named $title } | Out-Null
function Find-Main {
    [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.Name -like 'Aether v*' } | Select-Object -First 1
}
function Close-Main {
    (Find-Main).GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
}
# Tells Aether what Windows would if the owner pressed its icon, which could be behind the arrow by the clock.
Add-Type -Namespace Win -Name Tray -UsingNamespace System.Text -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern System.IntPtr FindWindow(string kind, string name);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern System.IntPtr FindWindowEx(System.IntPtr parent, System.IntPtr after, string kind, string name);
[DllImport("user32.dll")] public static extern bool PostMessage(System.IntPtr window, uint message, System.IntPtr first, System.IntPtr second);
[DllImport("user32.dll")] public static extern System.IntPtr SendMessageTimeout(System.IntPtr window, uint message, System.IntPtr first, System.IntPtr second, uint how, uint wait, out System.IntPtr answer);
[DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(uint process);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr window);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr window, out uint process);
[DllImport("user32.dll")] public static extern int GetMenuItemCount(System.IntPtr menu);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetMenuString(System.IntPtr menu, uint item, StringBuilder text, int size, uint how);

// The words in the menu this program has open, or null if it has none.
public static string OpenMenu(uint program) {
    System.IntPtr window = System.IntPtr.Zero;
    while ((window = FindWindowEx(System.IntPtr.Zero, window, "#32768", null)) != System.IntPtr.Zero) {
        uint owner;
        System.IntPtr menu;
        GetWindowThreadProcessId(window, out owner);
        if (owner != program || !IsWindowVisible(window)) continue;
        if (SendMessageTimeout(window, 0x1E1, System.IntPtr.Zero, System.IntPtr.Zero, 2, 2000, out menu) == System.IntPtr.Zero) continue;
        StringBuilder all = new StringBuilder();
        for (int item = 0; item < GetMenuItemCount(menu); item++) {
            StringBuilder text = new StringBuilder(100);
            GetMenuString(menu, (uint) item, text, text.Capacity, 0x400);
            if (item > 0) all.Append("|");
            all.Append(text);
        }
        return all.ToString();
    }
    return null;
}
'@
$left, $right = 0x202, 0x205
function Press-Icon([int] $Button) {
    $icon = [Win.Tray]::FindWindow('tray_icon_app', $null)
    if ($icon -eq [IntPtr]::Zero) { throw 'Aether has no icon in the tray.' }
    # Windows lets a program come to the front when its icon is pressed. A key press lets this script pass that on.
    $program = [uint32] 0
    [Win.Tray]::GetWindowThreadProcessId($icon, [ref] $program) | Out-Null
    Send-Keys 0x12
    Write-Host "Aether may come to the front: $([Win.Tray]::AllowSetForegroundWindow($program))"
    [Win.Tray]::PostMessage($icon, 6002, [IntPtr]::Zero, [IntPtr] $Button) | Out-Null
}
Wait-For 'Aether is open behind it' 30 { Find-Main } | Out-Null
Close-Main
Wait-For 'closing Aether hides its window' 20 { -not (Find-Main) } | Out-Null
Start-Sleep -Seconds 2
if ($shop.HasExited) { throw 'Aether stopped instead of staying in the tray.' }
if (-not (Find-Named $title)) { throw 'Going to the tray closed the store window.' }
(Find-Named $title).GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
Wait-For 'the store window closes while Aether is in the tray' 20 { -not (Find-Named $title) } | Out-Null
Start-Sleep -Seconds 2
if ($shop.HasExited) { throw 'Aether stopped with no window open.' }
Start-Process $app
Wait-For 'starting Aether again brings the same one back' 20 { Find-Main } | Out-Null
if ($shop.HasExited) { throw 'A second Aether opened.' }
Close-Main
Wait-For 'it hides again' 20 { -not (Find-Main) } | Out-Null
Press-Icon $left
Wait-For 'its icon brings it back' 20 { Find-Main } | Out-Null
Find-Button 'Settings' | Out-Null
Close-Main
Wait-For 'it hides a third time' 20 { -not (Find-Main) } | Out-Null
Press-Icon $right
$menu = Wait-For 'right-clicking its icon opens a menu' 20 { [Win.Tray]::OpenMenu($shop.Id) }
Save-Screen 'tray'
if ($menu -ne 'Open Aether||Home|Library|Store||Quit Aether') { throw "The menu says $menu." }
Write-Host "In front: $([Win.Front]::GetForegroundWindow()). The icon: $([Win.Tray]::FindWindow('tray_icon_app', $null))."
# Up goes to the last item, then Enter chooses it.
Send-Keys 0x26
Start-Sleep -Milliseconds 300
Send-Keys 0x0D
Wait-For 'Quit Aether stops it' 30 { $shop.HasExited } | Out-Null

# Its icons can also open a page. Windows starts Aether with the page's name, whether or not it is already open.
$env:AETHER_REHEARSAL_STORE = $null
# The title of the page that is open. The button in the menu has the same name, so this looks for words that aren't a button.
function Test-Page([string] $Name) {
    $main = Find-Main
    if (-not $main) { return $false }
    $named = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty), $Name
    $words = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::ControlTypeProperty), ([System.Windows.Automation.ControlType]::Text)
    $null -ne $main.FindFirst([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.AndCondition $named, $words))
}
$shop = Start-Process $app -ArgumentList '--open=library' -PassThru
Wait-For 'Aether opens on the Library' 60 { Test-Page 'Library' } | Out-Null
Start-Process $app -ArgumentList '--open=store'
Wait-For 'it goes to the Store while it is open' 20 { Test-Page 'Store' } | Out-Null
Close-Main
Wait-For 'it hides in the tray from the Store' 20 { -not (Find-Main) } | Out-Null
Start-Process $app -ArgumentList '--open=library'
Wait-For 'it comes back from the tray on the Library' 20 { Test-Page 'Library' } | Out-Null
Start-Process $app -ArgumentList '--open=settings'
Start-Sleep -Seconds 2
if (-not (Test-Page 'Library')) { throw 'A page that its icons do not offer changed the page.' }
if ($shop.HasExited) { throw 'A second Aether opened for a page.' }

# The menu Windows shows when Aether is right-clicked on the taskbar. It belongs to Windows, in a window of its own.
Add-Type -Namespace Win -Name Mouse -UsingNamespace System.Collections.Generic -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint what, int x, int y, uint data, System.UIntPtr extra);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern System.IntPtr FindWindowEx(System.IntPtr parent, System.IntPtr after, string kind, string name);
[DllImport("user32.dll")] static extern bool IsWindowVisible(System.IntPtr window);
[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(System.IntPtr window, out uint process);

// Every window that shows, apart from those of one program. EnumWindows would leave out some of Windows' own.
public static System.IntPtr[] Others(uint program) {
    List<System.IntPtr> all = new List<System.IntPtr>();
    System.IntPtr window = System.IntPtr.Zero;
    while (all.Count < 2000 && (window = FindWindowEx(System.IntPtr.Zero, window, null, null)) != System.IntPtr.Zero) {
        uint owner;
        GetWindowThreadProcessId(window, out owner);
        if (owner != program && IsWindowVisible(window)) all.Add(window);
    }
    return all.ToArray();
}
'@
function Find-All($In, [string] $Scope, [scriptblock] $Test) {
    $In.FindAll([System.Windows.Automation.TreeScope]::$Scope, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object $Test
}
function Click-Middle($Of, [int] $Down, [int] $Up) {
    $place = $Of.Current.BoundingRectangle
    [Win.Mouse]::SetCursorPos($place.X + $place.Width / 2 - 2, $place.Y + $place.Height / 2) | Out-Null
    # A real movement, because the taskbar looks for one before a press.
    [Win.Mouse]::mouse_event(1, 2, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 700
    [Win.Mouse]::mouse_event($Down, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 80
    [Win.Mouse]::mouse_event($Up, 0, 0, 0, [UIntPtr]::Zero)
}
# Everything in windows that weren't there before the press, which is where a menu would be.
function Find-Menu {
    foreach ($window in [Win.Mouse]::Others($shop.Id)) {
        if ($window -in $already) { continue }
        try { Find-All ([System.Windows.Automation.AutomationElement]::FromHandle($window)) 'Descendants' { $_.Current.Name -and $_.Current.ControlType -ne [System.Windows.Automation.ControlType]::Text } } catch { }
    }
}
# Opens the menu of something on the taskbar, with the mouse and then with the keys for it. It gives what is on it, or nothing.
function Open-Menu([string] $Like) {
    $all = @(Find-All $taskbar 'Descendants' { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -and $_.Current.AutomationId -like 'Appid:*' })
    $button = $all | Where-Object { $_.Current.Name -like $Like } | Select-Object -First 1
    foreach ($way in 'mouse', 'keys') {
        $script:already = [Win.Mouse]::Others($shop.Id)
        if ($way -eq 'mouse') { Click-Middle $button 8 16 } else { Send-Keys @(0x5B, 0x12, (0x31 + $all.IndexOf($button))) }
        $end = (Get-Date).AddSeconds(10)
        while ((Get-Date) -lt $end) {
            Start-Sleep -Milliseconds 300
            # Resting the mouse there also shows a small picture of the window, which isn't the menu.
            if (Find-Menu | Where-Object { $_.Current.Name -in 'Pin to taskbar', 'Unpin from taskbar', 'Close window', 'Close all windows' }) {
                # The rest of it may still be on its way.
                Start-Sleep -Seconds 1
                $found = @(Find-Menu)
                Write-Host "The menu of $Like, opened with the ${way}: $(($found | ForEach-Object { $_.Current.Name }) -join ' | ')"
                return $found
            }
        }
        Write-Host "No menu of $Like showed within 10 seconds with the $way."
        Send-Keys $esc
        Start-Sleep -Seconds 1
    }
}
$taskbar = [System.Windows.Automation.AutomationElement]::FromHandle([Win.Tray]::FindWindow('Shell_TrayWnd', $null))
$onTaskbar = Wait-For 'Aether is on the taskbar' 20 { Find-All $taskbar 'Descendants' { $_.Current.Name -like 'Aether*' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button } | Select-Object -First 1 }
Write-Host "On the taskbar: $($onTaskbar.Current.Name), $($onTaskbar.Current.AutomationId), at $($onTaskbar.Current.BoundingRectangle)."
# What Windows has saved for the menu. Aether saves it under two names, and the taskbar uses the first.
$lists = @(Get-ChildItem (Join-Path $env:APPDATA 'Microsoft\Windows\Recent\CustomDestinations') -Filter '*.customDestinations-ms' | Where-Object {
    $words = [Text.Encoding]::Unicode.GetString([IO.File]::ReadAllBytes($_.FullName)) + [Text.Encoding]::Unicode.GetString([IO.File]::ReadAllBytes($_.FullName), 1, $_.Length - 1)
    -not ('home', 'library', 'store' | Where-Object { -not $words.Contains("--open=$_") })
})
Write-Host "Windows has saved $($lists.Count) lists with the three pages: $($lists.Name -join ', ')"
if (-not $lists) { throw 'Windows has not saved the pages for the taskbar.' }
if ($onTaskbar.Current.AutomationId -ne 'Appid: aether.launcher') { throw "The taskbar knows Aether as $($onTaskbar.Current.AutomationId), and its pages are saved under aether.launcher." }
$menu = @(Open-Menu 'Aether*')
Save-Screen 'taskbar'
if ($menu) {
    $pages = @($menu | Where-Object { $_.Current.Name -in 'Home', 'Library', 'Store' })
    if (($pages | ForEach-Object { $_.Current.Name }) -join '|' -ne 'Home|Library|Store') { throw 'Right-clicking Aether on the taskbar does not offer Home, Library and Store.' }
    Click-Middle $pages[2] 2 4
    Wait-For 'choosing Store on the taskbar opens it' 20 { Test-Page 'Store' } | Out-Null
} elseif (Open-Menu 'File Explorer*') {
    throw 'The taskbar shows a menu for File Explorer, but none for Aether.'
} else {
    Write-Host '::warning::This PC shows no menus on the taskbar, not even for File Explorer, so only what Windows saved for Aether was checked.'
}
Send-Keys $esc
Stop-Process $shop
$shop.WaitForExit()
$env:AETHER_REHEARSAL_STORE = 'https://store.steampowered.com/app/620/'

# Changes a switch on the page of Settings that is open. Its words have the same name, so this looks for something that can be on or off.
function Set-Switch([string] $Name, [string] $To) {
    $switch = Wait-For "there is a switch called $Name" 20 {
        $named = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty), $Name
        $toggles = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::IsTogglePatternAvailableProperty), $true
        (Find-Main).FindFirst([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.AndCondition $named, $toggles))
    }
    $state = { $switch.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern) }
    if ((& $state).Current.ToggleState -ne $To) { (& $state).Toggle() }
    Wait-For "it is $To" 20 { (& $state).Current.ToggleState -eq $To } | Out-Null
}

# With that turned off, closing Aether closes everything.
$shop = Start-Process $app -PassThru
Wait-For 'the store window opens once more' 60 { Find-Named $title } | Out-Null
(Find-Named $title).GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
Wait-For 'only Aether is left' 30 { -not (Find-Named $title) -and (Find-Main) } | Out-Null
Open-Settings 'Tray' 'Keep running when closed'
Save-Screen 'tray-settings'
Set-Switch 'Keep running when closed' 'Off'
Stop-Process $shop
$shop.WaitForExit()
$shop = Start-Process $app -PassThru
Wait-For 'the store window opens beside Aether' 60 { (Find-Named $title) -and (Find-Main) } | Out-Null
Close-Main
Wait-For 'everything closes together' 30 { $shop.HasExited } | Out-Null
$env:AETHER_REHEARSAL_STORE = $null

# With "Update when Aether opens" on, coming back from the tray installs an update first.
$env:AETHER_REHEARSAL = $New
$before = Get-Program
$first = Start-Process $app -PassThru
Find-Button 'Update Aether. It closes, updates and opens again' | Out-Null
Open-Settings 'Tray' 'Keep running when closed'
Set-Switch 'Keep running when closed' 'On'
Press 'Back to Settings'
Open-Settings 'Updates' 'Update when Aether opens'
Set-Switch 'Update when Aether opens' 'On'
Close-Main
Wait-For 'Aether goes to the tray with an update ready' 20 { -not (Find-Main) } | Out-Null
Press-Icon $left
Wait-For 'the older Aether closes to update from the tray' 60 { $first.HasExited } | Out-Null
Wait-For 'the program is replaced from the tray' 60 { $now = Get-Program; $now -and $now -ne $before } | Out-Null
$second = Wait-For 'the new Aether opens by itself after the tray' 60 { Find-Window 'Aether v*' }
Stop-Process $second
$second.WaitForExit()
Start-Process $Old -ArgumentList '/S', '/UPDATE' -Wait

$before = Get-Program
$first = Start-Process $app -PassThru
Wait-For 'the older Aether opens' 60 { Find-Window 'Aether v*' } | Out-Null

$button = Wait-For 'the Update button appears by itself' 60 {
    $window = [System.Windows.Automation.AutomationElement]::FromHandle((Find-Window 'Aether v*').MainWindowHandle)
    $named = New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty), 'Update Aether. It closes, updates and opens again'
    $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $named)
}
Save-Screen 'button'
$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
Wait-For 'the small update window opens' 30 { Find-Window 'Updating Aether' } | Out-Null
Start-Sleep -Milliseconds 800
Save-Screen 'updating'
Wait-For 'the older Aether closes' 60 { $first.HasExited } | Out-Null
Wait-For 'the program is replaced' 60 { $now = Get-Program; $now -and $now -ne $before } | Out-Null
$second = Wait-For 'the new Aether opens by itself' 60 { Find-Window 'Aether v*' }
Start-Sleep -Seconds 5
Save-Screen 'updated'
if ($second.HasExited) { throw 'The new Aether closed again.' }
Stop-Process $second
$second.WaitForExit()

# Something can hold on to the old program for a while after it closes. The setup has to wait for it, not close it or skip the file.
$before = Get-Program
$holder = Start-Beside '$file = [IO.File]::Open($app, "Open", "Read", "Read"); Start-Sleep -Seconds 5; $file.Dispose(); exit 7'
Wait-For 'something is using the program' 20 { try { [IO.File]::Open($app, 'Open', 'ReadWrite', 'ReadWrite').Dispose(); $false } catch { $true } } | Out-Null
$setup = Start-Process $Old -ArgumentList '/S', '/UPDATE' -PassThru
Wait-For 'the setup finishes' 60 { $setup.HasExited } | Out-Null
if (-not $holder.HasExited -or $holder.ExitCode -ne 7) { throw "The setup didn't wait for what was using the program." }
if ((Get-Program) -eq $before) { throw "The setup left the old program there." }
Write-Host 'OK: the setup waits until the program can be replaced'

# An antivirus can look at the program again and again, so it can be free one moment and in use the next.
# The setup has to replace it anyway, without closing the antivirus.
$ready = Join-Path $env:RUNNER_TEMP 'looking'
$looker = Start-Beside "while (`$true) { try { `$file = [IO.File]::Open(`$app, 'Open', 'Read', 'Read'); Start-Sleep -Milliseconds 50; `$file.Dispose(); Set-Content '$ready' 1 } catch {}; Start-Sleep -Milliseconds 50 }"
Wait-For 'something keeps looking at the program' 20 { Test-Path $ready } | Out-Null
foreach ($try in 1..10) {
    $before = Get-Program
    Start-Process ($try % 2 ? $New : $Old) -ArgumentList '/S', '/UPDATE' -Wait
    if ($looker.HasExited) { throw 'The setup closed what was looking at the program.' }
    if ((Get-Program) -eq $before) { throw "The setup left the old program there on try $try." }
}
Stop-Process $looker
if (Test-Path (Join-Path (Split-Path $app) 'aether-before.exe')) { throw 'The setup left the old program behind.' }
Write-Host 'OK: ten updates in a row replace a program that something keeps looking at'
Write-Host 'The whole update worked.'
