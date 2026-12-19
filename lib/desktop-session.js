'use strict';
// This module lives in two different processes. Electron's main process attaches
// the proof only to its own window. The engine consumes it on a private IPC port.
const crypto = require('node:crypto');
const HEADER = 'x-alm-desktop-session';
let engineCredentials;
function init({token, configKey} = {}) {
  if (engineCredentials || typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token))
    throw Error('ALM_DESKTOP_SESSION_INVALID');
  if (configKey != null && (typeof configKey !== 'string' || !/^[a-zA-Z0-9+/]{43}=$/.test(configKey)
      || Buffer.from(configKey, 'base64').toString('base64') !== configKey))
    throw Error('ALM_CONFIG_KEY_INVALID');
  engineCredentials = Object.freeze({token, configKey: configKey ?? null});
}
function take() {
  const creds = engineCredentials;
  if (creds) engineCredentials = true; // one initialization per utility process
  if (creds === true) throw Error('ALM_DESKTOP_SESSION_REUSED');
  return creds;
}
function attach(contents, current) {
  const id = contents.id;
  const {webRequest} = contents.session;
  if (!Number.isSafeInteger(id) || !webRequest) throw Error('ALM_WEB_REQUEST_UNAVAILABLE');
  webRequest.onBeforeSendHeaders({urls:['http://*/*','https://*/*']}, (details, callback) => {
    const headers = {...details.requestHeaders};
    // Remove any pre-existing value, including on a redirect to another origin.
    for (const name of Object.keys(headers)) if (name.toLowerCase() === HEADER) delete headers[name];
    try {
      const active = current(), url = new URL(details.url);
      if (active && details.webContentsId === id && !contents.isDestroyed()
          && url.protocol === 'http:' && url.hostname === '127.0.0.1' && !url.username && !url.password
          && url.origin === active.origin && (!details.frame || details.frame === contents.mainFrame)
          && /^\/(?:api|images)(?:\/|$)/i.test(url.pathname)
          && new URL(contents.getURL()).origin === active.origin) headers[HEADER] = active.token;
    } catch { /* detached frame or navigation in progress, omit the proof */ }
    callback({requestHeaders: headers});
  });
}
function guard(token) {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw Error('ALM_DESKTOP_SESSION_INVALID');
  const expected = Buffer.from(token);
  return (req,res,next) => {
    const value = req.headers[HEADER];
    delete req.headers[HEADER];
    res.setHeader('Cache-Control', 'private, no-store');
    if (typeof value !== 'string' || value.length !== 64 || !/^[0-9a-f]{64}$/.test(value)
        || !crypto.timingSafeEqual(Buffer.from(value),expected))
      return res.status(403).json({code:'ALM_SESSION_REQUIRED'});
    return next();
  };
}
module.exports = {init, take, attach, guard};
