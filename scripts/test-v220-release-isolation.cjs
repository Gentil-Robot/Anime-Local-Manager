'use strict';
// Independent static publication and preview isolation gate.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),yaml=require('js-yaml');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const source=yaml.load(read('.github/workflows/source-review.yml'));
const release=yaml.load(read('.github/workflows/windows-installer.yml'));
assert.equal(source.permissions.contents,'read');
assert(source.on.push.branches.includes('main'));
assert(source.on.pull_request.branches.includes('main'));
assert.deepEqual(release.permissions,{contents:'read'});
assert.deepEqual(Object.keys(release.on).sort(),['push','workflow_dispatch']);
assert.deepEqual(release.on.push,{branches:['release/v2.2.1']});
assert.equal(release.on.workflow_dispatch,null);
assert.deepEqual(Object.keys(release.jobs).sort(),['installer','update-helper']);
const allowedRef="github.ref == 'refs/heads/release/v2.2.1' && (github.event_name == 'workflow_dispatch' || github.event_name == 'push')";
for(const job of Object.values(release.jobs)){
 assert.equal(job.if,allowedRef);assert(!job.permissions||JSON.stringify(job.permissions)===JSON.stringify({contents:'read'}));
 for(const step of job.steps){
  if(step.uses){assert.match(step.uses,/^actions\/(?:checkout|setup-node|cache|upload-artifact)@[a-f0-9]{40}$/);if(step.uses.startsWith('actions/checkout@'))assert.equal(step.with['persist-credentials'],false);}
 }
}
assert.equal(release.jobs.installer.needs,'update-helper');
const distributionStep=release.jobs.installer.steps.find(s=>s.env?.ALM_DISTRIBUTION_VALIDATION==='1');
assert(distributionStep);assert.equal(distributionStep.env.ALM_INSTALLER_TEST_DISPOSABLE,'1');assert.equal(distributionStep.env.ALM_VERIFY_PREVIOUS_RELEASE,'1');
assert.match(distributionStep.run,/node scripts\/release-windows\.js --ci/);
const artifactStep=release.jobs.installer.steps.find(s=>s.with?.name?.startsWith('ALM-Windows-'));
assert(artifactStep);assert.equal(artifactStep.if,'success()');
assert(release.jobs.installer.steps.some(s=>s.run?.includes('ALM_DISTRIBUTION_APPROVAL_MISSING')));
assert(release.jobs.installer.steps.some(s=>s.run?.includes('ALM_DISTRIBUTION_VALIDATION_INCOMPLETE')));
for(const job of Object.values(source.jobs)){
 assert(!job.permissions||job.permissions.contents==='read');
 assert(!JSON.stringify(job).includes('secrets.'));
}
for(const job of ['vm-preview-installer','linux-preview']){
 const j=source.jobs[job];assert(j);
 for(const dep of ['verify','security-review','electron-lock-candidate'])assert(j.needs.includes(dep));
 assert(j.if.includes("github.base_ref == 'release/v2.2.0'"));
}
assert(!JSON.stringify(release).includes('secrets.'));
const policy=require('./public-source-policy.cjs');
const paths=JSON.parse(read('SOURCE-MANIFEST.json')).files.map(f=>f.path);
policy.checkPaths(paths);
for(const file of ['publish.ps1','scripts/publish.PS1','scripts/ops/export.sql','private/notes.txt',
 'docs/verification/run.log','docs/report.json','docs/security/rollback.sql','supabase/.temp/cache',
 'internal/notes.md','scripts/build.diff','data/profile.sqlite','data/archive.sql.gz','build/installer.exe',
 'scripts/secret.env.local','public/.env','scripts/../data/x','scripts/verification/trace.txt',
 'scripts/performance/old.txt','scripts/AGENTS.md','public/Claude outputs/plan.md','scripts/debug.patch']){
 assert.throws(()=>policy.checkPaths([file]),/ALM_PUBLIC_PATH_REJECTED/,file);
}
for(const file of ['scripts/verification-plan.json','docs/RELEASE-NOTES-V2.2.1.md','data/database/metadata-full.sql.gz',
 'supabase/migrations/20260101_schema.sql','scripts/test-release-v200.cjs']) assert(policy.isPublicPath(file),file);
assert(source.jobs.verify.steps.some(s=>s.run?.includes('node scripts/audit-publication.cjs')));
assert(read('scripts/audit-publication.cjs').includes('publicSource.checkIndex('));
assert(read('scripts/refresh-release-manifests.cjs').includes('public-source-policy.cjs'));
const candidate=JSON.parse(read('release-version.json'));
assert.equal(candidate.technicalVersion,'2.2.1');
assert.equal(candidate.previousValidatedVersion,'2.2.0');
assert.equal(candidate.releaseCandidate,true);
assert.match(read('main.js'),/releaseMetadata\.releaseCandidate===true/);
assert.match(read('scripts/prepare-metadata-release.js'),/ALM_CANDIDATE_VM_ONLY/);
assert(source.jobs.verify.steps.some(s=>s.run?.includes('npm audit --omit=dev --audit-level=low')));
const builder=read('scripts/build-v220-vm-preview.cjs');
// Both explicit review branches must be accepted by the actual builder guard,
// with all native review jobs restricted to same-repository pull requests.
const {assertV221PreviewContext}=require('./build-v220-vm-preview.cjs');
const previewContext={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'Gentil-Robot/Anime-Local-Manager',
 GITHUB_EVENT_NAME:'pull_request',GITHUB_BASE_REF:'release/v2.2.1',
 GITHUB_HEAD_REF:'feature/v2.2.1-integration',ALM_VM_PREVIEW_BUILD:'1'};
for(const branch of ['feature/v2.2.1-integration','feature/v2.2.1-combined-review']){
 assert.doesNotThrow(()=>assertV221PreviewContext({...previewContext,GITHUB_HEAD_REF:branch}));
 for(const name of ['v221-windows-native-review','v221-linux-native-review']){
  const job=source.jobs[name];
  assert(job.if.includes("github.event_name == 'pull_request'"));
  assert(job.if.includes("github.base_ref == 'release/v2.2.1'"));
  assert(job.if.includes("github.head_ref == '"+branch+"'"));
  assert(job.if.includes('github.event.pull_request.head.repo.full_name == github.repository'));
  assert(job.needs.includes('v221-dependency-candidate'));
 }
}
for(const key of Object.keys(previewContext)){
 assert.throws(()=>assertV221PreviewContext({...previewContext,[key]:'invalid'}),/ALM_V221_PREVIEW_CONTEXT_REQUIRED/,key);
}
assert.throws(()=>assertV221PreviewContext({...previewContext,ALM_DISTRIBUTION_VALIDATION:'1'}),/ALM_V221_PREVIEW_CONTEXT_REQUIRED/);
assert.match(builder,/if\(target==='2\.2\.1'\)assertV221PreviewContext\(process\.env\)/);
assert.match(builder,/ALM_PREVIEW_HOOK_COUNT/);
assert.match(builder,/pkg\.build\.appId='fr\.gentilrobot\.animelocalmanager\.vmtest'/);
assert.match(builder,/pkg\.name='anime-local-manager-vm-test'/);
assert.match(builder,/'--publish','never'/);
assert.match(builder,/if\(removeMaintenance\)\{app\.quit\(\);return;\}/);
assert.match(read('scripts/v220-smoke-linux.cjs'),/assert\.equal\(process\.env\.GITHUB_ACTIONS,'true'\)/);
// Exercise the real staging guard against wrong branch, context and resume,
// and verify the conversion never mutates the source candidate or its manifest.
const R=require('./release-windows'),U=require('./release-utils'),{REQUIRED,checkSource}=require('./check-source-files');
const env={GITHUB_ACTIONS:'true',RUNNER_OS:'Windows',GITHUB_REPOSITORY:'Gentil-Robot/Anime-Local-Manager',GITHUB_REF:'refs/heads/release/v2.2.1',
 GITHUB_WORKFLOW_REF:'Gentil-Robot/Anime-Local-Manager/.github/workflows/windows-installer.yml@refs/heads/release/v2.2.1',
 GITHUB_EVENT_NAME:'push',GITHUB_SHA:'a'.repeat(40),ALM_DISTRIBUTION_VALIDATION:'1',ALM_INSTALLER_TEST_DISPOSABLE:'1',ALM_VERIFY_PREVIOUS_RELEASE:'1'};
const options={env,platform:'win32',installerSmoke:true};
const {upgradeSource}=require('./previous-release-upgrade.cjs');
const upgrade={version:'2.2.1',upgradeInstaller:'candidate.exe',expectedExeSha256:'a'.repeat(64),expectedAsarSha256:'b'.repeat(64)};
const vmEnv={...previewContext,ALM_INSTALLER_TEST_DISPOSABLE:'1',ALM_VM_PREVIEW_TARGET:'2.2.1'};
assert.equal(upgradeSource(null,upgrade,env).version,'2.2.0');
assert.equal(upgradeSource('vm.exe',{version:'2.2.1'},vmEnv).version,'2.2.0');
assert.throws(()=>upgradeSource(null,upgrade,vmEnv),/ALM_UPGRADE_DISTRIBUTION_REQUIRED/);
assert.throws(()=>upgradeSource(null,upgrade,{...env,ALM_VM_PREVIEW_BUILD:'1'}),/ALM_UPGRADE_DISTRIBUTION_REQUIRED/);
assert.throws(()=>upgradeSource(null,upgrade,{...env,GITHUB_REF:'refs/heads/release/v2.2.0'}),/ALM_UPGRADE_DISTRIBUTION_REQUIRED/);
assert.throws(()=>upgradeSource(null,{...upgrade,expectedExeSha256:''},env),/ALM_UPGRADE_EXPECTED_HASHES_REQUIRED/);
assert.throws(()=>upgradeSource(null,{...upgrade,version:'2.2.0'},env),/ALM_UPGRADE_TARGET_MISMATCH/);
assert.equal(R.assertDistributionContext(options).commit,env.GITHUB_SHA);
for(const [key,value] of Object.entries(env))assert.throws(()=>R.assertDistributionContext({...options,env:{...env,[key]:'invalid'}}),/ALM_DISTRIBUTION_CONTEXT_REQUIRED/,key);
assert.throws(()=>R.assertDistributionContext({...options,platform:'linux'}),/ALM_DISTRIBUTION_CONTEXT_REQUIRED/);
assert.throws(()=>R.assertDistributionContext({...options,installerSmoke:false}),/ALM_DISTRIBUTION_CONTEXT_REQUIRED/);
assert.throws(()=>R.assertDistributionContext({...options,resume:true}),/ALM_DISTRIBUTION_CONTEXT_REQUIRED/);
const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'alm-distribution-gate-'));
try{
 const original=path.join(temp,'source'),stage=path.join(temp,'stage');
 const names=new Set([...REQUIRED,'public/release-version.js','community/site/release-version.js','community/site/release-manifest.json']);
 function write(name,data){const file=path.join(original,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data);}
 for(const name of names)write(name,'fixture '+name);
 for(const name of ['package.json','release-version.json','public/release-version.js','community/site/release-version.js'])write(name,read(name));
 const entry=name=>({path:name,bytes:fs.statSync(path.join(original,name)).size,sha256:U.fileHash(path.join(original,name))});
 const siteEntry=entry('community/site/release-version.js');write('community/site/release-manifest.json',JSON.stringify({files:[{...siteEntry,path:'release-version.js'}]}));
 write('SOURCE-MANIFEST.json',JSON.stringify({schema:1,files:[...names].map(entry)}));
 const originalHash=U.fileHash(path.join(original,'SOURCE-MANIFEST.json'));
 fs.cpSync(original,stage,{recursive:true});
 assert.throws(()=>R.prepareDistributionCandidate(original,original,options),/ALM_DISTRIBUTION_STAGE_REQUIRED/);
 assert.throws(()=>R.prepareDistributionCandidate(original,stage,{...options,env:{...env,GITHUB_REF:'refs/heads/main'}}),/ALM_DISTRIBUTION_CONTEXT_REQUIRED/);
 const proof=R.prepareDistributionCandidate(original,stage,options);
 assert.equal(proof.status,'approved-staging');assert.notEqual(proof.originalMetadataSha256,proof.stagedMetadataSha256);assert(checkSource(stage).ok);
 assert.equal(JSON.parse(fs.readFileSync(path.join(stage,'release-version.json'),'utf8')).releaseCandidate,false);
 assert.equal(JSON.parse(fs.readFileSync(path.join(original,'release-version.json'),'utf8')).releaseCandidate,true);
 assert.equal(U.fileHash(path.join(original,'SOURCE-MANIFEST.json')),originalHash);assert(checkSource(original).ok);
 assert.match(fs.readFileSync(path.join(stage,'public/release-version.js'),'utf8'),/"releaseCandidate":false/);
 assert.equal(fs.readFileSync(path.join(stage,'public/release-version.js'),'utf8'),fs.readFileSync(path.join(stage,'community/site/release-version.js'),'utf8'));
 assert.throws(()=>R.prepareDistributionCandidate(original,stage,options),/ALM_DISTRIBUTION_STAGE_INTEGRITY/);
}finally{fs.rmSync(temp,{recursive:true,force:true});}
const windowsRelease=read('scripts/release-windows.js');
assert(windowsRelease.indexOf("await step('audit'")<windowsRelease.indexOf("await step('verification'"));
assert(windowsRelease.indexOf("await step('verification'")<windowsRelease.indexOf('if(distribution){report.distribution=prepareDistributionCandidate'));
assert(windowsRelease.includes('ALM_RUNTIME_DISTRIBUTION_BLOCKED'));
assert(windowsRelease.indexOf('ALM_RUNTIME_DISTRIBUTION_BLOCKED')<windowsRelease.indexOf('if(distribution){report.distribution=prepareDistributionCandidate'));
// The embedded Node floor is now mandatory for *all* review and distribution runs.
const runtimeReview=read('scripts/test-v220-runtime-security.cjs');
assert(runtimeReview.includes("assert(floor(runtime.node),'ALM_RUNTIME_RELEASE_HOLD:"));
assert(runtimeReview.includes("assert.equal(runtime.node,'24.24.0')"));
console.log('OK release isolation: read-only CI, branch-limited validation, no automatic publication, isolated preview and verified distribution staging.');
