const assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync('src/dsbot-v4.js','utf8');
const hr=new Function(src.slice(src.indexOf('  const RATE ='),src.indexOf('  function rate(key)'))+';return historyRate')();
const mt=new Function(src.slice(src.indexOf('  function canTryMilestone'),src.indexOf('  function dailiesJob()'))+';return canTryMilestone')();
const h=[[0,0,10785,0,0,0],[180000,10000,10985,1200,200,0],[360000,20293,8985,2521,200,2000]];
for(const [k,v] of [['totalXP',202930],['trainingXP',25210],['netCoins',-18000],['earnedCoins',2000],['spentCoins',20000],['invalid',null]]) {const r=hr(h,k);if(v===null)assert.equal(r,null);else assert.ok(Math.abs(r-v)<1e-7);}
for(const [a,k,p,v] of [[{},20,40,true],[{20:1},20,40,false],[{20:1},40,40,true],[{},60,40,false]]) assert.equal(mt(a,k,p),v);
console.log('10 rate and milestone cases passed');