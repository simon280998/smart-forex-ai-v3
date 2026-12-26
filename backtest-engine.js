/* Walk-forward historical backtest for the three app modes.
 * Uses only closed candles and confirmed higher-timeframe bars.
 * Conservative intrabar ordering: SL wins when SL and TP occur in one candle.
 */
(function(){
 'use strict';
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const validCandle=c=>c&&Number.isFinite(c.time)&&Number.isFinite(c.open)&&Number.isFinite(c.high)&&Number.isFinite(c.low)&&Number.isFinite(c.close)&&c.high>=Math.max(c.open,c.close,c.low)&&c.low<=Math.min(c.open,c.close,c.high);
 function clean(rows){const map=new Map();for(const c of rows||[])if(validCandle(c))map.set(c.time,{time:c.time,open:c.open,high:c.high,low:c.low,close:c.close});return [...map.values()].sort((a,b)=>a.time-b.time);}
 function ema(values,p){if(values.length<p)return null;let v=values.slice(0,p).reduce((a,b)=>a+b,0)/p;const k=2/(p+1);for(let i=p;i<values.length;i++)v=values[i]*k+v*(1-k);return v;}
 function atr(rows,p=14){if(rows.length<p+1)return null;const tr=[];for(let i=1;i<rows.length;i++){const c=rows[i],prev=rows[i-1].close;tr.push(Math.max(c.high-c.low,Math.abs(c.high-prev),Math.abs(c.low-prev)));}return tr.slice(-p).reduce((a,b)=>a+b,0)/p;}
 function rsi(values,p=14){if(values.length<=p)return null;let g=0,l=0;for(let i=1;i<=p;i++){const d=values[i]-values[i-1];g+=Math.max(d,0);l+=Math.max(-d,0);}let ag=g/p,al=l/p;for(let i=p+1;i<values.length;i++){const d=values[i]-values[i-1];ag=(ag*(p-1)+Math.max(d,0))/p;al=(al*(p-1)+Math.max(-d,0))/p;}return al===0?100:100-100/(1+ag/al);}
 function reading(rows){if(rows.length<55)return null;const closes=rows.map(x=>x.close),a=atr(rows),fast=ema(closes,20),slow=ema(closes,50),mom=rsi(closes);if(![a,fast,slow,mom].every(Number.isFinite)||a<=0)return null;const price=closes.at(-1),slope=Math.tanh((fast-slow)/(a*1.4)),momentum=clamp((mom-50)/18,-1,1),position=Math.tanh((price-fast)/(a*1.5));return {score:.48*slope+.32*momentum+.20*position,atr:a,close:price,rows};}
 function lastClosed(rows,sec,decisionTime){let lo=0,hi=rows.length-1,out=-1;while(lo<=hi){const m=(lo+hi)>>1;if(rows[m].time+sec<=decisionTime){out=m;lo=m+1;}else hi=m-1;}return out;}
 function metric(trades){const wins=trades.filter(t=>t.r>0),losses=trades.filter(t=>t.r<0),sum=trades.reduce((s,t)=>s+t.r,0),grossWin=wins.reduce((s,t)=>s+t.r,0),grossLoss=-losses.reduce((s,t)=>s+t.r,0);let eq=0,peak=0,dd=0;for(const t of trades){eq+=t.r;peak=Math.max(peak,eq);dd=Math.max(dd,peak-eq);}return {trades:trades.length,wins:wins.length,losses:losses.length,expired:trades.filter(t=>t.outcome==='TIME').length,winRate:trades.length?wins.length/trades.length:null,profitFactor:grossLoss?grossWin/grossLoss:grossWin?null:0,expectancy:trades.length?sum/trades.length:null,maxDrawdownR:dd,totalR:sum};}
 function run(input){
  const mode=input?.mode||'scalping',cfg=mode==='intraday'?{base:900,confirm:3600,confirm2:0,rr:2,atrStop:1.6,lookback:20,hold:24,threshold:.19}:mode==='swing'?{base:3600,confirm:86400,confirm2:0,rr:2.5,atrStop:2,lookback:30,hold:72,threshold:.19}:{base:60,confirm:300,confirm2:900,rr:1.5,atrStop:1.25,lookback:15,hold:20,threshold:.19};
  const all={60:clean(input?.m1),300:clean(input?.m5),900:clean(input?.m15),3600:clean(input?.m60),86400:clean(input?.m1440)};
  const base=all[cfg.base],confirm=all[cfg.confirm],confirm2=cfg.confirm2?all[cfg.confirm2]:[];
  const report={mode,symbol:String(input?.symbol||''),data:{m1:all[60].length,m5:all[300].length,m15:all[900].length,h1:all[3600].length,d1:all[86400].length},trades:0};
  if(base.length<120||confirm.length<55||(cfg.confirm2&&confirm2.length<55)){return {status:'insufficient',reason:'Riwayat belum cukup untuk backtest mode '+mode+'. Diperlukan minimal 120 candle timeframe utama dan 55 candle timeframe konfirmasi.',...report};}
  const baseSec=cfg.base,alignedConfirm=lastClosed(confirm,cfg.confirm,base[base.length-2].time+baseSec);report.alignedConfirm=alignedConfirm+1;if(alignedConfirm<54)return {status:'insufficient',reason:'Riwayat timeframe konfirmasi yang selaras waktunya baru '+(alignedConfirm+1)+' candle; perlu minimal 55 candle tertutup sebelum akhir histori timeframe utama.',...report};const signals=[];
  for(let i=54;i<base.length-2;i++){
   const b=reading(base.slice(0,i+1));if(!b)continue;
   const decisionTime=base[i].time+baseSec,j=lastClosed(confirm,cfg.confirm,decisionTime),j2=cfg.confirm2?lastClosed(confirm2,cfg.confirm2,decisionTime):-1;
   if(j<54||(cfg.confirm2&&j2<54))continue;
   const c=reading(confirm.slice(0,j+1)),c2=cfg.confirm2?reading(confirm2.slice(0,j2+1)):null;if(!c||(cfg.confirm2&&!c2))continue;
   const score=cfg.confirm2?(b.score*.48+c.score*.25+c2.score*.17):(b.score*.62+c.score*.30);
   const side=score>cfg.threshold?'buy':score< -cfg.threshold?'sell':null;if(!side)continue;
   const conflict=cfg.confirm2?((b.score>.22&&(c.score<-.28||c2.score<-.28))||(b.score<-.22&&(c.score>.28||c2.score>.28))):((b.score>.22&&c.score<-.28)||(b.score<-.22&&c.score>.28));
   if(conflict)continue;
   const recent=b.rows.slice(-cfg.lookback),buffer=b.atr*.15;let sl=side==='buy'?Math.min(...recent.map(x=>x.low))-buffer:Math.max(...recent.map(x=>x.high))+buffer;
   let risk=Math.abs(b.close-sl);if(!(risk>b.atr*.25&&risk<b.atr*6)){sl=side==='buy'?b.close-b.atr*cfg.atrStop:b.close+b.atr*cfg.atrStop;risk=Math.abs(b.close-sl);}
   if(!(risk>0&&Number.isFinite(risk)))continue;
   const entry=base[i+1].open,tp=side==='buy'?entry+risk*cfg.rr:entry-risk*cfg.rr;
   if(!Number.isFinite(entry)||entry<=0)continue;
   signals.push({index:i,side,entry,sl,tp,risk,score,time:base[i+1].time});
  }
  const split=Math.floor(base.length*.70),allTrades=[],oosTrades=[];let nextFree=0;
  for(const s of signals){if(s.index<nextFree)continue;let result=null;
   for(let k=s.index+1;k<Math.min(base.length,s.index+1+cfg.hold);k++){const c=base[k],hitSl=s.side==='buy'?c.low<=s.sl:c.high>=s.sl,hitTp=s.side==='buy'?c.high>=s.tp:c.low<=s.tp;if(hitSl||hitTp){result={r:hitSl?-1:cfg.rr,outcome:hitSl?'SL':'TP',exitTime:c.time};nextFree=k;break;}}
   if(!result){const k=Math.min(base.length-1,s.index+cfg.hold);if(k<=s.index+1)continue;const close=base[k].close,move=s.side==='buy'?close-s.entry:s.entry-close;result={r:clamp(move/s.risk,-1,cfg.rr),outcome:'TIME',exitTime:base[k].time};nextFree=k;}
   const trade={...s,...result};allTrades.push(trade);if(s.index>=split)oosTrades.push(trade);
  }
  const overall=metric(allTrades),oos=metric(oosTrades);
  return {status:'ready',...report,summary:overall,outOfSample:oos,splitAt:base[split]?.time||null,signals:signals.length,method:'Chronological walk-forward, closed candles only; next-candle open entry; SL-first same-candle handling; no spread, commission or slippage model.'};
 }
 window.SFBacktest={run,version:1};
})();