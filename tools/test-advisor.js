const fs=require('node:fs');const s=fs.readFileSync('src/dsbot-v4.js','utf8');const snippet=s.slice(s.indexOf('  function advisorBoard('),s.indexOf('  function currentAdvisor('));const boardSnippet=s.slice(s.indexOf('  const MILESTONES ='),s.indexOf('  function syncBoardWeek('));
const {advisorPlan,advisorBoard}=new Function(boardSnippet+snippet+';return {advisorPlan,advisorBoard}')();
let n=0;function eq(a,b){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}));n++}
const t=Date.UTC(2026,11,11,20),prefs={advisorFocus:'balanced',advisorEvents:true,advisorRewards:true,advisorUnlocks:true,advisorTraining:true};
const knowledge={at:t,referenceMatches:true,skills:[{name:'Mining',state:'not listed',chain:'Story',step:'Step'}]};
const seasonal={at:t,pages:{apprenticeship:{at:t,clock:{estimateAt:t+3600000},objectives:[{text:'Catch 150 Raw Shrimp',done:12,total:150}]}},bake:null};
const board={at:t,weekId:'2026-W50',ready:1,remaining:3,milestones:[40]};
const training={at:t,skill:'Fishing',item:'Shrimp',xpPerHour:12000};
const input={knowledge,seasonal,board,training};
eq(advisorPlan(input,prefs,t)[0].kind,'events');
for(const focus of ['unlocks','rewards','training','events'])eq(advisorPlan(input,{...prefs,advisorFocus:focus},t)[0].kind,focus);
eq(advisorPlan(input,{...prefs,advisorEvents:false},t).some(x=>x.kind==='events'),false);
eq(advisorPlan(input,{...prefs,advisorRewards:false},t).some(x=>x.kind==='rewards'),false);
eq(advisorPlan(input,{...prefs,advisorUnlocks:false},t).some(x=>x.kind==='unlocks'),false);
eq(advisorPlan(input,{...prefs,advisorTraining:false},t).some(x=>x.kind==='training'),false);
eq(advisorPlan(input,prefs,t+120001),[]);
eq(advisorPlan({},prefs,t),[]);
eq(advisorPlan({knowledge:{...knowledge,referenceMatches:false}},prefs,t),[]);
eq(advisorPlan({seasonal:{...seasonal,pages:{apprenticeship:{...seasonal.pages.apprenticeship,clock:{estimateAt:t}}}}},prefs,t),[]);
eq(advisorPlan({training:{...training,xpPerHour:-1}},prefs,t),[]);
eq(advisorPlan({seasonal:{at:t,pages:{bakeoff:{at:t,clock:{estimateAt:t+3600000}}},bake:{referenceMatches:true,qualified:false},recipes:[{name:'Spiced Yule Log',status:'needs ingredients'}]}},prefs,t)[0].kind,'events');
const g={boardQuestsClaimed:9,questBoard:{weekId:'2026-W50',milestonesClaimed:[false,false,false,false,false],days:Array.from({length:7},(_,i)=>({dayIndex:i,unlocksAtUtc:new Date(Date.UTC(2026,11,7+i,9)).toISOString(),quests:Array.from({length:6},(_,j)=>({claimed:i*6+j<9,currentAmount:i*6+j===9?10:0,targetAmount:10}))}))}};
const before=JSON.stringify(g),b=advisorBoard(g,t);eq(b.ready,1);eq(b.remaining,21);eq(b.milestones,[20]);eq(JSON.stringify(g),before);eq(advisorBoard(null,t),null);eq(advisorBoard({...g,boardQuestsClaimed:8},t),null);
g.questBoard.days[0].quests[0].currentAmount='bad';eq(advisorBoard(g,t),null);

console.log(n+' advisor checks passed');