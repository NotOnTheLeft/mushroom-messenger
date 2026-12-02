(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else Object.assign(root,api);})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const durations={"waiting": 3115, "error": 3115, "done": 3435, "drink": 2304, "umbrella": 3605, "rainbow": 4736, "slide": 3115, "thanks": 3264};
 const sources=new Map(),allowed=new Set([...Object.keys(durations).map(k=>'voice-'+k+'.wav'),...['mail','waiting','error','sip','rainbow','slide','water'].map(k=>'nature-'+k+'.wav')]);
 function localAudioUrl(file){if(!allowed.has(file))return Promise.reject(Error('Unsupported local audio'));if(typeof window!=='object')return Promise.resolve(file);if(!sources.has(file)){const pending=fetch(file).then(r=>{if(!r.ok)throw Error('Local audio unavailable');return r.arrayBuffer();}).then(bytes=>URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}))).catch(error=>{sources.delete(file);throw error;});sources.set(file,pending);}return sources.get(file);}
 function voiceClipUrl(kind){if(kind==='delivered')kind='done';return localAudioUrl('voice-'+kind+'.wav');}
 class VoiceAudio{
  constructor(makeAudio=src=>new Audio(src),loadSource=voiceClipUrl){this.makeAudio=makeAudio;this.loadSource=loadSource;this.audio=null;this.timer=null;this.generation=0;this.kind=null;}
  duration(kind){return durations[kind==='delivered'?'done':kind]||0;}
  stop(){this.generation++;clearTimeout(this.timer);this.timer=null;this.audio?.pause();this.audio=null;this.kind=null;}
  play(kind,{delay=0,volume=.42}={}){if(kind==='delivered')kind='done';if(!durations[kind])return 0;this.stop();const stamp=this.generation;this.kind=kind;
   this.timer=setTimeout(()=>{this.timer=null;this.loadSource(kind).then(src=>{if(stamp!==this.generation)return;const audio=this.makeAudio(src);audio.volume=Math.max(0,Math.min(1,volume));this.audio=audio;const clear=()=>{audio.pause();if(this.audio===audio){this.audio=null;this.kind=null;}};audio.onended=clear;audio.onerror=clear;return Promise.resolve(audio.play()).then(()=>{if(stamp!==this.generation)audio.pause();}).catch(clear);}).catch(()=>{if(stamp===this.generation){this.audio=null;this.kind=null;}});},Math.max(0,delay));return durations[kind];
  }
 }
 return{VoiceAudio,voiceDurations:durations,voiceClipUrl,localAudioUrl};
});
