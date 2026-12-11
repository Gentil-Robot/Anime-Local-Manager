'use strict';
// Developer-only regression gate. The baseline is the exact previously
// VM-validated source tree. No deletion based solely on a graph leaf.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync,execFileSync}=require('node:child_process');
const BASE='13264c1c70e365a0c4dd9eb35ed332fdfbdbc1fe';
const names=['copyFileIfExists','nextAnimeId','uniqueNoteLines','readFastCache','writeFastCache'];
const root=path.resolve(__dirname,'..');
function references(directory,name){
 const out=spawnSync('git',['grep','-n','-I','-w','-e',name,'--'],{cwd:directory,encoding:'utf8',shell:false,maxBuffer:1024*1024});
 if(out.error||![0,1].includes(out.status))throw Error('ALM_LEGACY_GREP_FAILED');
 return out.stdout.split(/\r?\n/).filter(Boolean);
}
function run(baseline){
 assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:baseline,encoding:'utf8'}).trim(),BASE);
 const before=fs.readFileSync(path.join(baseline,'server.js'),'utf8'),after=fs.readFileSync(path.join(root,'server.js'),'utf8');
 assert(!/\b(?:eval|Function)\s*\(/.test(before),'Reassess dynamic lookup before deleting lexical symbols');
 let reduced=before;
 for(const name of names){
  const hits=references(baseline,name);
  // A symbol in another file is not necessarily a call to this module, but
  // conservatively fail rather than assume it is unrelated.
  assert.equal(hits.length,1,'Review all baseline references to '+name+': '+hits.map(line=>line.split(':',2).join(':')).join(', '));
  assert(new RegExp('^server\\.js:\\d+:function '+name+'\\(').test(hits[0]),'Unexpected baseline reference '+name);
  assert(!new RegExp('\\b'+name+'\\b').test(after),'Removed name remains in server.js');
  const pattern=new RegExp('^function '+name+'\\([^\\n]*\\) \\{\\n[\\s\\S]*?^\\}\\n(?:\\n)?','m');
  assert(pattern.test(reduced));
  reduced=reduced.replace(pattern,'');
 }
 // Other changes since the VM baseline are reviewed by the full project CI.
 // The check above proves the selected names were declarations only; the
 // full test suite is still mandatory. No file/database is deleted by this tool.
 console.log('ALM_LEGACY_REVIEW='+JSON.stringify({baseline:BASE,declarationsRemoved:names.length,names,baselineReferencesPerName:1,baselineServerLines:before.split('\n').length,afterRemovingOnlySelected:reduced.split('\n').length}));
}
assert.equal(process.argv.length,3,'Usage: node scripts/review-legacy-removals.cjs BASELINE_CHECKOUT');
run(path.resolve(process.argv[2]));
