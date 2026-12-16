'use strict';
const crypto=require('node:crypto');
const sensitive=key=>/^(?:malClientId|betaseriesApiKey|.*Token|.*Password|.*Secret)$/i.test(key);
function seal(config,key){
 if(!key){
  if(Object.entries(config||{}).some(([name,value])=>sensitive(name)&&value!=null&&value!==''))throw Error('ALM_CONFIG_KEY_UNAVAILABLE');
  return config;
 }
 const material=Buffer.from(key,'base64');
 if(material.length!==32||material.toString('base64')!==key)throw Error('ALM_CONFIG_KEY_INVALID');
 const publicConfig={},secret={};for(const [name,value]of Object.entries(config||{}))if(sensitive(name))secret[name]=value;else if(name!=='__protected')publicConfig[name]=value;const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',material,iv);cipher.setAAD(Buffer.from('ALM-config-v1'));const bytes=Buffer.concat([cipher.update(JSON.stringify(secret),'utf8'),cipher.final()]);return {...publicConfig,__protected:{version:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),bytes:bytes.toString('base64')}};}
function unseal(config,key){try{return decode(config,key);}catch(error){if(error.message.startsWith('ALM_CONFIG_'))throw error;throw Error('ALM_CONFIG_AUTHENTICATION');}}
function decode(config,key){if(!config?.__protected)return config;if(!key)throw Error('ALM_CONFIG_KEY_UNAVAILABLE');const sealed=config.__protected;if(sealed.version!==1)throw Error('ALM_CONFIG_FORMAT');const decipher=crypto.createDecipheriv('aes-256-gcm',Buffer.from(key,'base64'),Buffer.from(sealed.iv,'base64'));decipher.setAAD(Buffer.from('ALM-config-v1'));decipher.setAuthTag(Buffer.from(sealed.tag,'base64'));const secret=JSON.parse(Buffer.concat([decipher.update(Buffer.from(sealed.bytes,'base64')),decipher.final()]).toString('utf8'));const {__protected,...publicConfig}=config;return {...publicConfig,...secret};}
module.exports={seal,unseal,sensitive};
