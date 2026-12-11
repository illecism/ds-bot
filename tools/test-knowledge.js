const fs=require('node:fs');const s=fs.readFileSync('src/dsbot-v4.js','utf8');const snippet=s.slice(s.indexOf('  const GAME_KNOWLEDGE='),s.indexOf('  function observeCompatibility('));
const {knowledgeSnapshot,GAME_KNOWLEDGE}=new Function(snippet+';return {knowledgeSnapshot,GAME_KNOWLEDGE}')();
let n=0;function eq(a,b){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}));n++}
eq(GAME_KNOWLEDGE.skills.length,19);eq(new Set(GAME_KNOWLEDGE.skills.map(x=>x.id)).size,19);eq(GAME_KNOWLEDGE.skills.find(x=>x.id==='hitpoints').name,'Health');eq(GAME_KNOWLEDGE.skills.find(x=>x.id==='runecrafting').name,'Spellcrafting');
const g={contentVersion:'2.154.0',unlockedSkills:['fishing','hitpoints','cooking']},before=JSON.stringify(g),k=knowledgeSnapshot(g,{Fishing:39,Cooking:44},100);
eq(k.referenceMatches,true);eq(k.unlockedCount,3);eq(k.skills.find(x=>x.id==='cooking').level,44);eq(k.skills.find(x=>x.id==='mining').state,'not listed');eq(k.skills.find(x=>x.id==='mining').chain,"The Squire's Oath");eq(JSON.stringify(g),before);
eq(knowledgeSnapshot({...g,contentVersion:'new'}, {},0).skills.find(x=>x.id==='mining').chain,null);eq(knowledgeSnapshot(null,{Fishing:39},0).skills[0].state,'observed tile');eq(knowledgeSnapshot(null,{},0).unlockedCount,null);eq(knowledgeSnapshot({unlockedSkills:['fishing']},{Fishing:39},0).unlockedCount,null);eq(knowledgeSnapshot(g,{Fishing:1000},0).skills[0].level,null);
eq(GAME_KNOWLEDGE.aliases.find(x=>x.id==='raw_sardine').display,'Raw Pilchard');eq(GAME_KNOWLEDGE.upgrades.every(x=>x.price==='verify in game'),true);eq(GAME_KNOWLEDGE.finiteNodes.length,3);

console.log(n+' knowledge checks passed');