/* Smart Forex AI V4 — adaptive hybrid ensemble, local-first.
 * Fast cached inference + bounded online learning; Deriv remains the price source.
 * Probabilities are calibrated directional scores, never guaranteed win rates.
 */
(function(){
 'use strict';
 const VERSION=6, HORIZON=3, MIN={m1:240,m5:60,m15:20,m60:20,m1440:10}, DIM=24, MAX_TRAIN=1400, EPOCHS=7;
 const models=new Map(), results=new Map(), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const tanh=(x,s)=>Math.tanh(x/Math.max(s,1e-9));
 function normalizeCandles(rows){const byTime=new Map();for(const c of Array.isArray(rows)?rows:[]){const v={time:Number(c?.time),open:Number(c?.open),high:Number(c?.high),low:Number(c?.low),close:Number(c?.close)};if(!Object.values(v).every(Number.isFinite))continue;if(v.high<Math.max(v.open,v.close,v.low)||v.low>Math.min(v.open,v.close,v.high))continue;byTime.set(v.time,v);}return [...byTime.values()].sort((a,b)=>a.time-b.time);}
 function outcomeKey(key,mode){return 'sfaiv4-outcomes-'+String(key).replace(/[^a-z0-9_-]/gi,'_')+'-'+mode;}
 function getOutcomeStats(key,mode){try{const a=JSON.parse(localStorage.getItem(outcomeKey(key,mode))||'[]');const recent=Array.isArray(a)?a.slice(-100):[];const wins=recent.filter(x=>x==='win').length;return {count:recent.length,wins,winRate:recent.length?wins/recent.length:null};}catch(_){return {count:0,wins:0,winRate:null};}}
 function adaptiveFloor(key,mode,base){const s=getOutcomeStats(key,mode);if(s.count<12)return base;const adjust=s.winRate<.45?.04:s.winRate>.62?-.015:0;return clamp(base+adjust,base-.015,base+.05);}
 function recordOutcome(key,mode,outcome){if(!['win','loss'].includes(outcome)||!['scalping','intraday','swing'].includes(mode))return getOutcomeStats(key,mode);try{const k=outcomeKey(key,mode),a=JSON.parse(localStorage.getItem(k)||'[]');a.push(outcome);localStorage.setItem(k,JSON.stringify(a.slice(-100)));}catch(_){}return getOutcomeStats(key,mode);}

 const keyFor=k=>'sfaiv4-hybrid-'+String(k).replace(/[^a-z0-9_-]/gi,'_');
 function indicators(cs){
  const n=cs.length,c=cs.map(x=>x.close),ema=p=>{const o=Array(n).fill(null);if(n<p)return o;let v=c.slice(0,p).reduce((a,b)=>a+b,0)/p;o[p-1]=v;const k=2/(p+1);for(let i=p;i<n;i++){v=c[i]*k+v*(1-k);o[i]=v;}return o;};
  const e8=ema(8),e21=ema(21),e50=ema(50),r=Array(n).fill(50),a=Array(n).fill(0),bb=Array(n).fill(0),tr=cs.map((x,i)=>i?Math.max(x.high-x.low,Math.abs(x.high-c[i-1]),Math.abs(x.low-c[i-1])):x.high-x.low);
  if(n>14){let g=0,l=0;for(let i=1;i<=14;i++){let d=c[i]-c[i-1];g+=Math.max(d,0);l+=Math.max(-d,0);}let ag=g/14,al=l/14;r[14]=al?100-100/(1+ag/al):100;for(let i=15;i<n;i++){let d=c[i]-c[i-1];ag=(ag*13+Math.max(d,0))/14;al=(al*13+Math.max(-d,0))/14;r[i]=al?100-100/(1+ag/al):100;}let av=tr.slice(1,15).reduce((x,y)=>x+y,0)/14;a[14]=av;for(let i=15;i<n;i++){av=(av*13+tr[i])/14;a[i]=av;}}
  for(let i=19;i<n;i++){const z=c.slice(i-19,i+1),m=z.reduce((x,y)=>x+y,0)/20,sd=Math.sqrt(z.reduce((x,y)=>x+(y-m)**2,0)/20);bb[i]=sd?(c[i]-m)/(2*sd):0;}
  return {c,e8,e21,e50,r,a,bb};
 }
 function feat(cs,z,i){
  const c=z.c,a=Math.max(z.a[i]||0,Math.abs(c[i])*.00001),ret=k=>i>=k?(c[i]-c[i-k])/a:0,b=cs[i],range=Math.max(b.high-b.low,a*.05);
  return [tanh(ret(1),2),tanh(ret(3),3),tanh(ret(5),4),tanh(ret(10),5),tanh(ret(20),7),tanh(((z.e8[i]||c[i])-(z.e21[i]||c[i]))/a,2),tanh(((z.e21[i]||c[i])-(z.e50[i]||c[i]))/a,3),(z.r[i]-50)/50,tanh((z.a[i]||a)/Math.max(Math.abs(c[i]),1e-8)*1000,2),clamp((b.close-b.open)/range,-1,1),z.bb[i]||0];
 }
 function context(z,i){if(i<1||!z.a[i])return [0,0,0];const a=Math.max(z.a[i],Math.abs(z.c[i])*.00001);return [tanh(((z.e21[i]||z.c[i])-(z.e50[i]||z.c[i]))/a,3),tanh((z.c[i]-z.c[Math.max(0,i-3)])/a,4),(z.r[i]-50)/50];}
 function at(cs,time,sec){let lo=0,hi=cs.length-1,out=-1;while(lo<=hi){const m=(lo+hi)>>1;if(cs[m].time+sec<=time){out=m;lo=m+1;}else hi=m-1;}return out;}
 function softmax(z,temp=1){const m=Math.max(...z),e=z.map(v=>Math.exp(clamp((v-m)/temp,-25,25))),s=e.reduce((a,b)=>a+b,0)||1;return e.map(v=>v/s);}
 function predict(w,x,temp){return softmax(w.map(row=>row.reduce((s,v,j)=>s+v*x[j],0)),temp||1);}
 function makeSamples(m1,m5,m15,m60,m1440){
  const a1=indicators(m1),a5=indicators(m5),a15=indicators(m15),a60=indicators(m60),a1440=indicators(m1440),out=[];
  for(let i=55;i<m1.length-HORIZON;i++){if(!(a1.a[i]>0))continue;const t=m1[i].time,j5=at(m5,t,300),j15=at(m15,t,900),j60=at(m60,t,3600),j1440=at(m1440,t,86400);if(j5<20||j15<10||j60<10||j1440<5)continue;
   const move=(m1[i+HORIZON].close-m1[i].close)/a1.a[i],y=move>.32?2:move<-.32?0:1;
   out.push({x:[1,...feat(m1,a1,i),...context(a5,j5),...context(a15,j15),...context(a60,j60),...context(a1440,j1440),1],y,time:t});
  }return out.slice(-MAX_TRAIN);
 }
 function trainInitial(set){
  if(set.length<50)return null;const split=Math.max(35,Math.floor(set.length*.82)),tr=set.slice(0,split),test=set.slice(split);
  let w=Array.from({length:3},()=>Array(DIM+1).fill(0));
  for(let ep=0;ep<EPOCHS;ep++)for(const s of tr){const p=predict(w,s.x,1);for(let k=0;k<3;k++){const err=p[k]-(s.y===k?1:0);for(let j=0;j<=DIM;j++)w[k][j]-=.035*(err*s.x[j]+(j?.001*w[k][j]:0));}}
  let correct=0,brier=0;for(const s of test){const p=predict(w,s.x,1.12);if(p.indexOf(Math.max(...p))===s.y)correct++;for(let k=0;k<3;k++)brier+=(p[k]-(s.y===k?1:0))**2;}
  return {version:VERSION,w,lastTrainedTime:set[tr.length-1]?.time||0,samples:set.length,validationAccuracy:test.length?correct/test.length:null,validationCount:test.length,temperature:1.12,brier:test.length?brier/(test.length*3):null,calibrationCount:0,updates:0};
 }
 function onlineUpdate(model,s){
  const p=predict(model.w,s.x,1);for(let k=0;k<3;k++){const err=p[k]-(s.y===k?1:0);for(let j=0;j<=DIM;j++)model.w[k][j]-=.012*(err*s.x[j]+(j?.001*model.w[k][j]:0));}
  model.lastTrainedTime=s.time;model.samples++;model.updates++;
 }
 function load(key){if(models.has(key))return models.get(key);try{const m=JSON.parse(localStorage.getItem(keyFor(key))||'null');if(m?.version===VERSION&&m.w?.length===3&&m.w.every(r=>r.length===DIM+1)){models.set(key,m);return m;}}catch(_){}return null;}
 function save(key,m){models.set(key,m);try{localStorage.setItem(keyFor(key),JSON.stringify(m));}catch(_){}}
 function regime(cs,z,i){const a=Math.max(z.a[i]||0,1e-9),trend=Math.abs(((z.e21[i]||z.c[i])-(z.e50[i]||z.c[i]))/a),vol=z.a.slice(Math.max(14,i-50),i+1).filter(x=>x>0).sort((x,y)=>x-y),med=vol.length?vol[Math.floor(vol.length/2)]:a,vr=a/Math.max(med,1e-9);let name=trend>.8?'TRENDING':trend<.22?'RANGING':'TRANSITION';if(vr>2.4)name+=' · HIGH VOL';return {name,trend,volatilityRatio:vr};}
 function analyze(input,key,mode='intraday'){
  const m1=normalizeCandles(input?.m1).slice(0,-1),m5=normalizeCandles(input?.m5).slice(0,-1),m15=normalizeCandles(input?.m15).slice(0,-1),m60=normalizeCandles(input?.m60).slice(0,-1),m1440=normalizeCandles(input?.m1440).slice(0,-1);
  if(m1.length<MIN.m1||m5.length<MIN.m5||m15.length<MIN.m15||m60.length<MIN.m60||m1440.length<MIN.m1440)return {status:'training',reason:'Pemanasan data: perlu minimal 240 candle M1, 60 M5, 20 M15, 20 H1, dan 10 D1.',samples:0};
  const latest=m1[m1.length-1].time,cacheKey=key+'|'+mode+'|'+latest;if(results.has(cacheKey))return results.get(cacheKey);
  const a1=indicators(m1),a5=indicators(m5),a15=indicators(m15),a60=indicators(m60),a1440=indicators(m1440),i=m1.length-1,j5=at(m5,m1[i].time,300),j15=at(m15,m1[i].time,900),j60=at(m60,m1[i].time,3600),j1440=at(m1440,m1[i].time,86400);
  if(i<55||j5<20||j15<10||j60<10||j1440<5||!a1.a[i])return {status:'training',reason:'Menunggu candle tertutup dan konteks M5/M15/H1/D1 terbentuk.',samples:0};
  let model=load(key);
  if(!model){
   const samples=makeSamples(m1,m5,m15,m60,m1440);model=trainInitial(samples);
   if(!model)return {status:'training',reason:'Sampel pembelajaran belum cukup; mengumpulkan data.',samples:samples.length};
   model.lastTrainedTime=samples[samples.length-1]?.time||0;model.lastInputTime=latest;save(key,model);
  }else if(latest>(model.lastInputTime||0)){
   const si=m1.length-HORIZON-1,j5s=at(m5,m1[si]?.time||0,300),j15s=at(m15,m1[si]?.time||0,900),j60s=at(m60,m1[si]?.time||0,3600),j1440s=at(m1440,m1[si]?.time||0,86400);
   if(si>=55&&j5s>=20&&j15s>=10&&j60s>=10&&j1440s>=5&&a1.a[si]){
    const move=(m1[si+HORIZON].close-m1[si].close)/Math.max(a1.a[si],1e-9),y=move>.32?2:move<-.32?0:1;
    const sample={time:m1[si].time,x:[1,...feat(m1,a1,si),...context(a5,j5s),...context(a15,j15s),...context(a60,j60s),...context(a1440,j1440s),1],y};
    if(sample.time>model.lastTrainedTime)onlineUpdate(model,sample);
   }
  }
  const x=[1,...feat(m1,a1,i),...context(a5,j5),...context(a15,j15),...context(a60,j60),...context(a1440,j1440),1],raw=predict(model.w,x,model.temperature);
  const f=feat(m1,a1,i),c5=context(a5,j5),c15=context(a15,j15),c60=context(a60,j60),c1440=context(a1440,j1440),evidence=clamp(.18*f[0]+.14*f[1]+.10*f[2]+.10*f[5]+.08*f[6]+.04*f[7]+.08*c5[0]+.08*c15[0]+.10*c60[0]+.10*c1440[0],-1,1);
  const heuristic=1/(1+Math.exp(-3.1*evidence)),trendScore=clamp(.5+.12*c5[0]+.12*c15[0]+.14*c60[0]+.16*c1440[0],.05,.95);
  let buy=.62*raw[2]+.25*heuristic+.13*trendScore,sell=.62*raw[0]+.25*(1-heuristic)+.13*(1-trendScore),wait=.72*raw[1]+.28*(1-Math.min(1,Math.abs(evidence)*1.25));
  const total=buy+sell+wait||1;buy/=total;sell/=total;wait/=total;
  const sorted=[buy,sell,wait].sort((a,b)=>b-a),top=sorted[0],margin=top-sorted[1],candidate=buy>sell?'BUY':'SELL';
  const rg=regime(m1,a1,i),opposing=(candidate==='BUY'&&((c5[0]<-.65&&c15[0]<-.65)||(c60[0]<-.65&&c1440[0]<-.65)))||(candidate==='SELL'&&((c5[0]>.65&&c15[0]>.65)||(c60[0]>.65&&c1440[0]>.65)));
  const extreme=rg.volatilityRatio>3.4,minimum=adaptiveFloor(key,mode,rg.name.startsWith('RANGING')?.49:.455);
  const confident=top>=minimum&&margin>=.055&&!opposing&&!extreme&&Math.max(buy,sell)>wait;
  const decision=confident?candidate:'WAIT';
  const result={status:'ready',decision,candidate,probabilities:{buy,sell,wait},modelProbabilities:{buy:raw[2],sell:raw[0],wait:raw[1]},confidence:top,margin,evidence,m5Bias:c5[0],m15Bias:c15[0],h1Bias:c60[0],d1Bias:c1440[0],alignment:!opposing,regime:rg.name,volatilityRatio:rg.volatilityRatio,samples:model.samples,updates:model.updates,validationAccuracy:model.validationAccuracy,validationCount:model.validationCount,brier:model.brier,reason:confident?'Gabungan model adaptif, momentum M1, tren M5/M15/H1/D1, dan kondisi volatilitas mendukung '+candidate+'.':extreme?'Volatilitas ekstrem; risiko sinyal terlalu tinggi.':opposing?'Tren M5 dan M15 berlawanan kuat dengan kandidat arah.':'Keunggulan arah belum melewati ambang kualitas; menunggu lebih baik daripada memaksakan entry.',trainedAt:model.lastTrainedTime,learning:getOutcomeStats(key,mode),adaptiveThreshold:minimum};model.lastInputTime=latest;save(key,model);results.set(cacheKey,result);if(results.size>8)results.delete(results.keys().next().value);return result;
 }

 function analyzeScalping(input,key){
  const m1=normalizeCandles(input?.m1).slice(0,-1),m5=normalizeCandles(input?.m5).slice(0,-1),m15=normalizeCandles(input?.m15).slice(0,-1);
  if(m1.length<240||m5.length<55||m15.length<55)return {status:'training',reason:'Scalping membutuhkan minimal 240 candle M1, 55 candle M5, dan 55 candle M15 yang sudah tertutup.',samples:0};
  const a1=indicators(m1),a5=indicators(m5),a15=indicators(m15),i=m1.length-1,j5=m5.length-1,j15=m15.length-1;
  if(!a1.a[i]||!a5.a[j5]||!a15.a[j15])return {status:'training',reason:'Indikator M1/M5/M15 belum siap.',samples:0};
  const f=feat(m1,a1,i),c5=context(a5,j5),c15=context(a15,j15),rg=regime(m1,a1,i);
  const trend=.34*f[5]+.24*f[6]+.18*c5[0]+.24*c15[0],momentum=.42*f[0]+.28*f[1]+.18*f[2]+.12*f[7];
  const evidence=clamp(.56*trend+.34*momentum+clamp(f[10]*.18,-.25,.25),-1,1);
  const buyRaw=1/(1+Math.exp(-3.2*evidence)),sellRaw=1-buyRaw,volatilityPenalty=rg.volatilityRatio>3.1?.20:rg.volatilityRatio<.45?.10:0;
  const alignment=Math.sign(c5[0])===Math.sign(c15[0])&&Math.sign(c5[0])!==0;
  const conflict=(evidence>.2&&(c5[0]<-.55||c15[0]<-.55))||(evidence<-.2&&(c5[0]>.55||c15[0]>.55));
  const confidence=clamp(Math.max(buyRaw,sellRaw)-volatilityPenalty-(alignment?0:.07),0,1);
  const threshold=adaptiveFloor(key,'scalping',.61),learning=getOutcomeStats(key,'scalping');
  const decision=conflict||rg.volatilityRatio>4||confidence<threshold?'WAIT':buyRaw>sellRaw?'BUY':'SELL';
  const wait=decision==='WAIT'?.55:Math.max(.08,1-confidence),sum=buyRaw+sellRaw+wait;
  return {status:'ready',decision,candidate:buyRaw>sellRaw?'BUY':'SELL',probabilities:{buy:buyRaw/sum,sell:sellRaw/sum,wait:wait/sum},confidence,evidence,m5Bias:c5[0],m15Bias:c15[0],alignment,regime:rg.name,volatilityRatio:rg.volatilityRatio,samples:m1.length,learning,adaptiveThreshold:threshold,reason:conflict?'Konflik arah M5/M15 melawan momentum M1; tunggu konfirmasi.':rg.volatilityRatio>4?'Volatilitas M1 ekstrem; hindari sinyal agresif.':decision==='WAIT'?'Momentum, tren M5/M15, atau keyakinan belum cukup kuat.':'Kombinasi momentum M1, struktur tren, dan konfirmasi M5/M15 mendukung '+decision+'.'};
 }
 window.SmartForexAI={analyze,analyzeScalping,recordOutcome,getOutcomeStats,version:VERSION,minimum:MIN};
})();