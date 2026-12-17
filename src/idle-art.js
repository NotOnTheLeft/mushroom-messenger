(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.IdleArt=api.IdleArt;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 // Frame rectangles follow the painted artwork, rather than cutting blindly on a grid.
 const boxes=[
 [[34,11,263,286],[295,10,534,285],[574,11,805,286],[833,10,1088,285]],
 [[45,296,256,558],[313,295,525,560],[585,295,799,560],[860,296,1076,560]],
 [[43,572,251,828],[312,573,523,827],[578,573,789,827],[848,573,1059,826]],
 [[37,843,249,1104],[302,843,510,1104],[559,844,789,1104],[819,844,1020,1104]],
 [[33,1118,247,1392],[304,1118,525,1392],[573,1118,791,1392],[841,1118,1063,1392]]
 ];
 const anchors=[[138.5,404.5,679,953.5],[150.5,419,692,968],[147,417.5,683.5,953.5],[143,406,674,919.5],[140,414.5,682,952]];
 const actions={stamp:{row:0,sequence:[0,1,2,3,1,2,3]},sortmail:{row:1,sequence:[0,1,2,1,2,3]},swing:{row:2,sequence:[0,1,2,3,0,1,2,3,0,1,2,3]},airplane:{row:3,sequence:[0,0,1,1,2,2,3,3,3]},cookie:{row:4,sequence:[0,1,2,3,2,3,3]}};
 const beats={stamp:[.22,.12,.07,.18,.13,.07,.21],sortmail:[.2,.16,.12,.13,.12,.27],cookie:[.2,.12,.16,.1,.16,.1,.16]};
 function frameFor(kind,t){const action=actions[kind];if(!action)return null;let phase=Math.max(0,Math.min(.999999,t)),beat=Math.min(action.sequence.length-1,Math.floor(phase*action.sequence.length));if(beats[kind]){let end=0;beat=beats[kind].findIndex(weight=>(end+=weight)>phase);if(beat<0)beat=action.sequence.length-1;}const index=action.sequence[beat];return{row:action.row,index,box:boxes[action.row][index],anchor:anchors[action.row][index]};}
 class IdleArt{
  constructor(){this.image=null;}
  get ready(){if(!this.image){this.image=new Image();this.image.src='messenger-idle-actions.webp'}return this.image.complete&&this.image.naturalWidth===1122;}
  has(kind){return !!actions[kind];}
  draw(g,kind,t,opacity){const frame=frameFor(kind,t);if(!frame||!this.ready||opacity<=0)return;const [x1,y1,x2,y2]=frame.box,x=Math.max(0,x1-4),y=Math.max(0,y1-4),w=Math.min(1122,x2+4)-x,h=Math.min(1402,y2+4)-y,scale=1.5;
   g.save();const settle=Math.sin(t*Math.PI)*Math.sin(t*Math.PI*(kind==='cookie'?14:6));g.translate(0,settle*1.2);g.rotate(settle*.002);g.globalAlpha=opacity;g.drawImage(this.image,x,y,w,h,(x-frame.anchor)*scale,-25+(y-y2)*scale,w*scale,h*scale);
   if(kind==='airplane'&&frame.index===3){const flight=Math.max(0,Math.min(1,(t-2/3)*3));g.globalAlpha=opacity*(1-Math.max(0,(flight-.75)/.25));g.drawImage(this.image,1037,895,81,67,(1037-frame.anchor)*scale+flight*22,-25+(895-y2)*scale-flight*30,81*scale,67*scale);}
   g.restore();
  }
 }
 return{IdleArt,actions,boxes,anchors,frameFor};
});
