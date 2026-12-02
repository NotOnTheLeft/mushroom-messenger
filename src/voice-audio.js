(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const durations={"waiting": 3115, "error": 3115, "done": 3435, "drink": 2304, "umbrella": 3605, "rainbow": 4736, "slide": 3115, "thanks": 3264};
 class VoiceAudio{
  constructor(makeAudio=src=>new Audio(src)){this.makeAudio=makeAudio;this.audio=null;this.timer=null;this.generation=0;this.kind=null;}
  duration(kind){return durations[kind==='delivered'?'done':kind]||0;}
  stop(){this.generation++;clearTimeout(this.timer);this.timer=null;this.audio?.pause();this.audio=null;this.kind=null;}
  play(kind,{delay=0,volume=.42}={}){if(kind==='delivered')kind='done';if(!durations[kind])return 0;this.stop();const stamp=this.generation;this.kind=kind;
   this.timer=setTimeout(()=>{this.timer=null;if(stamp!==this.generation)return;const audio=this.makeAudio('voice-'+kind+'.wav');audio.volume=Math.max(0,Math.min(1,volume));this.audio=audio;const clear=()=>{if(this.audio===audio){this.audio=null;this.kind=null;}};audio.onended=clear;audio.onerror=clear;Promise.resolve(audio.play()).then(()=>{if(stamp!==this.generation)audio.pause();}).catch(clear);},Math.max(0,delay));return durations[kind];
  }
 }
 return{VoiceAudio,voiceDurations:durations};
});
