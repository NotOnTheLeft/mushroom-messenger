$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$exe=$env:MUSHROOM_CURRENT_EXE
$profileDir=$env:MUSHROOM_PROFILE
$appId='local.mushroom.messenger'
if(-not (Test-Path -LiteralPath $exe) -or -not (Test-Path -LiteralPath $profileDir)){exit 1}
$programs=Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$oldPath=Join-Path $programs 'Electron.lnk'
$newPath=Join-Path $programs '蘑菇信使.lnk'
$shell=New-Object -ComObject WScript.Shell
$explorer=New-Object -ComObject Shell.Application
function Identity($file){if(Test-Path -LiteralPath $file){$item=$explorer.NameSpace((Split-Path -Parent $file)).ParseName((Split-Path -Leaf $file));return $item.ExtendedProperty('System.AppUserModel.ID')}return ''}
function ToastIdentity($file){if(Test-Path -LiteralPath $file){$value=$explorer.NameSpace((Split-Path -Parent $file)).ParseName((Split-Path -Leaf $file)).ExtendedProperty('System.AppUserModel.ToastActivatorCLSID');if($null -ne $value){return $value.ToString().Trim('{}')}}return ''}
function SetIdentity($file){
 if(-not ('MushroomShortcutIdentity' -as [type])){
 Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class MushroomShortcutIdentity {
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
 [MushroomShortcutIdentity]::Set($file,$appId)
}
$oldOwned=(Identity $oldPath) -eq $appId
$newOwned=(Identity $newPath) -eq $appId
$changed=$false
if((Test-Path -LiteralPath $newPath) -and -not $newOwned){exit 0}
if(-not $oldOwned -and -not $newOwned){
 New-Item -ItemType Directory -Path $programs -Force|Out-Null
 $freshPath=Join-Path $profileDir 'notification-entry.pending.lnk'
 $fresh=$shell.CreateShortcut($freshPath)
 $fresh.TargetPath=$exe
 $fresh.Arguments='--open-inbox'
 $fresh.WorkingDirectory=Split-Path -Parent $exe
 $fresh.IconLocation=$exe+',0'
 $fresh.Description='蘑菇信使'
 $fresh.Save()
 try{SetIdentity $freshPath}catch{Remove-Item -LiteralPath $freshPath;throw}
 Move-Item -LiteralPath $freshPath -Destination $newPath
 $newOwned=(Identity $newPath) -eq $appId
 if(-not $newOwned){throw 'Cannot register application shortcut identity'}
 $changed=$true
}
if($oldOwned -or $newOwned){
 $source=if($newOwned){$newPath}else{$oldPath}
 $link=$shell.CreateShortcut($source)
 if($link.TargetPath -ne $exe -or $link.Arguments -ne '--open-inbox' -or $oldOwned -or (ToastIdentity $source) -ne '9C17AEEE-CF2A-4F74-B293-71F2B46C6AE8'){
  $backup=Join-Path $profileDir ('backups\notification-entry-'+[DateTimeOffset]::Now.ToUnixTimeMilliseconds())
  New-Item -ItemType Directory -Path $backup -Force|Out-Null
  Copy-Item -LiteralPath $source -Destination (Join-Path $backup 'previous.lnk.backup')
  if(-not $newOwned){Copy-Item -LiteralPath $source -Destination $newPath}
  # WScript shortcut saving uses the active code page on some Windows builds.
  # Save under an ASCII filename, then move using Unicode-aware filesystem APIs.
  $pendingPath=Join-Path $profileDir 'notification-entry.pending.lnk'
  Copy-Item -LiteralPath $newPath -Destination $pendingPath -Force
  $link=$shell.CreateShortcut($pendingPath)
  $link.TargetPath=$exe
  $link.Arguments='--open-inbox'
  $link.WorkingDirectory=Split-Path -Parent $exe
  $link.IconLocation=$exe+',0'
  $link.Description='蘑菇信使'
  $link.Save()
  SetIdentity $pendingPath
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
@{toastActivator=(ToastIdentity $newPath);protocolRegistered=$protocolRegistered;registered=((Identity $newPath) -eq $appId);migrated=$changed;installerRequired=(-not($oldOwned -or $newOwned))}|ConvertTo-Json -Compress|Set-Content -LiteralPath (Join-Path $profileDir 'windows-notification-entry.json') -Encoding UTF8
