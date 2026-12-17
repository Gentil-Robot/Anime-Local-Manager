'use strict';
const crypto = require('node:crypto');
const {isDeepStrictEqual} = require('node:util');
const sensitive = key => /(?:clientId|apiKey|api_key|token|password|secret)$/i.test(key);
const reserved = key => ['__protected','__proto__','constructor','prototype'].includes(key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const aad = Buffer.from('ALM-config-v1');

function decode(text, length, error='ALM_CONFIG_FORMAT') {
  if (typeof text !== 'string' || !text) throw Error(error);
  const bytes = Buffer.from(text, 'base64');
  if ((length != null && bytes.length !== length) || bytes.toString('base64') !== text) throw Error(error);
  return bytes;
}
function hasSecrets(config) {
  return Object.entries(config).some(([k,v]) => sensitive(k) && v != null && v !== '');
}
// Restoring preferences must never repoint the local profile to an imported
// credential, an encrypted envelope or a signed download URL.
function portable(config) {
  return Object.fromEntries(Object.entries(config).filter(([k]) =>
    !reserved(k) && !/(?:key|token|secret|password|clientId)/i.test(k)
    && !/^(?:metadataUrl|metadataManifestUrl)$/i.test(k)));
}
function seal(config, key) {
  if (!object(config) || Object.keys(config).some(reserved)) throw Error('ALM_CONFIG_FORMAT');
  if (!key) {
    if (hasSecrets(config)) throw Error('ALM_CONFIG_KEY_UNAVAILABLE');
    return config;
  }
  const material = decode(key,32,'ALM_CONFIG_KEY_INVALID');
  try {
    const entries = Object.entries(config);
    const secret = Object.fromEntries(entries.filter(([k])=>sensitive(k)));
    const publicConfig = Object.fromEntries(entries.filter(([k])=>!sensitive(k)));
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm',material,iv,{authTagLength:16});
    cipher.setAAD(aad);
    const bytes = Buffer.concat([cipher.update(JSON.stringify(secret),'utf8'),cipher.final()]);
    return {...publicConfig,__protected:{version:1,iv:iv.toString('base64'),
      tag:cipher.getAuthTag().toString('base64'),bytes:bytes.toString('base64')}};
  } finally { material.fill(0); }
}
function unseal(config,key) {
  if (!object(config)) throw Error('ALM_CONFIG_FORMAT');
  if (!Object.hasOwn(config,'__protected')) return config;
  if (!key) throw Error('ALM_CONFIG_KEY_UNAVAILABLE');
  const {__protected:sealed,...publicConfig} = config;
  if (!object(sealed) || sealed.version !== 1 || Object.keys(sealed).length !== 4
      || Object.keys(publicConfig).some(k=>reserved(k)||sensitive(k))) throw Error('ALM_CONFIG_FORMAT');
  const iv = decode(sealed.iv,12), tag = decode(sealed.tag,16), ciphertext = decode(sealed.bytes);
  const material = decode(key,32,'ALM_CONFIG_KEY_INVALID');
  try {
    const cipher = crypto.createDecipheriv('aes-256-gcm',material,iv,{authTagLength:16});
    cipher.setAAD(aad);
    cipher.setAuthTag(tag);
    const secret = JSON.parse(Buffer.concat([cipher.update(ciphertext),cipher.final()]).toString('utf8'));
    if (!object(secret) || Object.keys(secret).some(k=>!sensitive(k))) throw Error('Invalid settings');
    return {...publicConfig,...secret};
  } catch { throw Error('ALM_CONFIG_AUTHENTICATION'); }
  finally { material.fill(0); }
}
function migrate(file, key) {
  const fs = require('node:fs');
  if (!key || !fs.existsSync(file)) return false;
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1) throw Error('ALM_CONFIG_FORMAT');
  let original;
  try { original = JSON.parse(fs.readFileSync(file,'utf8')); }
  catch { throw Error('ALM_CONFIG_READ_FAILED'); }
  if (!object(original)) throw Error('ALM_CONFIG_FORMAT');
  if (Object.hasOwn(original,'__protected')) {
    unseal(original,key);
    return false;
  }
  const encrypted = seal(original,key);
  // Check a serialized round-trip BEFORE swapping the old file. No plaintext copy.
  if (!isDeepStrictEqual(unseal(JSON.parse(JSON.stringify(encrypted)),key), original))
    throw Error('ALM_CONFIG_MIGRATION_FAILED');
  require('./atomic-file').atomicJson(file, encrypted);
  return true;
}
module.exports = {seal,unseal,sensitive,portable,migrate};
