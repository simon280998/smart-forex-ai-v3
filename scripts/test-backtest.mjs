import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const source=await readFile('backtest-engine.js','utf8');
const context={window:{}};vm.runInNewContext(source,context);
const make=(n,sec,start=1700000000)=>{const out=[];let p=100;for(let i=0;i<n;i++){const drift=Math.sin(i/18)*.09+.025;const o=p;p+=drift;out.push({time:start+i*sec,open:o,high:Math.max(o,p)+.12,low:Math.min(o,p)-.12,close:p});}return out;};
const result=context.window.SFBacktest.run({mode:'scalping',symbol:'TEST',m1:make(1800,60),m5:make(500,300),m15:make(180,900),m60:make(100,3600),m1440:make(30,86400)});
if(!['ready','insufficient'].includes(result.status))throw new Error('Unexpected backtest status');
if(result.status==='ready'){for(const k of ['trades','winRate','profitFactor','expectancy','maxDrawdownR'])if(!(k in result.summary))throw new Error('Missing metric '+k);if(result.summary.trades<0)throw new Error('Invalid trade count');}
const bad=context.window.SFBacktest.run({mode:'scalping',m1:[{time:1,open:2,high:1,low:3,close:2}],m5:[],m15:[]});
if(bad.status!=='insufficient')throw new Error('Invalid candle handling failed');
console.log('Backtest engine tests passed:',result.status,result.summary?.trades??0,'trades; malformed input rejected.');
