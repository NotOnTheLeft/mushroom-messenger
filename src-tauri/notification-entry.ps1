$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$exe=$env:MUSHROOM_CURRENT_EXE
$profileDir=$env:MUSHROOM_PROFILE
$appId='local.mushroom.messenger'
if(-not (Test-Path -LiteralPath $exe) -or -not (Test-Path -LiteralPath $profileDir)){exit 1}
$programs=Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$oldPath=Join-Path $programs 'Electron.lnk'
$newPath=Join-Path $programs '蘑菇信使.lnk'
$explorer=New-Object -ComObject Shell.Application
function Identity($file){if(Test-Path -LiteralPath $file){$item=$explorer.NameSpace((Split-Path -Parent $file)).ParseName((Split-Path -Leaf $file));return $item.ExtendedProperty('System.AppUserModel.ID')}return ''}
function ToastIdentity($file){if(Test-Path -LiteralPath $file){$value=$explorer.NameSpace((Split-Path -Parent $file)).ParseName((Split-Path -Leaf $file)).ExtendedProperty('System.AppUserModel.ToastActivatorCLSID');if($null -ne $value){return $value.ToString().Trim('{}')}}return ''}
function EnsureShortcutType(){
 if(-not ('MushroomShortcutIdentity' -as [type])){
 Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class MushroomShortcutIdentity {
 [ComImport,Guid("00021401-0000-0000-C000-000000000046")] class ShellLink {}
 [ComImport,Guid("000214F9-0000-0000-C000-000000000046"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Link {
  void GetPath([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder path,int count,IntPtr data,uint flags);
  void GetIDList(out IntPtr list);void SetIDList(IntPtr list);
  void GetDescription([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder text,int count);
  void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
  void GetWorkingDirectory([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder path,int count);
  void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string path);
  void GetArguments([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder text,int count);
  void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string text);
  void GetHotkey(out short key);void SetHotkey(short key);void GetShowCmd(out int cmd);void SetShowCmd(int cmd);
  void GetIconLocation([Out,MarshalAs(UnmanagedType.LPWStr)] StringBuilder path,int count,out int index);
  void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string path,int index);
  void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string path,uint reserved);
  void Resolve(IntPtr window,uint flags);void SetPath([MarshalAs(UnmanagedType.LPWStr)] string path);
 }
 public static bool Matches(string file,string exe) {
  var link=(Link)new ShellLink();
  try{((System.Runtime.InteropServices.ComTypes.IPersistFile)link).Load(file,0);var path=new StringBuilder(32768);var args=new StringBuilder(1024);link.GetPath(path,path.Capacity,IntPtr.Zero,4);link.GetArguments(args,args.Capacity);return String.Equals(path.ToString(),exe,StringComparison.OrdinalIgnoreCase)&&args.ToString()=="--open-inbox";}
  finally{Marshal.FinalReleaseComObject(link);}
 }
 public static void Create(string file,string exe) {
  var link=(Link)new ShellLink();
  try{link.SetPath(exe);link.SetArguments("--open-inbox");link.SetWorkingDirectory(System.IO.Path.GetDirectoryName(exe));link.SetIconLocation(exe,0);link.SetDescription("Mushroom Messenger");((System.Runtime.InteropServices.ComTypes.IPersistFile)link).Save(file,true);}
  finally{Marshal.FinalReleaseComObject(link);}
 }
 [StructLayout(LayoutKind.Sequential,Pack=4)] public struct Key { public Guid fmtid; public uint pid; }
 [StructLayout(LayoutKind.Explicit,Size=24)] public struct Variant { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr value; }
 [ComImport,Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 public interface Store {
  [PreserveSig] int GetCount(out uint count);
  [PreserveSig] int GetAt(uint index,out Key key);
  [PreserveSig] int GetValue(ref Key key,out Variant value);
  [PreserveSig] int SetValue(ref Key key,ref Variant value);
  [PreserveSig] int Commit();
 }
 [DllImport("shell32.dll",CharSet=CharSet.Unicode)] static extern int SHGetPropertyStoreFromParsingName(string name,IntPtr context,uint flags,ref Guid iid,out Store store);
 public static void Set(string file,string id) {
  Guid iid=typeof(Store).GUID;Store store;
  Marshal.ThrowExceptionForHR(SHGetPropertyStoreFromParsingName(file,IntPtr.Zero,2,ref iid,out store));
  Variant value=new Variant{vt=31,value=Marshal.StringToCoTaskMemUni(id)};
  try {var key=new Key{fmtid=new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),pid=5};Marshal.ThrowExceptionForHR(store.SetValue(ref key,ref value));Variant clsid=new Variant{vt=72,value=Marshal.AllocCoTaskMem(16)};try{Marshal.StructureToPtr(new Guid("9C17AEEE-CF2A-4F74-B293-71F2B46C6AE8"),clsid.value,false);key.pid=26;Marshal.ThrowExceptionForHR(store.SetValue(ref key,ref clsid));Marshal.ThrowExceptionForHR(store.Commit());}finally{Marshal.FreeCoTaskMem(clsid.value);}}
  finally {Marshal.FreeCoTaskMem(value.value);Marshal.FinalReleaseComObject(store);}
 }
}
'@

 }
}
function SetIdentity($file){EnsureShortcutType;[MushroomShortcutIdentity]::Set($file,$appId)}
function WriteShortcut($file){EnsureShortcutType;[MushroomShortcutIdentity]::Create($file,$exe);SetIdentity $file}
$oldOwned=(Identity $oldPath) -eq $appId
$newOwned=(Identity $newPath) -eq $appId
$changed=$false
$repairReason='none'
if((Test-Path -LiteralPath $newPath) -and -not $newOwned){exit 0}
if(-not $oldOwned -and -not $newOwned){
 New-Item -ItemType Directory -Path $programs -Force|Out-Null
 $freshPath=Join-Path $profileDir 'notification-entry.pending.lnk'
 WriteShortcut $freshPath
 Move-Item -LiteralPath $freshPath -Destination $newPath
 $newOwned=(Identity $newPath) -eq $appId
 if(-not $newOwned){throw 'Cannot register application shortcut identity'}
 $changed=$true
}
if($oldOwned -or $newOwned){
 $source=if($newOwned){$newPath}else{$oldPath}
 EnsureShortcutType
 $shortcutMatches=[MushroomShortcutIdentity]::Matches($source,$exe)
 if(-not $shortcutMatches -or $oldOwned -or (ToastIdentity $source) -ne '9C17AEEE-CF2A-4F74-B293-71F2B46C6AE8'){
  $repairReason=('shortcut='+(-not $shortcutMatches)+';legacy='+$oldOwned+';activator='+((ToastIdentity $source) -ne '9C17AEEE-CF2A-4F74-B293-71F2B46C6AE8'))
  $backup=Join-Path $profileDir ('backups\notification-entry-'+[DateTimeOffset]::Now.ToUnixTimeMilliseconds())
  New-Item -ItemType Directory -Path $backup -Force|Out-Null
  Copy-Item -LiteralPath $source -Destination (Join-Path $backup 'previous.lnk.backup')
  if(-not $newOwned){Copy-Item -LiteralPath $source -Destination $newPath}
  $pendingPath=Join-Path $profileDir 'notification-entry.pending.lnk'
  WriteShortcut $pendingPath
  Move-Item -LiteralPath $pendingPath -Destination $newPath -Force
  if((Identity $newPath) -ne $appId){Copy-Item -LiteralPath (Join-Path $backup 'previous.lnk.backup') -Destination $source -Force;exit 1}
  if($oldOwned){Remove-Item -LiteralPath $oldPath}
  $changed=$true
 }
}
if($changed -and $env:MUSHROOM_ENTRY_TEST -ne '1'){
 try{[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]>$null;[Windows.UI.Notifications.ToastNotificationManager]::History.Clear($appId)}catch{}
}
$protocolRegistered=$false
if($env:MUSHROOM_ENTRY_TEST -ne '1'){
 $protocol='HKCU:\Software\Classes\mushroom-messenger'
 $command=Join-Path $protocol 'shell\open\command'
 $oldCommand=if(Test-Path -LiteralPath $command){(Get-Item -LiteralPath $command).GetValue('')}else{''}
 $owned=(Get-ItemProperty -LiteralPath $protocol -Name 'MushroomMessengerOwner' -ErrorAction SilentlyContinue).MushroomMessengerOwner
 if(-not $oldCommand -or $owned -eq $appId -or $oldCommand -match 'mushroom-messenger|蘑菇信使'){
  New-Item -Path $command -Force|Out-Null
  Set-Item -LiteralPath $protocol -Value 'URL:Mushroom Messenger'
  New-ItemProperty -LiteralPath $protocol -Name 'URL Protocol' -Value '' -PropertyType String -Force|Out-Null
  New-ItemProperty -LiteralPath $protocol -Name 'MushroomMessengerOwner' -Value $appId -PropertyType String -Force|Out-Null
  $expectedCommand=('"'+$exe+'" --open-inbox "%1"')
  Set-Item -LiteralPath $command -Value $expectedCommand
  $protocolRegistered=((Get-Item -LiteralPath $command).GetValue('') -eq $expectedCommand)
 }
}
@{repairReason=$repairReason;toastActivator=(ToastIdentity $newPath);protocolRegistered=$protocolRegistered;registered=((Identity $newPath) -eq $appId);migrated=$changed;installerRequired=(-not($oldOwned -or $newOwned))}|ConvertTo-Json -Compress|Set-Content -LiteralPath (Join-Path $profileDir 'windows-notification-entry.json') -Encoding UTF8
