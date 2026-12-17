'use strict';
// Electron work areas are measured in logical pixels including OS scaling.
module.exports=function fit(area,scale=1,expanded=false){
 const base=Math.min(480,Math.max(350,area.width*.21),area.width*.27,area.height*.48);
 const width=Math.floor(Math.min(expanded?760:base*scale,area.width-16,(area.height-12)*760/300));
 return {width,height:Math.round(width*300/760)};
};
