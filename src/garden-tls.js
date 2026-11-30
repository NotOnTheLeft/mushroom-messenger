'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const tag=(type,content)=>{content=Buffer.isBuffer(content)?content:Buffer.concat(content);let length=content.length;const bytes=[];if(length<128)bytes.push(length);else{while(length){bytes.unshift(length&255);length>>>=8;}bytes.unshift(128|bytes.length);}return Buffer.concat([Buffer.from([type,...bytes]),content]);};
const seq=(...parts)=>tag(0x30,parts),integer=n=>tag(2,Buffer.from([n])),bool=()=>tag(1,Buffer.from([255])),octet=b=>tag(4,b);
function oid(s){const p=s.split('.').map(Number),out=[p[0]*40+p[1]];for(const n of p.slice(2)){const b=[n&127];let k=n>>>7;while(k){b.unshift(128|(k&127));k>>>=7;}out.push(...b);}return tag(6,Buffer.from(out));}
const alg=()=>seq(oid('1.2.840.113549.1.1.11'),tag(5,Buffer.alloc(0)));
const name=cn=>seq(tag(0x31,seq(oid('2.5.4.3'),tag(12,Buffer.from(cn)))));
const time=date=>tag(23,Buffer.from(date.toISOString().replace(/[-:T]/g,'').slice(2,14)+'Z'));
const ext=(id,value,critical=false)=>seq(oid(id),...(critical?[bool()]:[]),octet(value));
const pem=(type,b)=>`-----BEGIN ${type}-----\n${b.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${type}-----\n`;
function pair(){return crypto.generateKeyPairSync('rsa',{modulusLength:2048,publicKeyEncoding:{type:'spki',format:'der'},privateKeyEncoding:{type:'pkcs8',format:'pem'}});}
function certificate({subject,issuer,publicKey,issuerKey,extensions,days}){const serial=crypto.randomBytes(16);serial[0]&=127;serial[0]|=1;const now=Date.now(),tbs=seq(tag(0xa0,integer(2)),tag(2,serial),alg(),name(issuer),seq(time(new Date(now-86400000)),time(new Date(now+days*86400000))),name(subject),publicKey,tag(0xa3,seq(...extensions)));return pem('CERTIFICATE',seq(tbs,alg(),tag(3,Buffer.concat([Buffer.from([0]),crypto.sign('sha256',tbs,issuerKey)]))));}
function ensureGardenTls(dir,addresses){fs.mkdirSync(dir,{recursive:true,mode:0o700});const caPath=path.join(dir,'garden-ca.pem'),keyPath=path.join(dir,'garden-ca-key.pem');let ca,key,issuer;
 try{ca=fs.readFileSync(caPath,'utf8');key=fs.readFileSync(keyPath,'utf8');const c=new crypto.X509Certificate(ca);if(!c.checkPrivateKey(crypto.createPrivateKey(key))||!Number.isFinite(Date.parse(c.validTo))||Date.parse(c.validTo)<Date.now()+366*86400000)throw Error('renew');issuer=c.subject.replace(/^CN=/,'');}catch{const keys=pair();key=keys.privateKey;issuer='Mushroom Messenger Local '+crypto.randomBytes(3).toString('hex');const ski=crypto.createHash('sha1').update(keys.publicKey).digest();ca=certificate({subject:issuer,issuer,publicKey:keys.publicKey,issuerKey:key,days:3650,extensions:[ext('2.5.29.19',seq(bool()),true),ext('2.5.29.15',tag(3,Buffer.from([1,6])),true),ext('2.5.29.14',octet(ski))]});fs.writeFileSync(caPath,ca,{mode:0o600});fs.writeFileSync(keyPath,key,{mode:0o600});}
 const keys=pair(),caCert=new crypto.X509Certificate(ca),ski=crypto.createHash('sha1').update(caCert.publicKey.export({type:'spki',format:'der'})).digest();
 const ips=[...new Set(['127.0.0.1',...addresses])].filter(ip=>/^\d+\.\d+\.\d+\.\d+$/.test(ip));
 const cert=certificate({subject:'Mushroom Messenger Watering',issuer,publicKey:keys.publicKey,issuerKey:key,days:365,extensions:[ext('2.5.29.19',seq(),true),ext('2.5.29.15',tag(3,Buffer.from([5,160])),true),ext('2.5.29.37',seq(oid('1.3.6.1.5.5.7.3.1'))),ext('2.5.29.17',seq(tag(0x82,Buffer.from('localhost')),...ips.map(ip=>tag(0x87,Buffer.from(ip.split('.').map(Number)))))),ext('2.5.29.35',seq(tag(0x80,ski)))]});
 if(!new crypto.X509Certificate(cert).verify(caCert.publicKey))throw Error('无法生成手机连接证书');return{key:keys.privateKey,cert,ca,caDer:caCert.raw};
}
module.exports={ensureGardenTls};
