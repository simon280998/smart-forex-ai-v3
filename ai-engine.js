/* Smart Forex AI V3 — adaptive multi-timeframe on-device ML.
 * M1 predicts short-horizon direction; closed M5/M15 candles provide regime context.
 * Three-class softmax classifier trained on chronological candle samples.
 * Local-only weights; no network calls and no claim of guaranteed profitability.
 */
(function(){
 'use strict';
 const VERSION=4,HORIZON=3,DIM=17,EPOCHS=22,RATE=.025,L2=.001;
 const models=new Map();
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const scale=(x,s)=>Math.tanh(x/s);
 function indicators(cs){
  const n=cs.length,c=cs.map(x=>x.close),e=p=>{const o=Array(n).fill(null);if(n<p)return o;let v=c.slice(0,p).reduce((a,b)=>a+b,0)/p;o[p-1]=v;const k=2/(p+1);for(let i=p;i<n;i++){v=c[i]*k+v*(1-k);o[i]=v;}return o;};
  const e8=e(8),e21=e(21),e50=e(50),rsi=Array(n).fill(50),atr=Array(n).fill(0),bb=Array(n).fill(0);
  if(n>14){let g=0,l=0;for(let i=1;i<=14;i++){const d=c[i]-c[i-1];g+=Math.max(0,d);l+=Math.max(0,-d);}let ag=g/14,al=l/14;rsi[14]=al===0?100:100-100/(1+ag/al);for(let i=15;i<n;i++){const d=c[i]-c[i-1];ag=(ag*13+Math.max(0,d))/14;al=(al*13+Math.max(0,-d))/14;rsi[i]=al===0?100:100-100/(1+ag/al);}}
  const tr=cs.map((x,i)=>i?Math.max(x.high-x.low,Math.abs(x.high-c[i-1]),Math.abs(x.low-c[i-1])):x.high-x.low);
  if(n>14){let v=tr.slice(1,15).reduce((a,b)=>a+b,0)/14;atr[14]=v;for(let i=15;i<n;i++){v=(v*13+tr[i])/14;atr[i]=v;}}
  for(let i=19;i<n;i++){const a=c.slice(i-19,i+1),m=a.reduce((x,y)=>x+y,0)/20,sd=Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/20);bb[i]=sd?scale((c[i]-m)/sd,2):0;}
  return {c,e8,e21,e50,rsi,atr,bb};
 }
 function baseFeatures(cs,ind,i){
  const c=ind.c,a=Math.max(ind.atr[i],Math.abs(c[i])*.00001),ret=k=>i>=k?(c[i]-c[i-k])/a:0,bar=cs[i],range=Math.max(bar.high-bar.low,a*.05);
  return [scale(ret(1),2),scale(ret(3),3),scale(ret(5),4),scale(ret(10),5),scale(ret(20),7),
   scale(((ind.e8[i]||c[i])-(ind.e21[i]||c[i]))/a,2),scale(((ind.e21[i]||c[i])-(ind.e50[i]||c[i]))/a,3),
   (ind.rsi[i]-50)/50,scale(a/Math.max(Math.abs(c[i]),1e-9)*1000,2),clamp((bar.close-bar.open)/range,-1,1),ind.bb[i]||0];
 }
 function contextFeatures(cs,ind,i){
  if(i<1||!ind.atr[i])return [0,0,0];
  const a=Math.max(ind.atr[i],Math.abs(ind.c[i])*.00001),trend=ind.e21[i]&&ind.e50[i]?scale((ind.e21[i]-ind.e50[i])/a,3):0;
  const momentum=i>=3?scale((ind.c[i]-ind.c[i-3])/a,4):0;
  return [trend,momentum,(ind.rsi[i]-50)/50];
 }
 function atOrBefore(cs,time,seconds){let lo=0,hi=cs.length-1,ans=-1;while(lo<=hi){const m=(lo+hi)>>1;if(cs[m].time+seconds<=time){ans=m;lo=m+1;}else hi=m-1;}return ans;}
 function softmax(z){const m=Math.max(...z),e=z.map(v=>Math.exp(clamp(v-m,-30,30))),s=e.reduce((a,b)=>a+b,0)||1;return e.map(v=>v/s);}
 function predict(w,x){return softmax(w.map(row=>row.reduce((s,v,j)=>s+v*x[j],0)));}
 function samplesFor(m1,m5,m15){
  const a1=indicators(m1),a5=indicators(m5),a15=indicators(m15),out=[];
  for(let i=55;i<m1.length-HORIZON;i++){
   if(!(a1.atr[i]>0))continue;
   const j5=atOrBefore(m5,m1[i].time,300),j15=atOrBefore(m15,m1[i].time,900);
   if(j5<50||j15<50)continue;
   const move=(m1[i+HORIZON].close-m1[i].close)/a1.atr[i],y=move>.38?2:move<-.38?0:1;
   out.push({x:[1,...baseFeatures(m1,a1,i),...contextFeatures(m5,a5,j5),...contextFeatures(m15,a15,j15)],y});
  }
  return out;
 }
 function accuracy(w,set){if(!set.length)return null;let n=0;for(const s of set){const p=predict(w,s.x);if(p.indexOf(Math.max(...p))===s.y)n++;}return n/set.length;}
 function keyFor(k){return 'sfaiv3-mtf-model-'+String(k).replace(/[^a-z0-9_-]/gi,'_');}
 function train(set,key,lastTime){
  if(set.length<60)return null;
  const split=Math.max(40,Math.floor(set.length*.8)),trainSet=set.slice(0,Math.max(1,split-HORIZON)),testSet=set.slice(split);
  let w=Array.from({length:3},()=>Array(DIM+1).fill(0));
  for(let epoch=0;epoch<EPOCHS;epoch++)for(const s of trainSet){
   const p=predict(w,s.x);
   for(let k=0;k<3;k++){const err=p[k]-(k===s.y?1:0);for(let j=0;j<=DIM;j++)w[k][j]-=RATE*(err*s.x[j]+(j?L2*w[k][j]:0));}
  }
  const model={version:VERSION,weights:w,samples:set.length,trainedAt:Date.now(),lastTime,validationAccuracy:accuracy(w,testSet),validationCount:testSet.length};
  models.set(key,model);try{localStorage.setItem(keyFor(key),JSON.stringify(model));}catch(_){}
  return model;
 }
 function load(key){
  if(models.has(key))return models.get(key);
  try{const m=JSON.parse(localStorage.getItem(keyFor(key))||'null');if(m&&m.version===VERSION&&m.weights?.length===3&&m.weights.every(r=>r.length===DIM+1)){models.set(key,m);return m;}}catch(_){}
  return null;
 }
 function analyze(input,key){
  const m1=(input&&input.m1||[]).slice(0,-1),m5=(input&&input.m5||[]).slice(0,-1),m15=(input&&input.m15||[]).slice(0,-1);
  if(m1.length<900||m5.length<160||m15.length<60)return {status:'training',reason:'AI multi-timeframe membutuhkan minimal 900 candle M1, 160 candle M5, dan 60 candle M15.',samples:0};
  const set=samplesFor(m1,m5,m15),latest=m1[m1.length-1].time;
  let model=load(key);
  if(!model||model.lastTime!==latest)model=train(set,key,latest)||model;
  if(!model)return {status:'training',reason:'Sampel historis M1/M5/M15 belum cukup untuk melatih model.',samples:set.length};
  const a1=indicators(m1),a5=indicators(m5),a15=indicators(m15),i=m1.length-1,j5=atOrBefore(m5,m1[i].time,300),j15=atOrBefore(m15,m1[i].time,900);
  if(i<55||j5<50||j15<50||!a1.atr[i])return {status:'training',reason:'Menunggu candle lengkap pada ketiga timeframe.',samples:model.samples};
  const raw=predict(model.weights,[1,...baseFeatures(m1,a1,i),...contextFeatures(m5,a5,j5),...contextFeatures(m15,a15,j15)]);
  const f=baseFeatures(m1,a1,i),c5=contextFeatures(m5,a5,j5),c15=contextFeatures(m15,a15,j15);
  const m5Bias=c5[0],m15Bias=c15[0];
  // Blend learned probabilities with live price-action evidence. This reduces
  // excessive WAITs without treating a directional score as a win probability.
  const evidence=clamp(.24*f[0]+.19*f[1]+.13*f[2]+.10*f[5]+.10*f[6]+.10*m5Bias+.08*m15Bias+.06*f[7],-1,1);
  const techBuy=1/(1+Math.exp(-3.2*evidence));
  let buy=.55*raw[2]+.45*techBuy,sell=.55*raw[0]+.45*(1-techBuy);
  let wait=.70*raw[1]+.30*(1-Math.min(1,Math.abs(evidence)*1.35));
  const total=buy+sell+wait||1;const probs={sell:sell/total,wait:wait/total,buy:buy/total};
  const ranked=[{v:probs.sell,k:0},{v:probs.wait,k:1},{v:probs.buy,k:2}].sort((a,b)=>b.v-a.v),top=ranked[0],margin=top.v-ranked[1].v;
  const candidate=top.k===2?'BUY':top.k===0?'SELL':'WAIT';
  const atrWindow=a1.atr.slice(Math.max(14,i-50),i+1).filter(v=>v>0).sort((a,b)=>a-b),medianAtr=atrWindow.length?atrWindow[Math.floor(atrWindow.length/2)]:a1.atr[i],volatilityRatio=medianAtr>0?a1.atr[i]/medianAtr:1,volatilityExtreme=volatilityRatio>3.2;
  const opposing=(candidate==='BUY'&&m5Bias<-.45&&m15Bias<-.45)||(candidate==='SELL'&&m5Bias>.45&&m15Bias>.45);
  const confident=top.k!==1&&top.v>=.415&&margin>=.035&&!opposing&&!volatilityExtreme;
  const decision=confident?candidate:'WAIT';
  const regime=Math.abs(m15Bias)>.35?'TREND KUAT':Math.abs(m15Bias)>.12?'TREND LEMAH':'SIDEWAYS / NETRAL';
  return {status:'ready',decision,candidate,probabilities:probs,modelProbabilities:{sell:raw[0],wait:raw[1],buy:raw[2]},confidence:top.v,margin,evidence,m5Bias,m15Bias,alignment:!opposing,regime,volatilityRatio,volatilityExtreme,samples:model.samples,validationAccuracy:model.validationAccuracy,validationCount:model.validationCount,reason:confident?'Arah '+candidate+' didukung gabungan model terlatih dan momentum harga M1/M5/M15.':volatilityExtreme?'Volatilitas melonjak ekstrem; risiko eksekusi terlalu tinggi.':opposing?'M5 dan M15 sama-sama berlawanan kuat dengan sinyal M1.':'Bukti arah belum cukup kuat; tunggu setup berikutnya.',trainedAt:model.trainedAt};
 }
 window.SmartForexAI={analyze,version:VERSION};
})();