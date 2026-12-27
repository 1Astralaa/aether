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

Start-Process $Old -ArgumentList '/S' -Wait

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
Press 'Settings'

# The pop-up for an achievement, which must not take the keyboard from a game.
Add-Type -Namespace Win -Name Front -MemberDefinition '[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();'
# Aether is in front before the button is pressed, so that pressing it changes nothing by itself.
(Find-Button 'Show an example pop-up').SetFocus()
Start-Sleep -Seconds 1
$front = [Win.Front]::GetForegroundWindow()
Press 'Show an example pop-up'
$popup = Wait-For 'the pop-up for an achievement opens' 30 { Find-Named 'Achievement unlocked' }
Start-Sleep -Seconds 2
Save-Screen 'popup'
$place = $popup.Current.BoundingRectangle
$now = [Win.Front]::GetForegroundWindow()
Write-Host "The pop-up is window $($popup.Current.NativeWindowHandle) at $place. In front before: $front. Now: $now."
# TEMPORARY: the picture itself, in the log.
$part = New-Object System.Drawing.Bitmap ([int] $place.Width), ([int] $place.Height)
[System.Drawing.Graphics]::FromImage($part).CopyFromScreen([int] $place.X, [int] $place.Y, 0, 0, $part.Size)
$bytes = New-Object System.IO.MemoryStream
$part.Save($bytes, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "PICTURE:$([Convert]::ToBase64String($bytes.ToArray())):END"
if ($now -ne $front) { throw 'The pop-up took the keyboard.' }
Wait-For 'the pop-up closes by itself' 20 { -not (Find-Named 'Achievement unlocked') } | Out-Null
if ($shop.HasExited) { throw 'Aether closed with the pop-up.' }

Press 'Sign out of store windows'
Wait-For 'signing out deletes what the store window saved' 20 { -not (Test-Path $saved) } | Out-Null
Stop-Process $shop
$shop.WaitForExit()

# Closing Aether closes a store's window too.
$shop = Start-Process $app -PassThru
Wait-For 'the store window opens again' 60 { Find-Named $title } | Out-Null
$main = Wait-For 'Aether is open behind it' 30 {
    [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.Name -like 'Aether v*' } | Select-Object -First 1
}
$main.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
Wait-For 'everything closes together' 30 { $shop.HasExited } | Out-Null
$env:AETHER_REHEARSAL_STORE = $null

$before = (Get-FileHash $app).Hash
$env:AETHER_REHEARSAL = $New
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
Wait-For 'the program is replaced' 60 { (Test-Path $app) -and (Get-FileHash $app -ErrorAction SilentlyContinue).Hash -ne $before } | Out-Null
$second = Wait-For 'the new Aether opens by itself' 60 { Find-Window 'Aether v*' }
Start-Sleep -Seconds 5
Save-Screen 'updated'
if ($second.HasExited) { throw 'The new Aether closed again.' }
Stop-Process $second
Write-Host 'The whole update worked.'
