'use strict';
const Eco=(()=>{
 // One display clock for the field and the courier. Low-power states can
 // sleep between frames without adding the drawing cost to every interval.
 const jobs=new Map();
 let idle=false,raf=null,timer=null,painting=false,field=null,interactionUntil=0;
 function rate(fps,ms){
  if(window.townQuiet||document.hidden)return 1;
  if(!idle||ms<interactionUntil)return fps;
  return Math.min(fps,ms-window.townIdleSince>=120000?3:8)
 }
 function request(){
  if(raf===null)raf=requestAnimationFrame(paint)
 }
 function plan(){
  if(painting||raf!==null||!jobs.size)return;
  clearTimeout(timer);
  const ms=performance.now();
  let wait=Infinity;
  for(const job of jobs.values())wait=Math.min(wait,job.next-ms);
  if(wait>40)timer=setTimeout(request,wait-18);
  else request()
 }
 function paint(ms){
  raf=null;painting=true;
  try{
   // A farm visit moves the courier. Apply the new position before painting it.
   if(field)run(field,ms);
   for(const draw of jobs.keys())if(draw!==field)run(draw,ms)
  }finally{painting=false;plan()}
 }
 function run(draw,ms){
  const job=jobs.get(draw);
  if(!job||ms+1<job.next)return;
  job.last=ms;
  // Skip missed frames on a slow device. Keep fractional deadlines on
  // high refresh displays instead of rounding to a whole number of frames.
  const period=1000/rate(job.fps,ms);
  job.next=ms-job.next>=period?ms+period:job.next+period;
  draw(ms)
 }
 function schedule(draw,fps,first=false){
  if(first)field=draw;
  const job=jobs.get(draw);
  if(!job)jobs.set(draw,{fps,next:0,last:0});
  else if(job.fps!==fps){
   job.fps=fps;
   job.next=job.last+1000/rate(fps,job.last)
  }
  plan()
 }
 function wake(){
  if(document.hidden||window.townQuiet)return;
  // Several input events can arrive in one display interval.
  for(const job of jobs.values())job.next=Math.min(job.next,job.last+1000/60);
  plan()
 }
 function interact(){
  if(document.hidden||window.townQuiet)return;
  interactionUntil=performance.now()+3500;
  wake()
 }
 window.__TAURI__?.event.listen('town-power',({payload})=>{
  idle=payload.idle;
  window.townIdleSince=idle?(window.townIdleSince||performance.now()):0;
  window.townQuiet=payload.quiet;
  interactionUntil=0;
  if(payload.quiet)natureAudio.stopAll(true);
  wake()
 });
 document.addEventListener('visibilitychange',wake);
 window.addEventListener('pointerdown',interact,true);
 window.messenger.onAlert(interact);
 window.messenger.onGardenControl?.(wake);
 return {schedule,wake}
})();
