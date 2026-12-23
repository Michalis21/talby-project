# Test machines have no speakers. This adds a virtual sound card (Scream, open source) to a throwaway CI runner so the
# volume, mute and "no sound" actions can be checked against real Windows sound. Never run it on a person's PC.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Only for a throwaway CI machine.' }
$dir = Join-Path $env:RUNNER_TEMP 'scream'; $zip = "$dir.zip"
Invoke-WebRequest 'https://github.com/duncanthrax/scream/releases/download/4.0/Scream4.0.zip' -OutFile $zip
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne 'FA33E25F9A46C61E4E0CD83362C51C3D2A45C6FE4091AAD7507E240E40F1A520') { throw 'The sound card download is not the expected file.' }
Expand-Archive $zip $dir -Force
$driver = Join-Path $dir 'Install\driver\x64'
# The publisher's certificate has expired, so Windows would stop and ask. The catalog is signed again with a certificate
# made here and trusted only by this machine, which is thrown away after the run.
$mine = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=Talby CI sound card' -CertStoreLocation Cert:\LocalMachine\My
foreach ($name in 'Root', 'TrustedPublisher') {
  $store = [System.Security.Cryptography.X509Certificates.X509Store]::new($name, 'LocalMachine')
  $store.Open('ReadWrite'); $store.Add($mine); $store.Close()
}
(Set-AuthenticodeSignature (Join-Path $driver 'scream.cat') $mine -HashAlgorithm SHA256).Status | Out-Host
Set-Service Audiosrv -StartupType Automatic; Start-Service Audiosrv
$install = Start-Process (Join-Path $dir 'Install\helpers\devcon-x64.exe') -ArgumentList 'install', "`"$(Join-Path $driver 'Scream.inf')`"", '*Scream' -PassThru -NoNewWindow
if (-not $install.WaitForExit(90000)) { $install.Kill(); Get-Content "$env:windir\INF\setupapi.dev.log" -Tail 60 | Out-Host; throw 'The sound card did not install in 90 seconds.' }
# A second one, so “Switch speakers” has somewhere to go. The other checks don't need it, so a failure here is only noted.
$second = Start-Process (Join-Path $dir 'Install\helpers\devcon-x64.exe') -ArgumentList 'install', "`"$(Join-Path $driver 'Scream.inf')`"", '*Scream' -PassThru -NoNewWindow
if (-not $second.WaitForExit(60000)) { $second.Kill(); Write-Warning 'The second sound card did not install.' }
Start-Sleep 3
foreach ($name in 'AudioEndpointBuilder', 'Audiosrv') { try { Restart-Service $name -Force } catch { Write-Warning "$name did not restart: $_" } }
Get-PnpDevice -Class MEDIA -ErrorAction SilentlyContinue | Format-Table -AutoSize Status, FriendlyName | Out-Host
