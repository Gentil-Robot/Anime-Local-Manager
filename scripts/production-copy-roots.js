'use strict';
const fs=require('node:fs'),path=require('node:path');
// `npm ls --parseable --all` reports both package directories and nested
// descendants. Copying each recursively rewrites nested descendants.
// Select only minimal ancestors, preserving the exact selected package tree.
function copyRoots(source,listing){
 const root=path.resolve(source),seen=new Set(),names=[];
 for(const line of String(listing||'').split(/\r?\n/)){
  if(!line.trim())continue;
  const absolute=path.resolve(line.trim()),relative=path.relative(root,absolute);
  if(!relative)continue; // npm ls reports the project directory itself
  if(!relative.startsWith('node_modules'+path.sep)||relative.includes('..'+path.sep))
   throw Error('Dependency path outside project node_modules');
  if(!seen.has(relative)){seen.add(relative);names.push(relative);}
 }
 names.sort((a,b)=>a.length-b.length||a.localeCompare(b));
 const roots=[];
 for(const name of names){if(!roots.some(r=>name.startsWith(r+path.sep)))roots.push(name);}
 return roots;
}
function copyProductionModules(source,payload,listing,copy=fs.cpSync){
 const roots=copyRoots(source,listing);
 for(const relative of roots)copy(path.join(source,relative),path.join(payload,relative),{recursive:true,filter:file=>{
  // npm-generated executable shims are not runtime modules. On Linux they
  // are symlinks and cpSync otherwise rewrites them to absolute build paths.
  // Match electron-builder, which excludes nested node_modules/.bin.
  const parts=path.relative(source,file).split(path.sep);
  if(parts.some((part,i)=>part==='.bin'&&parts[i-1]==='node_modules'))return false;
  if(fs.lstatSync(file).isSymbolicLink())throw Error('ALM_PACKAGED_LINK');
  return true;
 }});
 return roots.length;
}
module.exports={copyRoots,copyProductionModules};
