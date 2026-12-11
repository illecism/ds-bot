const fs=require('node:fs');const s=fs.readFileSync('src/dsbot-v4.js','utf8');const grab=(a,b)=>s.slice(s.indexOf(a),s.indexOf(b));const snippet=grab('  function parseRowMetrics(','  function skillRows()')+grab('  function timeBucket(','  function accountTime(')+grab('  function cleanTrainingRate(','  function rate(key)')+grab('  function cacheFresh(','  function topVerified(');
const {parseRowMetrics,timeBucket,cleanTrainingRate,cacheFresh}=new Function(snippet+';return {parseRowMetrics,timeBucket,cleanTrainingRate,cacheFresh}')();
let n=0;function eq(a,b){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}));n++}
const row=(t,ls=[],m=[])=>parseRowMetrics(t,ls,m);
eq(row('Burn Logs +30XP').xp,30);eq(row('Burn Logs +1,250 XP').xp,1250);eq(row('Burn Logs',['30 XP']).xp,30);
eq(row('Burn Logs',['2s','1.6s'],[{id:'row-xp',text:'+42XP'},{id:'row-xp-base',text:'30 XP'},{id:'row-success-chance',text:'80% success'}]),{xp:42,xpSource:'marker',markerXP:42,baseXP:30,baseSecs:2,effectiveSecs:1.6,successPct:80});
eq(row('Burn Logs +30XP +40 XP').xp,0);eq(row('Burn Logs',['3s']).effectiveSecs,null);eq(row('Burn Logs',[],[{id:'row-xp',text:'bad 30'}]).xp,0);eq(row('Burn Logs',[],[{id:'row-success-chance',text:'120%'}]).successPct,null);eq(row('Burn Logs',[],[{id:'row-success-chance',text:'0%'}]).successPct,0);
eq(timeBucket(1000,false,false,true,true),'foreground');eq(timeBucket(180000,false,false,true,true),'suspendedOrUnobserved');eq(timeBucket(1000,true,false,true,true),'suspendedOrUnobserved');eq(timeBucket(1000,false,false,true,false),'paused');eq(timeBucket(1000,false,false,false,true),'paused');eq(timeBucket(0,false,false,true,true),null);
eq(cleanTrainingRate([[0,0,0,0,0,0,0],[30000,0,0,300,0,0,30000],[180000,0,0,600,0,0,60000]]),36000);
eq(cleanTrainingRate([[0,0,0,0,0,0,0],[30000,0,0,300,0,0,30000],[180000,0,0,600,0,0,30000]]),null);
eq(cleanTrainingRate([[0,0,0,0,0,0],[30000,0,0,300,0,0],[180000,0,0,600,0,0]]),null);
const c={v:2,build:'2.154.0',at:1000};eq(cacheFresh(c,'2.154.0',2000),true);eq(cacheFresh(c,'2.155.0',2000),false);eq(cacheFresh(c,null,2000),false);eq(cacheFresh(c,'2.154.0',21601001),false);eq(cacheFresh(c,'2.154.0',999),false);eq(cacheFresh({...c,v:1},'2.154.0',2000),false);

console.log(n+' measurement cases passed');