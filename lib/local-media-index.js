'use strict';
// ALM 2.2.0 — deterministic, opt-in read-only metadata indexing. Original code.
// No video playback, downloading, online lookups or content inspection.
const fs=require('node:fs/promises');
const path=require('node:path');

const VIDEO_EXTENSIONS=new Set(['.mkv','.mp4','.avi','.m4v','.mov','.wmv','.webm','.ts','.m2ts','.mpg','.mpeg']);
const SKIP_DIRECTORIES=new Set(['$recycle.bin','system volume information','node_modules','.git','.trash','.trashes','@recycle','lost+found']);
const MAX_DEPTH=8;
const MAX_ENTRIES=50000;
const MAX_RESULTS=20000;
const MAX_DURATION_MS=20000;
const SEASON_FOLDER=/^(?:s(?:eason)?|saison|temporada|staffel|シーズン|第)\s*0?(\d{1,2})(?:\s*期)?$/i;
const GENERIC_FOLDER=/^(?:anime|animes|animé|animés|videos?|séries?|series|shows?|collection|library|media|tv|downloads?|complete|completed|episodes?|season|saison|season \d+|saison \d+)$/i;
const SPECIAL=/^(?:nc(?:op|ed)|op|ed|pv|cm|sp|ova|special|extra|trailer|opening|ending)(?:[ ._-]?\d{0,2})?$/i;
const BOUNDARY='(?=$|[\\s._\\]\\)\\[-])';

function cleanTitle(raw){
 return String(raw||'')
  .replace(/^\s*(?:\[[^\]]{1,65}\]|\([^)]+\))\s*/,'')
  .replace(/[._]+/g,' ').replace(/\[[^\]]{1,65}\]/g,' ')
  .replace(/\b(?:480|720|1080|2160)p\b/ig,' ')
  .replace(/\b(?:bluray|bd(?:rip)?|web[ ._-]?dl|webrip|dvd(?:rip)?|h\.?26[45]|x26[45]|hevc|aac|flac|10bit|dual[ ._-]?audio|vostfr|multi)\b/ig,' ')
  .replace(/[\s._-]+$/,'').trim().slice(0,220);
}
// Only remove technical suffixes before parsing bare episode numbers.
// Never discard a number in the middle of an actual title.
function stripTechnicalTail(value){
 let s=String(value||'').trim(),previous;
 do{previous=s;s=s.replace(/[\s._-]+(?:vostfr|vost|vosteng|vost|vf|multi|dual[ ._-]?audio|480p|720p|1080p|2160p|x26[45]|h\.?26[45]|hevc|aac|flac|10bit|bluray|bd(?:rip)?|webrip|web[ ._-]?dl|dvd(?:rip)?)$/i,'').replace(/[\s._-]+$/,'').trim();}while(s!==previous);
 return s;
}
function guessEpisode(filename){
 const basename=path.basename(String(filename||''));
 const ext=path.extname(basename).toLowerCase();
 if(!VIDEO_EXTENSIONS.has(ext))return null;
 const original=basename.slice(0,-ext.length);
 const stripped=stripTechnicalTail(original.replace(/^(?:\[[^\]]+\][\s._-]*)+/,'').replace(/\[[^\]]+\]/g,' ').trim());
 const whole=stripped.match(/^(.+?)[\s._-]+(oav|ova|film|movie)$/i);
 if(whole)return {titleGuess:cleanTitle(whole[1]),seasonGuess:0,episodeGuess:0,confidence:'review',kindGuess:/^(?:oav|ova)$/i.test(whole[2])?'ova':'movie'};
 const standalone=stripped.match(/^(?:e(?:p(?:isode)?)?[\s._-]*)?(\d{1,3})(?:v\d+)?$/i);
 if(standalone&&Number(standalone[1])>0)return {titleGuess:'',seasonGuess:0,episodeGuess:Number(standalone[1]),confidence:'medium'};
 if(SPECIAL.test(original.trim()))return {titleGuess:'',seasonGuess:0,episodeGuess:0,confidence:'unknown'};
 const patterns=[
  {re:new RegExp('(?:^|[\\s._\\[(\\-])s(?:eason)?[\\s._-]*(\\d{1,2})[\\s._-]*e(?:pisode)?[\\s._-]*(\\d{1,3})(?:(?:[\\-~]e?|e)(\\d{1,3}))?(?:v\\d+)?'+BOUNDARY,'i'),season:true,confidence:'high'},
  {re:new RegExp('(?:^|[\\s._\\[(\\-])(\\d{1,2})x(\\d{1,3})(?:[\\-~](\\d{1,3}))?'+BOUNDARY,'i'),season:true,confidence:'high'},
  {re:new RegExp('(?:^|[\\s._\\[(\\-])(?:ep(?:isode)?\\.?|épisode|第)[\\s._#-]*(\\d{1,3})(?:v\\d+)?'+BOUNDARY,'i'),season:false,confidence:'medium'},
  {re:/(?:^|[\s._\[(\-])[-–—]\s*(\d{1,3})(?:v\d+)?(?=$|[\s._\[(\-])/i,season:false,confidence:'medium'}
 ];
 for(const spec of patterns){
  const match=original.match(spec.re);if(!match)continue;
  const season=spec.season?Number(match[1]):0;
  const episode=Number(match[spec.season?2:1]);
  if(episode<1||episode>999||season>99)continue;
  const rawTitle=original.slice(0,match.index);
  const titleGuess=cleanTitle(rawTitle);
  const result={titleGuess,seasonGuess:season,episodeGuess:episode,confidence:spec.confidence};
  const end=spec.season&&match[3]?Number(match[3]):0;
  if(end>episode&&end-episode<=6)result.episodeEndGuess=end;
  else if(spec.season&&match[3])result.reviewReason='range';
  if(spec.season&&!season)result.reviewReason='special';
  if(!spec.season&&[480,720].includes(episode))result.reviewReason='resolution';
  if(result.reviewReason)result.confidence='review';
  return result;
 }
 const trailing=stripped.match(/^(.+?)[\s._-]+(?:e|ep|episode|épisode)[\s._-]*(\d{1,3})(?:v\d+)?(?:[\s._-]+.*)?$/i);
 if(trailing&&Number(trailing[2])>0)return {titleGuess:cleanTitle(trailing[1]),seasonGuess:0,episodeGuess:Number(trailing[2]),confidence:'medium'};
 const bare=stripped.match(/^(.+?)[\s._-]+(\d{1,3})(?:v\d+)?$/i);
 if(bare&&Number(bare[2])>0&&Number(bare[2])<300)return {titleGuess:cleanTitle(bare[1]),seasonGuess:0,episodeGuess:Number(bare[2]),confidence:'review'};
 return {titleGuess:cleanTitle(original),seasonGuess:0,episodeGuess:0,confidence:'unknown'};
}
function inferFromRelativePath(relativePath,guess){
 const pathParts=String(relativePath||'').split(/[\\/]/).slice(0,-1);
 let season=guess.seasonGuess||0,title=guess.titleGuess,conflict=false;
 for(let i=pathParts.length-1;i>=0;i--){
  const part=cleanTitle(pathParts[i]);if(!part)continue;
  const folderSeason=part.match(SEASON_FOLDER);
  if(folderSeason){
   const number=Number(folderSeason[1]);
   if(!number||season&&season!==number)conflict=true;
   else if(!season)season=number;
   continue;
  }
  if(GENERIC_FOLDER.test(part)||/^\d{4}$/.test(part))continue;
  if((!title||/^(?:ep|episode|épisode|part|disc)\s*\d{1,3}$/i.test(title))&&part.length>=3)title=part;
 }
 // Read only explicit annotations on this filename or its title folder. A
 // bare number can be part of a title, an episode or a release group.
 const parts=String(relativePath||'').split(/[\\/]/);
 const leaf=parts.pop()||'';
 const folder=parts.reverse().find(p=>!SEASON_FOLDER.test(p)&&!GENERIC_FOLDER.test(p));
 const annotations=[leaf];
 if(folder&&(!guess.titleGuess||cleanTitle(folder).replace(/\s*\((?:19|20)\d{2}\)$/,'').trim().toLowerCase()===title.toLowerCase()))annotations.push(folder);
 const ids=new Set(),years=new Set();
 for(const part of annotations){
  for(const match of part.matchAll(/[\[({]mal[\s:=_-]+([1-9]\d{0,7})[\])}]/ig))ids.add(Number(match[1]));
  for(const match of part.matchAll(/\S[ ._-]+[\[(]((?:19|20)\d{2})[\])]/g))years.add(Number(match[1]));
 }
 const plain=title.replace(/[({]mal[\s:=_-]+[1-9]\d{0,7}[)}]/ig,' ').replace(/\s+\((?:19|20)\d{2}\)\s*$/,'').trim();
 const result={...guess,titleGuess:(plain||title).slice(0,220),seasonGuess:season};
 if(ids.size===1)result.malIdGuess=[...ids][0];
 if(years.size===1)result.yearGuess=[...years][0];
 if(ids.size>1||years.size>1)result.reviewReason='identity';
 if(conflict)result.reviewReason='season';
 if(result.reviewReason)result.confidence='review';
 else if(result.episodeGuess>0&&!guess.titleGuess&&title)result.confidence='medium';
 return result;
}
async function scanLocalMedia(root,{maxDepth=MAX_DEPTH,maxEntries=MAX_ENTRIES,maxResults=MAX_RESULTS,maxDurationMs=MAX_DURATION_MS,signal,clock=Date.now}={}){
 if(typeof root!=='string'||!path.isAbsolute(root)||root.includes('\0'))throw Object.assign(Error('ALM_MEDIA_ROOT_INVALID'),{code:'ALM_MEDIA_ROOT_INVALID'});
 const stat=await fs.lstat(root);
 if(!stat.isDirectory()||stat.isSymbolicLink())throw Object.assign(Error('ALM_MEDIA_ROOT_INVALID'),{code:'ALM_MEDIA_ROOT_INVALID'});
 const maxD=Math.max(0,Math.min(MAX_DEPTH,Math.floor(Number(maxDepth)||0)));
 const entryLimit=Math.max(1,Math.min(MAX_ENTRIES,Math.floor(Number(maxEntries)||0)));
 const resultLimit=Math.max(1,Math.min(MAX_RESULTS,Math.floor(Number(maxResults)||0)));
 const duration=Math.max(1,Math.min(MAX_DURATION_MS,Math.floor(Number(maxDurationMs)||0)));
 const actualRoot=await fs.realpath(root);
 const started=clock(),files=[],stack=[{folder:root,depth:0}];
 const summary={scannedEntries:0,scannedFolders:0,videoFiles:0,skippedSymlinks:0,skippedInaccessible:0,truncated:false,reason:null};
 while(stack.length){
  if(signal?.aborted){summary.truncated=true;summary.reason='aborted';break;}
  if(clock()-started>duration){summary.truncated=true;summary.reason='time';break;}
  const current=stack.pop();summary.scannedFolders++;
  const entries=[];let directoryOverflow=false;
  try{
   // Refuse a directory replaced by a symlink/junction after discovery.
   const dirStat=await fs.lstat(current.folder),actualDir=await fs.realpath(current.folder),delta=path.relative(actualRoot,actualDir);
   if(!dirStat.isDirectory()||dirStat.isSymbolicLink()||delta==='..'||delta.startsWith('..'+path.sep)||path.isAbsolute(delta)){summary.skippedSymlinks++;continue;}
   // Avoid allocating an unbounded directory listing on a huge NAS share.
   const remaining=entryLimit-summary.scannedEntries;
   const dir=await fs.opendir(current.folder,{bufferSize:64});
   for await(const entry of dir){
    if(signal?.aborted){summary.truncated=true;summary.reason='aborted';break;}
    if(clock()-started>duration){summary.truncated=true;summary.reason='time';break;}
    if(entries.length>=remaining){directoryOverflow=true;break;}
    entries.push(entry);
   }
  }
  catch(e){if(['EACCES','EPERM','ENOENT','EIO','ENOTDIR'].includes(e.code)){summary.skippedInaccessible++;continue;}throw e;}
  if(summary.truncated)break;
  entries.sort((a,b)=>a.name.localeCompare(b.name,'en'));
  for(const entry of entries){
   if(signal?.aborted){summary.truncated=true;summary.reason='aborted';break;}
   if(clock()-started>duration){summary.truncated=true;summary.reason='time';break;}
   if(summary.scannedEntries>=entryLimit){summary.truncated=true;summary.reason='entries';break;}
   summary.scannedEntries++;
   if(entry.isSymbolicLink()){summary.skippedSymlinks++;continue;}
   if(entry.isDirectory()){
    if(current.depth<maxD&&!SKIP_DIRECTORIES.has(entry.name.toLowerCase())&&!entry.name.startsWith('.'))
     stack.push({folder:path.join(current.folder,entry.name),depth:current.depth+1});
    continue;
   }
   if(!entry.isFile())continue;
   const guess=guessEpisode(entry.name);if(!guess)continue;
   const full=path.join(current.folder,entry.name);let fileStat;
   try{fileStat=await fs.lstat(full);}catch(e){if(['EACCES','EPERM','ENOENT','EIO'].includes(e.code)){summary.skippedInaccessible++;continue;}throw e;}
   if(!fileStat.isFile()||fileStat.isSymbolicLink()){summary.skippedSymlinks++;continue;}
   const relativePath=path.relative(root,full).split(path.sep).join('/');
   const inferred=inferFromRelativePath(path.basename(root)+'/'+relativePath,guess);
   summary.videoFiles++;
   files.push({relativePath,filename:entry.name,sizeBytes:fileStat.size,...inferred});
   if(files.length>=resultLimit){summary.truncated=true;summary.reason='results';break;}
  }
  if(directoryOverflow&&!summary.truncated){summary.truncated=true;summary.reason='entries';}
  if(summary.truncated)break;
 }
 return {files,summary};
}
module.exports={VIDEO_EXTENSIONS,guessEpisode,inferFromRelativePath,scanLocalMedia};
