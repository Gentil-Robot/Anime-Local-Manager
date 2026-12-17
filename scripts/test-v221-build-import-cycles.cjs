'use strict';
// Run every entrypoint in a fresh Node process to catch initialization-order
// regressions. None of these test cases launches a build, installer or network.
const assert=require('node:assert/strict');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
function isolated(code){
 const env={...process.env};
 delete env.GITHUB_ACTIONS;
 delete env.ALM_INSTALLER_TEST_DISPOSABLE;
 delete env.ALM_VERIFY_PREVIOUS_RELEASE;
 const r=spawnSync(process.execPath,['-e',code],{cwd:root,env,encoding:'utf8',timeout:15000});
 assert.ifError(r.error);
 assert.equal(r.status,0,r.stderr||r.stdout);
}
for (const order of ['orchestrator','compatibility']) {
 isolated(`
 const assert=require('node:assert/strict');
 const cli='./scripts/build-windows-retry', tools='./scripts/windows-build-tools', release='./scripts/release-windows';
 if('${order}'==='orchestrator'){
  assert.equal(typeof require(release).releaseWindows,'function');
  assert.equal(require.cache[require.resolve(cli)],undefined,'orchestrator must not load its CLI');
 }else{
  require(cli);
  assert.equal(require.cache[require.resolve(release)],undefined,'importing compatibility CLI must not initialize release');
 }
 const helpers=require(tools);
 assert.equal(require(cli),helpers);
 for(const key of ['buildCommand','runWithRetry','launch'])assert.equal(typeof helpers[key],'function');
 assert.equal(typeof require(release).releaseWindows,'function');
 `);
}
for(const order of ['upgrade','smoke']){
 isolated(`
 const assert=require('node:assert/strict');
 const smoke='./scripts/smoke-windows',upgrade='./scripts/previous-release-upgrade.cjs',proof='./scripts/windows-smoke-proof';
 if('${order}'==='upgrade'){
  require(upgrade);
  assert.equal(require.cache[require.resolve(smoke)],undefined,'upgrade must not load the smoke orchestrator');
 }else{
  require(smoke);
  assert.equal(require.cache[require.resolve(upgrade)],undefined,'smoke must only load upgrade on demand');
 }
 const shared=require(proof),s=require(smoke),u=require(upgrade);
 assert.equal(s.smokeEnvironment,shared.smokeEnvironment);
 assert.equal(s.validateProof,shared.validateProof);
 const env=shared.smokeEnvironment('fixture','nonce',{Path:'fixture-path',NODE_OPTIONS:'--inspect',ALM_SESSION_TOKEN:'fictional-token'});
 assert.equal(env.NODE_OPTIONS,undefined);
 assert.equal(env.ALM_SESSION_TOKEN,undefined);
 assert.equal(env.ALM_RELEASE_NONCE,'nonce');
 assert.throws(()=>shared.validateProof({status:'passed'},{nonce:'wrong',phase:'verify',version:'2.2.1',expectedCount:30430,electron:'45.8.1'}),/absent ou incohérent/);
 (async()=>{await assert.rejects(u.verifyPreviousVersion(null,{}),/ALM_UPGRADE_DISPOSABLE_RUNNER_REQUIRED/);})().catch(error=>{console.error(error);process.exitCode=1;});
 `);
}
console.log('OK: independent Windows build/proof helpers, both import orders, compatibility exports, sanitized environment, invalid proof and disposable upgrade guard.');
