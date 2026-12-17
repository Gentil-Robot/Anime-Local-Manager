'use strict';
// Beta 82: fail early if the security-patched npm lockfile regresses.
// No external network, credentials, user data or npm installation required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const wanted = new Map([
  ['node_modules/body-parser', ['1.20.9', 'sha512-FISIQxV5u91Y9gvuFq3q/tA/qTqLJn3AhRcEvyozyhJTh5OBFFtv827AdHU7Rbyct4r+Ba1/99oFa1Y3yuFsdw==']],
  ['node_modules/multer', ['2.5.0', 'sha512-BsqOzYGVq49JcW2IzoSAxeKYRevb+dGGPPWleOR8Lrlk4igwxu1/9pwSXlByhCb7MVZDrNJFC0IBP5/O5nLYRw==']],
  ['node_modules/fast-uri', ['3.1.9', 'sha512-hS/0Wt3Ya043oKXs0sIxrMpKQITXhMLIrVAKKXi4gozGC9v7YRWVnXIZzjNPTO02M9BdxLCWqK1yRXgNziVyJQ==']],
  ['node_modules/undici', ['7.30.5', 'sha512-i3Q7zyqV+qOwVSWUtILr0mXTQt0oUevFobbyCKiQ2MZKgYufbel4+RtdTcfvFt89g0kIaLkTzuYsNZNrUNnwHA==']],
  ['node_modules/node-gyp/node_modules/undici', ['6.29.2', 'sha512-C+UmjyhIX6k9Mtr3VtxoPU6FmxV44MSEX/y/TSJG67OkAAYdrCUyBf9V9WGGejinKm/x3vj9CYCTmF5NV0cq2w==']],
  ['node_modules/electron-builder', ['26.18.1', 'sha512-uA3To9X/D4ozwP8k/o/MCfKi/xETyPV0FkhTaqdgIT679uexsQ8QFE+PhF8x6PY8W1jIJrw9/yadTuOWTpmAew==']],
  ['node_modules/tar', ['8.1.7', 'sha512-3UV/00hTZUoslA2syKZQlFlQwxNwy40Qcy3YCKBV3dOCkhbseSsF3GtTRXoFAoJXFtfm7QrBM0nkfj0CQED+AQ==']],
  ['node_modules/ws', ['8.23.2', 'sha512-k8Zc7HsqpROHbKpQHKLrwhmxCjtQjinQaM0+9KTmMvwl+kKvLKS3DZWvJYcBVcc1bRX0lo9T0zgVwmmclQ9V7g==']],
  ['node_modules/cross-spawn', ['7.1.2', 'sha512-8BPK2r+sKWC8sDinRwLwrFMq2lXTBBwzYYEB9LiCznfMurOi4FOvQflq3XOLGG+HPdMSVpe+k/s96+AtDEOgPg==']],
]);
assert.equal(pkg.version, '2.2.0');
assert.equal(lock.version, pkg.version);
assert.equal(lock.lockfileVersion, 3);
assert.equal(pkg.dependencies.multer, '2.5.0');
assert.equal(pkg.devDependencies['electron-builder'], '26.18.1');
assert.equal(pkg.overrides.tar, '8.1.7');
assert.equal(pkg.overrides.ws, '8.23.2');
for (const loc of ['node_modules/undici','node_modules/node-gyp/node_modules/undici','node_modules/electron-builder','node_modules/tar','node_modules/ws','node_modules/cross-spawn']) assert.equal(lock.packages[loc].dev, true, 'Build-only package became production: '+loc);
for (const group of ['dependencies', 'devDependencies']) {
  assert.deepEqual(lock.packages[''][group], pkg[group], 'Package roots must stay synchronized: ' + group);
}
for (const [loc, [version, integrity]] of wanted) {
  const dep = lock.packages[loc];
  assert.ok(dep, 'Missing dependency ' + loc);
  assert.equal(dep.version, version, 'Unexpected version for ' + loc);
  assert.equal(dep.integrity, integrity, 'Archive integrity changed for ' + loc);
  const name = loc.split('node_modules/').pop();
  assert.equal(dep.resolved, `https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`, 'Unexpected registry for ' + loc);
  assert.equal(Buffer.from(integrity.substring(7), 'base64').length, 64, 'Invalid SHA-512 digest for ' + loc);
}
for (const [loc, dep] of Object.entries(lock.packages)) {
  if (/\/node_modules\/(?:body-parser|multer|fast-uri|undici|electron-builder|tar|ws|cross-spawn)$/.test('/' + loc)) {
    assert.ok(wanted.has(loc), 'Unreviewed extra instance of vulnerable dependency: ' + loc);
  }
}
assert.equal(lock.packages['node_modules/express'].dependencies['body-parser'], '~1.20.5', 'Express-compatible fixed body-parser release must remain within its required range');
console.log('OK Beta82 security lock: nine reviewed lock entries, SHA-512, compatible Express 4.22.3, exact multer 2.5.0, no unreviewed duplicates.');

// These packages only belong to the development toolchain. Check all nested
// installations and final archive paths without using either affected matcher.
const {checkDistributionPath,checkBuildDirectory}=require('./check-packaged-integrity');
for(const [location,entry] of Object.entries(lock.packages)){
 if(/(?:^|\/)node_modules\/(?:glob|minimatch)$/.test(location))assert.equal(entry.dev,true,location);
}
for(const file of ['public/.env.production','lib/secret.key','node_modules/x/.npmrc','data/config.json','data/old.sqlite-wal',
 'community/bff/web-api.cjs','lib/../cache','public/scripts.js.map','lib/connections-key.bin','public/My-file.pem.','supabase/functions/index.ts']){
 assert.throws(()=>checkDistributionPath(file),/ALM_PACKAGED_PRIVATE_FILE/);
}
for(const file of ['community-config.json','data/database/metadata-full.sql.gz','lib/config-secrets.js','node_modules/sql.js/dist/sql-wasm.wasm'])
 assert.doesNotThrow(()=>checkDistributionPath(file));
assert.throws(()=>checkBuildDirectory('/build/{candidate}/output'),/ALM_BUILD_PATH_BRACES/);
console.log('OK builder isolation: dev-only matcher packages, unsafe paths and private payloads blocked.');
