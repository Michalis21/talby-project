# Test machines have no speakers. This adds a virtual sound card (Scream, open source) to a throwaway CI runner so the
# volume, mute and "no sound" actions can be checked against real Windows sound. Never run it on a person's PC.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Only for a throwaway CI machine.' }
$dir = Join-Path $env:RUNNER_TEMP 'scream'; $zip = "$dir.zip"
Invoke-WebRequest 'https://github.com/duncanthrax/scream/releases/download/4.0/Scream4.0.zip' -OutFile $zip
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne 'FA33E25F9A46C61E4E0CD83362C51C3D2A45C6FE4091AAD7507E240E40F1A520') { throw 'The sound card download is not the expected file.' }
Expand-Archive $zip $dir -Force
$driver = Join-Path $dir 'Install\driver\x64'
$signer = (Get-AuthenticodeSignature (Join-Path $driver 'Scream.sys')).SignerCertificate
$store = [System.Security.Cryptography.X509Certificates.X509Store]::new('TrustedPublisher', 'LocalMachine')
$store.Open('ReadWrite'); $store.Add($signer); $store.Close()
Set-Service Audiosrv -StartupType Automatic; Start-Service Audiosrv
& (Join-Path $dir 'Install\helpers\devcon-x64.exe') install (Join-Path $driver 'Scream.inf') '*Scream' | Out-Host
Start-Sleep 3
foreach ($name in 'AudioEndpointBuilder', 'Audiosrv') { try { Restart-Service $name -Force } catch { Write-Warning "$name did not restart: $_" } }
Get-PnpDevice -Class MEDIA -ErrorAction SilentlyContinue | Format-Table -AutoSize Status, FriendlyName | Out-Host
