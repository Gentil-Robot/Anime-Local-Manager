'use strict';
const {execFile}=require('node:child_process');
// Fixed PowerShell code; untrusted paths are data, never interpolated into code.
const SCRIPT="$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $env:PSModulePath=[IO.Path]::Combine($PSHOME,'Modules'); Import-Module ([IO.Path]::Combine($PSHOME,'Modules','Microsoft.PowerShell.Security','Microsoft.PowerShell.Security.psd1')) -ErrorAction Stop; $p=[IO.Path]::GetFullPath($env:ALM_SIGNATURE_FILE); $s=Get-AuthenticodeSignature -LiteralPath $p; $result=@{status=[string]$s.Status;thumbprint=[string]$s.SignerCertificate.Thumbprint}; [Console]::Out.WriteLine(($result | ConvertTo-Json -Compress))";
function readSignature(file,run=execFile){
 // PowerShell 7 and Windows PowerShell may have incompatible Security modules.
 // Use the Windows-supplied executable and module tree, even when started from pwsh.
 const env={...process.env,ALM_SIGNATURE_FILE:file};
 for(const k of Object.keys(env))if(k.toLowerCase()==='psmodulepath')delete env[k];
 const exe=process.platform==='win32'?require('node:path').join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'):'powershell.exe';
 return new Promise((resolve,reject)=>run(exe,['-NoLogo','-NoProfile','-NonInteractive','-Command',SCRIPT],
  {windowsHide:true,timeout:30000,maxBuffer:65536,env},
  (error,out)=>{
   if(error)return reject(Error('ALM_UPDATE_SIGNATURE_CHECK'));
   try{
    const result=JSON.parse(String(out).trim());
    if(!result||typeof result.status!=='string')throw Error('missing');
    resolve(result);
   }catch{reject(Error('ALM_UPDATE_SIGNATURE_CHECK'));}
  }));
}
function assertSignature(incoming,current,{requireSigned=false,thumbprint=''}={}){
 const pinned=String(thumbprint||'').replace(/\s/g,'').toUpperCase(),old=String(current?.thumbprint||'').toUpperCase(),next=String(incoming?.thumbprint||'').toUpperCase();
 if(incoming?.status!=='Valid'&&incoming?.status!=='NotSigned')throw Error('ALM_UPDATE_SIGNATURE_INVALID');
 if(current?.status==='Valid'&&(!old||incoming.status!=='Valid'||next!==old))throw Error('ALM_UPDATE_SIGNATURE_PUBLISHER');
 if((requireSigned||pinned)&&incoming?.status!=='Valid')throw Error('ALM_UPDATE_SIGNATURE_REQUIRED');
 if(pinned&&next!==pinned)throw Error('ALM_UPDATE_SIGNATURE_PUBLISHER');
 return {signed:incoming.status==='Valid',thumbprint:next};
}
async function verifySignature(file,target,options={}){const incoming=await readSignature(file,options.run),current=await readSignature(target,options.run);return assertSignature(incoming,current,options);}
module.exports={readSignature,assertSignature,verifySignature,SCRIPT};
