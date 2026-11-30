'use strict';
const crypto=require('node:crypto');
function redactSecrets(text){return String(text||'').replace(/\b(?:sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{16,}|glpat-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_]{16,})\b/g,'[密钥已隐藏]').replace(/(Bearer\s+)[A-Za-z0-9._~+\/-]{12,}/gi,'$1[已隐藏]').replace(/((?:api[_-]?key|auth[_-]?token|password|secret)\s*["']?\s*[:=]\s*)(["']?)[^\s,"'<>]{6,}\2/gi,'$1[已隐藏]');}
function alias(cwd,id){return '项目-'+crypto.createHash('sha256').update(cwd||id||'unknown').digest('hex').slice(0,5);}
function publicRecord(value,prefs){const out={...value};if(prefs.hideProjects){out.project=alias(value.cwd,value.sessionId||value.id);out.cwd='';if(out.body)out.body=out.body.replace(/[A-Za-z]:[\\/][^\r\n<>"']+|\/(?:Users|home|workspace|projects)\/[^\r\n<>"']+/g,'[路径已隐藏]');}if(prefs.redactSecrets&&out.body)out.body=redactSecrets(out.body);return out;}
module.exports={redactSecrets,publicRecord};
