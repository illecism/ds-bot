const fs=require('node:fs');const s=fs.readFileSync('src/dsbot-v4.js','utf8');const snippet=s.slice(s.indexOf('  function milestoneStatus('),s.indexOf('  function dailiesJob()'));
const {milestoneStatus,canTryMilestone}=new Function(snippet+';return {milestoneStatus,canTryMilestone}')();
const base={text:'20% 10',labels:[],classes:[],shapes:[],greenBadge:false,hasSmallIcon:false,goldRing:false,disabled:false};
const scenarios=[
[{labels:['Already claimed'],goldRing:true},54,20,'claimed'],
[{classes:['lucide lucide-check']},54,40,'claimed'],
[{shapes:['M20 6 9 17 4 12']},54,20,'claimed'],
[{shapes:['20 6 9 17 4 12']},54,40,'claimed'],
[{greenBadge:true,hasSmallIcon:true,goldRing:true},54,40,'claimed'],
[{text:'20% 10 ✓'},54,20,'claimed'],
[{goldRing:true},54,60,'locked'],
[{goldRing:true},60,60,'claimable'],
[{labels:['Not claimed']},60,60,'claimable'],
[{labels:['Claim 40 gems']},60,60,'claimable'],
[{goldRing:true,disabled:true},60,60,'unavailable'],
[{},60,60,'unknown'],
[{labels:['Claimed'],disabled:true},60,20,'claimed'],
[{labels:['20 Gems']},54,20,'unknown']
];
let n=0;for(const [patch,pct,t,expected] of scenarios){const actual=milestoneStatus({...base,...patch},pct,t);if(actual!==expected)throw Error(JSON.stringify({patch,actual,expected}));n++;}
for(const [a,t,p,status,want] of [[{},20,54,'claimed',false],[{},40,54,'claimed',false],[{},60,54,'locked',false],[{},60,60,'claimable',true],[{60:1},60,60,'claimable',false],[{},60,60,'unknown',false]]){if(canTryMilestone(a,t,p,status)!==want)throw Error('guard');n++;}

console.log(n+' milestone scenarios passed');