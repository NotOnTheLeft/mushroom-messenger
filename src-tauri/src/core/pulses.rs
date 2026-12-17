// Count releases instead of repeated key-down messages. Never decode or retain
// key identities. Only the aggregate count leaves this module.
#[cfg(any(windows,test))]
fn released(flags:u16)->bool {
    const BREAK:u16=1; // RI_KEY_BREAK, independent of E0/E1 flags
    flags & BREAK != 0
}

#[cfg(test)]
mod tests {
    use super::released;
    #[test]
    fn held_key_counts_once_on_release(){
        assert!(!(0..500).any(|_|released(0)));
        assert!(released(1));
    }
    #[test]
    fn fast_taps_and_overlapping_extended_keys(){
        for (events,expected) in [
            (&[0,1,0,1,0,1][..],3),
            (&[2,2,2,0,1,3][..],2),
            (&[0,0,4,4,5,1][..],2),
            (&[0,2,4][..],0)
        ]{
            assert_eq!(events.iter().filter(|&&f|released(f)).count(),expected);
        }
    }
}
use std::sync::mpsc::Sender;
use serde_json::{json,Value};

#[cfg(windows)]
pub fn start(tx:Sender<Value>){
 std::thread::spawn(move||unsafe{
  use windows_sys::Win32::UI::{Input::*,WindowsAndMessaging::*};
  use std::{mem::{size_of,zeroed},ptr::{null,null_mut}};
  let class:Vec<u16>="STATIC".encode_utf16().chain(Some(0)).collect();
  let window=CreateWindowExW(0,class.as_ptr(),null(),0,0,0,0,0,HWND_MESSAGE,null_mut(),null_mut(),null());
  if window.is_null(){return}
  let device=RAWINPUTDEVICE{usUsagePage:1,usUsage:6,dwFlags:RIDEV_INPUTSINK,hwndTarget:window};
  if RegisterRawInputDevices(&device,1,size_of::<RAWINPUTDEVICE>() as u32)==0{return}
  let mut msg:MSG=zeroed();
  while GetMessageW(&mut msg,null_mut(),0,0)>0{
   if msg.message==WM_INPUT{
    let header=size_of::<RAWINPUTHEADER>() as u32;
    let mut packet:RAWINPUT=zeroed();
    let mut len=size_of::<RAWINPUT>() as u32;
    let read=GetRawInputData(msg.lParam as _,RID_INPUT,(&mut packet as *mut RAWINPUT).cast(),&mut len,header);
    if read!=u32::MAX && read>=header+size_of::<RAWKEYBOARD>() as u32
        && packet.header.dwType==RIM_TYPEKEYBOARD
        && released(packet.data.keyboard.Flags)
        && tx.send(json!({"type":"town-key","count":1})).is_err(){break}
   }
   DispatchMessageW(&msg);
  }
  DestroyWindow(window);
 });
}
#[cfg(target_os="macos")]
pub fn start(tx:Sender<Value>){
 #[link(name="CoreGraphics",kind="framework")]
 extern "C"{fn CGEventSourceCounterForEventType(state:i32,kind:u32)->u32;}
 // kCGEventSourceStateCombinedSessionState / kCGEventKeyUp
 let count=||unsafe{CGEventSourceCounterForEventType(0,11)};
 std::thread::spawn(move||{
  let mut prev=count();
  loop{
   std::thread::sleep(std::time::Duration::from_millis(150));
   let now=count();let delta=now.wrapping_sub(prev);prev=now;
   if delta>0&&delta<=64&&tx.send(json!({"type":"town-key","count":delta})).is_err(){break}
  }
 });
}
#[cfg(not(any(windows,target_os="macos")))]
pub fn start(_:Sender<Value>){}
