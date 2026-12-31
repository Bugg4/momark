# On a computer of GitHub: installs the last version made with Electron, leaves some text for it, updates it,
# and looks at what is there. The pictures go in test-results.
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force test-results | Out-Null
$name = 'MoMark-editor'
function Picture($file) {
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $image = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $image.Save("$PWD/test-results/$file.png")
}
function Setup($why, $more = @()) {
  $setup = Start-Process release/momark.exe -ArgumentList (@('/VERYSILENT', '/SUPPRESSMSGBOXES', "/LOG=$PWD\test-results\$why.log") + $more) -PassThru
  # Not with -Wait, which waits for the MoMark that it opens too.
  # Its number is kept only if this was asked for while it ran.
  $null = $setup.Handle
  if (-not $setup.WaitForExit(120000)) { throw "The installer does not end: $why" }
  $setup.ExitCode
}

gh release download v0.2.0 --pattern momark.exe --output old.exe --repo $env:GITHUB_REPOSITORY
Start-Process ./old.exe -ArgumentList '/S' -Wait
$old = Get-ChildItem "$env:LOCALAPPDATA/Programs" -Recurse -Filter "$name.exe" | Select-Object -First 1
if (-not $old) { throw 'The version before was not installed' }
$note = Join-Path $env:TEMP 'nota perché.md'
$other = Join-Path $env:TEMP 'altra.md'
Set-Content -Path $note -Value "# Nota`n`ntesto" -Encoding utf8
Set-Content -Path $other -Value "# Altra" -Encoding utf8
# What it leaves when it is closed.
New-Item -ItemType Directory -Force "$env:APPDATA/MoMark" | Out-Null
@{ recent = @($note); windows = @(@{ active = 1; tabs = @(@{ path = $note }, @{ path = $null; draft = 'mai salvato' }) }) } | ConvertTo-Json -Depth 6 | Set-Content "$env:APPDATA/MoMark/session.json" -Encoding utf8

if ((Setup 'update') -ne 0) { throw 'The update failed' }
if (Test-Path $old.FullName) { throw 'The version before is still there' }
$new = "$env:LOCALAPPDATA/Programs/MoMark Editor/$name.exe"
if (-not (Test-Path $new)) { throw 'MoMark was not installed' }
if (-not (Test-Path "$env:LOCALAPPDATA/Programs/MoMark Editor/math/KaTeX_Main-Regular.ttf")) { throw 'The fonts of formulas were not installed' }
if (-not (Test-Path "$env:LOCALAPPDATA/Programs/MoMark Editor/dictionaries/it.dic")) { throw 'The dictionaries were not installed' }
foreach ($link in "$([Environment]::GetFolderPath('Desktop'))/MoMark.lnk", "$([Environment]::GetFolderPath('Programs'))/MoMark.lnk") { if (-not (Test-Path $link)) { throw "There is no $link" } }

# In a real window, opened by a document as with a double click; the second goes to the same window.
Start-Process $note
Start-Sleep 10
Start-Process $other
Start-Sleep 10
Picture 'window'
$running = @(Get-Process $name -ErrorAction SilentlyContinue)
if ($running.Count -ne 1) { throw "$($running.Count) are running" }
$session = Get-Content "$env:LOCALAPPDATA/MoMark/session.json" -Raw
Write-Host $session
foreach ($part in 'mai salvato', 'nota perch', 'altra.md') { if ($session -notmatch $part) { throw "Not there: $part" } }

# Text that is not saved stops the update, and MoMark goes on.
if ((Setup 'refused') -eq 0) { throw 'It was updated while there was something to save' }
if (-not (Get-Process -Id $running[0].Id -ErrorAction SilentlyContinue)) { throw 'MoMark was ended with something to save' }
Picture 'refused'
Stop-Process -Id $running[0].Id
Start-Sleep 2
if ((Setup 'again') -ne 0) { throw 'The second update failed' }
if (@(Get-Process $name -ErrorAction SilentlyContinue).Count -ne 0) { throw 'It was opened without being asked' }
# As when it updates itself: it comes back, alone.
if ((Setup 'itself' @("`"/reopen=$new`"")) -ne 0) { throw 'The update by itself failed' }
Start-Sleep 5
if (@(Get-Process $name -ErrorAction SilentlyContinue).Count -ne 1) { throw 'It was not opened again after the update' }
Stop-Process -Name $name
Start-Sleep 2

$env:MOMARK_EXE = $new
node tests/app.mjs 'save'
if ($LASTEXITCODE -ne 0) { throw 'The installed program does not work' }
