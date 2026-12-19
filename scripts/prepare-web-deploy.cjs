'use strict';
// A separate allowlisted staging directory for Vercel CLI OR explicit API file uploads.
// Never upload the repository root or the internal release manifests.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'..');
const rootFile=/^(?:[a-z0-9][a-z0-9-]*\.(?:html|css|js)|community-config\.json|THIRD-PARTY-NOTICES\.txt|vercel\.json)$/i;
const assetFile=/^[a-z0-9][a-z0-9._-]*\.(?:png|webp|jpe?g|gif|svg|ico|avif|woff2?|ttf|otf)$/i;
const assetDirectory=/^[a-z0-9][a-z0-9_-]*$/i;
const allowedConfigKeys=new Set(['url','publishableKey','publicEndpoint','captchaSiteKey']);
const {createHash}=require('node:crypto');
// The build can regenerate the site manifest, so it alone must not grant
// permission to publish an additional script, page or asset.
const approved=new Set(require('../SOURCE-MANIFEST.json').files
 .filter(f=>f.path.startsWith('community/site/')).map(f=>f.path.slice('community/site/'.length)));
function readRegular(file) {
 const stat=fs.lstatSync(file);
 if(!stat.isFile()||stat.nlink!==1)throw Error('Non-regular or linked web file');
 return fs.readFileSync(file);
}
function inspectConfig(bytes){
 const cfg=JSON.parse(bytes.toString('utf8'));
 if(!cfg||typeof cfg!=='object'||Array.isArray(cfg)||Object.keys(cfg).some(k=>!allowedConfigKeys.has(k)||typeof cfg[k]!=='string')
   ||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(cfg.url)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(cfg.publishableKey)
   ||(cfg.captchaSiteKey!==undefined&&(!/^[a-zA-Z0-9_-]{1,48}$/.test(cfg.captchaSiteKey)||/^(sb_secret_|re_|vercel_blob_rw_)/i.test(cfg.captchaSiteKey))))
  throw Error('Invalid public configuration');
 if(cfg.publicEndpoint!==undefined&&cfg.publicEndpoint!==cfg.url+'/functions/v1/alm-public')throw Error('Invalid public endpoint');
 // Reject duplicate fields and unexpected bytes hidden by JSON.parse.
 if(bytes.toString('utf8').replace(/[ \n\r\t]/g,'')!==JSON.stringify(cfg))throw Error('Ambiguous public configuration');
}
function stage(source,destination){
 const src=path.resolve(source),out=path.resolve(destination);
 if(!fs.lstatSync(src).isDirectory())throw Error('Invalid site directory');
 if(!fs.existsSync(out))fs.mkdirSync(out,{recursive:true});
 if(!fs.lstatSync(out).isDirectory())throw Error('Invalid staging directory');
 const a=fs.realpathSync(src),b=fs.realpathSync(out);
 if(a===b||b.startsWith(a+path.sep)||a.startsWith(b+path.sep))throw Error('Use an isolated staging directory');
 if(fs.readdirSync(out).length!==0)throw Error('Staging directory must be empty');
 const required=['index.html','compte.html','confirmation.html','web-client.js','community-config.json','vercel.json','THIRD-PARTY-NOTICES.txt'];
 const manifest=JSON.parse(readRegular(path.join(src,'release-manifest.json')).toString('utf8'));
 if(manifest.schema!==1||!Array.isArray(manifest.files))throw Error('Invalid site manifest');
 const index=new Map(manifest.files.map(e=>[e.path,e]));
 if(index.size!==manifest.files.length)throw Error('Duplicate site manifest entry');
 const pending=new Map();
 function plan(relative){
  if(!approved.has(relative)&&relative!=='api/visitor-locale.js')throw Error('Unreviewed web file: '+relative);
  const bytes=readRegular(path.join(src,relative));
  if(relative==='community-config.json')inspectConfig(bytes);
  const spec=index.get(relative);
  if(!spec||bytes.length!==spec.bytes||createHash('sha256').update(bytes).digest('hex')!==spec.sha256)throw Error('Web file integrity mismatch: '+relative);
  if(/\.(?:js|json|html|css|txt)$/i.test(relative)&&/(?:sb_secret_[a-zA-Z0-9_-]{18,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|vercel_blob_rw_[A-Za-z0-9_-]{12,}|re_[A-Za-z0-9]{30,})/.test(bytes.toString('utf8')))throw Error('Private value in web file: '+relative);
  pending.set(relative,bytes);
 }
 function visit(directory=''){
  for(const entry of fs.readdirSync(path.join(src,directory),{withFileTypes:true})){
   const relative=directory?directory+'/'+entry.name:entry.name;
   if(entry.isSymbolicLink())throw Error('Symlink forbidden: '+relative);
   if(directory==='api'){
    if(!entry.isFile()||entry.name!=='visitor-locale.js')throw Error('Unreviewed API file');
    plan(relative);
   }else if(entry.isDirectory()){
    if(!directory?['assets','api'].includes(entry.name):assetDirectory.test(entry.name))visit(relative);
   }else if(entry.isFile()&&(directory?assetFile:rootFile).test(entry.name))plan(relative);
  }
 }
 visit();
 for(const name of required)if(!pending.has(name))throw Error('Missing required web file: '+name);
 for(const name of index.keys())if(approved.has(name)&&name!=='.vercelignore'&&name!=='release-manifest.json'&&!pending.has(name))throw Error('Missing approved web file: '+name);
 // Validate every byte before creating files. Copy only the bytes just checked.
 for(const [relative,bytes] of pending){
  const to=path.join(out,relative);
  fs.mkdirSync(path.dirname(to),{recursive:true});
  fs.writeFileSync(to,bytes,{flag:'wx'});
 }
 return [...pending.keys()].sort();
}
if(require.main===module){
 const source=process.argv[2]||path.join(root,'community/site');
 const destination=process.argv[3]||fs.mkdtempSync(path.join(os.tmpdir(),'alm-web-stage-'));
 try{const files=stage(source,destination);console.log('Public staging only: '+files.length+' files at '+path.resolve(destination));}
 catch(error){console.error(error.message);process.exitCode=1;}
}
module.exports={stage};
