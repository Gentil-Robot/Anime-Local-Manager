'use strict';
// ALM 2.2.0: locally ranked *suggestions* for video-to-anime associations.
// No fuzzy match ever writes to the library. The user confirms every link.
(function(root,factory){
 const result=factory();if(typeof module==='object'&&module.exports)module.exports=result;
 if(root)root.ALM_V220_MEDIA_MATCH=result;
})(typeof window!=='undefined'?window:null,()=>{
 const normalize=value=>String(value||'').normalize('NFKC').normalize('NFD')
  .replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/[’‘\u0060´]/g,"'").replace(/&/g,' and ')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
 const safeId=value=>{const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:0;};
 const titles=row=>[row?.title,row?.customTitle,row?.officialTitle,row?.titleEn,row?.titleEnglish,row?.titleRomaji,row?.titleJa,row?.titleJapanese,row?.titleFr,row?.seriesGroupTitle,...(Array.isArray(row?.synonyms)?row.synonyms.slice(0,25):[]),...(Array.isArray(row?.alternativeTitles)?row.alternativeTitles.slice(0,25):[])].map(normalize).filter(Boolean);
 function seasonOf(row){
  const explicit=Number(row?.manualSeasonNumber||row?.betaseriesSeason)||0;if(explicit)return explicit;
  for(const name of [row?.title,row?.titleEn,row?.titleRomaji]){
   const hit=String(name||'').match(/(?:\b(?:season|saison)\s*(\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th)\s+season\b)/i);
   if(hit)return Number(hit[1]||hit[2]);
  }return 0;
 }
 function baseTitle(value){return normalize(value).replace(/\b(?:season|saison)\s+\d{1,2}\b|\b\d{1,2}(?:st|nd|rd|th) season\b/g,'').trim();}
 function seasonCompatible(file,row){
  const guessed=Number(file?.seasonGuess)||0;
  const known=seasonOf(row);
  if(guessed>0&&known>0&&guessed!==known)return false;
  return true;
 }
 function rank(file,library,{maxResults=5}={}){
  const query=normalize(file?.titleGuess);
  const limit=Math.max(1,Math.min(12,Math.floor(Number(maxResults)||5)));
  if(!query||query.length<3||!Array.isArray(library))return {malId:0,confidence:'none',candidates:[]};
  const guessedSeason=Number(file?.seasonGuess)||0,queryBase=guessedSeason>0?baseTitle(query):'',queryTokens=new Set(query.split(' ').filter(token=>token.length>=3));
  const scored=[];
  const taggedId=safeId(file?.malIdGuess),taggedYear=safeId(file?.yearGuess);
  let identityConflict=false;
  for(const row of library){
   const id=safeId(row?.malId);
   if(!id)continue;
   const knownSeason=seasonOf(row);if(guessedSeason>0&&knownSeason>0&&guessedSeason!==knownSeason)continue;
   const type=normalize(row.type||row.format);
   if(file.kindGuess==='movie'&&type&&!['movie','film'].includes(type))continue;
   if(file.kindGuess==='ova'&&type&&!['ova','oav'].includes(type))continue;
   let best=0,proof='';
   for(const alias of titles(row)){
    if(alias===query){best=100;proof='exact';break;}
    if(guessedSeason>0&&knownSeason===guessedSeason&&queryBase.length>=3&&baseTitle(alias)===queryBase){best=100;proof='season-title';break;}
    const short=alias.length<query.length?alias:query;
    const long=alias.length<query.length?query:alias;
    if(short.length>=7&&short.length/long.length>=.62&&(long.startsWith(short+' ')||long.endsWith(' '+short))){
      if(best<75){best=75;proof='partial';}
    }
    if(queryTokens.size>=2&&best<70){
      const a=new Set(alias.split(' ').filter(token=>token.length>=3));if(a.size<2)continue;
      let common=0;for(const word of a)if(queryTokens.has(word))common++;
      const overlap=common/(a.size+queryTokens.size-common);
      if(overlap>=.75&&best<70){best=70;proof='tokens';}
    }
   }
   if(best<70)continue;
   const year=Number(String(row.startDate||row.year||'').match(/^(?:19|20)\d{2}(?=$|[-/])/)?.[0])||0;
   if(taggedId&&taggedId!==id||taggedYear&&year&&taggedYear!==year){
    if(best===100)identityConflict=true;
    continue;
   }
   scored.push({malId:id,title:String(row.title||row.titleEn||'').slice(0,280),score:best,proof,year});
  }
  scored.sort((a,b)=>b.score-a.score||a.title.localeCompare(b.title));
  const distinct=[];const ids=new Set();
  for(const item of scored){if(ids.has(item.malId))continue;ids.add(item.malId);distinct.push(item);if(distinct.length>=Math.max(2,limit))break;}
  const top=distinct[0];const uniqueExact=!!top&&top.score===100&&!distinct.some(x=>x!==top&&x.score===100);
  const episode=Number(file?.episodeGuess)||0;
  const matchedRow=library.find(x=>safeId(x?.malId)===top?.malId);
  const knownSeason=seasonOf(matchedRow);
  const total=Number(matchedRow?.episodesTotal||matchedRow?.episodes);
  const last=Number(file.episodeEndGuess)||episode;
  // A missing date cannot resolve two otherwise identical candidates.
  const unverified=taggedYear&&!top?.year||identityConflict&&top?.score!==100;
  const reason=file.reviewReason||(unverified?'identity':'')||(Number.isInteger(total)&&total>0&&last>total?'total':'');
  if(reason)return {malId:0,confidence:top?'review':'none',reason,candidates:distinct.slice(0,limit)};
  const confidence=uniqueExact&&episode>0&&file?.confidence!=='review'&&!(Number(file?.seasonGuess)>1&&knownSeason===0)?'high':top?'review':'none';
  return {malId:uniqueExact?top.malId:0,confidence,candidates:distinct.slice(0,limit)};
 }
 return Object.freeze({normalize,rank,seasonCompatible});
});
