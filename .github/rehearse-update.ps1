# Installs an older Aether, updates it as the owner would, and checks that the new one opens.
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

Start-Process $Old -ArgumentList '/S' -Wait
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
