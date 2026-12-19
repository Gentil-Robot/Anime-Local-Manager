'use strict';
// A bounded reader for visible editorial HTML; no scripts, no remote requests,
// no hidden articleBody or private API, and no access-control bypass.
const READER_VERSION=2,MAX_HTML=8*1024*1024,MAX_TEXT=9000;
const voids=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const blocks=new Set(['article','main','section','div','p','blockquote','li','ul','ol','h1','h2','h3','h4','h5','h6','br','hr','body','table','tr','td','figure','figcaption','nav','header','footer','aside']);
const paragraphs=new Set(['p','blockquote','li']);
const excluded=new Set(['head','nav','header','footer','aside','form','button','h1','svg','canvas','iframe','object','video','audio','select','figcaption']);
const rawTags=new Set(['script','style','noscript','template','textarea']);
const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',rsquo:'’',lsquo:'‘',rdquo:'”',ldquo:'“',ndash:'–',mdash:'—',hellip:'…',bull:'•',copy:'©',eacute:'é',egrave:'è',ecirc:'ê',agrave:'à',acirc:'â',ccedil:'ç',ocirc:'ô',ucirc:'û',ugrave:'ù',uuml:'ü',ouml:'ö',auml:'ä',szlig:'ß',ntilde:'ñ',aacute:'á',iacute:'í',oacute:'ó',uacute:'ú',iexcl:'¡',iquest:'¿'};
function normalize(value){
 return String(value||'').replace(/&(#x[0-9a-f]{1,8}|#\d{1,10}|[a-z][a-z0-9]{1,15});/gi,(all,key)=>{
  if(key[0]==='#'){const n=key[1]?.toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):all;}
  if(!Object.hasOwn(named,key.toLowerCase()))return all;
  const val=named[key.toLowerCase()];return /^[A-Z]/.test(key)&&/^\p{L}$/u.test(val)?val.toUpperCase():val;
 }).replace(/[\u00a0\u200b\uFEFF]/g,' ').replace(/\s+/g,' ').trim();
}
function attrs(raw){
 const out=Object.create(null),pattern=/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g;let m;
 while((m=pattern.exec(raw)))out[m[1].toLowerCase()]=m[2]??m[3]??m[4]??'';
 return out;
}
const letters=s=>(s.match(/\p{L}/gu)||[]).length;
const cjk=s=>(s.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu)||[]).length;
function boilerplate(s){
 return /^(?:accept all cookies|reject all cookies|cookie settings|privacy policy|terms of (?:use|service)|all rights reserved|advertisement|sponsored links|related articles|read more|sign in|log in|subscribe to our newsletter|follow us|share this article|accepter tous les cookies|politique de confidentialité|mentions légales|articles similaires|à lire aussi|partager cet article|publicité|s'abonner à la newsletter|se connecter|suivez-nous|alle cookies akzeptieren|datenschutzerklärung|aceptar todas las cookies|política de privacidad|aceitar todos os cookies|利用規約|プライバシーポリシー|関連記事|隐私政策|相關文章)(?:[\s:：.!。]|$)/iu.test(s)
 || /^(?:enable javascript|please enable javascript|verify (?:that )?you are human|access denied|just a moment|checking your browser|this site requires javascript|please log in to continue|activez javascript|veuillez activer javascript)(?:[\s:：.!。]|$)/iu.test(s)
 || /^(?:©|copyright|(?:cr[ée]dit|photo|image|illustration|source)\s*[:：])/iu.test(s)&&s.length<180;
}
function structuredRestriction(raw){
 // Inspect public access flags only; never consume embedded articleBody.
 if(raw.length>262144)return false;
 let data;try{data=JSON.parse(raw.trim().replace(/^<!--|-->$/g,'').trim());}catch{return false;}
 const list=Array.isArray(data)?data.slice(0,64):[data];let examined=0;
 while(list.length&&examined++<128){const node=list.shift();if(!node||typeof node!=='object')continue;
  const types=Array.isArray(node['@type'])?node['@type']:[node['@type']];
  if(types.some(t=>typeof t==='string'&&/(?:article|blogposting)$/i.test(t))&&(node.isAccessibleForFree===false||node.isAccessibleForFree==='false'))return true;
  if(Array.isArray(node['@graph']))list.push(...node['@graph'].slice(0,64));
 }
 return false;
}
function extractReadableArticle(html){
 const text=typeof html==='string'?html:'';if(!text||text.length>MAX_HTML)return {text:'',reason:'unreadable'};
 const lower=text.toLowerCase(),title=normalize(text.match(/<title\b[^>]{0,1024}>([^<]{0,512})<\/title\s*>/i)?.[1]||'');
 if(/^(?:just a moment|access denied|attention required|verify you are human|checking your browser|403 forbidden|robot check)(?:[\s:：.!|–—-]|$)/i.test(title))return {text:'',reason:'restricted'};
 const stack=[],groups=[];let restricted=false,buffer='',count=0;
 const candidate=rank=>{const g={rank,lines:[],seen:new Set(),length:0,letters:0,cjk:0,paragraphs:0,strong:0};groups.push(g);return g;};
 const root=candidate(0),visible=()=>!stack.at(-1)?.hidden;
 function append(g,s,paragraph){
  if(g.length>=MAX_TEXT||g.lines.length>=200||g.seen.has(s))return;
  const part=s.slice(0,MAX_TEXT-g.length).trim();if(!part)return;
  const l=letters(part),j=cjk(part);g.lines.push(part);g.seen.add(s);g.length+=part.length+2;g.letters+=l;g.cjk+=j;
  if(paragraph)g.paragraphs++;if(l>=24||j>=10)g.strong++;
 }
 function flush(){
  const s=normalize(buffer);buffer='';
  if(!s||!visible()||boilerplate(s))return;
  if(letters(s)<6&&cjk(s)<3)return;
  const paragraph=stack.some(f=>paragraphs.has(f.tag));
  if(paragraph)append(root,s,true);
  for(const frame of stack)if(frame.group)append(frame.group,s,paragraph);
 }
 const addText=s=>{if(visible()&&buffer.length<16000)buffer+=s.slice(0,16000-buffer.length);};
 for(let i=0;i<text.length;){
  const next=text.indexOf('<',i);
  if(next<0){addText(text.slice(i));break;}
  addText(text.slice(i,next));i=next;
  if(text.startsWith('<!--',i)){const end=text.indexOf('-->',i+4);if(end<0)break;i=end+3;continue;}
  if(text[i+1]==='!'||text[i+1]==='?'){const end=text.indexOf('>',i+2);if(end<0)break;i=end+1;continue;}
  const m=/^<(\/?)([a-z][a-z0-9:-]{0,79})(?=[\s/>])/i.exec(text.slice(i,i+84));
  if(!m){addText('<');i++;continue;}
  let end=i+m[0].length,quote='',invalid=false;
  for(;end<text.length&&end-i<=16384;end++){const ch=text[end];if(quote){if(ch===quote)quote='';}else if(ch==='"'||ch==="'")quote=ch;else if(ch==='>')break;else if(ch==='<'){invalid=true;break;}}
  if(invalid){i=end;continue;}if(end>=text.length||end-i>16384){i=Math.min(text.length,end);continue;}
  if(++count>150000)return {text:'',reason:'unreadable'};
  const tag=m[2].toLowerCase(),closing=m[1]==='/',raw=text.slice(i+m[0].length,end);i=end+1;
  if(closing){
   let at=stack.length-1;while(at>=0&&stack[at].tag!==tag)at--;
   if(at<0)continue;
   if(blocks.has(tag)||stack.slice(at).some(f=>f.group||f.hidden))flush();
   stack.length=at;continue;
  }
  const a=attrs(raw);
  if(rawTags.has(tag)){
   const close=lower.indexOf('</'+tag,i);if(close<0)break;
   if(tag==='script'&&String(a.type||'').toLowerCase()==='application/ld+json'&&close-i<=262144&&structuredRestriction(text.slice(i,close)))restricted=true;
   const finish=lower.indexOf('>',close);if(finish<0)break;i=finish+1;continue;
  }
  const identity=((a.class||'')+' '+(a.id||'')).toLowerCase();
  const gated=/(?:^|[\s_-])(?:paywall|subscription-wall|subscriber-only|premium-content|locked-content)(?:$|[\s_-])/i.test(identity);
  if(gated||tag==='meta'&&String(a.itemprop||'').toLowerCase()==='isaccessibleforfree'&&String(a.content||'').toLowerCase()==='false')restricted=true;
  const hidden=excluded.has(tag)||gated||Object.hasOwn(a,'hidden')||Object.hasOwn(a,'inert')||a['aria-hidden']==='true'||/display\s*:\s*none|visibility\s*:\s*hidden/i.test(a.style||'')||
   /(?:^|[\s_-])(?:cookie|consent|newsletter|advertisement|ads|ad-banner|related|recommendations|recommended|share|social|sidebar|breadcrumbs|navigation|teaser|card|comments|sr-only|visually-hidden|d-none|hidden)(?:$|[\s_-])/i.test(identity);
  if(blocks.has(tag)||hidden)flush();
  if(voids.has(tag)||/\/\s*$/.test(raw))continue;
  if(stack.length>=128)return {text:'',reason:'unreadable'};
  const frame={tag,hidden:!visible()||hidden,group:null};
  if(!frame.hidden&&groups.length<64){
   const explicit=String(a.itemprop||'').toLowerCase().split(/\s+/).includes('articlebody')||
    /(?:^|[\s_-])(?:article|entry|post|story|news)[-_ ]*(?:body|content|text)(?:$|[\s_-])/i.test(identity);
   if(explicit)frame.group=candidate(3);else if(tag==='article')frame.group=candidate(2);else if(tag==='main'||a.role==='main')frame.group=candidate(1);
  }
  stack.push(frame);
 }
 flush();
 if(restricted)return {text:'',reason:'restricted'};
 const eligible=g=>g.strong>0&&(g.rank>=2?(g.letters>=24||g.cjk>=10):(g.paragraphs>=2&&(g.letters>=75||g.cjk>=28)));
 const score=g=>Math.min(2500,g.letters)+Math.min(20,g.strong)*28+Math.min(12,g.paragraphs)*12;
 const pick=rank=>groups.filter(g=>g.rank===rank&&eligible(g)).sort((a,b)=>score(b)-score(a))[0];
 const body=pick(3),article=pick(2),main=pick(1),plain=pick(0);
 let best=body||article||main||plain;
 if(!body&&article&&main&&article.letters<100&&main.paragraphs>=2&&score(main)>score(article)*3)best=main;
 if(!best)return {text:'',reason:'unreadable'};
 return {text:best.lines.join('\n\n').slice(0,MAX_TEXT).trim(),reason:null};
}
module.exports={extractReadableArticle,READER_VERSION};
