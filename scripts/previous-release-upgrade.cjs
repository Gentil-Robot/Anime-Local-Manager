'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {runCommand,atomicJson,fileHash}=require('./release-utils');
const {smokeEnvironment,validateProof}=require('./windows-smoke-proof');
// Cross-version compatibility uses the released binary and a disposable fixture,
// never the real user's profile. Preview uses separate identities; distribution
// explicitly installs the new binary over the previous installation.
const previousV220=Object.freeze({
 version:'2.2.0',electron:'45.5.0',expectedCount:30430,bytes:363924395,
 sha256:'6b4f7743a4af32aad895d2391a89d13addb7f65cf4bd92a75a328aba59ef6244',
 url:'https://github.com/Gentil-Robot/Anime-Local-Manager/releases/download/v2.2.0/Anime-Local-Manager-2.2.0-Setup-x64.exe'
});
function fixtureSnapshot(profile,nonce){
 const {DatabaseSync}=require('node:sqlite'),directory=path.join(profile,'data');
 const names=['collection.sqlite','catalogue.sqlite','caches.sqlite'];
 for(const name of names){
  const filename=path.join(directory,name);assert(fs.statSync(filename).isFile());
  const db=new DatabaseSync(filename,{readOnly:true});try{assert.equal(Object.values(db.prepare('PRAGMA quick_check').get())[0],'ok',name);}finally{db.close();}
 }
 const db=new DatabaseSync(path.join(directory,names[0]),{readOnly:true});
 try{
  const rows=db.prepare('SELECT data FROM animes ORDER BY id').all().map(row=>JSON.parse(row.data));
  assert.equal(rows.length,1);const item=rows[0];assert(Number.isSafeInteger(Number(item.id))&&Number(item.id)>0);
  assert.equal(Number(item.malId),28907);assert.equal(Number(item.score),8);assert.equal(Number(item.episodesSeen),3);
  assert.equal(item.status,'Watching');assert.equal(item.notes,'ALM release smoke '+nonce);
  return {id:Number(item.id),malId:Number(item.malId),score:Number(item.score),episodesSeen:Number(item.episodesSeen),status:item.status,notes:item.notes};
 }finally{db.close();}
}
function upgradeSource(installedExe,options,env=process.env){
 if(env.GITHUB_ACTIONS!=='true'||env.ALM_INSTALLER_TEST_DISPOSABLE!=='1')throw Error('ALM_UPGRADE_DISPOSABLE_RUNNER_REQUIRED');
 if(options.version!=='2.2.1')throw Error('ALM_UPGRADE_TARGET_MISMATCH');
 if(options.upgradeInstaller){
  const branch='refs/heads/release/v2.2.1';
  const repo='gentil-robot/anime-local-manager';
  if(installedExe!==null||env.ALM_DISTRIBUTION_VALIDATION!=='1'||env.ALM_VERIFY_PREVIOUS_RELEASE!=='1'||
     env.ALM_VM_PREVIEW_BUILD||env.ALM_VM_PREVIEW_TARGET||env.RUNNER_OS!=='Windows'||
     String(env.GITHUB_REPOSITORY||'').toLowerCase()!==repo||env.GITHUB_REF!==branch||
     String(env.GITHUB_WORKFLOW_REF||'').toLowerCase()!==repo+'/.github/workflows/windows-installer.yml@'+branch||
     !['push','workflow_dispatch'].includes(env.GITHUB_EVENT_NAME)||!/^[a-f0-9]{40}$/.test(env.GITHUB_SHA||''))throw Error('ALM_UPGRADE_DISTRIBUTION_REQUIRED');
  if(![options.expectedAsarSha256,options.expectedExeSha256].every(hash=>/^[a-f0-9]{64}$/.test(hash||'')))throw Error('ALM_UPGRADE_EXPECTED_HASHES_REQUIRED');
 }else{
  if(!installedExe||env.ALM_VM_PREVIEW_TARGET!=='2.2.1'||env.ALM_VERIFY_PREVIOUS_RELEASE==='1')throw Error('ALM_V221_PREVIOUS_PREVIEW_REQUIRED');
  require('./build-v220-vm-preview.cjs').assertV221PreviewContext(env);
 }
 return previousV220;
}
async function verifyPreviousVersion(installedExe,options){
 const previousRelease=upgradeSource(installedExe,options);
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'alm-previous-installer-')),profile=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'alm-release-'))),nonce=crypto.randomBytes(32).toString('hex');
 const oldInstaller=path.join(temporary,'previous.exe'),installDir=path.join(temporary,'installed'),proofFile=path.join(profile,'smoke-result.json');
 const replace=Boolean(options.upgradeInstaller);
 let installed=false;
 const exec=async(command,args,opts={})=>{const result=await runCommand(command,args,{timeoutMs:180000,...opts});if(result.code!==0)throw Error('ALM_UPGRADE_COMMAND_FAILED '+command+' '+(result.output||'').slice(-2000));return result;};
 const phase=async(executable,version,electron,expectedCount,mode)=>{
  atomicJson(path.join(profile,'.alm-release-test.json'),{nonce,phase:mode,expectedCount});
  fs.rmSync(proofFile,{force:true});
  await exec(executable,['--enable-logging=file','--log-file='+path.join(profile,'chromium-'+version+'-'+mode+'.log')],{cwd:path.dirname(executable),env:{...smokeEnvironment(profile,nonce),ALM_SQLJS_ONLY:'0'}});
  return validateProof(JSON.parse(fs.readFileSync(proofFile,'utf8')),{nonce,phase:mode,version,electron,expectedCount});
 };
 try{
  await exec('curl.exe',['--fail','--silent','--show-error','--location','--proto','=https','--proto-redir','=https','--retry','2','--max-time','240','--output',oldInstaller,previousRelease.url],{timeoutMs:300000});
  assert.equal(fs.statSync(oldInstaller).size,previousRelease.bytes,'Unexpected previous installer size');
  assert.equal(fileHash(oldInstaller),previousRelease.sha256,'Unexpected previous installer SHA-256');
  fs.mkdirSync(installDir);
  await exec(oldInstaller,['/S','/D='+installDir],{windowsVerbatimArguments:true});installed=true;
  const oldExe=path.join(installDir,'Anime Local Manager.exe');
  await phase(oldExe,previousRelease.version,previousRelease.electron,previousRelease.expectedCount,'seed');
  await phase(oldExe,previousRelease.version,previousRelease.electron,previousRelease.expectedCount,'verify');
  const before=fixtureSnapshot(profile,nonce);
  const oldLegacy=path.join(profile,'data','animes.sqlite'),legacyHash=fs.existsSync(oldLegacy)?fileHash(oldLegacy):null;
  let candidateExe=installedExe;
  if(replace){
   // The production appId/executable identity is verified by smokeWindows.
   // Install the candidate over the real 2.2.0 installation, not into a fresh dir.
   await exec(options.upgradeInstaller,['/S','/D='+installDir],{windowsVerbatimArguments:true});
   candidateExe=oldExe;
   assert.equal(fileHash(candidateExe),options.expectedExeSha256,'In-place upgrade executable does not match the candidate');
   assert.equal(fileHash(path.join(installDir,'resources/app.asar')),options.expectedAsarSha256,'In-place upgrade ASAR does not match the candidate');
  }
  const first=await phase(candidateExe,options.version,options.electron,options.expectedCount,'verify');
  assert.deepEqual(fixtureSnapshot(profile,nonce),before,'Existing library changed during first upgrade launch');
  const second=await phase(candidateExe,options.version,options.electron,options.expectedCount,'verify');
  assert.deepEqual(fixtureSnapshot(profile,nonce),before,'Existing library changed after candidate restart');
  if(legacyHash)assert.equal(fileHash(oldLegacy),legacyHash,'Legacy database was modified');
  else assert(!fs.existsSync(oldLegacy),'Native candidate created a legacy database');
  const result={status:'passed',from:previousRelease.version,to:options.version,previousInstallerSha256:previousRelease.sha256,realInstallers:true,isolatedProfile:true,launches:4,libraryCount:1,notes:true,score:true,progress:true,backup:first.backup&&second.backup,sqliteIntegrity:true,legacyUnchanged:true,productionIdentityReplacement:replace};
  console.log('ALM_PREVIOUS_VERSION_UPGRADE '+JSON.stringify(result));return result;
 }finally{
  try{
   if(fs.existsSync(installDir)){
    const uninstall=fs.readdirSync(installDir).filter(name=>/^Uninstall.*\.exe$/i.test(name));
    if(installed||uninstall.length){assert.equal(uninstall.length,1);await exec(path.join(installDir,uninstall[0]),['/S'],{timeoutMs:120000});}
   }
  }finally{fs.rmSync(temporary,{recursive:true,force:true,maxRetries:10,retryDelay:500});fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:500});}
 }
}
module.exports={verifyPreviousVersion,upgradeSource};
