/* GDELT public news context. Headlines are context only, never a directional trading signal. */
(function(){
 'use strict';
 const API='https://api.gdeltproject.org/api/v2/doc/doc';
 const query='("gold" OR "XAUUSD" OR "Federal Reserve" OR "FOMC" OR "US inflation" OR "Treasury yields" OR "nonfarm payrolls")';
 let state={status:'loading',risk:'UNKNOWN',count:0,highImpact:0,updatedAt:0,articles:[],error:''},busy=false;
 const highImpact=/\b(federal reserve|fomc|interest rate|rate decision|inflation|cpi|pce|nonfarm payroll|payrolls|unemployment|central bank|treasury yield|tariff|sanction|war|geopolitical)\b/i;
 async function refresh(){
  if(busy)return state;busy=true;
  try{
   const url=API+'?query='+encodeURIComponent(query)+'&mode=ArtList&format=json&timespan=24h&maxrecords=50&sort=DateDesc';
   const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!res.ok)throw new Error('GDELT HTTP '+res.status);
   const data=await res.json(),items=Array.isArray(data.articles)?data.articles:[];
   const recent=items.filter(a=>a.title&&a.url).slice(0,30);
   const impact=recent.filter(a=>highImpact.test(a.title));
   state={status:'ready',risk:impact.length>=5?'HIGH':impact.length>=1?'ELEVATED':'LOW',count:recent.length,highImpact:impact.length,updatedAt:Date.now(),articles:recent.slice(0,8).map(a=>({title:a.title,url:a.url,domain:a.domain||'',seen:a.seendate||''})),error:''};
  }catch(e){state={...state,status:'unavailable',error:e?.message||'News source unavailable'};}
  finally{busy=false;window.dispatchEvent(new CustomEvent('sfa-news-update',{detail:state}));}
  return state;
 }
 window.SFNewsIntel={getStatus:()=>({...state}),refresh};
 refresh();setInterval(refresh,300000);
})();