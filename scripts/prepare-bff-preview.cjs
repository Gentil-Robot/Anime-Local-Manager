'use strict';
// LOCAL OFFLINE FIXTURE ONLY. Never deploy this directory or pass it to the
// existing production staging workflow. The legacy site is untouched.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {stage}=require('./prepare-web-deploy.cjs');
const root=path.resolve(__dirname,'..');
function prepare(destination){
 const out=path.resolve(destination);
 stage(path.join(root,'community/site'),out);
 const result=require('esbuild').buildSync({absWorkingDir:root,entryPoints:['community/bff/web-client-entry.cjs'],bundle:true,metafile:true,platform:'browser',format:'iife',target:['chrome120','firefox120'],minify:true,write:false});
 const expected=new Set(['community/bff/community-contract.cjs','community/bff/browser-auth-transport.cjs','community/bff/web-api.cjs','community/bff/web-client-entry.cjs']);
 const inputs=Object.keys(result.metafile.inputs);
 if(inputs.length!==expected.size||inputs.some(name=>!expected.has(name.replace(/\\/g,'/')))||result.outputFiles.length!==1)throw Error('Unexpected browser dependency');
 fs.writeFileSync(path.join(out,'web-client.js'),result.outputFiles[0].contents);
 // Preview cannot use the live project's public config or functions.
 fs.writeFileSync(path.join(out,'community-config.json'),JSON.stringify({url:'https://abcdefghijklmnopqrst.supabase.co',publishableKey:'sb_publishable_fixture',captchaSiteKey:'',publicEndpoint:''})+'\n');
 fs.rmSync(path.join(out,'api'),{recursive:true,force:true});
 fs.rmSync(path.join(out,'vercel.json'),{force:true});
 fs.writeFileSync(path.join(out,'PREVIEW-ONLY.txt'),'ALM BFF local fixture. No production credentials, no deploy configuration. Requires an isolated test server. Never upload.\n');
 const headers={'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
 fs.writeFileSync(path.join(out,'preview-headers.json'),JSON.stringify(headers,null,2)+'\n');
 return {directory:out,inputs};
}
if(require.main===module){
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'alm-bff-preview-'));
 console.log('ALM BFF local-only fixture: '+prepare(out).directory);
}
module.exports={prepare};
