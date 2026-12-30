# On a computer of GitHub: installs the last version made with Electron, leaves some text in it, updates it,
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
function Setup($why) {
  $setup = Start-Process release/momark.exe -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', "/LOG=$PWD\test-results\$why.log" -Wait -PassThru
  if ($setup.ExitCode -ne 0) { throw "${why}: the installer ended with $($setup.ExitCode)" }
}

gh release download v0.2.0 --pattern momark.exe --output old.exe --repo $env:GITHUB_REPOSITORY
Start-Process ./old.exe -ArgumentList '/S' -Wait
$old = Get-ChildItem "$env:LOCALAPPDATA/Programs" -Recurse -Filter "$name.exe" | Select-Object -First 1
if (-not $old) { throw 'The version before was not installed' }
$note = Join-Path $env:TEMP 'nota perché.md'
Set-Content -Path $note -Value "# Nota`n`ntesto" -Encoding utf8
# What it leaves when it is closed.
New-Item -ItemType Directory -Force "$env:APPDATA/MoMark" | Out-Null
@{ recent = @($note); windows = @(@{ active = 1; tabs = @(@{ path = $note }, @{ path = $null; draft = 'mai salvato' }) }) } | ConvertTo-Json -Depth 6 | Set-Content "$env:APPDATA/MoMark/session.json" -Encoding utf8
Start-Process $old.FullName
Start-Sleep 6

Setup 'update'
if (Test-Path $old.FullName) { throw 'The version before is still there' }
$new = "$env:LOCALAPPDATA/Programs/MoMark Editor/$name.exe"
if (-not (Test-Path $new)) { throw 'MoMark was not installed' }
foreach ($link in "$([Environment]::GetFolderPath('Desktop'))/MoMark.lnk", "$([Environment]::GetFolderPath('Programs'))/MoMark.lnk") { if (-not (Test-Path $link)) { throw "There is no $link" } }

# In a real window, opened by a document as with a double click.
Start-Process $note
Start-Sleep 8
Picture 'window'
$running = @(Get-Process $name -ErrorAction SilentlyContinue)
if (-not $running) { throw 'MoMark did not start' }
$session = Get-Content "$env:APPDATA/MoMark Blood/session.json" -Raw
Write-Host $session
if ($session -notmatch 'mai salvato') { throw 'The text without a file was lost' }
if ($session -notmatch 'nota perch') { throw 'The document was not opened again' }

# Another version over this one, while it is open.
Setup 'again'
if (-not (Test-Path $new)) { throw 'MoMark is gone after the update' }
if (Get-Process $name -ErrorAction SilentlyContinue) { throw 'The old MoMark was not closed' }

$env:MOMARK_EXE = $new
node tests/app.mjs 'save'
if ($LASTEXITCODE -ne 0) { throw 'The installed program does not work' }
