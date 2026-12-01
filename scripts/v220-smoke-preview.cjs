'use strict';
// Native smoke of isolated 2.2.0 VM preview after packaging.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {runCommand,atomicJson,fileHash}=require('./release-utils');
const {smokeEnvironment,validateProof}=require('./smoke-windows');
const root=path.resolve(__dirname,'..'),dist=path.join(root,'dist');
if(process.platform!=='win32')throw Error('ALM_VM_TEST_WINDOWS_ONLY');
if(process.env.ALM_VM_PREVIEW_BUILD!=='1'||process.env.GITHUB_ACTIONS!=='true')throw Error('ALM_VM_TEST_DISPOSABLE_RUNNER_REQUIRED');
const reportFile=path.join(dist,'VM-TEST-REPORT.json');
const report=JSON.parse(fs.readFileSync(reportFile,'utf8'));
if(report.version!=='2.2.0'||report.notForProduction!==true)throw Error('ALM_VM_PREVIEW_METADATA');
// Cross-version compatibility uses the released binary and a disposable fixture,
// never the real user's profile. Both installed applications keep separate identities.
const previousRelease=Object.freeze({
 version:'2.1.3',electron:'45.3.3',expectedCount:30430,bytes:363697627,
 sha256:'22d8b1c17aaf6be232ea37bfc253ca3c4727170fb6b2ee1e11dc7afe65debbc4',
 url:'https://github.com/Gentil-Robot/Anime-Local-Manager/releases/download/v2.1.3/Anime-Local-Manager-2.1.3-Setup-x64.exe'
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
async function verifyPreviousVersion(installedExe,options){
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.ALM_INSTALLER_TEST_DISPOSABLE!=='1')throw Error('ALM_UPGRADE_DISPOSABLE_RUNNER_REQUIRED');
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'alm-v213-installer-')),profile=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'alm-release-'))),nonce=crypto.randomBytes(32).toString('hex');
 const oldInstaller=path.join(temporary,'previous.exe'),installDir=path.join(temporary,'installed'),proofFile=path.join(profile,'smoke-result.json');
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
  const first=await phase(installedExe,options.version,options.electron,options.expectedCount,'verify');
  assert.deepEqual(fixtureSnapshot(profile,nonce),before,'Existing library changed during first upgrade launch');
  const second=await phase(installedExe,options.version,options.electron,options.expectedCount,'verify');
  assert.deepEqual(fixtureSnapshot(profile,nonce),before,'Existing library changed after candidate restart');
  if(legacyHash)assert.equal(fileHash(oldLegacy),legacyHash,'Legacy database was modified');
  else assert(!fs.existsSync(oldLegacy),'Native candidate created a legacy database');
  const result={status:'passed',from:previousRelease.version,to:options.version,previousInstallerSha256:previousRelease.sha256,realInstallers:true,isolatedProfile:true,launches:4,libraryCount:1,notes:true,score:true,progress:true,backup:first.backup&&second.backup,sqliteIntegrity:true,legacyUnchanged:true,productionIdentityReplacement:false};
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
(async()=>{
 const outcome=await require('./smoke-windows').smokeWindows({root,unpacked:path.join(dist,'win-unpacked'),
  installer:path.join(dist,report.filename),installerSmoke:true,verifyInstalled:verifyPreviousVersion});
 const expectedNode=fs.readFileSync(path.join(root,'.node-version'),'utf8').trim();
 const expectedElectron=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).devDependencies.electron;
 for(const proof of [outcome.application,outcome.installer]){
  if(proof?.runtime?.node!==expectedNode||proof?.runtime?.electron!==expectedElectron)throw Error('ALM_VM_RUNTIME_MISMATCH');
  if(expectedElectron==='45.5.0'&&proof.runtime.chrome!=='156.0.8078.109')throw Error('ALM_VM_CHROMIUM_MISMATCH');
 }
 report.smoke=outcome;
 report.runtime=outcome.installer.runtime;
 report.status=outcome.installer?.status==='passed'&&outcome.updater?.status==='passed'&&outcome.previousVersion?.status==='passed'?'verified-vm-preview':'smoke-incomplete';
 fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');
 if(report.status!=='verified-vm-preview')throw Error('ALM_VM_PREVIEW_SMOKE_INCOMPLETE');
 console.log('OK 2.2.0 VM TEST: real NSIS installation, persistence, independent handoff, restart, backup and previous released installer profile compatibility.');
})().catch(e=>{console.error(e);process.exitCode=1;});
