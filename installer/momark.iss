; The installer for Windows, made by Inno Setup:  iscc /DVersion=0.3.0 installer\momark.iss
; For who uses the computer only: it never asks for an administrator. Quiet with /VERYSILENT.
[Setup]
AppId={{6E0C1B0E-5B7A-4C55-9C2B-3B8D4D0F7A11}
AppName=MoMark
AppVersion={#Version}
AppVerName=MoMark {#Version}
AppPublisher=MoMark
DefaultDirName={localappdata}\Programs\MoMark Editor
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\release
OutputBaseFilename=momark
SetupIconFile=momark.ico
UninstallDisplayIcon={app}\MoMark-editor.exe
; That of Windows.
ShowLanguageDialog=no
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
ChangesAssociations=yes
; By the code below, which lets it ask for what is not saved.
CloseApplications=no

[Languages]
Name: it; MessagesFile: "compiler:Languages\Italian.isl"
Name: en; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\out\momark.exe"; DestDir: "{app}"; DestName: "MoMark-editor.exe"; Flags: ignoreversion
; Of Microsoft, for who makes programs with its C++ tools: a new Windows does not have it.
Source: "..\out\vcruntime140.dll"; DestDir: "{app}"; Flags: ignoreversion
; The fonts of formulas.
Source: "..\out\math\*"; DestDir: "{app}\math"; Flags: ignoreversion
; Those of the spell checker, with their licences.
Source: "..\out\dictionaries\*"; DestDir: "{app}\dictionaries"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\MoMark"; Filename: "{app}\MoMark-editor.exe"
Name: "{userdesktop}\MoMark"; Filename: "{app}\MoMark-editor.exe"

[Registry]
Root: HKCU; Subkey: "Software\Classes\MoMark.Document"; ValueType: string; ValueData: "Documento Markdown"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\MoMark.Document\DefaultIcon"; ValueType: string; ValueData: "{app}\MoMark-editor.exe,0"
Root: HKCU; Subkey: "Software\Classes\MoMark.Document\shell\open\command"; ValueType: string; ValueData: """{app}\MoMark-editor.exe"" ""%1"""
Root: HKCU; Subkey: "Software\Classes\.md"; ValueType: string; ValueData: "MoMark.Document"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Classes\.md\OpenWithProgids"; ValueType: string; ValueName: "MoMark.Document"; ValueData: ""; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Classes\.markdown"; ValueType: string; ValueData: "MoMark.Document"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Classes\.markdown\OpenWithProgids"; ValueType: string; ValueName: "MoMark.Document"; ValueData: ""; Flags: uninsdeletevalue

[Run]
Filename: "{app}\MoMark-editor.exe"; Description: "{cm:LaunchProgram,MoMark}"; Flags: nowait postinstall skipifsilent

[CustomMessages]
it.StillOpen=MoMark è ancora aperto. Salva quello che serve e chiudilo, poi premi OK.
en.StillOpen=MoMark is still open. Save what you need and close it, then press OK.

[Code]
const Installed = 'Software\Microsoft\Windows\CurrentVersion\Uninstall';

function Running: Boolean;
var Code: Integer;
begin
  Result := Exec(ExpandConstant('{cmd}'), '/C tasklist /FI "IMAGENAME eq MoMark-editor.exe" | find /I "MoMark-editor.exe"',
    '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

{ As with the X of its windows, so it asks for what is not saved. It is never ended by force: what was written in
  the last minute may be only there. }
function Closed: Boolean;
var Code, Waited: Integer;
begin
  while Running do
  begin
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM MoMark-editor.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
    Waited := 0;
    while Running and (Waited < 10) do begin Sleep(500); Waited := Waited + 1; end;
    if Running and (SuppressibleMsgBox(CustomMessage('StillOpen'), mbInformation, MB_OKCANCEL, IDCANCEL) = IDCANCEL) then Break;
  end;
  Result := not Running;
end;

{ Up to 0.2 MoMark was made with Electron, and had another installer: it goes away, but not its data, which
  the new one reads the first time. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Keys: TArrayOfString;
  I, Code, Waited: Integer;
  Name, Command, Before: String;
begin
  Result := '';
  if not Closed then begin Result := CustomMessage('StillOpen'); Exit; end;
  if not RegGetSubkeyNames(HKCU, Installed, Keys) then Exit;
  for I := 0 to GetArrayLength(Keys) - 1 do
  begin
    if not RegQueryStringValue(HKCU, Installed + '\' + Keys[I], 'DisplayName', Name) then Continue;
    if not RegQueryStringValue(HKCU, Installed + '\' + Keys[I], 'UninstallString', Command) then Continue;
    if (Pos('MoMark', Name) <> 1) or (Pos('\Uninstall MoMark', Command) = 0) then Continue;
    { "C:\...\Uninstall MoMark-editor.exe" /currentuser }
    Before := Copy(Command, 2, Length(Command));
    Before := Copy(Before, 1, Pos('"', Before) - 1);
    Exec(Before, '/S /currentuser', '', SW_HIDE, ewWaitUntilTerminated, Code);
    { It goes on by itself from another folder. }
    Waited := 0;
    while FileExists(Before) and (Waited < 60) do begin Sleep(500); Waited := Waited + 1; end;
    Log(Format('The version before: %s, still there: %d', [Before, Ord(FileExists(Before))]));
  end;
end;

{ MoMark updates itself with /reopen="its path": it is opened again when all is over, also if nothing was installed. }
procedure DeinitializeSetup;
var
  Name: String;
  Code: Integer;
begin
  Name := ExpandConstant('{param:reopen|}');
  if (Name <> '') and FileExists(Name) and not Running then
    Exec(Name, '', ExtractFileDir(Name), SW_SHOWNORMAL, ewNoWait, Code);
end;
