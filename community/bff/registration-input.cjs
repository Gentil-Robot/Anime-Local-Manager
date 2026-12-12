'use strict';
// Reuse ALM's existing validation and metadata contract. Never accept arbitrary
// metadata, authorization claims, redirect destinations or sharing flags.
const S=require('../../public/community-security');
const A=require('../../public/community-age');
const T=require('../../public/community-charter');
function emailCaptcha(input){
 if(!S.email(input?.email)||typeof input.captchaToken!=='string'||!input.captchaToken||input.captchaToken.length>2048||/[\x00-\x20\x7f]/.test(input.captchaToken))throw Error('ALM_BFF_AUTH_INPUT');
 return {email:input.email,captchaToken:input.captchaToken};
}
function registration(input){
 const {email,captchaToken}=emailCaptcha(input);
 if(typeof input.password!=='string'||!S.password(input.password)||typeof input.birthDate!=='string')throw Error('ALM_BFF_AUTH_INPUT');
 const data={...A.metadata(input),...T.metadata(input)};
 return {email,password:input.password,captchaToken,data};
}
module.exports={emailCaptcha,registration};
