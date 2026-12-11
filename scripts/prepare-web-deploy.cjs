'use strict';
// A separate allowlisted staging directory for Vercel CLI OR explicit API file uploads.
// Never upload the repository root or the internal release manifests.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'..');
const rootFile=/^(?:[a-z0-9][a-z0-9-]*\.(?:html|css|js)|community-config\.json|THIRD-PARTY-NOTICES\.txt|vercel\.json)$/i;
const assetFile=/^[a-z0-9][a-z0-9._-]*\.(?:png|webp|jpe?g|gif|svg|ico|avif|woff2?|ttf|otf)$/i;
const assetDirectory=/^[a-z0-9][a-z0-9_-]*$/i;
const allowedConfigKeys=new Set(['url','publishableKey','publicEndpoint','captchaSiteKey']);
function stage(source,destination){
 const src=path.resolve(source),out=path.resolve(destination);
 if(src===out||out.startsWith(src+path.sep)||src.startsWith(out+path.sep))throw Error('Use an isolated staging directory');
 if(!fs.existsSync(out))fs.mkdirSync(out,{recursive:true});
 if(fs.readdirSync(out).length!==0)throw Error('Staging directory must be empty');
 for(const name of ['index.html','compte.html','confirmation.html','web-client.js','community-config.json','vercel.json','THIRD-PARTY-NOTICES.txt']){
  const entry=fs.lstatSync(path.join(src,name));if(!entry.isFile()||entry.isSymbolicLink())throw Error('Invalid required web file: '+name);
 }
 const cfg=JSON.parse(fs.readFileSync(path.join(src,'community-config.json'),'utf8'));
 if(Object.keys(cfg).some(k=>!allowedConfigKeys.has(k))||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(cfg.url)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(cfg.publishableKey))throw Error('Invalid public configuration');
 if(cfg.publicEndpoint&&(!String(cfg.publicEndpoint).startsWith(cfg.url+'/functions/v1/')))throw Error('Invalid public endpoint');
 const copied=[];
 function copy(relative){
  const from=path.join(src,relative),to=path.join(out,relative);
  if(!fs.lstatSync(from).isFile())throw Error('Non-regular file: '+relative);
  fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);copied.push(relative.split(path.sep).join('/'));
 }
 function assets(relative){
  for(const entry of fs.readdirSync(path.join(src,relative),{withFileTypes:true})){
   const next=path.join(relative,entry.name);
   if(entry.isSymbolicLink())throw Error('Symlink forbidden: '+next);
   if(entry.isDirectory()&&assetDirectory.test(entry.name))assets(next);
   else if(entry.isFile()&&assetFile.test(entry.name))copy(next);
  }
 }
 for(const entry of fs.readdirSync(src,{withFileTypes:true})){
  if(entry.isSymbolicLink())throw Error('Symlink forbidden: '+entry.name);
  if(entry.isFile()&&rootFile.test(entry.name))copy(entry.name);
  if(entry.isDirectory()&&entry.name==='assets')assets(entry.name);
  if(entry.isDirectory()&&entry.name==='api'){
   for(const fn of fs.readdirSync(path.join(src,'api'),{withFileTypes:true})){
    if(fn.isSymbolicLink()||!fn.isFile()||fn.name!=='visitor-locale.js')throw Error('Unreviewed API file: '+fn.name);
    copy(path.join('api',fn.name));
   }
  }
 }
 return copied.sort();
}
if(require.main===module){
 const source=process.argv[2]||path.join(root,'community/site');
 const destination=process.argv[3]||fs.mkdtempSync(path.join(os.tmpdir(),'alm-web-stage-'));
 try{const files=stage(source,destination);console.log('Public staging only: '+files.length+' files at '+path.resolve(destination));}
 catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={stage};
