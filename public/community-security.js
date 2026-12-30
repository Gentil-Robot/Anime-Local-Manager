(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.ALM_COMMUNITY_SECURITY=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const CODES=new Set(['NICKNAME_REQUIRED','NICKNAME_RESERVED','NICKNAME_COOLDOWN','NICKNAME_DONE','MFA_REQUIRED','MFA_CODE_INVALID','MFA_LAST_FACTOR','MFA_CHANGE_INCOMPLETE','MFA_ENROLLMENT_FAILED','MFA_ENROLLMENT_PENDING','MFA_FACTOR_LIMIT','ALM_SECURITY_UPDATE_REQUIRED','TERMS_REQUIRED','AGE_INVALID','AGE_LOCKED','AGE_UNAVAILABLE','CONTENT_NOT_SHARED','ALM_DIAGNOSTIC_UNAVAILABLE','SESSION_UNAVAILABLE','FRIEND_DAILY_LIMIT','RECOMMEND_DAILY_LIMIT','RECOMMEND_DUPLICATE','PROFILE_UNAVAILABLE','RATE_LIMIT','PAYLOAD_LIMIT','SESSION_EXPIRED','REAUTH_REQUIRED','INVALID_INPUT','ALM_EMAIL_DOMAIN','ALM_PASSWORD_WEAK','ALM_PASSWORD_MISMATCH','ALM_CAPTCHA_REQUIRED','ALM_NETWORK','ALM_COMMUNITY_PROFILE_PRIVATE','ALM_COMMUNITY_LOGIN_REQUIRED','ALM_COMMUNITY_NOT_READY','credentialsError','emailUnconfirmed','passwordWeak','rateLimit','captchaError','sessionExpired','expiredLink','error']);
 function errorCode(error){const code=String(error?.code||error?.detail||error?.message||'');if(CODES.has(code))return code;for(const token of CODES)if(String(error?.message||'').includes(token))return token;const provider={mfa_verification_failed:'MFA_CODE_INVALID',mfa_challenge_expired:'MFA_CODE_INVALID',mfa_factor_not_found:'MFA_CODE_INVALID',mfa_factor_not_verified:'MFA_CODE_INVALID',insufficient_aal:'MFA_REQUIRED',mfa_totp_enroll_not_enabled:'MFA_ENROLLMENT_FAILED',mfa_totp_verify_not_enabled:'MFA_ENROLLMENT_FAILED',mfa_factor_name_conflict:'MFA_ENROLLMENT_FAILED',too_many_enrolled_mfa_factors:'MFA_FACTOR_LIMIT',invalid_credentials:'credentialsError',email_not_confirmed:'emailUnconfirmed',weak_password:'passwordWeak',over_request_rate_limit:'rateLimit',over_email_send_rate_limit:'rateLimit',captcha_failed:'captchaError',session_not_found:'sessionExpired',refresh_token_not_found:'sessionExpired'};return provider[code]||'error';}
 const ERROR_KEYS={NICKNAME_REQUIRED:'choosePseudo',NICKNAME_RESERVED:'nameProtected',NICKNAME_COOLDOWN:'nameWait',NICKNAME_DONE:'nameDone',MFA_REQUIRED:'mfaPending',MFA_CODE_INVALID:'mfaCodeInvalid',MFA_LAST_FACTOR:'mfaLastFactor',MFA_CHANGE_INCOMPLETE:'mfaChangeIncomplete',MFA_ENROLLMENT_FAILED:'mfaSetupFailed',MFA_ENROLLMENT_PENDING:'mfaEnrollmentPending',MFA_FACTOR_LIMIT:'mfaFactorLimit',ALM_SECURITY_UPDATE_REQUIRED:'securityUpdateRequired',TERMS_REQUIRED:'termsRequired',AGE_INVALID:'ageInvalid',AGE_LOCKED:'ageLocked',AGE_UNAVAILABLE:'ageUnavailable',CONTENT_NOT_SHARED:'contentNotShared',ALM_DIAGNOSTIC_UNAVAILABLE:'diagnosticServicePending',SESSION_UNAVAILABLE:'sessionGone',FRIEND_DAILY_LIMIT:'friendDailyLimit',RECOMMEND_DAILY_LIMIT:'recommendationDailyLimit',RECOMMEND_DUPLICATE:'recommendationDuplicate',PROFILE_UNAVAILABLE:'profileUnavailable',RATE_LIMIT:'rateLimit',PAYLOAD_LIMIT:'payloadLimit',SESSION_EXPIRED:'sessionExpired',REAUTH_REQUIRED:'reauthRequired',INVALID_INPUT:'invalidInput',ALM_EMAIL_DOMAIN:'disposableEmail',ALM_PASSWORD_WEAK:'passwordWeak',ALM_PASSWORD_MISMATCH:'passwordMismatch',ALM_CAPTCHA_REQUIRED:'captchaError',ALM_NETWORK:'networkError',ALM_COMMUNITY_PROFILE_PRIVATE:'profilePrivate',ALM_COMMUNITY_LOGIN_REQUIRED:'sessionExpired',ALM_COMMUNITY_NOT_READY:'notReady'};
 const messageKey=error=>{const code=errorCode(error);return ERROR_KEYS[code]||code;};
 function password(value){const p=String(value||'');return p.length>=12&&p.length<=128&&!/^(.)\1+$/.test(p)&&!/(password|motdepasse|azerty|qwerty|123456|abcdef)/i.test(p)&&/[a-z]/.test(p)&&/[A-Z]/.test(p)&&/[0-9]/.test(p)&&/[^a-zA-Z0-9]/.test(p);}
 function tag(p){return p?.discriminator?String(p.display_name)+'#'+String(p.discriminator).padStart(4,'0'):p?.handle?'@'+p.handle:'';}
 function email(value){return typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);}
 // Cosmetic only. Discriminator, internal handle and permissions belong to ALM.
 function signupName(raw){
  if(typeof raw!=='string')return '';
  const name=raw.normalize('NFKC').trim();
  return !/[\p{Cf}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2028\u2029\u2800\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/u.test(name)&&name.length<=60&&!/[#\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)&&/[^\s\p{Cf}]/u.test(name)?name:'';
 }
 function signupMetadata(input){
  if(input.displayName===undefined)return {alm_choose_nickname:true};
  const name=signupName(input.displayName);
  if(!name)throw Error('INVALID_INPUT');
  return {alm_display_name:name};
 }
 // A duplicate must follow the same mail screen as a fresh registration.
 async function signupResult(client,input){
  const result=await client.auth.signUp(input);
  if(['email_exists','user_already_exists'].includes(result?.error?.code))return {data:{session:null},error:null};
  if(result?.data?.session){
   await client.auth.signOut({scope:'local'});
   throw Error('ALM_COMMUNITY_NOT_READY');
  }
  return result;
 }
 return {errorCode,messageKey,password,tag,email,signupName,signupMetadata,signupResult};
});
