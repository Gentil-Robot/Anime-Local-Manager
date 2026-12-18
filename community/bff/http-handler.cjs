'use strict';
// Generic Node HTTP boundary. Host-specific trusted ingress identity and
// PostgreSQL executor are injected. This file is NOT a deployed API.
const B=require('./session-security.cjs'),C=require('./community-contract.cjs');
function createHttpHandler({router,clientIdentity}){
 if(typeof router?.handle!=='function'||typeof clientIdentity!=='function')throw Error('ALM_BFF_HTTP_CONFIG');
 const observe=require('../../lib/request-protection').securityEvents('web');
 return async(req,res)=>{
  observe(res);
  const reply=(status,body,headers={})=>{
   const encoded=JSON.stringify(body);
   res.writeHead(status,{...B.noStoreHeaders(),...headers,'Content-Type':'application/json; charset=utf-8','Content-Length':Buffer.byteLength(encoded)});
   res.end(encoded);
  };
  const error=(status,code)=>reply(status,{ok:false,code});
  try{
   if(typeof req.url!=='string'||!req.url.startsWith('/api/bff/')||req.url.includes('?')||req.url.includes('#'))return error(404,'ALM_BFF_ROUTE');
   if(req.method!=='POST')return error(405,'ALM_BFF_REQUEST');
   // The BFF accepts opaque cookies only. Never pass browser-supplied
   // credentials or override headers on to any provider adapter.
   if(['authorization','proxy-authorization','apikey','x-http-method-override','x-method-override']
      .some(k=>req.headers[k]!==undefined))return error(400,'ALM_BFF_REQUEST');
   const route=req.url.slice('/api/bff'.length),max=Object.hasOwn(C.ROUTES,route)?C.MAX_REQUEST:16384;
   const counts=new Map();
   for(let i=0;i<req.rawHeaders.length;i+=2){const k=req.rawHeaders[i].toLowerCase();counts.set(k,(counts.get(k)||0)+1);}
   for(const k of ['origin','cookie','content-type','content-length','x-alm-csrf','x-alm-attempt','sec-fetch-site'])if((counts.get(k)||0)>1)return error(400,'ALM_BFF_REQUEST');
   if(req.headers['content-encoding']&&req.headers['content-encoding']!=='identity')return error(415,'ALM_BFF_REQUEST');
   if(req.headers['content-length']!==undefined&&(!/^\d+$/.test(req.headers['content-length'])||Number(req.headers['content-length'])>max))return error(413,'ALM_BFF_BODY');
   if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||''))return error(415,'ALM_BFF_REQUEST');
   let size=0;const chunks=[];
   for await(const chunk of req){
    size+=chunk.length;
    if(size>max){res.writeHead(413,{...B.noStoreHeaders(),'Content-Type':'application/json','Connection':'close'});res.end('{"ok":false,"code":"ALM_BFF_BODY"}');return;}
    chunks.push(chunk);
   }
   const identity=await clientIdentity(req);
   if(typeof identity!=='string'||!identity||identity.length>128||/[\x00-\x20\x7f]/.test(identity)) return error(503,'ALM_BFF_UNAVAILABLE');
   const response=await router.handle({path:route,method:req.method,headers:req.headers,rawBody:Buffer.concat(chunks,size)},{clientIdentity:identity});
   if(!response||!Number.isInteger(response.status)||Buffer.byteLength(JSON.stringify(response.body))>C.MAX_RESPONSE)return error(503,'ALM_BFF_UNAVAILABLE');
   reply(response.status,response.body,response.headers);
  }catch{if(!res.headersSent)error(503,'ALM_BFF_UNAVAILABLE');else res.end();}
 };
}
module.exports={createHttpHandler};
