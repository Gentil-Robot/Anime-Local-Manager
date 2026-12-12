'use strict';
// Exact public contracts; no arbitrary action, target or provider RPC.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const ACTIONS=new Set(['mfa-enroll','mfa-remove','mfa-disable','revoke','revoke-session','delete']);
const ENROLL_MS=240000;
const uuid=value=>typeof value==='string'&&UUID.test(value);
const code=value=>typeof value==='string'&&/^\d{6}$/.test(value);
const fail=()=>{throw Error('ALM_BFF_SENSITIVE_INPUT');};
function sensitiveInput(input){
 if(!input||!ACTIONS.has(input.action)||typeof input.password!=='string'||!input.password||input.password.length>128||typeof input.captchaToken!=='string'||!input.captchaToken||input.captchaToken.length>2048||/[\x00-\x20\x7f]/.test(input.captchaToken))fail();
 const targeted=['mfa-remove','revoke-session'].includes(input.action);
 if(targeted?!uuid(input.target):input.target!==null)fail();
 if((input.factorId===null)!==(input.code===null)||(input.factorId!==null&&(!uuid(input.factorId)||!code(input.code))))fail();
 if(input.action==='mfa-enroll'?(typeof input.name!=='string'||!input.name.trim()||input.name.length>80||/[\x00-\x1f\x7f]/.test(input.name)):input.name!==null)fail();
 if(input.action==='delete'?input.confirm!=='DELETE':input.confirm!==null)fail();
 return {action:input.action,target:input.target,password:input.password,captchaToken:input.captchaToken,factorId:input.factorId,code:input.code,name:input.name,confirm:input.confirm};
}
function pendingInput(action,input){
 if(!['verifyEnrollment','cancelEnrollment'].includes(action)||!uuid(input?.factorId)||(action==='verifyEnrollment'&&!code(input.code)))fail();
 return action==='verifyEnrollment'?{factorId:input.factorId,code:input.code}:{factorId:input.factorId};
}
function pending(value,record){
 if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==2||!uuid(value.factorId)||!Number.isSafeInteger(value.expiresAt)||value.expiresAt<=record.createdAt||value.expiresAt>record.absoluteExpiresAt||record.purpose!=='normal')fail();
 return {factorId:value.factorId,expiresAt:value.expiresAt};
}
function enrollment(value){
 if(!value||!uuid(value.id)||typeof value.secret!=='string'||!/^[A-Z2-7]{16,256}$/i.test(value.secret)||typeof value.uri!=='string'||value.uri.length>2048||/[\x00-\x20\x7f]/.test(value.uri)||!value.uri.startsWith('otpauth://totp/'))fail();
 const u=new URL(value.uri);
 if(u.protocol!=='otpauth:'||u.host!=='totp'||u.username||u.password||u.hash||u.searchParams.getAll('secret').length!==1||u.searchParams.get('secret')!==value.secret)fail();
 return {id:value.id,secret:value.secret,uri:value.uri};
}
module.exports={sensitiveInput,pendingInput,pending,enrollment,ENROLL_MS};
