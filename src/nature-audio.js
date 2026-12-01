(function(root){'use strict';
 class NatureAudio{
  constructor(){this.channels=new Map();this.ramps=new WeakMap();this.lastNotice=0;this.lastWaterRate=0;this.waterBlocked=false;if(typeof document!=='undefined')document.addEventListener('pointerdown',()=>this.waterBlocked=false);}
  fade(audio,target,ms=180,done){const stamp={};this.ramps.set(audio,stamp);const start=performance.now(),from=audio.volume;const step=now=>{if(this.ramps.get(audio)!==stamp)return;const t=Math.min(1,(now-start)/ms);audio.volume=Math.max(0,Math.min(1,from+(target-from)*t));if(t<1)requestAnimationFrame(step);else done?.();};requestAnimationFrame(step);}
  stop(channel){const audio=this.channels.get(channel);if(!audio)return;this.channels.delete(channel);this.fade(audio,0,160,()=>audio.pause());}
  play(kind,channel='effect'){const names={done:'mail',focus:'mail',waiting:'waiting',error:'error',drink:'sip',rainbow:'rainbow',slide:'slide'};const name=names[kind]||kind;this.stop(channel);const audio=new Audio('nature-'+name+'.wav');audio.volume=0;this.channels.set(channel,audio);audio.onended=()=>{if(this.channels.get(channel)===audio)this.channels.delete(channel);};audio.play().then(()=>{if(this.channels.get(channel)===audio)this.fade(audio,channel==='notice'?.45:.38,45);else audio.pause();}).catch(()=>{if(this.channels.get(channel)===audio)this.channels.delete(channel);});}
  notify(kind){const now=performance.now();if(now-this.lastNotice<900&&this.lastNotice&&!['waiting','error'].includes(kind))return;this.lastNotice=now;this.stop('effect');this.water(0);this.play(kind,'notice');}
  water(rate){rate=Math.max(0,Math.min(1,Number(rate)||0));if(rate<=0){this.stop('water');this.lastWaterRate=0;return;}if(this.waterBlocked)return;let audio=this.channels.get('water');if(!audio){audio=new Audio('nature-water.wav');audio.loop=true;audio.volume=0;this.channels.set('water',audio);audio.play().catch(()=>{this.waterBlocked=true;if(this.channels.get('water')===audio)this.channels.delete('water');});this.lastWaterRate=-1;}if(Math.abs(rate-this.lastWaterRate)>.025){this.lastWaterRate=rate;this.fade(audio,.2+rate*.24,220);}}
  stopAll(){for(const channel of [...this.channels.keys()])this.stop(channel);}
 }
 root.NatureAudio=NatureAudio;
})(typeof window==='object'?window:globalThis);
