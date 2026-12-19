'use strict';
// Apply to the Git index as well as the release inventory. Ignored files can be
// force-added and tracked files are not affected by .gitignore.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const rootFiles = new Set([
  '.gitattributes', '.gitignore', '.graphifyignore', '.node-version', '.nvmrc',
  'CONTRIBUTING.md', 'LICENSE', 'README.md', 'SECURITY.md', 'SOURCE-MANIFEST.json',
  'Creer App Linux.sh', 'start_mac_linux.sh', 'LANCER_ALM_WINDOWS.bat',
  'community-config.json', 'release-version.json', 'package.json', 'package-lock.json',
  'csv-worker.js', 'db.js', 'main.js', 'preload.js', 'server.js'
]);
const forbidden = [
  /\.env(?:\.|$)/i,
  /(^|\/)(?:\.env(?:\..*)?|\.npmrc|\.netrc|id_rsa|id_ed25519|agents\.md|claude\.md|graph_report\.md)$/i,
  /(^|\/)(?:\.git|\.temp|\.cache|\.supabase|\.vercel|\.release-work|\.claude|\.codex|claude outputs|node_modules|dist|logs?|graphify-out|ops|compliance|private|internal|verification(?:-[^/]*)?)(\/|$)/i,
  /\.(?:ps1|psm1|psd1|bat|cmd|log|diff|patch|bak|tmp|dump|sqlite3?(?:-.*)?|db|pem|pfx|p12|key|crt|secret|exe|msi|zip|7z|tar|tgz|gz)$/i,
  /(^|\/)(?:release-gates|release-check|verification|production-verification|production-mfa-hashes|database-verification)\.json$/i,
  /(^|\/)(?:[^/]*[-_])?(?:report|audit|checkup)(?:[-_][^/]*)?\.(?:json|txt|md|html)$/i
];
function isPublicPath(name) {
  if(typeof name !== 'string' || /[\\\0-\x1f]/.test(name) ||
     name.split('/').some(p=>!p || p==='.' || p==='..')) return false;
  if(name==='scripts/verification-plan.json') return true;
  if(!name.includes('/')) return rootFiles.has(name);
  if(name.startsWith('docs/')) return /^docs\/RELEASE-NOTES-V\d+\.\d+\.\d+(?:-BETA)?\.md$/.test(name);
  if(name.startsWith('.github/')) return /^\.github\/workflows\/[a-z0-9-]+\.ya?ml$/.test(name);
  if(/^data\/database\/metadata-(full|recovery)\.sql\.gz$/.test(name)) return true;
  if(!/^(?:build|community|data|lib|public|scripts|supabase)\//.test(name)) return false;
  if(/\.md$/i.test(name) || /^scripts\/performance\/.*\.txt$/i.test(name)) return false;
  if(/\.sql$/i.test(name) && !/^(?:supabase\/(?:migrations|tests)\/[^/]+|community\/bff\/session-store\.review)\.sql$/.test(name)) return false;
  return !forbidden.some(re=>re.test(name));
}
function checkPaths(names) {
  const invalid = names.filter(name=>!isPublicPath(name));
  if(invalid.length) throw Error('ALM_PUBLIC_PATH_REJECTED '+JSON.stringify(invalid.slice(0,10)));
}
function checkIndex(entries) {
  const expected = new Set(['SOURCE-MANIFEST.json', ...entries.map(f=>f.path)]);
  const tracked = execFileSync('git',['ls-files','--cached','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
  checkPaths(tracked);
  const extra = tracked.filter(name=>!expected.has(name));
  if(extra.length) throw Error('ALM_UNLISTED_TRACKED_FILE '+JSON.stringify(extra.slice(0,10)));
}
module.exports = {isPublicPath,checkPaths,checkIndex};
if(require.main===module){
  const entries = JSON.parse(fs.readFileSync(path.join(root,'SOURCE-MANIFEST.json'),'utf8')).files;
  checkPaths(entries.map(f=>f.path));
  checkIndex(entries);
  console.log('OK: public source inventory and Git paths');
}
