const fs=require('node:fs');const s=fs.readFileSync('src/dsbot-v4.js','utf8');const snippet=s.slice(s.indexOf('  const MILESTONES ='),s.indexOf('  function syncBoardWeek('));
const {boardSnapshot,boardMilestone}=new Function(snippet+';return {boardSnapshot,boardMilestone}')();
function fixture(n,flags=[true,true,false,false,false]){return {boardQuestsClaimed:n,questBoard:{weekId:'2026-W50',milestonesClaimed:flags,days:Array.from({length:7},(_,i)=>({dayIndex:i,unlocksAtUtc:new Date(Date.UTC(2026,11,7+i,9)).toISOString(),quests:Array.from({length:6},(_,j)=>({claimed:i*6+j<n}))}))}};}
let n=0;const eq=(a,b)=>{if(a!==b)throw Error(JSON.stringify({a,b}));n++};
const g=fixture(23),before=JSON.stringify(g),b=boardSnapshot(g);
eq(b.claimed,23);eq(b.countConsistent,true);eq(boardMilestone(b,20,'unknown',false),'claimed');eq(boardMilestone(b,40,'claimable',false),'claimed');eq(boardMilestone(b,60,'claimable',false),'locked');eq(boardMilestone(b,80,'unknown',false),'locked');eq(boardMilestone(b,100,'unknown',false),'locked');
eq(boardMilestone(boardSnapshot(fixture(26)),60,'unknown',false),'claimable');
eq(boardMilestone(boardSnapshot(fixture(26)),60,'claimed',false),'conflict');
eq(boardMilestone(boardSnapshot(fixture(26)),60,'unknown',true),'unavailable');
eq(boardMilestone(null,60,'claimable',false),'unknown');
eq(boardMilestone(null,20,'claimed',false),'claimed');
eq(boardSnapshot({questBoard:{weekId:'2026-W50',milestonesClaimed:[1,0,0,0,0]}}),null);
const wrong=fixture(26);wrong.boardQuestsClaimed=25;eq(boardMilestone(boardSnapshot(wrong),60,'claimable',false),'unknown');
const missing=fixture(26);missing.questBoard.days=[];eq(boardMilestone(boardSnapshot(missing),60,'claimable',false),'unknown');
eq(boardMilestone(boardSnapshot(missing),20,'unknown',false),'claimed');
eq(boardMilestone(boardSnapshot(fixture(9,[false,false,false,false,false])),20,'unknown',false),'claimable');
eq(boardMilestone(boardSnapshot(fixture(8,[false,false,false,false,false])),20,'claimable',false),'locked');
eq(JSON.stringify(g),before);b.flags[0]=false;eq(g.questBoard.milestonesClaimed[0],true);

console.log(n+' board-state checks passed');