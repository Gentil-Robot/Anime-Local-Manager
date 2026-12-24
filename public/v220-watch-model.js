'use strict';
// ALM 2.2.0 — selections for two watch rails in the existing library.
// Same module in Node tests and in the renderer. No networking, writes or watch-state changes.
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.ALM_V220_WATCH_MODEL=api;
})(typeof window!=='undefined'?window:null,()=> {
  const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):0;
  const nonnegative=value=>Number.isSafeInteger(Number(value))&&Number(value)>=0?Number(value):0;
  function watching(animes){
    return (Array.isArray(animes)?animes:[]).filter(a=>a&&a.status==='Watching'&&positive(a.id));
  }
  function resumeRows(animes,limit=null){
    // Status is the source of truth. A zero/unknown progress is a start,
    // and a completed episode count with Watching is a status to review,
    // never a reason to hide the record or invent another episode.
    const seenIds=new Set();
    const rows=watching(animes).filter(a=>{const id=positive(a.id);if(seenIds.has(id))return false;seenIds.add(id);return true;}).map(a=>{
      const seen=nonnegative(a.episodesSeen),total=positive(a.episodesTotal);
      const state=total&&seen>=total?'review':seen>0?'resume':'start';
      return {anime:a,id:positive(a.id),seen,total,next:state==='review'?null:seen+1,state};
    });
    const latest=a=>Array.isArray(a.watchEvents)?Math.max(0,...a.watchEvents.slice(-200).map(e=>{
      const value=Date.parse(e?.watchedAt||e?.date||e?.at||'');
      return Number.isFinite(value)?value:0;
    })):0;
    const rank={resume:0,start:1,review:2};
    const dates=new Map(rows.map(row=>[row.id,latest(row.anime)]));
    rows.sort((a,b)=>rank[a.state]-rank[b.state]||dates.get(b.id)-dates.get(a.id)||b.seen-a.seen||String(a.anime.title||'').localeCompare(String(b.anime.title||''))||a.id-b.id);
    return limit===null?rows:rows.slice(0,nonnegative(limit));
  }
  function newEpisodeRows(animes,airing,nowMs=Date.now(),limit=24){
    const all=new Map(watching(animes).map(a=>[positive(a.id),a]));
    const grouped=new Map(),now=Math.floor(Number(nowMs)/1000);
    if(!Number.isFinite(now))return [];
    // Release-watch is already identity-checked by the backend and retains
    // only a seven-day history. Never claim streaming or media availability.
    for(const item of (Array.isArray(airing?.items)?airing.items:[])){
      const id=positive(item?.animeId),episode=positive(item?.episode),time=Number(item?.airingAt);
      if(!id||!episode||!Number.isSafeInteger(time)||time>now||time<now-7*86400||item.estimated===true)continue;
      const anime=all.get(id),seen=nonnegative(anime?.episodesSeen);
      if(!anime||episode<=seen)continue;
      let current=grouped.get(id);
      if(!current){current={anime,id,highestEpisode:0,count:0,lastAired:0,episodes:new Set()};grouped.set(id,current);}
      if(current.episodes.has(episode))continue;
      current.episodes.add(episode);current.count++;
      if(episode>current.highestEpisode)current.highestEpisode=episode;
      if(time>current.lastAired)current.lastAired=time;
    }
    return [...grouped.values()].map(({anime,id,highestEpisode,count,lastAired})=>({anime,id,highestEpisode,count,lastAired}))
      .sort((a,b)=>b.lastAired-a.lastAired||String(a.anime.title||'').localeCompare(String(b.anime.title||'')))
      .slice(0,Math.max(0,Math.min(30,nonnegative(limit))));
  }
  // The queue describes saved links only. It never probes a disk or a NAS.
  // Never combine distinct explicit seasons when the record has no season.
  function seasonQueue(anime,files){
    const id=positive(anime?.malId),season=positive(anime?.manualSeasonNumber||anime?.betaseriesSeason);
    const total=positive(anime?.episodesTotal),byEpisode=new Map(),seasons=new Set();
    let last=0;
    if(id&&Array.isArray(files))for(const file of files){
      if(!file?.key||positive(file.malId)!==id||file.wholeWork||file.legacy)continue;
      const first=positive(file.episodeGuess),end=positive(file.episodeEndGuess)||first;
      const fileSeason=positive(file.seasonGuess);
      if(season&&fileSeason&&season!==fileSeason)continue;
      if(!first||end<first||end>999||end-first>6||total&&first>total)continue;
      if(fileSeason)seasons.add(fileSeason);
      for(let ep=first;ep<=end&&(!total||ep<=total);ep++){
        if(!byEpisode.has(ep))byEpisode.set(ep,[]);
        byEpisode.get(ep).push(file);
        last=Math.max(last,ep);
      }
    }
    const mixed=!season&&seasons.size>1;
    const seen=nonnegative(anime?.episodesSeen);
    const next=anime?.status==='Watching'&&seen<999&&(!total||seen<total)?seen+1:null;
    // A gap is an unlinked episode, not a claim about its release or availability.
    const count=Math.min(999,total||Math.max(last,next||0));
    return {season,mixed,next,count,byEpisode};
  }
  function episodeOptions(anime,episode,files){
    const queue=seasonQueue(anime,files);
    return queue.mixed?[]:queue.byEpisode.get(positive(episode))||[];
  }
  function fileExpectation(file){
    return {first:nonnegative(file.episodeGuess),end:nonnegative(file.episodeEndGuess),season:nonnegative(file.seasonGuess),whole:file.wholeWork===true};
  }
  async function openLinked(anime,episode,source,api,manager,expectedKey){
    const id=positive(anime?.malId);
    if(!id||!positive(episode))return false;
    let code;
    try{
      const files=await api.mediaSavedFor(id);
      if(source?.isConnected===false)return false;
      const choices=episodeOptions(anime,episode,files);
      const choice=choices.length===1?choices[0]:null;
      if(choice&&(!expectedKey||expectedKey===choice.key)){
        const result=await api.mediaOpenKey(id,choice.key,fileExpectation(choice));
        code=result?.code;
        if(result?.ok)return true;
      }
    }catch{/* A missing file or disconnected share should offer a choice. */}
    if(source?.isConnected!==false&&manager?.open){manager.open(anime,source,{episode:positive(episode),code});return true;}
    return false;
  }
  return Object.freeze({watching,resumeRows,newEpisodeRows,seasonQueue,episodeOptions,fileExpectation,openLinked});
});
