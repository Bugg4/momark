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
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
ChangesAssociations=yes
; What is open is remembered while it is written: it can be closed.
CloseApplications=force
RestartApplications=no

[Languages]
Name: it; MessagesFile: "compiler:Languages\Italian.isl"
Name: en; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\out\momark.exe"; DestDir: "{app}"; DestName: "MoMark-editor.exe"; Flags: ignoreversion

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
Filename: "{app}\MoMark-editor.exe"; Description: "MoMark"; Flags: nowait postinstall skipifsilent

[Code]
const Installed = 'Software\Microsoft\Windows\CurrentVersion\Uninstall';

{ Up to 0.2 MoMark was made with Electron, and had another installer: it goes away, but not its data, which
  the new one reads the first time. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Keys: TArrayOfString;
  I, Code, Waited: Integer;
  Name, Command, Program_: String;
begin
  Result := '';
  if not RegGetSubkeyNames(HKCU, Installed, Keys) then Exit;
  for I := 0 to GetArrayLength(Keys) - 1 do
  begin
    if not RegQueryStringValue(HKCU, Installed + '\' + Keys[I], 'DisplayName', Name) then Continue;
    if not RegQueryStringValue(HKCU, Installed + '\' + Keys[I], 'UninstallString', Command) then Continue;
    if (Pos('MoMark', Name) <> 1) or (Pos('Uninstall MoMark.exe', Command) = 0) then Continue;
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM MoMark-editor.exe /T', '', SW_HIDE, ewWaitUntilTerminated, Code);
    Sleep(1500);
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM MoMark-editor.exe /T', '', SW_HIDE, ewWaitUntilTerminated, Code);
    Program_ := Copy(Command, 2, Pos('Uninstall MoMark.exe', Command) + Length('Uninstall MoMark.exe') - 2);
    Exec(Program_, '/S /currentuser', '', SW_HIDE, ewWaitUntilTerminated, Code);
    { It goes on by itself from another folder. }
    Waited := 0;
    while FileExists(Program_) and (Waited < 60) do begin Sleep(500); Waited := Waited + 1; end;
    Log(Format('The version before: %s, still there: %d', [Program_, Ord(FileExists(Program_))]));
  end;
end;
