param([string] $Old)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$app = Join-Path $env:LOCALAPPDATA 'Aether\aether.exe'
Start-Process (Resolve-Path $Old).Path -ArgumentList '/S' -Wait
$env:AETHER_REHEARSAL_STORE = 'https://store.steampowered.com/app/620/'
$title = 'Steam: store.steampowered.com'
function Find-Store { [System.Windows.Automation.AutomationElement]::RootElement.FindFirst('Children', (New-Object System.Windows.Automation.PropertyCondition ([System.Windows.Automation.AutomationElement]::NameProperty), $title)) }
$missed = 0
foreach ($try in 1..60) {
    $shop = Start-Process $app -PassThru
    $end = (Get-Date).AddSeconds(30)
    while (-not ($store = Find-Store) -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 5 }
    if (-not $store) { Write-Host "$try never opened"; Stop-Process $shop; continue }
    $wait = ($try % 12) * 20
    Start-Sleep -Milliseconds $wait
    $store.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
    $pressed = Get-Date
    while ((Find-Store) -and (Get-Date) -lt $pressed.AddSeconds(6)) { Start-Sleep -Milliseconds 50 }
    if ($left = Find-Store) {
        $missed++
        $left.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close()
        Start-Sleep -Seconds 3
        Write-Host "$try MISSED after waiting $wait ms. Responding: $((Get-Process -Id $shop.Id).Responding). A second press $(if (Find-Store) { 'did nothing either' } else { 'closed it' })."
    } else { Write-Host "$try closed in $([int] ((Get-Date) - $pressed).TotalMilliseconds) ms, after waiting $wait ms" }
    Stop-Process $shop -ErrorAction SilentlyContinue
    $shop.WaitForExit()
    Start-Sleep -Milliseconds 500
}
Write-Host "Missed $missed of 60."
