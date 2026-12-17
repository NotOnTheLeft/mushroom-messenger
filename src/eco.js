'use strict';
const Eco=(()=>{
 let idle=false;
 const timers=new Map();
 function wake(){
  for(const [draw,timer] of timers){clearTimeout(timer);requestAnimationFrame(draw)}
  timers.clear()
 }
 window.__TAURI__?.event.listen('town-power',({payload})=>{
  idle=payload.idle;
  window.townQuiet=payload.quiet;
  if(payload.quiet)natureAudio.stopAll(true);
  if(!idle)wake()
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});
 window.addEventListener('pointerdown',wake,true);
 window.messenger.onAlert(wake);
 window.messenger.onGardenControl?.(wake);
 return {schedule(draw,fps){
  const delay=1000/(idle&&fps<20?2:fps);
  timers.set(draw,setTimeout(()=>{timers.delete(draw);requestAnimationFrame(draw)},Math.max(0,delay-12)))
 }}
})();
