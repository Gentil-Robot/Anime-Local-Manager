'use strict';
// Native smoke of isolated 2.2.0 VM preview after packaging.
const fs=require('node:fs'),path=require('node:path');
const {verifyPreviousVersion}=require('./previous-release-upgrade.cjs');
const root=path.resolve(__dirname,'..'),dist=path.join(root,'dist');
if(process.platform!=='win32')throw Error('ALM_VM_TEST_WINDOWS_ONLY');
if(process.env.ALM_VM_PREVIEW_BUILD!=='1'||process.env.GITHUB_ACTIONS!=='true')throw Error('ALM_VM_TEST_DISPOSABLE_RUNNER_REQUIRED');
const reportFile=path.join(dist,'VM-TEST-REPORT.json');
const report=JSON.parse(fs.readFileSync(reportFile,'utf8'));
if(report.version!==(process.env.ALM_VM_PREVIEW_TARGET||'2.2.0')||report.notForProduction!==true)throw Error('ALM_VM_PREVIEW_METADATA');
(async()=>{
 const outcome=await require('./smoke-windows').smokeWindows({root,unpacked:path.join(dist,'win-unpacked'),
  installer:path.join(dist,report.filename),installerSmoke:true,verifyInstalled:verifyPreviousVersion});
 // The build Node pin and Electron embedded Node are deliberately independent.
const expectedNode='24.23.0';
 const expectedElectron=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).devDependencies.electron;
 for(const proof of [outcome.application,outcome.installer]){
  if(proof?.runtime?.node!==expectedNode||proof?.runtime?.electron!==expectedElectron)throw Error('ALM_VM_RUNTIME_MISMATCH');
  if(expectedElectron==='45.7.0'&&proof.runtime.chrome!=='156.0.8078.129')throw Error('ALM_VM_CHROMIUM_MISMATCH');
 }
 report.smoke=outcome;
 report.runtime=outcome.installer.runtime;
 report.status=outcome.installer?.status==='passed'&&outcome.updater?.status==='passed'&&outcome.previousVersion?.status==='passed'?'verified-vm-preview':'smoke-incomplete';
 fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');
 if(report.status!=='verified-vm-preview')throw Error('ALM_VM_PREVIEW_SMOKE_INCOMPLETE');
 console.log('OK '+report.version+' VM TEST: real NSIS installation, persistence, independent handoff, restart, backup and previous released installer profile compatibility.');
})().catch(e=>{console.error(e);process.exitCode=1;});
