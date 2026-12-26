/* Smart Forex AI V3 — on-device adaptive ML engine.
 * Trains a 3-class softmax classifier from Deriv candle history.
 * No network calls; weights are stored locally per symbol/timeframe.
 */
(function(){
 'use strict';
 const VERSION=1, HORIZON=3, DIM=10, EPOCHS=16, RATE=.045, L2=.0008;
 const models=new Map();
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const sigmoidScale=(x,s)=>Math.tanh(x/s);
 function indicators(cs){
  const n=cs.length, close=cs.map(c=>c.close), ema8=[],ema21=[],ema50=[],rsi=Array(n).fill(50),atr=Array(n).fill(0);
  function makeEma(p){const out=Array(n).fill(null);if(n<p)return out;let v=close.slice(0,p).reduce((a,b)=>a+b,0)/p;out[p-1]=v;const k=2/(p+1);for(let i=p;i<n;i++){v=close[i]*k+v*(1-k);out[i]=v;}return out;}
  const e8=makeEma(8),e21=makeEma(21),e50=makeEma(50);
  let gain=0,loss=0;
  if(n>14){for(let i=1;i<=14;i++){const d=close[i]-close[i-1];gain+=Math.max(0,d);loss+=Math.max(0,-d);}let ag=gain/14,al=loss/14;rsi[14]=al===0?100:100-100/(1+ag/al);for(let i=15;i<n;i++){const d=close[i]-close[i-1];ag=(ag*13+Math.max(0,d))/14;al=(al*13+Math.max(0,-d))/14;rsi[i]=al===0?100:100-100/(1+ag/al);}}
  const tr=cs.map((c,i)=>i?Math.max(c.high-c.low,Math.abs(c.high-cs[i-1].close),Math.abs(c.low-cs[i-1].close)):c.high-c.low);
  if(n>14){let v=tr.slice(1,15).reduce((a,b)=>a+b,0)/14;atr[14]=v;for(let i=15;i<n;i++){v=(v*13+tr[i])/14;atr[i]=v;}}
  return {close,e8,e21,e50,rsi,atr};
 }
 function features(cs,ind,i){
  const c=ind.close, a=Math.max(ind.atr[i],Math.abs(c[i])*.00001), ret=k=>i>=k?((c[i]-c[i-k])/a):0;
  const range=Math.max(cs[i].high-cs[i].low,a*.05);
  return [
   sigmoidScale(ret(1),2),sigmoidScale(ret(3),3),sigmoidScale(ret(5),4),
   sigmoidScale(ret(10),5),sigmoidScale(ret(20),7),
   sigmoidScale(((ind.e8[i]||c[i])-(ind.e21[i]||c[i]))/a,2),
   sigmoidScale(((ind.e21[i]||c[i])-(ind.e50[i]||c[i]))/a,3),
   (ind.rsi[i]-50)/50,
   sigmoidScale((a/Math.max(Math.abs(c[i]),1e-9))*1000,2),
   clamp((cs[i].close-cs[i].open)/range,-1,1)
  ];
 }
 function softmax(z){const m=Math.max(...z),e=z.map(v=>Math.exp(clamp(v-m,-30,30))),s=e.reduce((a,b)=>a+b,0)||1;return e.map(v=>v/s);}
 function predictRow(w,x){return softmax(w.map(row=>row.reduce((s,v,j)=>s+v*x[j],0)));}
 function makeSamples(cs){
  const ind=indicators(cs),out=[];
  for(let i=55;i<cs.length-HORIZON;i++){
   const a=ind.atr[i];if(!(a>0))continue;
   const move=(cs[i+HORIZON].close-cs[i].close)/a;
   const label=move>.38?2:move<-.38?0:1;
   out.push({x:[1,...features(cs,ind,i)],y:label});
  }
  return out;
 }
 function accuracy(w,samples){if(!samples.length)return 0;let ok=0;for(const s of samples){const p=predictRow(w,s.x);if(p.indexOf(Math.max(...p))===s.y)ok++;}return ok/samples.length;}
 function storageKey(key){return 'sfaiv3-local-model-'+key.replace(/[^a-z0-9_-]/gi,'_');}
 function train(cs,key){
  const samples=makeSamples(cs);if(samples.length<60)return null;
  const split=Math.max(40,Math.floor(samples.length*.8)),trainSet=samples.slice(0,split),testSet=samples.slice(split);
  let w=Array.from({length:3},()=>Array(DIM+1).fill(0));
  for(let epoch=0;epoch<EPOCHS;epoch++){
   let loss=0;
   for(let q=0;q<trainSet.length;q++){
    const s=trainSet[q],p=predictRow(w,s.x);loss-=Math.log(Math.max(1e-8,p[s.y]));
    for(let k=0;k<3;k++){const err=p[k]-(k===s.y?1:0);for(let j=0;j<=DIM;j++)w[k][j]-=RATE*(err*s.x[j]+(j?L2*w[k][j]:0));}
   }
  }
  const model={version:VERSION,weights:w,samples:samples.length,trainedAt:Date.now(),lastTime:cs[cs.length-1].time,accuracy:accuracy(w,testSet)};
  models.set(key,model);
  try{localStorage.setItem(storageKey(key),JSON.stringify(model));}catch(_){}
  return model;
 }
 function load(key){
  if(models.has(key))return models.get(key);
  try{const raw=localStorage.getItem(storageKey(key));if(raw){const m=JSON.parse(raw);if(m.version===VERSION&&m.weights?.length===3&&m.weights.every(r=>r.length===DIM+1)){models.set(key,m);return m;}}}catch(_){}
  return null;
 }
 function analyze(candles,key){
  if(!Array.isArray(candles)||candles.length<120)return {status:'training',reason:'AI membutuhkan minimal 120 candle untuk mulai belajar dari data historis.',samples:0};
  const closed=candles.slice(0,-1);
  let model=load(key);
  const latest=closed[closed.length-1]?.time||0;
  if(!model||latest-model.lastTime>=0 && latest!==model.lastTime){
   model=train(closed,key)||model;
  }
  if(!model)return {status:'training',reason:'Data historis belum cukup untuk melatih model lokal.',samples:0};
  const ind=indicators(closed),i=closed.length-1;
  if(i<55||!(ind.atr[i]>0))return {status:'training',reason:'AI sedang menunggu candle lengkap.',samples:model.samples};
  const p=predictRow(model.weights,[1,...features(closed,ind,i)]);
  const sorted=p.map((v,k)=>({v,k})).sort((a,b)=>b.v-a.v),top=sorted[0],margin=top.v-sorted[1].v;
  const side=top.k===2?'BUY':top.k===0?'SELL':'WAIT';
  const confident=top.v>=.48&&margin>=.08&&top.k!==1;
  const decision=confident?side:'WAIT';
  return {status:'ready',decision,probabilities:{sell:p[0],wait:p[1],buy:p[2]},confidence:top.v,margin,samples:model.samples,validationAccuracy:model.accuracy,reason:confident?'Model lokal memilih '+side+' berdasarkan pola candle yang dipelajari.':'Model belum cukup yakin; keputusan aman adalah WAIT.',trainedAt:model.trainedAt};
 }
 window.SmartForexAI={analyze,version:VERSION};
})();