'use strict';
const http=require('node:http'),https=require('node:https'),os=require('node:os'),path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {ensureGardenTls}=require('./garden-tls');
function addresses(interfaces=os.networkInterfaces(),preferred=''){const entries=[];for(const [name,rows]of Object.entries(interfaces))for(const n of rows||[]){if(!n||n.internal||!['IPv4',4].includes(n.family)||!/^\d+\.\d+\.\d+\.\d+$/.test(n.address)||n.address.startsWith('127.')||n.address==='0.0.0.0')continue;const lower=name.toLowerCase(),virtual=/vethernet|wsl|hyper-v|vmware|virtualbox|vbox|docker|bridge|utun|wireguard|tailscale|zerotier|vpn/.test(lower),physical=/wlan|wi-fi|wifi|ethernet|^(en|eth|wl)/.test(lower);entries.push({ip:n.address,score:(virtual?1000:0)+(n.address.startsWith('169.254.')?500:0)+(n.address===preferred?0:100)+(physical?0:10)});}entries.sort((a,b)=>a.score-b.score||a.ip.split('.').reduce((n,v)=>n*256+Number(v),0)-b.ip.split('.').reduce((n,v)=>n*256+Number(v),0));return[...new Set(entries.map(e=>e.ip))];}
function local(ip){ip=String(ip||'').replace(/^::ffff:/,'');return ip==='127.0.0.1'||/^10\./.test(ip)||/^192\.168\./.test(ip)||/^172\.(1[6-9]|2\d|3[01])\./.test(ip);}
class GardenServer{
 constructor(userDir,onCommand,{httpPort=18778,httpsPort=18779,external=false}={}){this.external=external;this.userDir=userDir;this.onCommand=onCommand;this.httpPort=httpPort;this.httpsPort=httpsPort;this.scene={available:true,phase:'off',total:0};this.attempts=new Map();this.running=false;}
 snapshot(){if(!this.running)return{enabled:false};return{enabled:true,pin:this.pin,expires:this.expires,httpUrls:this.ips.map(ip=>`http://${ip}:${this.httpServer.address().port}`),httpsUrls:this.ips.map(ip=>`https://${ip}:${this.httpsServer.address().port}`),connected:!!this.session&&this.session.expires>Date.now(),certificateName:this.certName};}
 async start(){if(this.running){this.renew();return this.snapshot();}this.ips=addresses();if(!this.ips.length)throw Error('未找到局域网 IPv4 地址，请连接 Wi-Fi 后重试。');const tls=ensureGardenTls(path.join(this.userDir,'garden-tls'),this.ips);this.caDer=tls.caDer;this.certName=new crypto.X509Certificate(tls.ca).subject.replace(/^CN=/,'');this.httpServer=http.createServer((q,s)=>this.handle(q,s));this.httpsServer=https.createServer(tls,(q,s)=>this.handle(q,s));
  const bind=(server,port)=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'0.0.0.0',()=>{server.off('error',reject);resolve();});});
  try{await bind(this.httpServer,this.httpPort);await bind(this.httpsServer,this.httpsPort);}catch(e){this.httpServer.close();this.httpsServer.close();throw Error(e.code==='EADDRINUSE'?'手机连接端口被占用，请关闭其他信使实例后重试。':'无法开启手机连接，请检查本机网络权限。');}
  this.running=true;this.renew();this.timer=setInterval(()=>{if(this.lastFlow&&Date.now()-this.lastFlow>1200){this.lastFlow=0;this.onCommand({type:'flow',rate:0});}},400);this.timer.unref();return this.snapshot();
 }
 renew(){this.pin=String(crypto.randomInt(100000,1000000));this.expires=Date.now()+10*60000;this.session=null;this.onCommand({type:'flow',rate:0});}
 setScene(value){if(!value||typeof value!=='object')return;this.scene={available:value.available===true,rainbowReady:value.rainbowReady===true,mode:value.mode==='coffee'?'coffee':'water',fill:Math.max(0,Math.min(1,Number(value.fill)||0)),receiveEffect:value.receiveEffect!==false,phase:['off','ready','rain','drink','rainbow','slide','wave','coffee-pour','fetch','return','coffee-drink','coffee-thanks'].includes(value.phase)?value.phase:'off',total:Math.max(0,Math.min(8,Number(value.total)||0))};}
 handle(req,res){const end=(code,body,type='application/json')=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; frame-ancestors 'none'",'Permissions-Policy':'gyroscope=(self), accelerometer=(self)'});res.end(type==='application/json'?JSON.stringify(body):body);};
  if(!local(req.socket.remoteAddress))return end(403,{});if(this.external&&(!this.origin||req.headers.host!==new URL(this.origin).host||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)))return end(403,{});let url;try{url=new URL(req.url,'http://local');}catch{return end(400,{});}
  if(req.method==='GET'){
   const assets={'/':'garden-phone.html','/phone.js':'garden-phone.js','/phone.css':'garden-phone.css','/garden-motion.js':'garden-motion.js','/water-art.js':'water-art.js','/watering-can.js':'watering-can.js','/coffee-art.js':'coffee-art.js'};
   if(assets[url.pathname]){const file=assets[url.pathname],type=file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8';return end(200,fs.readFileSync(path.join(__dirname,file)),type);}
   if(!this.external&&url.pathname==='/certificate.cer'){res.setHeader('Content-Disposition','attachment; filename="MushroomMessenger-Local.cer"');return end(200,this.caDer,'application/x-x509-ca-cert');}
  }
  if(req.method!=='POST'||!['/pair','/control','/state'].includes(url.pathname))return end(404,{});
  // Browsers must originate commands from this service, never another web page.
  const origin=req.headers.origin;if(origin&&origin!==(this.external?this.origin:`${req.socket.encrypted?'https':'http'}://${req.headers.host}`))return end(403,{});
  if(!String(req.headers['content-type']||'').startsWith('application/json'))return end(415,{});
  let body='',bytes=0;req.on('data',chunk=>{bytes+=chunk.length;if(bytes>4096){req.destroy();return;}body+=chunk;});req.on('end',()=>{let value;try{value=JSON.parse(body);}catch{return end(400,{});}if(!value||typeof value!=='object'||Array.isArray(value))return end(400,{});
   if(url.pathname==='/pair'){
    const ip=req.socket.remoteAddress,now=Date.now();let attempt=this.attempts.get(ip);if(!attempt||now-attempt.at>60000)attempt={at:now,count:0};attempt.count++;this.attempts.set(ip,attempt);if(this.attempts.size>256)this.attempts.delete(this.attempts.keys().next().value);if(attempt.count>5)return end(429,{error:'尝试过于频繁，请一分钟后再试。'});
    if(now>this.expires||(this.external?typeof value.invite!=='string'||!this.invite||!/^[a-f0-9]{64}$/.test(value.invite)||value.invite.length!==this.invite.length||!crypto.timingSafeEqual(Buffer.from(value.invite),Buffer.from(this.invite)):typeof value.pin!=='string'||value.pin!==this.pin))return end(403,{error:this.external?'外链已失效，请让朋友重新生成链接。':'配对码错误或已过期，请在电脑上刷新配对码。'});
    const token=this.external&&this.session?this.session.token:crypto.randomBytes(32).toString('hex');this.session={token,expires:this.external?this.expires:now+2*3600000};return end(200,{token,scene:this.scene});
   }
   const token=String(req.headers.authorization||'').replace(/^Bearer /,'');if(!this.session||Date.now()>this.session.expires||!/^[0-9a-f]{64}$/.test(token)||!crypto.timingSafeEqual(Buffer.from(token),Buffer.from(this.session.token)))return end(403,{error:'连接已失效，请重新配对。'});
   if(url.pathname==='/state')return end(200,{scene:this.scene});
   const mode=value.mode===undefined?{}:{mode:value.mode};if(value.mode!==undefined&&!['water','coffee'].includes(value.mode))return end(400,{});if(value.type==='mode'){if(!['water','coffee'].includes(value.mode)||typeof value.receiveEffect!=='boolean')return end(400,{});this.lastFlow=0;this.onCommand({type:'mode',mode:value.mode,receiveEffect:value.receiveEffect});}
   else if(value.type==='flow'){const rate=Number(value.rate);if(!Number.isFinite(rate)||rate<0||rate>1)return end(400,{});this.lastFlow=rate>0?Date.now():0;this.onCommand({type:'flow',rate,...mode});}
   else if(value.type==='position'){if(!['x','y'].every(k=>typeof value[k]==='number'&&Number.isFinite(value[k])&&value[k]>=0&&value[k]<=1))return end(400,{});this.onCommand({type:'position',x:value.x,y:value.y,...mode});}
   else if(value.type==='stop'||value.type==='slide')this.onCommand({type:value.type});else return end(400,{});
   end(200,{scene:this.scene});
  });
 }
 stop(){clearInterval(this.timer);this.httpServer?.closeAllConnections();this.httpsServer?.closeAllConnections();this.httpServer?.close();this.httpsServer?.close();this.running=false;this.session=null;this.lastFlow=0;this.onCommand({type:'flow',rate:0});return{enabled:false};}
}
module.exports={GardenServer,addresses,local};
