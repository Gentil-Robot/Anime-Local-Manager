'use strict';
// This process serves one local desktop profile. No IP, path, user input,
// ticket, URL or provider error is used as a counter key or log field.
const {performance} = require('node:perf_hooks');
const minute = 60_000;
const rules = [
  [/^\/api\/community\/(?:auth|sensitive|mfa\/(?:verify|enroll(?:\/verify)?|change))\/?$/i, 12],
  [/^\/api\/community\/(?:recovery|resend)\/?$/i, 5],
  [/^\/api\/(?:import\/(?:xml|csv\/preview)|backup\/(?:preview|restore|encrypted\/restore))\/?$/i, 20]
];
function createLimiter(now = () => performance.now()) {
  const windows = new Map();
  return function limit(req, res, next) {
    if (req.method !== 'POST') return next();
    const rule = rules.find(([pattern]) => pattern.test(req.path));
    if (!rule) return next();
    const time = now();
    let w = windows.get(rule);
    if (!w || time >= w.until) {
      w = {until: time + minute, hits: 0};
      windows.set(rule, w);
    }
    if (++w.hits <= rule[1]) return next();
    res.setHeader('Retry-After', String(Math.ceil((w.until - time) / 1000)));
    return res.status(429).json({error: 'ALM_RATE_LIMIT', code: 'ALM_RATE_LIMIT'});
  };
}
function securityEvents(area, emit = record => console.warn('[security]', JSON.stringify(record)), now = () => performance.now()) {
  if (!['desktop', 'web'].includes(area)) throw Error('ALM_LOG_AREA');
  const counts = new Map();
  let until = 0;
  return function observe(res) {
    res.once('finish', () => {
      const status = res.statusCode;
      if (![400, 401, 403, 413, 415, 429, 500, 503].includes(status)) return;
      const t = now();
      if (t >= until) { counts.clear(); until = t + minute; }
      const count = (counts.get(status) || 0) + 1;
      counts.set(status, count);
      // Log the first rejection and thresholds, bounding output under load.
      if (count === 1 || count === 5 || count === 20 || count === 100 || count === 500) {
        try { emit({area, status, count, windowSeconds: 60, at: new Date().toISOString()}); }
        catch { /* Logging must not interrupt a request. */ }
      }
    });
  };
}

// A file extension is a hint, never a substitute for checking its data.
// Keep the browser's generic MIME type for Windows exports and legacy backups.
const formats = {
  xml: [/\.xml$/i, ['application/xml','text/xml','text/plain']],
  csv: [/\.csv$/i, ['text/csv','application/csv','text/plain','application/vnd.ms-excel']],
  json: [/\.json$/i, ['application/json','text/json','text/plain']],
  // Preview supports both backup formats under any supported backup suffix.
  preview: [/\.(?:json|alm-backup|almbackup|alm)$/i, ['application/json','text/json','text/plain']],
  encrypted: [/\.(?:alm-backup|almbackup|alm)$/i, []]
};
function accepts(kind, file) {
  const bytes = file?.buffer;
  if (!Buffer.isBuffer(bytes) || !bytes.length) return false;
  const encrypted = bytes.subarray(0,8).equals(Buffer.from('ALMBK01\n'));
  if (!Object.hasOwn(formats,kind)) return false;
  const [suffix, types] = formats[kind];
  const type = String(file.mimetype || '').toLowerCase();
  if (typeof file.originalname !== 'string' || /[\0\r\n]/.test(file.originalname) || !suffix.test(file.originalname)) return false;
  if (type && type !== 'application/octet-stream' && !types.includes(type)) return false;
  if (kind === 'preview') kind = encrypted ? 'encrypted' : 'json';
  if (kind === 'encrypted') return encrypted && bytes.length >= 53;
  if (encrypted || bytes.includes(0)) return false;
  const start = bytes.subarray(0, 16384).toString('utf8').trimStart();
  if (kind === 'json') return start.startsWith('{');
  if (kind === 'csv') return !start.startsWith('<') && start.split(/\r?\n/,1)[0].includes(',');
  let xml = start.replace(/^<\?xml\s[^>]*\?>\s*/i, '');
  while (xml.startsWith('<!--')) {
    const end = xml.indexOf('-->',4);
    if (end === -1) return false;
    xml = xml.slice(end+3).trimStart();
  }
  return /^<(?:myanimelist|anime)(?:\s|>)/i.test(xml);
}
function checkedUpload(parser, kind) {
  return {single(field) {
    const read = parser.single(field);
    return function parse(req, res, next) {
      read(req, res, error => {
        if (error) return next(error);
        if (req.file && !accepts(kind, req.file)) return res.status(415).json({error:'ALM_UPLOAD_FORMAT',code:'ALM_UPLOAD_FORMAT'});
        return next();
      });
    };
  }};
}
module.exports = {createLimiter, securityEvents, accepts, checkedUpload};
