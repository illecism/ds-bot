const fs=require('node:fs');const s=fs.readFileSync('src/dsbot-v4.js','utf8');const snippet=s.slice(s.indexOf('  function equipmentEvidence('),s.indexOf('  function observeEquipment('));
const {equipmentEvidence}=new Function(snippet+';return {equipmentEvidence}')();
let n=0;function eq(a,b){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}));n++}
const t=1000,f=(r,c='Melee',native=null)=>equipmentEvidence(r,c,t,native);
eq(f([{header:true,title:'1 upgrade(s) sitting in your bank',text:'▲ 1'}]).count,1);
eq(f([{header:true,text:'Equipment ▲1'}]).count,1);
eq(f([{header:true,title:'2 upgrades sitting in your bank'}]).count,2);
eq(f([{header:true,text:'Equipment'}]).status,'not observed');
eq(f([{header:true,text:'Equipment ▲0'}]).status,'zero reported');
eq(f([{header:true,text:'Equipment ▲14'}]).count,null);
eq(f([{title:'1 upgrade sitting in your bank'}]).count,null);
eq(f([{slot:true,title:'Upgrade owned: Iron Sabre'},{slot:true,title:'Upgrade owned: Iron Sabre'}]).items,['Iron Sabre']);
eq(f([{slot:true,title:'Upgrade owned: Iron Sabre'}]).status,'upgrade observed');
eq(f([{title:'Upgrade owned: Iron Sabre'}]).items,[]);
eq(f([{slot:true,title:'Requirement not met'}]).unmet,1);
eq(f([{header:true,text:'Equipment ▲1'},{header:true,text:'Equipment ▲2'}]).conflict,true);
eq(f([{header:true,text:'Equipment ▲1'},{header:true,title:'1 upgrade(s) sitting in your bank'}]).conflict,false);
eq(f([],null).context,null);eq(f([],null,true).native,true);eq(f([],null,false).native,false);eq(f([]).at,t);

console.log(n+' equipment observation checks passed');