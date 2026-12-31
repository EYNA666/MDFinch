[CmdletBinding(SupportsShouldProcess)]
param([switch]$Remove)

$ErrorActionPreference = 'Stop'
$exeName = 'MDFinch.exe'
$exe = Join-Path $PSScriptRoot $exeName
$classes = 'HKEY_CURRENT_USER\Software\Classes'
$progId = 'Local.MDFinch.Markdown'
$progKey = "$classes\$progId"
$appKey = "$classes\Applications\$exeName"
$appIdentifier = "Applications\$exeName"
$extensions = '.md', '.markdown'
$command = '"' + $exe + '" "%1"'
$stringValue = [Microsoft.Win32.RegistryValueKind]::String

if ($Remove) {
    if (!$PSCmdlet.ShouldProcess($exe, 'Remove the current-user Open with registration')) { return }

    if (![Microsoft.Win32.Registry]::GetValue("$progKey\shell\open\command", '', $null)) {
        Write-Output 'There is no registration from this script to remove.'
        return
    }
    foreach ($key in $progKey, $appKey) {
        $registered = [Microsoft.Win32.Registry]::GetValue("$key\shell\open\command", '', $null)
        if ($null -ne $registered -and $registered -ne $command) {
            throw 'Another copy has the current registration. Run this script beside that copy.'
        }
    }

    foreach ($extension in $extensions) {
        $choice = "HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\$extension\UserChoice"
        $selected = [Microsoft.Win32.Registry]::GetValue($choice, 'ProgId', $null)
        if ($selected -in $progId, $appIdentifier) {
            throw "Choose a different default for $extension in Windows before removing the registration."
        }
    }

    $currentUser = [Microsoft.Win32.Registry]::CurrentUser
    foreach ($extension in $extensions) {
        $key = $currentUser.OpenSubKey("Software\Classes\$extension\OpenWithProgids", $true)
        if ($key) {
            try { $key.DeleteValue($progId, $false) }
            finally { $key.Dispose() }
        }
    }
    $currentUser.DeleteSubKeyTree("Software\Classes\$progId", $false)
    $currentUser.DeleteSubKeyTree("Software\Classes\$appIdentifier", $false)
    Write-Output 'MDFinch was removed from Open with.'
} else {
    if (!(Test-Path -LiteralPath $exe -PathType Leaf)) {
        throw "Extract this script and $exeName into the same folder."
    }
    if (!$PSCmdlet.ShouldProcess($command, 'Register for Open with (.md and .markdown) for the current user')) { return }

    [Microsoft.Win32.Registry]::SetValue("$progKey\shell\open\command", '', $command, $stringValue)
    [Microsoft.Win32.Registry]::SetValue($progKey, '', 'MDFinch Markdown Document', $stringValue)
    [Microsoft.Win32.Registry]::SetValue("$appKey\shell\open\command", '', $command, $stringValue)
    [Microsoft.Win32.Registry]::SetValue($appKey, 'FriendlyAppName', 'MDFinch', $stringValue)
    foreach ($extension in $extensions) {
        [Microsoft.Win32.Registry]::SetValue("$appKey\SupportedTypes", $extension, '', $stringValue)
        [Microsoft.Win32.Registry]::SetValue("$classes\$extension\OpenWithProgids", $progId, '', $stringValue)
    }
    Write-Output 'MDFinch is available in Open with. Choose a default in Windows if desired.'
}

if (-not ('MDFinch.ShellNotification' -as [type])) {
    Add-Type -Name ShellNotification -Namespace MDFinch -MemberDefinition @'
        [System.Runtime.InteropServices.DllImport("shell32.dll")]
        public static extern void SHChangeNotify(int eventId, uint flags, System.IntPtr item1, System.IntPtr item2);
'@
}
[MDFinch.ShellNotification]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
