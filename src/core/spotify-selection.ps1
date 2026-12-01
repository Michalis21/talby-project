# The caller supplies the query as base64-encoded UTF-8 data.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationTypes, UIAutomationClient
$scope = [System.Windows.Automation.TreeScope]::Descendants
$type = [System.Windows.Automation.AutomationElement]::ControlTypeProperty
function Elements($parent, $kind) {
    $condition = [System.Windows.Automation.PropertyCondition]::new($type, $kind)
    $parent.FindAll($scope, $condition)
}
function LinkPath($link) {
    $pattern = $null
    if ($link.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) {
        $uri = $pattern.Current.Value -as [uri]
        if ($uri -and $uri.IsAbsoluteUri -and $uri.Scheme -eq 'https' -and $uri.Host -in @('xpui.app.spotify.com','open.spotify.com')) {
            return $uri.AbsolutePath
        }
    }
}
$standalonePath = Join-Path $env:APPDATA 'Spotify/Spotify.exe'
$storeRoot = $null
if (!(Get-Process Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -eq $standalonePath })) {
    $package = Get-AppxPackage -Name SpotifyAB.SpotifyMusic -ErrorAction SilentlyContinue |
        Where-Object PackageFamilyName -eq 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0' | Select-Object -First 1
    if ($package.InstallLocation) { $storeRoot = $package.InstallLocation.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar }
}
# Titles match regardless of apostrophes, quotes, punctuation, accents and case: Spotify lists Drake's
# "Marvins Room" while people type "Marvin's Room". Keep in step with normalizeTrackText in spotify-media.cjs.
function Norm([string]$text) {
    if (!$text) { return '' }
    $t = $text.Normalize([Text.NormalizationForm]::FormKD) -replace '\p{Mn}', ''
    $t = $t -replace '[\u0027\u2018\u2019\u02BC\u0060\u00B4\u0022\u201C\u201D]', ''
    $t = $t -replace '[^\p{L}\p{N}]+', ' '
    return $t.Trim().ToLowerInvariant()
}
# The query names the title alone, or the title then "by"/"του" and an artist listed on the row.
function ArtistMatches([string]$rest, $artists) {
    foreach ($artist in $artists) {
        $a = Norm $artist
        if ($a -and ($rest -eq $a -or (" $rest ").Contains(" $a "))) { return $true }
    }
    return $false
}
$normQuery = Norm $query
$deadline = [DateTime]::UtcNow.AddSeconds(6)
do {
    $matchesById = [ordered]@{}
    $windows = @(Get-Process Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.Path -eq $standalonePath -or ($storeRoot -and $_.Path -and $_.Path.StartsWith($storeRoot, [StringComparison]::OrdinalIgnoreCase))) })
    foreach ($window in $windows) {
        try { $root = [System.Windows.Automation.AutomationElement]::FromHandle($window.MainWindowHandle) }
        catch [System.Windows.Automation.ElementNotAvailableException] { continue }
        foreach ($grid in (Elements $root ([System.Windows.Automation.ControlType]::DataGrid))) {
            if ($grid.Current.Name -notin @('Search results','Αποτελέσματα αναζήτησης')) { continue }
            foreach ($row in (Elements $grid ([System.Windows.Automation.ControlType]::Group))) {
                $title = $row.Current.Name
                $normTitle = Norm $title
                if (!$normTitle) { continue }
                $rest = $null
                if ($normQuery -eq $normTitle) { $rest = '' }
                elseif ($normQuery.StartsWith("$normTitle by ")) { $rest = $normQuery.Substring($normTitle.Length + 4) }
                elseif ($normQuery.StartsWith("$normTitle του ")) { $rest = $normQuery.Substring($normTitle.Length + 5) }
                if ($null -eq $rest) { continue }
                $id = ''
                $artists = @()
                foreach ($link in (Elements $row ([System.Windows.Automation.ControlType]::Hyperlink))) {
                    $path = LinkPath $link
                    if ($path -cmatch '^/track/([A-Za-z0-9]{22})$' -and $link.Current.Name -eq $title) { $id = $Matches[1] }
                    if ($path -cmatch '^/artist/[A-Za-z0-9]{22}$') { $artists += $link.Current.Name }
                }
                if (!$id -or !$artists.Count) { continue }
                if ($rest -and !(ArtistMatches $rest $artists)) { continue }
                if (!$matchesById.Contains($id)) {
                    $matchesById[$id] = @{ title=$title; artist=$artists[0]; button=$null }
                }
                foreach ($button in (Elements $row ([System.Windows.Automation.ControlType]::Button))) {
                    if ($button.Current.IsEnabled -and $button.Current.Name -in @('Play','Αναπαραγωγή',"Play $title","Αναπαραγωγή του $title")) {
                        $matchesById[$id].button = $button
                    }
                }
            }
        }
    }
    # Spotify can list the same song on several releases. Accept the first
    # ranked playable row only when every matching row names the same artist.
    if (@($matchesById.Values | ForEach-Object { $_.artist } | Sort-Object -Unique).Count -gt 1) { 'ambiguous'; return }
    if ($matchesById.Count -ge 1) {
        $item = $matchesById.Values | Where-Object { $_.button } | Select-Object -First 1
        if ($item.button) {
            $invoke = $item.button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
            $invoke.Invoke()
            @{title=$item.title;artist=$item.artist} | ConvertTo-Json -Compress
            return
        }
    }
    Start-Sleep -Milliseconds 250
} while ([DateTime]::UtcNow -lt $deadline)
'no-result'
