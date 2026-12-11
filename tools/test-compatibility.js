const fs=require('node:fs');const s=fs.readFileSync('src/dsbot-v4.js','utf8');const snippet=s.slice(s.indexOf('  function screenState('),s.indexOf('  function observeCompatibility('));
const {screenState,eventsHeading,eventLines,activityEvidence}=new Function(snippet+';return {screenState,eventsHeading,eventLines,activityEvidence}')();
let n=0;function eq(a,b){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}));n++}
eq(screenState('',true),'boot');eq(screenState('Daily Quests\nLoading quest board...',false),'board-loading');eq(screenState('Loading quest board…',false),'board-loading');eq(screenState('Quest Board Locked\nComplete the tutorial to unlock',false),'board-locked');eq(screenState('Daily Quests\nDay 1 Today',false),'ready');
for(const t of ['Featured event','Active Events','No Active Events','Upcoming Events','Also live now'])eq(eventsHeading('Heading\n'+t+'\nStuff'),true);
eq(eventsHeading('Quest: find Active Events somewhere'),false);eq(eventsHeading('Daily Quests\nDay 1'),false);
eq(eventLines('The Winter Bake-Off\nEnds in 5d 13h\n+25% Mining Speed\nYour ID: private\nSome arbitrary text'),['The Winter Bake-Off','Ends in 5d 13h','+25% Mining Speed']);
eq(eventLines('Elemental Apprenticeship\nyour apprenticeship ends in 6d 8h\nAir Circle\n0 / 10 quests'),['Elemental Apprenticeship','your apprenticeship ends in 6d 8h','Air Circle','0 / 10 quests']);
eq(activityEvidence('Fishing: Raw Shrimp Click to open Fishing 9,158 XP per hour 53% success 22 Raw Shrimp in your bank'),{skill:'Fishing',item:'Raw Shrimp',xpPerHour:9158,successPct:53,bank:22});
eq(activityEvidence('Fishing: Raw Shrimp Click to open Fishing 10 XP per hour 120% success'),null);eq(activityEvidence('Unrelated button'),null);

console.log(n+' compatibility cases passed');