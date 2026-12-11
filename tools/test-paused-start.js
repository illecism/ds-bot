const fs=require('node:fs');const s=fs.readFileSync('src/dsbot-v4.js','utf8');
let n=0;function eq(a,b){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}));n++}
const init=s.slice(s.indexOf('  const KEY = '),s.indexOf('  function normalizeMode(s)'));
const start=(saved,legacy)=>new Function('localStorage',init+';return S;')({getItem:k=>k==='dsb_v42_beta_settings'?saved:legacy});
eq(start(null,null).on,false);eq(start('{"on":true,"mode":"quest","spendGems":true,"wake":true}',null).on,false);eq(start('{"on":false}',null).on,false);eq(start(null,'{"on":true,"mode":"grind"}').on,false);eq(start('bad json',null).on,false);
const p=start('{"on":true,"mode":"quest","spendGems":true,"wake":true,"coinReserve":120,"panelPosition":{"x":0.5,"y":0.2}}',null);
eq(p.mode,'quest');eq(p.spendGems,true);eq(p.wake,true);eq(p.coinReserve,120);eq(p.panelPosition,{x:0.5,y:0.2});
const saveCode=s.slice(s.indexOf('  const save = '),s.indexOf('  const now = '));
let persisted;new Function('KEY','S','localStorage',saveCode+';save();')('dsb_v42_beta_settings',{...p,on:true},{setItem:(k,v)=>{persisted=JSON.parse(v)},getItem:()=>null});eq(persisted.on,false);eq(persisted.mode,'quest');eq(persisted.wake,true);
const tick=s.slice(s.indexOf('  function tick()'),s.indexOf('  const recent = '));
let calls=[];const settings={on:false};const run=new Function('S','st','document','accountTime','due','observeCompatibility','readSkillLevels','sample','eventFocusActive','screenState','mainEl','step','diag','log',tick+';return tick;')(settings,{}, {getElementById:()=>null,visibilityState:'visible'},()=>{},()=>true,()=>calls.push('observe'),()=>{},()=>calls.push('sample'),()=>false,()=> 'ready',()=>null,()=>calls.push('step'),(...x)=>{throw Error(JSON.stringify(x))},()=>{});
run();eq(calls,['observe','sample']);settings.on=true;calls=[];run();eq(calls,['observe','sample','step']);
eq(s.includes('if (window.__dsb4) { window.__dsb4.toggle(); return; }'),true);eq(s.includes('aria-label="Start bot">▶'),true);

console.log(n+' paused startup checks passed');