/* DS Bot v4.5.8 beta — DragonScape Idle progression optimizer.
   Modes: Custom Hybrid, Max XP, Daily Quests, Story Quests, Manual Grind.
   Reads the game's own screen and (read-only) its in-memory state. Never edits saves, balances or timers.
   Tap the bookmarklet again to collapse/expand. window.__dsb4.stop() removes it. */
(() => {
  if (window.__dsb4) { window.__dsb4.toggle(); return; }
  if (window.__dsb && window.__dsb.stop) { try { window.__dsb.stop(); } catch (e) {} }

  const VERSION = '4.5.8-beta';
  const KEY = 'dsb_v42_beta_settings';
  const DEF = { on: false, mode: 'hybrid', panelPosition: null, advisorFocus: 'balanced', advisorEvents: true, advisorUnlocks: true, advisorRewards: true, advisorTraining: true, hybridFocus: 'daily', hybridDaily: true, hybridStory: true, gatherSecs: 90, grindSkill: '', wake: false, spendCoins: true, spendGems: false, earnGems: true, coinReserve: 0, gemReserve: 0, respectAuto: true, drawer: false, showLog: false };
  const S = Object.assign({}, DEF);
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || localStorage.getItem('dsb_v4_settings') || '{}')); } catch (e) {}
  // Running permission is session-local: a fresh injection always requires Start.
  S.on = false;
  function normalizeMode(s) {
    if (s.mode === 'gems') { s.mode = 'hybrid'; s.hybridFocus = 'daily'; s.hybridDaily = true; }
    if (!['hybrid','maxxp','dailies','quest','grind'].includes(s.mode)) s.mode = 'hybrid';
    if (!['daily','story','xp','events'].includes(s.hybridFocus)) s.hybridFocus = 'daily';
    return s;
  }
  function eventFocusActive(s) { return s.mode==='hybrid'&&s.hybridFocus==='events'; }
  function hybridOrder(s) {
    if(eventFocusActive(s)||s.hybridFocus==='events'&&!s.mode)return ['eventReview'];
    const quests = s.hybridFocus === 'story' ? ['quest','dailies'] : ['dailies','quest'];
    const enabled = quests.filter(k => k === 'quest' ? s.hybridStory : s.hybridDaily);
    return s.hybridFocus === 'xp' ? ['xp', ...enabled] : [...enabled,'xp'];
  }
  function allowsDaily(s) { return s.mode === 'dailies' || (s.mode === 'hybrid' && s.hybridDaily && !eventFocusActive(s)); }
  function allowsStory(s) { return s.mode === 'quest' || (s.mode === 'hybrid' && s.hybridStory && !eventFocusActive(s)); }
  function allowsTrainingFallback(s) { return !eventFocusActive(s)&&(s.mode === 'hybrid' || s.mode === 'maxxp' || s.mode === 'grind'); }
  normalizeMode(S);
  if(!['balanced','events','unlocks','rewards','training'].includes(S.advisorFocus))S.advisorFocus='balanced';
  for(const k of ['advisorEvents','advisorUnlocks','advisorRewards','advisorTraining'])if(typeof S[k]!=='boolean')S[k]=true;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({...S,on:false})); } catch (e) {} };

  const now = () => Date.now();
  const st = {
    t0: now(), logs: [], diag: [], skip: {}, timers: {}, last: '',
    gstack: [],
    objective: null,
    qinfo: null, daily: null, events: {}, survey: {}, levels: {}, act: {},
    conf: null, confSeen: 0, popupSeen: {}, stuck: { sig: '', since: now(), tries: 0, last: 0 },
    stats: null, goal: null, pendingPage: null, buyAt: 0, shopTry: null, needBait: 0, baitBought: 0,
    // 4.1.1
    surveyIdx: 0, surveyStart: 0, surveyTries: {}, surveyOk: {}, surveyFail: {}, surveyResult: null, failCount: {}, reach: {}, hk: null, hkStart: 0, hkDone: {},
    idleSince: 0, rescueIdx: 0, rescueAt: 0, rescueLogged: null, verified: [], breakdown: {}, modeStats: {}, decisions: [], why: null, grindMiss: {}
  };

  // ---------- DOM helpers (defensive) ----------
  const vis = el => !!(el && el.getClientRects().length);
  const T = el => ((el && el.innerText) || '').trim().replace(/\s+/g, ' ');
  const lines = el => ((el && el.innerText) || '').split('\n').map(s => s.trim()).filter(Boolean);
  const num = s => +(String(s).match(/[\d,]+(\.\d+)?/) || ['0'])[0].replace(/,/g, '');
  const price = b => { const m = T(b).match(/[\d,]+/g); return m ? num(m[m.length - 1]) : 0; };
  const mainEl = () => document.querySelector('main');
  const panelEl = () => document.getElementById('dsb4');
  const btns = (root = document) => [...root.querySelectorAll('button')].filter(b => vis(b) && !b.closest('#dsb4,#dsb4x'));
  const btn = (re, root) => btns(root).find(b => !b.disabled && re.test(T(b)));
  const topBar = () => document.querySelector('.fixed.top-0');
  const topText = () => (topBar() || {}).innerText || '';
  const isIdle = () => /Nothing running|^\s*Idle\.\.\./im.test(topText());
  const wealth = () => { const w = btns().find(b => /^Wealth/.test(T(b))); return w ? (T(w).match(/[\d,]+/g) || []).map(num) : []; };
  const coins = () => wealth()[0] || 0;
  const gems = () => wealth()[1] || 0;
  const totalLvl = () => { const b = btns().find(b => b.getAttribute('aria-label') === 'What is total level?'); return b ? num(T(b)) : 0; };
  const navFail = {};
  const nav = name => { // bottom/side nav; opens MORE on phones; gives up after 5 misses for 30 min
    const b = btns().find(b => T(b).toUpperCase() === name && !b.closest('main'));
    if (b) { b.click(); navFail[name] = 0; return true; }
    const more = btns().find(b => T(b).toUpperCase() === 'MORE' && !b.closest('main')); if (more) more.click();
    navFail[name] = (navFail[name] || 0) + 1;
    if (navFail[name] > 5) { skipFor('nav:' + name, 10 * 60000); navFail[name] = 0; diag('nav-fail', 'cannot find tab ' + name + ' — skipping it for 10 min', { tabs: navTabs(), totalLevel: totalLvl() }); }
    return false;
  };
  const canNav = name => !skipped('nav:' + name);
  const navTabs = () => btns().filter(b => !b.closest('main') && /^[A-Z ]{3,12}$/.test(T(b).toUpperCase()) && T(b).length < 13).map(b => T(b));
  // 4.1.1: open a page with a bounded number of tries. true = on the page, false = still navigating, null = gave up (logged)
  function reach(pg, tab, extra) {
    if (page() === pg) { delete st.reach[pg]; return true; }
    if (skipped('page:' + pg)) return null;
    const r = st.reach[pg] || (st.reach[pg] = { n: 0, t: now() });
    if (now() - r.t > 60000) { r.n = 0; r.t = now(); }
    if (++r.n > 10) {
      diag('nav-fail', `could not open the ${pg} page after 10 tries — skipping it for 5 min`, { page: page(), wiki: wikiPath(), tabs: navTabs(), totalLevel: totalLvl() });
      log(`Can't open ${pg} — skipping it for 5 min`); skipFor('page:' + pg, 300000); r.n = 0; return null;
    }
    st.navAt = now();
    if (!(extra && extra())) nav(tab);
    return false;
  }
  // overlays = visible fixed layers that are not the top bar, bottom nav or our panel
  const overlays = () => [...document.querySelectorAll('.fixed')].filter(f => vis(f) && f !== topBar() && !/bottom-0/.test(f.className) && !f.closest('#dsb4,#dsb4x') && btns(f).length);
  const overlay = re => overlays().find(f => re.test(f.innerText || ''));
  const coinBtn = root => btns(root).find(b => !b.disabled && b.querySelector('img[src*="currency_gold"]') && !/^Wealth/.test(T(b)));
  const gemBtn = root => btns(root).find(b => !b.disabled && b.querySelector('img[src*="currency_gems"]') && !/^Wealth/.test(T(b)));
  const press = (b, why, data) => { b.click(); if (why) log(why, data); };
  const due = (k, ms) => { if ((st.timers[k] || 0) > now()) return false; st.timers[k] = now() + ms; return true; };
  const skipped = k => (st.skip[k] || 0) > now();             // FIX: compare expiry, not existence
  const skipFor = (k, ms) => { st.skip[k] = now() + ms; };
  const singular = s => s.toLowerCase().replace(/(ies)$/, 'y').replace(/(ches|shes|xes)$/, m => m.slice(0, -2)).replace(/([^s])s$/, '$1');
  const nice = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  const words = s => singular(s).replace(/[^a-z ]/g, ' ').split(' ').filter(w => w.length > 2);

  // ---------- read-only game state (React memory) ----------
  let gref = null;
  function gameState() {
    try {
      if (gref && gref.current && gref.current.xp) return gref.current;
      const root = document.getElementById('root'); const k = root && Object.keys(root).find(k => k.startsWith('__reactContainer'));
      if (!k) return null;
      const stack = [root[k]]; let n = 0;
      while (stack.length && n < 6000) {
        const f = stack.pop(); n++;
        let h = f.memoizedState, i = 0;
        while (h && i < 40) { const v = h.memoizedState; if (v && v.current && v.current.xp && v.current.inventory) { gref = v; return v.current; } h = h.next; i++; }
        if (f.sibling) stack.push(f.sibling); if (f.child) stack.push(f.child);
      }
    } catch (e) {}
    return null;
  }
  const xpTotal = () => { const g = gameState(); return g ? Object.values(g.xp).reduce((a, b) => a + (+b || 0), 0) : null; };
  function invCount(name) { // inventory by display name or id
    const g = gameState(); if (!g || !g.inventory) return null;
    const inv = g.inventory, id = name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    if (inv[name] != null) return inv[name]; if (inv[id] != null) return inv[id];
    return null;
  }
  function automationActive() {
    const g = gameState(); if (!g) return /Weekly Quester|Task Queue/i.test(topText());
    const q = g.taskQueue, wq = g.weeklyQuester;
    const qOn = q && (q.running || q.active || q.isRunning) && ((q.items || q.tasks || []).length > 0);
    if (wq && (wq.active || wq.running || wq.runId || wq.startedAt)) return wq.single ? 'daily' : 'quester';
    return qOn ? 'queue' : false;
  }

  // ---------- bounded, read-only compatibility observations ----------
  function screenState(text,boot) {
    if(boot)return 'boot';
    if(/(?:^|\n)\s*Loading quest board[.…]*\s*(?:\n|$)/i.test(text))return 'board-loading';
    if(/(?:^|\n)\s*(?:Quest Board Locked|Complete the tutorial to unlock)\s*(?:\n|$)/i.test(text))return 'board-locked';
    return 'ready';
  }
  function eventsHeading(t) {
    return /(?:^|\n)\s*(?:Featured event|Active Events|No Active Events|Upcoming Events|Also live now)\s*(?:\n|$)/i.test(t);
  }
  function eventLines(text) {
    return String(text||'').split('\n').map(x=>x.trim()).filter(x=>x.length>0&&x.length<=100&&(/^(?:The )?(?:Winter Bake-Off|Elemental Apprenticeship|Air Circle|Fire Circle|Storm Circle)(?:\s*[·–—].*)?$/i.test(x)||/^(?:Ends in|Starts in|your apprenticeship ends in)\s+[\d\s.,a-z]+$/i.test(x)||/^[+-]\d+%\s+[A-Za-z ]+\s+(?:Speed|XP)$/i.test(x)||/^\d+\s*\/\s*\d+\s*(?:quests)?$/i.test(x))).slice(0,24);
  }
  function visibleActivityEvidence(text){
    const line=String(text||'').split('\n').map(x=>x.trim()).find(x=>/^(?:FISHING|WOODCUTTING|COOKING|MINING|SMITHING|FIREMAKING|CRAFTING|FLETCHING|THIEVING|EXPLORING|FARMING|SPELLCRAFTING|BREWING|PRAYER|COMBAT|MELEE|RANGED|MAGIC):\s+\S/i.test(x));
    if(!line)return null;
    const i=line.indexOf(':');
    return {skill:line.slice(0,i),item:line.slice(i+1).trim(),xpPerHour:null,successPct:null,bank:null,source:'visible activity text'};
  }
  function activityEvidence(label) {
    const v=String(label||'').match(/^([A-Za-z][A-Za-z' ]{0,30}):\s+(.{1,90}?)\s+Click to open\s+.{1,45}?\s+([\d,]+(?:\.\d+)?) XP per hour(?:\s+(\d+(?:\.\d+)?)% success)?(?:\s+([\d,]+)\s+.{1,90}? in your bank)?$/i);
    if(!v)return null;
    const xp=Number(v[3].replace(/,/g,'')),chance=v[4]==null?null:Number(v[4]),bank=v[5]==null?null:Number(v[5].replace(/,/g,''));
    if(!Number.isFinite(xp)||xp<0||chance!==null&&(chance<0||chance>100)||bank!==null&&!Number.isSafeInteger(bank))return null;
    return {skill:v[1],item:v[2],xpPerHour:xp,successPct:chance,bank,source:'accessible banner'};
  }
  // Research-backed reference data, not authority for current availability or purchases.
  const EVENT_REFERENCE_BUILD='2.154.0';
  const BAKE_RECIPES=[
    {name:'Spiced Yule Log',level:1,points:1,ingredients:[['Frost Egg',2]]},
    {name:'Winter Plum Tart',level:30,points:3,ingredients:[['Winter Plum',2],['Frost Egg',1]]},
    {name:'Gingerbread Knight',level:60,points:6,ingredients:[['Ginger Crumb',2],['Frost Egg',1]]},
    {name:'Grand Plum Pudding',level:85,points:12,ingredients:[['Winter Plum',2],['Golden Sugar',1]]}
  ];
  const BAKE_TIERS=[1,50,150,400,750,1500,2500,5000,8000,15000];
  function eventKind(name) {
    const v=String(name||'').toLowerCase().replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim();
    if(/^(?:the )?(?:winter bake off|bake off)$/.test(v))return 'bakeoff';
    if(/^(?:the )?(?:elemental )?apprenticeship$/.test(v))return 'apprenticeship';
    return 'unknown';
  }
  function eventDuration(raw) {
    const v=String(raw||'').trim().toLowerCase();
    const re=/(\d+)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/g;
    let sum=0,last=0,precision=0;const seen=new Set();
    for(const m of v.matchAll(re)){
      if(!/^[\s,]*$/.test(v.slice(last,m.index)))return null;
      const unit=m[2][0],scale={d:86400000,h:3600000,m:60000,s:1000}[unit];
      if(seen.has(unit)||!scale)return null;
      seen.add(unit);sum+=Number(m[1])*scale;precision=precision?Math.min(precision,scale):scale;last=m.index+m[0].length;
    }
    return seen.size&&/^[\s]*$/.test(v.slice(last))&&Number.isSafeInteger(sum)&&sum<=366*86400000?{ms:sum,precision}:null;
  }
  function seasonalPageSnapshot(text,kind,at) {
    const ls=String(text||'').split('\n').map(x=>x.trim()).filter(Boolean).slice(0,500);
    const clocks=[],circles=[],objectives=[];
    for(let i=0;i<ls.length;i++){
      const line=ls[i];
      const d=line.match(/^(?:your apprenticeship ends in|ends in)\s*:?\s*(.+)$/i);
      const trailing=kind==='bakeoff'&&line.match(/^([\d][\d\s,a-z]+)\s+left$/i);
      const raw=d?d[1]:trailing?trailing[1]:null;
      if(raw){const dur=eventDuration(raw);if(dur)clocks.push({raw:line,estimateAt:at+dur.ms,precisionMs:dur.precision});}
      if(kind!=='apprenticeship')continue;
      const circle=line.match(/^(?:The )?(Air|Fire|Storm) Circle(?:\s*[:·-]?\s*(\d+)\s*\/\s*(\d+)(?:\s+quests)?)?$/i);
      if(circle){
        const next=(ls[i+1]||'').match(/^(\d+)\s*\/\s*(\d+)(?:\s+quests)?$/i);
        const a=circle[2]!=null?[circle[2],circle[3]]:next?[next[1],next[2]]:null;
        const locked=/^locked$/i.test(ls[i+1]||'');
        if(!a||(+a[0]<=+a[1]&&+a[1]>0&&+a[1]<=100))circles.push({name:circle[1]+' Circle',done:a?+a[0]:null,total:a?+a[1]:null,locked});
      }
      const objective=line.match(/^((?:Catch|Cook|Chop|Burn|Craft|Mine|Smelt|Defeat|Kill|Fletch|Gather|Collect|Make|Smith)\s+[\d,]+\s+.{1,100}?)(?:\s+([\d,]+)\s*\/\s*([\d,]+))?$/i);
      if(objective){
        const next=(ls[i+1]||'').match(/^([\d,]+)\s*\/\s*([\d,]+)$/);
        const a=objective[2]!=null?[objective[2],objective[3]]:next?[next[1],next[2]]:null;
        const vals=a?a.map(v=>Number(v.replace(/,/g,''))):null;
        if(!vals||vals.every(Number.isSafeInteger)&&vals[0]>=0&&vals[1]>0&&vals[0]<=vals[1])objectives.push({text:objective[1],done:vals?vals[0]:null,total:vals?vals[1]:null});
      }
    }
    const unique=(a,key)=>a.filter((v,i)=>a.findIndex(x=>x[key]===v[key])===i);
    return {kind,at,clock:clocks.length===1?clocks[0]:null,clockCandidates:clocks.slice(0,5),circles:unique(circles,'name').slice(0,3),objectives:unique(objectives,'text').slice(0,12)};
  }
  function recipeReadiness(recipe,level,stock) {
    const counts=recipe.ingredients.map(([name,need])=>({name,need,have:Number.isSafeInteger(stock[name])&&stock[name]>=0?stock[name]:null}));
    const lvl=Number.isSafeInteger(level)&&level>=1?level:null;
    const enough=counts.every(c=>c.have!==null)?Math.min(...counts.map(c=>Math.floor(c.have/c.need))):null;
    return {name:recipe.name,levelRequired:recipe.level,points:recipe.points,ingredients:counts,batches:enough,status:lvl===null?'level unknown':lvl<recipe.level?'level locked':enough===null?'stock unknown':enough>0?'ingredients available':'needs ingredients'};
  }
  function bakeProgress(c,build) {
    if(!c||c.eventId!=='winter_bakeoff_2026_12')return null;
    const n=v=>Number.isSafeInteger(v)&&v>=0?v:null;
    const points=n(c.contributed),personal=n(c.personalTiersClaimed),shared=n(c.sharedTiersClaimed),reached=n(c.sharedTiersReached);
    const sameBuild=build===EVENT_REFERENCE_BUILD;
    const next=sameBuild&&points!==null?BAKE_TIERS.find(x=>x>points)||null:null;
    return {points,personal,shared,reached,qualified:points===null||!sameBuild?null:points>=1,nextTier:next,pointsRemaining:next===null?null:next-points,referenceBuild:EVENT_REFERENCE_BUILD,referenceMatches:sameBuild};
  }
  function readSeasonal(g,tabs,text,pg,at) {
    const old=st.seasonal||{pages:{},discovered:[]};
    const build=g&&typeof g.contentVersion==='string'?g.contentVersion:null;
    const pages=old.build===build?{...old.pages}:{};
    const questContext=pg==='quests'||pg==='dailies'||tabs.some(x=>eventKind(x.label)!=='unknown')||/\b(?:Air Circle|Winter Bake-Off|Elemental Apprenticeship)\b/i.test(text)&&tabs.length>0;
    const eventTabs=questContext?tabs.filter(x=>!/^(?:Quest|Quests|Dailies)$/i.test(x.label)):[];
    const selected=eventTabs.filter(x=>x.selected);
    if(selected.length===1){
      const tab=selected[0],kind=eventKind(tab.label);
      if(kind!=='unknown')pages[kind]=seasonalPageSnapshot(text,kind,at);
    }
    // Discovery only: labels of unknown tabs are never action targets.
    const discovered=(old.build===build?old.discovered:[]).slice();
    for(const tab of eventTabs){
      const i=discovered.findIndex(x=>x.label===tab.label);
      const entry={label:tab.label,kind:eventKind(tab.label),lastSeenAt:at};
      if(i>=0)discovered[i]=entry;else discovered.push(entry);
    }
    const c=carnivalSummary(g),bake=bakeProgress(c,build);
    const stock={};
    if(bake&&bake.referenceMatches){
      for(const name of ['Frost Egg','Winter Plum','Ginger Crumb','Golden Sugar'])stock[name]=invCount(name);
    }
    const recipes=bake&&bake.referenceMatches?BAKE_RECIPES.map(r=>recipeReadiness(r,st.levels.Cooking,stock)):[];
    st.seasonal={build,at,pages,overviewClock:st.bakeOverviewClock||null,discovered:discovered.slice(-24),bake,recipes,cookingLevel:Number.isSafeInteger(st.levels.Cooking)?st.levels.Cooking:null,cookingLevelSource:'last observed skill tile; may be stale'};
    return st.seasonal;
  }
  const GAME_KNOWLEDGE={"schemaVersion":1,"referenceBuild":"2.154.0","source":"Founder-supplied Claude and Muse reports, 2026-12-11; not independently reproduced","scope":"Reference only; no purchase or action authority","skills":[{"id":"fishing","name":"Fishing","chain":null,"step":null},{"id":"hitpoints","name":"Health","chain":null,"step":null},{"id":"cooking","name":"Cooking","chain":"The Beginning","step":"Shrimp Catching"},{"id":"woodcutting","name":"Woodcutting","chain":"The Beginning","step":"Shrimp Cooking"},{"id":"firemaking","name":"Firemaking","chain":"The Beginning","step":"Normal Logs Chop"},{"id":"melee","name":"Melee","chain":"The Beginning","step":"Normal Logs Burn"},{"id":"mining","name":"Mining","chain":"The Squire's Oath","step":"Swear the Oath"},{"id":"smithing","name":"Smithing","chain":"The Squire's Oath","step":"Ore for the Forge"},{"id":"crafting","name":"Crafting","chain":"The Ranger's Mark","step":"Hides for the Bowyer"},{"id":"fletching","name":"Fletching","chain":"The Ranger's Mark","step":"Leather Work"},{"id":"ranged","name":"Ranged","chain":"The Ranger's Mark","step":"Arrow Shafts"},{"id":"runecrafting","name":"Spellcrafting","chain":"The Apprentice's Spark","step":"The Wizard's Summons"},{"id":"magic","name":"Magic","chain":"The Apprentice's Spark","step":"Air and Mind"},{"id":"thieving","name":"Thieving","chain":"Landfall","step":"Harbour Market"},{"id":"exploring","name":"Exploring","chain":"The Cartographer's Summons","step":"Read the Land"},{"id":"farming","name":"Farming","chain":"The Homestead","step":"Clear the Field"},{"id":"prayer","name":"Prayer","chain":"The Gravekeeper's Summons","step":"The Gravekeeper's Gate"},{"id":"brewing","name":"Brewing","chain":"The Apothecary","step":"Plant the Loot"},{"id":"pets","name":"Pets","chain":"The Wildwarden's Gate","step":"A Gift With Teeth"}],"aliases":[{"id":"raw_sardine","display":"Raw Pilchard","note":"Both reports identify this mapping"},{"id":"raw_shrimp","display":"Raw Shrimp"},{"id":"runecrafting","display":"Spellcrafting"},{"id":"hitpoints","display":"Health"},{"id":"normal","display":"Normal Tree","output":"Normal Logs"},{"id":"oak","display":"Oak Tree","output":"Oak Logs"},{"id":"willow","display":"Willow Tree","output":"Willow Logs"}],"dependencies":[{"output":"Shrimp","skill":"Cooking","inputs":[["Raw Shrimp",1]]},{"output":"Pilchard","skill":"Cooking","inputs":[["Raw Pilchard",1]]},{"output":"Bronze Bar","skill":"Smithing","inputs":[["Copper Ore",1],["Tin Ore",1]],"note":"Input quantities are provisional; verify live recipe"},{"output":"Burn Logs","skill":"Firemaking","inputs":[["Normal Logs",1]]},{"output":"Burn Oak Logs","skill":"Firemaking","inputs":[["Oak Logs",1]]}],"fishingTools":[{"activity":"Raw Shrimp","level":1,"tool":"Small Net"},{"activity":"Raw Pilchard","level":10,"tool":"Basic Rod"},{"activity":"Raw Herring","level":20,"tool":"Basic Rod"},{"activity":"Raw Trout","level":30,"tool":"Oak Rod"},{"activity":"Raw Pike","level":35,"tool":"Oak Rod"},{"activity":"Raw Salmon","level":40,"tool":"Willow Rod"}],"finiteNodes":["Silver Ore","Gold Ore","Emberite Ore"],"upgrades":[{"name":"All Quests Active","reportedTotalLevel":300,"benefit":"Parallel quest credit; hand-ins still manual","price":"verify in game"},{"name":"Weekly Quester","reportedTotalLevel":500,"benefit":"Built-in weekly helper","price":"verify in game"},{"name":"Keith's Steady Hands","reportedTotalLevel":750,"benefit":"Preserves inputs on failed attempts","price":"verify in game"},{"name":"Task Queue","reportedTotalLevel":null,"benefit":"Built-in queued tasks","price":"verify in game"},{"name":"Ultimate Backup","reportedTotalLevel":null,"benefit":"Built-in fallback gathering","price":"verify in game"},{"name":"Offline Time","reportedTotalLevel":null,"benefit":"Extends offline cap","price":"verify in game"}],"conflicts":["Shop prices differ between live observations and wiki; not stored as authoritative.","Rune Essence versus Magic Essence label not resolved.","Slayer is not included as a verified player skill.","Finite node behavior and ingredient quantities need live verification."]};

  // Versioned advisory reference. Never used as authorization for a game action.
  function knowledgeSnapshot(g,levels,at) {
    const build=g&&typeof g.contentVersion==='string'?g.contentVersion:null;
    const match=build===GAME_KNOWLEDGE.referenceBuild;
    const ids=g&&Array.isArray(g.unlockedSkills)&&g.unlockedSkills.every(x=>typeof x==='string')?new Set(g.unlockedSkills):null;
    const valid=!!ids&&ids.size>=2&&ids.has('fishing')&&ids.has('hitpoints');
    const skills=GAME_KNOWLEDGE.skills.map(k=>{
      const lv=levels&&levels[k.name],known=Number.isSafeInteger(lv)&&lv>=1&&lv<=999;
      const state=valid?(ids.has(k.id)?'unlocked':'not listed'):known?'observed tile':'unknown';
      return {id:k.id,name:k.name,chain:match?k.chain:null,step:match?k.step:null,state,level:known?lv:null};
    });
    return {at,build,referenceBuild:GAME_KNOWLEDGE.referenceBuild,referenceMatches:match,source:valid?'read-only unlock list':'last observed tiles',skills,unlockedCount:valid?skills.filter(k=>k.state==='unlocked').length:null};
  }
  // Advisory planner: recommendation strings only; no action dispatcher consumes them.
  function advisorBoard(g,t) {
    const b=boardSnapshot(g);
    if(!b||!b.countConsistent||!b.days)return null;
    const unlocked=b.days.filter(d=>Date.parse(d.unlocksAtUtc)<=t);
    let ready=0,remaining=0;
    for(const d of unlocked){
      const qs=g.questBoard.days[d.dayIndex].quests;
      if(!qs.every(q=>typeof q.claimed==='boolean'&&Number.isSafeInteger(q.currentAmount)&&q.currentAmount>=0&&Number.isSafeInteger(q.targetAmount)&&q.targetAmount>0))return null;
      ready+=qs.filter(q=>!q.claimed&&q.currentAmount>=q.targetAmount).length;
      remaining+=qs.filter(q=>!q.claimed).length;
    }
    const milestones=MILESTONES.filter((m,i)=>b.flags[i]===false&&(b.completion?b.completion.completed:b.claimed)>=m.need).map(m=>m.threshold);
    return {at:t,weekId:b.weekId,ready,remaining,milestones};
  }
  function advisorPlan(input,prefs,t) {
    const out=[];
    const add=(kind,title,why,score)=>out.push({kind,title,why,score});
    const fresh=x=>x&&Number.isFinite(x.at)&&t>=x.at&&t-x.at<=120000;
    const seasonal=input.seasonal,board=input.board,knowledge=input.knowledge,training=input.training;
    if(prefs.advisorEvents&&fresh(seasonal)){
      const pages=seasonal.pages||{};
      const a=pages.apprenticeship,w=pages.bakeoff,b=seasonal.bake;
      if(fresh(a)&&a.clock&&a.clock.estimateAt>t){
        const hours=Math.ceil((a.clock.estimateAt-t)/3600000);
        const o=(a.objectives||[]).find(q=>q.done!==null&&q.total!==null&&q.done<q.total);
        if(o)add('events','Review '+o.text,'Apprenticeship · '+o.done+'/'+o.total+' observed · about '+hours+'h left. Confirm current objective in game.',hours<=24?94:70);
      }
      if(fresh(w)&&w.clock&&w.clock.estimateAt>t&&b&&b.referenceMatches&&b.qualified===false){
        const r=(seasonal.recipes||[]).find(q=>q.name==='Spiced Yule Log');
        if(r)add('events','Review first Bake-Off dish','Reported qualification: one point. '+r.status+'; confirm actual recipe and rewards.',82);
      }
    }
    if(prefs.advisorRewards&&fresh(board)){
      if(board.ready>0)add('rewards','Review '+board.ready+' completed daily '+(board.ready===1?'quest':'quests'),'Unclaimed completion observed on '+board.weekId+'. Confirm rewards on the board.',88);
      if(board.milestones.length)add('rewards','Review milestone rewards',board.milestones.join('%, ')+'% completion threshold observed; verify visible chest before claiming.',89);
      if(board.remaining>board.ready)add('rewards','Review unfinished daily quests',(board.remaining-board.ready)+' unfinished unlocked quests in '+board.weekId+'.',55);
    }
    if(prefs.advisorUnlocks&&fresh(knowledge)&&knowledge.referenceMatches){
      const next=knowledge.skills.find(k=>k.state==='not listed'&&k.chain);
      if(next)add('unlocks','Review '+next.name+' unlock',next.chain+' / '+next.step+' · reported prerequisite; confirm your story progress.',62);
    }
    if(prefs.advisorTraining&&fresh(training)&&typeof training.skill==='string'&&typeof training.item==='string'&&Number.isFinite(training.xpPerHour)&&training.xpPerHour>=0){
      add('training','Review current '+training.skill+' training',training.item+' · '+Math.round(training.xpPerHour).toLocaleString()+' displayed XP/h, not a guaranteed best rate.',48);
    }
    const focus=['balanced','events','unlocks','rewards','training'].includes(prefs.advisorFocus)?prefs.advisorFocus:'balanced';
    return out.map(x=>({...x,score:x.score+(x.kind===focus?100:0)})).sort((a,b)=>b.score-a.score).slice(0,6);
  }
  function currentAdvisor(t=now(),prefs=S){
    const c=st.compatibility;
    return advisorPlan({seasonal:st.seasonal,board:st.advisorBoard,knowledge:st.knowledge,training:c&&c.activityBanner?{...c.activityBanner,at:c.at}:null},prefs,t);
  }
  function eventFocusAdvice(recommendations,seasonal,t) {
    const rec=recommendations.find(x=>x.kind==='events');
    if(rec)return {title:rec.title,detail:rec.why};
    const ap=seasonal&&seasonal.pages&&seasonal.pages.apprenticeship;
    if(ap&&t>=ap.at&&t-ap.at<=120000&&(!ap.clock||ap.clock.estimateAt>t)){
      const objective=(ap.objectives||[]).find(o=>o.done!==null&&o.total!==null&&o.done<o.total);
      if(objective)return {title:'Apprenticeship · '+objective.text,detail:objective.done+'/'+objective.total+' observed. Open the live quest and start its required activity manually. '+(ap.clock?'Check the deadline in game.':'Deadline not captured; check in game.')};
    }
    const b=seasonal&&seasonal.bake, w=seasonal&&seasonal.pages&&seasonal.pages.bakeoff;
    const fresh=seasonal&&Number.isFinite(seasonal.at)&&t>=seasonal.at&&t-seasonal.at<=120000;
    if(fresh&&b&&b.referenceMatches&&b.qualified===false&&!(w&&w.clock&&w.clock.estimateAt<=t)){
      const recipe=(seasonal.recipes||[]).find(r=>r.name==='Spiced Yule Log');
      if(recipe&&recipe.status==='ingredients available')return {title:'First Bake-Off dish · '+recipe.name,detail:'Open Quests → The Winter Bake-Off. Verify the event is open and tap Bake yourself. '+recipe.batches+' possible attempts from observed stock; check rewards after a successful bake.'};
      if(recipe)return {title:'Review Bake-Off ingredients',detail:recipe.ingredients.map(i=>i.name+': '+(i.have??'?')+'/'+i.need).join(' · ')+'. Check the live recipe and ingredient sources.'};
    }
    if(fresh&&b&&b.qualified===true&&Number.isSafeInteger(b.reached)&&Number.isSafeInteger(b.shared)&&b.reached>b.shared)return {title:'Review shared Bake-Off rewards',detail:'Observed '+b.reached+' reached and '+b.shared+' claimed tiers. Check the live event reward controls manually.'};
    const observed=seasonal&&Number.isFinite(seasonal.at)&&t>=seasonal.at&&t-seasonal.at<=120000;
    const tabs=observed&&Array.isArray(seasonal.discovered)?seasonal.discovered.filter(x=>Number.isFinite(x.lastSeenAt)&&t>=x.lastSeenAt&&t-x.lastSeenAt<=120000):[];
    if(tabs.length)return {title:'Review limited-time events',detail:'Recently seen: '+tabs.map(x=>x.label).join(' · ')+'. Open an event in the game to inspect its current objective and deadline.'};
    return {title:'Waiting for event observations',detail:'Open the game Events or Quests page. Change Primary focus to resume regular gameplay.'};
  }
  function currentEventFocus(t=now()){
    return eventFocusAdvice(currentAdvisor(t,{...S,advisorFocus:'events',advisorEvents:true,advisorRewards:false,advisorUnlocks:false,advisorTraining:false}),st.seasonal,t);
  }
  // Read-only QA helpers: not used to authorize actions or change game settings.
  function prerequisiteEvidence(text,at){
    const ls=String(text||'').split('\n').map(x=>x.trim()).filter(Boolean);
    const missing=ls.find(x=>/\bMissing bait\b/i.test(x));
    const backup=ls.find(x=>/\bUltimate Backup\s*(?:→|->|:)/i.test(x));
    return missing||backup?{at,missingBait:!!missing,backupObserved:!!backup,lines:[...new Set([missing,backup].filter(Boolean))].map(x=>x.slice(0,180))}:null;
  }
  function rateReview(key,entry,survey){
    if(!entry||entry.cleanMs<60000)return null;
    const split=String(key).split(': ');if(split.length!==2)return null;
    const sk=Object.keys(survey||{}).find(k=>k.toUpperCase()===split[0].toUpperCase());
    if(!sk)return null;
    const row=(survey[sk].rows||[]).find(r=>r.name.toUpperCase()===split[1].toUpperCase());
    const xp=row?.metrics?.xp,secs=row?.metrics?.effectiveSecs;
    if(!Number.isFinite(xp)||xp<=0||!Number.isFinite(secs)||secs<=0)return null;
    const ceiling=xp*3600/secs,observed=entry.xp*3600000/entry.cleanMs;
    if(!Number.isFinite(observed))return null;
    return {activity:key,observed:Math.round(observed),surveyCeiling:Math.round(ceiling),ratio:+(observed/ceiling).toFixed(2),status:observed>ceiling*1.25?'review required':'within survey tolerance',note:'Survey-derived 100% success estimate; boosts, stale rows or unrelated XP can explain differences. Not a hard game limit.'};
  }
  function reviewRates(){return Object.entries(st.act).map(([k,v])=>rateReview(k,v,st.survey)).filter(Boolean);}
  function stockReportName(name){
    if(name==='Raw Pilchard')return 'raw_sardine';
    if(/ Tree$/.test(name))return name.replace(/ Tree$/,' Logs');
    return name;
  }
  function observedBakeDeadline(text,at){
    const ls=String(text||'').split('\n').map(x=>x.trim()).filter(Boolean);
    const matches=ls.flatMap((l,i)=>{
      if(!/^(?:The )?Winter Bake-Off$/i.test(l))return [];
      const next=ls[i+1]||'', m=next.match(/^Ends in (.+)$/i), d=m&&eventDuration(m[1]);
      return d?[{raw:next,estimateAt:at+d.ms,precisionMs:d.precision,source:'adjacent overview heading; verify in event'}]:[];
    });
    return matches.length===1?matches[0]:null;
  }
  function observeCompatibility() {
    const m=mainEl(), t=m?(m.innerText||''):'';
    const state=screenState(t,!!document.getElementById('boot-screen'));
    const g=gameState();
    const tabs=m?[...m.querySelectorAll('button[role="tab"]')].filter(vis).map(b=>({label:(b.getAttribute('aria-label')||T(b)).slice(0,100),selected:b.getAttribute('aria-selected')==='true'})).filter(x=>x.label).slice(0,16):[];
    const bannerCandidates=btns().filter(b=>!b.closest('main')).map(b=>(b.getAttribute('aria-label')||'').replace(/\s+/g,' ').trim()).filter(x=>/^[A-Za-z][A-Za-z' ]{0,30}: .{1,100}Click to open/i.test(x)).slice(0,5);
    const activeBanner=bannerCandidates.map(activityEvidence).find(Boolean)||visibleActivityEvidence(topText());
    const carryover=/(?:^|\n)\s*Rewards from last week's board\s*(?:\n|$)/i.test(t);
    const pg=page();
    if(pg==='skill'&&same(openSkill(),'Fishing')){
      const observed=fishingObservation();
      if(observed)st.fishingRequirements=observed;
    }
    const alertText=[topText(),...Array.from(document.querySelectorAll('[role="alert"],[role="status"]')).filter(e=>vis(e)&&!e.closest('#dsb4,#dsb4x')).slice(0,12).map(e=>(e.innerText||'').slice(0,240))].join('\n');
    const blocker=prerequisiteEvidence(alertText,now());
    if(blocker)st.prerequisiteObservation=blocker;
    if(pg==='events'){
      const clock=observedBakeDeadline(t,now());
      if(clock)st.bakeOverviewClock=clock;
    }
    const season=tabs.filter(x=>!/^(?:Quest|Quests|Dailies)$/i.test(x.label));
    const eventContext=pg==='events'||pg==='quests'||pg==='dailies'||season.some(x=>eventKind(x.label)!=='unknown');
    if(eventContext&&(pg==='events'||season.some(x=>x.selected))){
      st.eventObservation={at:now(),page:pg,lines:eventLines(t),tabs:season};
    }else if(eventContext&&season.length){
      st.eventObservation={...(st.eventObservation||{}),tabs:season,tabsAt:now()};
    }
    if(pg==='dailies'||state==='board-loading'||state==='board-locked'){
      st.boardObservation={at:now(),state,carryover};
    }
    const xpMarkers=m?Array.from(m.querySelectorAll('[data-testid="row-xp"],[data-testid="row-xp-base"],[data-testid="row-success-chance"]')).filter(vis).slice(0,12).map(e=>({id:e.getAttribute('data-testid'),text:T(e).slice(0,45)})):[];
    st.compatibility={at:now(),state,totalLevel:totalLvl(),activityBanner:activeBanner,bannerCandidates:bannerCandidates.map(x=>x.slice(0,220)),xpMarkers,carnival:carnivalSummary(g),build:g&&typeof g.contentVersion==='string'?g.contentVersion:null};
    if(state!=='boot'){readSeasonal(g,tabs,t,pg,now());st.knowledge=knowledgeSnapshot(g,st.levels,now());st.advisorBoard=advisorBoard(g,now());}
    return st.compatibility;
  }

  // ---------- page awareness ----------
  function page() {
    const m = mainEl(); if (!m) return '';
    const t = m.innerText || '';
    if (/Daily Quests/.test(t) && /\bDay \d/.test(t)) return 'dailies';
    if (/Quest \d+ of \d+|No Active Quest/.test(t)) return 'quests';
    if (/Search the Shop|Permanent upgrades/.test(t)) return 'shop';
    if (eventsHeading(t)) return 'events';
    if (btns(m).some(b => T(b) === 'Contact support') || (btns(m).some(b => T(b) === 'News') && btns(m).some(b => T(b) === 'Inbox'))) return 'news';
    // 4.1.2: combat = the Targets list (Fight buttons or area headers), or Targets on the combat wiki page.
    // "Dungeons" only appears once dungeons unlock, so it is no longer required.
    if (/Targets/.test(t) && (/skills\/combat/.test(wikiPath()) || btns(m).some(b => /^Fight$/i.test(T(b)) || /monsters · total level/.test(T(b))))) return 'combat';
    if (openSkill()) return 'skill';
    return 'other';
  }
  // header text: "Mining / Lv. 9 / (event badge lines) / 1,204 XP to 10"; case-insensitive (phones show small caps)
  const HEAD = /^([A-Za-z][A-Za-z' ]+)\n\s*Lvl?\.? ?(\d+)\n(?:[^\n]*\n){0,5}?[^\n]*?([\d,]+) XP to (\d+)/i;
  function skillHeader() {
    const m = mainEl(); if (!m) return null;
    for (const e of m.querySelectorAll('*')) { if (e.children.length > 16) continue; const t = e.innerText || ''; if (t.length > 500 || !/XP to/i.test(t)) continue; const h = t.match(HEAD); if (h) return { name: nice(h[1].trim()), lvl: +h[2], toNext: num(h[3]), next: +h[4] }; }
    return null;
  }
  // 4.1.1: the top bar's Wiki link names the open page (…/skills/woodcutting) on phones and desktop alike
  function wikiPath() { const a = [...document.querySelectorAll('a[href*="wiki.dragonscapeidle.com/"]')].find(vis); return a ? a.href.replace(/^.*wiki\.dragonscapeidle\.com\//, '') : ''; }
  const same = (a, b) => !!a && !!b && a.toLowerCase().replace(/[^a-z]/g, '') === b.toLowerCase().replace(/[^a-z]/g, '');
  function openSkill() {
    const w = (wikiPath().match(/^skills\/([a-z-]+)/) || [])[1];
    if (w && w !== 'combat') { const t = skillTiles().find(t => same(t.name, w)); return t ? t.name : nice(w.replace(/-/g, ' ')); }
    const h = skillHeader(); return h ? h.name : '';
  }
  // 4.1.1 ROOT CAUSE FIX: skill tiles come in two layouts.
  //   large tiles:  aria-label "Mining, Lv. 12"
  //   "Smaller icons" (phones): aria-label "Mining", title "Mining · Lv. 12"
  // 4.1.0 (and V3) only knew the first, so on phones no tile was ever found.
  function skillTiles() {
    const out = [];
    for (const b of document.querySelectorAll('button')) {
      if (b.closest('#dsb4')) continue;
      const a = b.getAttribute('aria-label') || '', ti = b.title || '';
      const m = a.match(/^([A-Za-z' ]+), Lv\. (\d+)$/) || ti.match(/^([A-Za-z' ]+) · Lv\. (\d+)$/);
      if (m) { if (!out.some(o => o.name === m[1])) out.push({ name: m[1], lvl: +m[2], b }); continue; }
      if (/\bskill-tile\b/.test(b.className) && /^[A-Za-z' ]+$/.test(a)) { const n = num(T(b)); if (n && !out.some(o => o.name === a)) out.push({ name: a, lvl: n, b }); }
    }
    return out;
  }
  function goSkill(name) {
    const t = skillTiles().find(t => same(t.name, name));
    if (t) { t.b.click(); st.navAt = now(); return true; }
    // not on a page with skill tiles: open the Skills tab (bounded, logged)
    const r = st.reach['tile:' + name] || (st.reach['tile:' + name] = { n: 0, t: now() });
    if (now() - r.t > 60000) { r.n = 0; r.t = now(); }
    if (++r.n === 6) { detectFail(name, 'no skill tile with this name (locked, or layout not recognised)'); skipFor('skill:' + name, 5 * 60000); }
    st.navAt = now(); nav('SKILLS'); return false;
  }
  // log why something could not be recognised (goes into the export so detection can be fixed from real phones)
  function detectFail(want, why) {
    const key = want + ':' + why; st.failCount[key] = (st.failCount[key] || 0) + 1;
    if (st.failCount[key] <= 3) diag('detect-fail', `${want}: ${why}`, { totalLevel: totalLvl(), wiki: wikiPath(), header: (skillHeader() || {}).name || null, tiles: skillTiles().map(t => t.name + ' ' + t.lvl), tabs: navTabs(), main: ((mainEl() || {}).innerText || '').slice(0, 160) });
  }
  // current level of a skill: from its page header ("Mining / Lv. 12") or the skill list labels
  function skillLevel(sk) {
    readSkillLevels();
    const h = skillHeader(); if (h && same(h.name, sk)) { st.levels[sk] = h.lvl; noteToNext(h); }
    return st.levels[sk] != null ? st.levels[sk] : null;
  }
  function readSkillLevels() {
    for (const t of skillTiles()) {
      const sv = st.survey[t.name];
      if (sv && sv.level != null && t.lvl > sv.level && !sv.stale) { sv.stale = true; st.surveyRefresh = now(); }
      st.levels[t.name] = t.lvl;
    }
  }

  // current activity from the top bar, e.g. "FISHING: RAW PILCHARD"
  function activity() {
    const l = lines(topBar()).find(l => /^[A-Z][A-Z' ]+: \S/.test(l));
    if (!l) return null;
    const [skill, item] = l.split(': ');
    return { skill: skill.trim(), item: item.trim(), key: l };
  }
  const runningItem = name => { const a = activity(); return !!(a && name && a.item.toLowerCase() === name.toLowerCase()); };

  // ---------- skill rows ----------
  // FIX: a row is the smallest ancestor of its button whose text starts with the owned count
  // FIX: a row is the smallest ancestor of its button that holds "[count] name … Lv. N" (and is not the skill header)
  const ROW = /^(\d[\d,]*\n)?[^\n]+\n(Best now\n|Active\n)?Lv\. \d+/;
  function rowFor(b) { let r = b.parentElement; while (r && r !== document.body && r.tagName !== 'MAIN') { const t = r.innerText || ''; if (ROW.test(t) && !/XP to \d/.test(t)) return r; r = r.parentElement; } return null; }
  // rows are found from their action button (Start / Cook / Stop / Lv. N / Get It) so each row is read once
  const ACT = /^(Start|Cook|Stop|STOP|Lv\. \d+|Get It.*)$/;
  // Parse only clearly labelled values. Multiple distinct XP values are ambiguous.
  function parseRowMetrics(text,ls,markers) {
    const number=v=>{const n=Number(String(v).replace(/,/g,''));return Number.isFinite(n)&&n>0?n:null;};
    const xpText=v=>{const m=String(v||'').trim().match(/^\+?(\d[\d,]*(?:\.\d+)?)\s*XP$/i);return m?number(m[1]):null;};
    const unique=v=>[...new Set(v.filter(x=>x!==null))];
    const values=unique([...String(text||'').matchAll(/\+(\d[\d,]*(?:\.\d+)?)\s*XP\b/gi)].map(m=>number(m[1])).concat(ls.map(xpText)));
    const explicit=unique(markers.filter(m=>m.id==='row-xp').map(m=>xpText(m.text)));
    const bases=unique(markers.filter(m=>m.id==='row-xp-base').map(m=>xpText(m.text)));
    const xp=values.length===1?values[0]:values.length===0&&explicit.length===1?explicit[0]:0;
    const intervals=ls.filter(x=>/^\d+(?:\.\d+)?\s*s$/i.test(x)).map(x=>parseFloat(x)).filter(x=>x>0);
    const chances=unique(markers.filter(m=>m.id==='row-success-chance').map(m=>{const v=m.text.match(/^(\d+(?:\.\d+)?)\s*%(?:\s+success)?$/i);return v&&Number(v[1])<=100?Number(v[1]):null;}));
    return {xp,xpSource:xp?(values.length?'text':'marker'):'unknown',markerXP:explicit.length===1?explicit[0]:null,baseXP:bases.length===1?bases[0]:null,baseSecs:intervals[0]||null,effectiveSecs:intervals.length===2?intervals[1]:null,successPct:chances.length===1?chances[0]:null};
  }
  // Reporting only. Reference requirements from the supplied 2.154.0 game research.
  // Never use these records to authorize a purchase or dispatch a game action.
  const FISH_REQUIREMENTS = {
    'Raw Shrimp':[1,'Small Net',null],
    'Raw Pilchard':[10,'Basic Rod','Feather'],
    'Raw Herring':[20,'Basic Rod','Worm'],
    'Raw Trout':[30,'Oak Rod','Feather'],
    'Raw Pike':[35,'Oak Rod','Worm'],
    'Raw Salmon':[40,'Willow Rod','Feather'],
    'Raw Tuna':[50,'Harpoon','Worm']
  };
  function fishingRequirement(name,level,state,text,build,at){
    const ref=build==='2.154.0'&&FISH_REQUIREMENTS[name];
    const t=String(text||'').replace(/\s+/g,' ').trim().slice(0,800);
    const out={name,at,build:build||null,level:level??null,requiredLevel:ref?ref[0]:null,tool:ref?ref[1]:null,toolOwned:null,bait:ref?ref[2]:null,baitCounts:null,status:'requirements unknown',source:ref?'build-matched reference and scoped row':'scoped row only',evidence:t};
    if(state==='locked'||ref&&Number.isInteger(level)&&level<ref[0]){out.status='level or quest locked';return out;}
    if(!ref)return out;
    const tool=ref[1].replace(/[.*+?^$()|[\]\\]/g,'\\$&');
    if(new RegExp('\\b'+tool+'\\s+Not Owned\\b','i').test(t))out.toolOwned=false;
    else if(new RegExp('\\b'+tool+'\\s+(?:Owned\\b|[✓✔])','i').test(t))out.toolOwned=true;
    // Require exactly three displayed counts on this fish's own bait strip.
    // Type is reference-backed, not inferred from another row or pack dialog.
    const b=t.match(/\bBait\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s*\+?\s*$/i);
    if(ref[2]&&b&&(t.match(/\bBait\b/gi)||[]).length===1){
      const counts=b.slice(1).map(v=>Number(v.replace(/,/g,'')));
      if(counts.every(v=>Number.isSafeInteger(v)&&v>=0))out.baitCounts=counts;
    }
    if(out.toolOwned===false)out.status='missing tool';
    else if(ref[2]&&out.baitCounts&&out.baitCounts.every(v=>v===0))out.status='missing '+ref[2].toLowerCase()+' bait';
    else if(out.toolOwned===true&&(!ref[2]||out.baitCounts?.some(v=>v>0)))out.status='displayed prerequisites satisfied; verify in game';
    return out;
  }
  function fishingRowEvidence(row){
    // The original row anchor may be only the header. Expand locally, never into a second action row.
    let best=row,p=row;
    for(let i=0;p&&p!==mainEl()&&i<4;i++,p=p.parentElement){
      const t=T(p);
      if(t.length>800||btns(p).filter(b=>ACT.test(T(b))).length!==1)break;
      best=p;
      if(/\bBait\b/.test(t))break;
    }
    return T(best);
  }
  function fishingObservation(){
    if(!same(openSkill(),'Fishing')||page()!=='skill')return null;
    const build=gameState()?.contentVersion||null,level=skillHeader()?.lvl??null,at=now();
    const rows=skillRows().map(r=>fishingRequirement(r.name,level,r.state,fishingRowEvidence(r.row),build,at));
    return rows.length?{at,build,rows}:null;
  }
  function fishingObjectiveReport(objective,observed,build){
    const name=String(objective||'').match(/^Catch\s+(?:[\d,]+\s+)?(Raw [A-Za-z ]+)$/i)?.[1];
    if(!name)return null;
    const row=observed?.build===build&&observed.rows.find(r=>r.name.toLowerCase()===name.toLowerCase());
    if(row)return {...row,note:'Last observed fishing row; stock can change. Reopen the exact row to verify.'};
    const canonical=Object.keys(FISH_REQUIREMENTS).find(k=>k.toLowerCase()===name.toLowerCase());
    if(!canonical)return null;
    return {...fishingRequirement(canonical,null,'unknown','',build,null),note:'Reference only; inspect this fish’s own tool and bait strip.'};
  }
  function fishingRequirementMessage(report){
    if(!report)return '';
    const parts=[report.name,report.tool?'Tool: '+report.tool+(report.toolOwned===false?' (not owned)':''):'',report.bait?'Bait: '+report.bait+(report.baitCounts?' (last observed '+report.baitCounts.join('/')+')':''):'',report.status];
    return parts.filter(Boolean).join(' · ');
  }
  function skillRows() {
    const out = [], seen = new Set(), names = new Set(), m = mainEl(); if (!m) return out;
    for (const act of btns(m).filter(b => ACT.test(T(b)))) {
      const r = rowFor(act); if (!r || seen.has(r)) continue; seen.add(r);
      const L = lines(r); if (L.length < 3) continue;
      const hasCount = /^\d[\d,]*$/.test(L[0]), name = hasCount ? L[1] : L[0];
      if (names.has(name)) continue; names.add(name);
      const markers=Array.from(r.querySelectorAll('[data-testid="row-xp"],[data-testid="row-xp-base"],[data-testid="row-success-chance"]')).filter(vis).slice(0,8).map(e=>({id:e.getAttribute('data-testid'),text:T(e)}));
      const metrics=parseRowMetrics(T(r),L,markers);
      const a = T(act), raw = L.find(l => /^[\d,]+ raw$/.test(l));
      out.push({ row: r, count: hasCount ? num(L[0]) : null, name, best: L.includes('Best now'), xp: metrics.xp, secs: metrics.baseSecs || 0, metrics,
        btn: act, state: /^(Start|Cook)$/.test(a) ? 'start' : /^Stop$/i.test(a) ? 'running' : /^Lv\./.test(a) ? 'locked' : 'getit',
        noInput: L.some(l => /^No /.test(l)), inputs: raw ? num(raw) : null });
    }
    return out;
  }
  const rowNamed = name => skillRows().find(r => r.name.toLowerCase() === name.toLowerCase());
  function haveItem(name) { const r = rowNamed(name); if (r && r.count != null) return r.count; const c = invCount(name); return c == null ? null : c; }

  // ---------- decisions: why the bot is doing what it does ----------
  function decide(why, alts) {
    if (st.why && st.why.text === why) return;
    st.why = { text: why, alts: alts || [], at: now() };
    st.decisions = st.decisions || []; st.decisions.push({ t: new Date().toISOString(), why, alts: alts || [] }); if (st.decisions.length > 60) st.decisions.shift();
  }

  // ---------- logging & diagnostics ----------
  function log(m, data) {
    diag('log', m, data);
    if (st.last === m) return; st.last = m;
    st.logs.unshift(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' ' + m);
    st.logs.length = Math.min(st.logs.length, 6);
  }
  function diag(type, msg, data) { st.diag.push({ t: new Date().toISOString(), type, msg, data: data || null, act: (activity() || {}).key || null, page: page() }); if (st.diag.length > 400) st.diag.splice(0, st.diag.length - 400); }

  // ---------- stats ----------
  const SKEY = { Health: 'hitpoints', Spellcrafting: 'runecrafting' };
  const skillKey = sk => SKEY[sk] || sk.toLowerCase();
  function balances() { // FIX 4.1: exact numbers from game memory when readable; never count a failed read as spending
    const g = gameState(); if (g && typeof g.gold === 'number' && typeof g.gems === 'number') return { c: g.gold, g: g.gems, src: 'game' };
    const w = wealth(); return w.length >= 2 ? { c: w[0], g: w[1], src: 'screen' } : null;
  }
  function category() {
    if (S.respectAuto && automationActive()) return 'quest';
    if (isIdle()) return now() - (st.navAt || 0) < 5000 ? 'navigation' : 'idle';
    if (st.gstack.length) return 'gathering';
    if (st.train) return 'training';
    if (st.objective && /quest|daily/.test(st.objective.src)) return 'quest';
    return 'training';
  }
  function noteToNext(h) { const g = gameState(); st.next = st.next || {}; st.next[h.name] = { toNext: h.toNext, lvl: h.lvl, xpAt: g && g.xp ? g.xp[skillKey(h.name)] : null, at: now() }; }
  // Reward windows are observations, not exact source attribution. Do not train the optimizer on them.
  function classifyXP({ delta, dt, previous, current, hidden, reward, crossSkill }) {
    if (delta == null || !Number.isFinite(delta) || delta < 0) return 'unattributed';
    if (hidden || dt <= 0 || dt > 5000) return 'unattributed';
    if (reward) return reward;
    if (!current || current !== previous || crossSkill) return 'unattributed';
    return 'training';
  }
  function rewardResult(expected, observed) {
    return expected == null ? 'unknown expectation' : observed === expected ? 'matched balance delta' : 'mismatch or unconfirmed';
  }
  function rewardPress(b, label, kind, expectedGems = null, expectedXP = null) {
    if (st.rewardPending) return false;
    sample();
    st.rewardPending = { label, kind, expectedGems, expectedXP, at: now(), xp: 0, gems: 0, uncertain: false };
    press(b, 'Attempted: ' + label);
    return true;
  }
  function finishReward(t) {
    const p = st.rewardPending;
    if (!p || t - p.at < 4000) return;
    const result = p.uncertain ? 'uncertain sample' : rewardResult(p.expectedGems, p.gems);
    const record = { ...p, result, finishedAt: t };
    st.rewardAudit = (st.rewardAudit || []).concat(record).slice(-100);
    diag('reward-audit', p.label, record);
    if (p.expectedGems != null && result !== 'matched balance delta') diag('anomaly', 'Reward balance not confirmed: ' + p.label, record);
    st.rewardPending = null;
  }
  // Account for wall time independently of readable balances or game activity.
  function timeBucket(dt,previousHidden,hidden,previousOn,on) {
    if(!Number.isFinite(dt)||dt<=0)return null;
    if(dt>5000||previousHidden||hidden)return 'suspendedOrUnobserved';
    if(!previousOn||!on)return 'paused';
    return 'foreground';
  }
  function accountTime(t=now()) {
    const hidden=document.visibilityState!=='visible',on=!!S.on;
    const clock=st.sessionClock||(st.sessionClock={at:st.t0,hidden,on,totals:{foreground:0,paused:0,suspendedOrUnobserved:0}});
    const dt=t-clock.at,k=timeBucket(dt,clock.hidden,hidden,clock.on,on);
    if(k)clock.totals[k]+=dt;
    clock.at=Math.max(clock.at,t);clock.hidden=hidden;clock.on=on;
    return clock.totals;
  }
  function gemAttribution(gain,pending,foreground,sameSource) {
    if(!Number.isFinite(gain)||gain<=0)return {rewardWindow:0,otherObserved:0,unobserved:0};
    if(!foreground||!sameSource)return {rewardWindow:0,otherObserved:0,unobserved:gain};
    return pending?{rewardWindow:gain,otherObserved:0,unobserved:0}:{rewardWindow:0,otherObserved:gain,unobserved:0};
  }
  function sample() {
    const b = balances(), x = xpTotal(), lv = totalLvl(), a = activity(), t = now(), g = gameState();
    if (!b) { st.sampleGap=true; return; }
    if (!st.stats) { st.sampleGap=false; st.stats = { c0: b.c, g0: b.g, x0: x, lv0: lv, cIn: 0, cOut: 0, gIn: 0, gOut: 0, lc: b.c, lg: b.g, lx: x, hist: [[t, x, b.c, 0, 0, 0, 0]], src: b.src, lv: lv, lt: t, lastOn: !!S.on, cleanMs: 0, lastKey: a && a.key, lastSkillXP: g && g.xp ? {...g.xp} : null, xpBuckets: {}, gemSources:{rewardWindow:0,otherObserved:0,unobserved:0}, trainingXP: 0 }; st.breakdown = {}; return; }
    const s = st.stats, dt = t - (s.lt || t);
    if (b.c > s.lc) s.cIn += b.c - s.lc; else if (b.c < s.lc) s.cOut += s.lc - b.c;
    if (b.g > s.lg) s.gIn += b.g - s.lg; else if (b.g < s.lg) s.gOut += s.lg - b.g;
    const dx = x != null && s.lx != null && x >= s.lx ? x - s.lx : null;
    const currentKey = a && a.key;
    const crossSkill = !!(a && a.skill !== 'COMBAT' && g && g.xp && s.lastSkillXP && Object.keys(g.xp).some(k => k !== skillKey(nice(a.skill)) && Number(g.xp[k]) > Number(s.lastSkillXP[k] || 0)));
    const hidden = document.visibilityState !== 'visible' || !!st.visibilityGap || !!st.sampleGap;
    const foreground = !hidden && dt > 0 && dt <= 5000 && !!S.on && s.lastOn;
    const pending = st.rewardPending;
    const gs=gemAttribution(b.g-s.lg,pending,foreground,b.src===s.src);for(const k of Object.keys(gs))s.gemSources[k]+=gs[k];
    const source = classifyXP({ delta: dx, dt, previous: s.lastKey, current: currentKey, hidden: !foreground, reward: pending && pending.kind, crossSkill });
    st.visibilityGap = false; st.sampleGap=false;
    if (dx != null) s.xpBuckets[source] = (s.xpBuckets[source] || 0) + dx;
    if (source === 'training') { s.trainingXP += dx; s.cleanMs += dt; }
    if (pending) { if (source === 'unattributed' || b.src !== s.src) pending.uncertain = true; if (dx != null) pending.xp += dx; pending.gems += Math.max(0, b.g - s.lg); }
    // Activity/mode time excludes paused or unobserved intervals. Session clock tracks all wall time.
    const key = a ? a.key : isIdle() ? (now() - (st.navAt || 0) < 5000 ? 'NAVIGATION' : 'IDLE') : 'OTHER';
    if (foreground) {
      const e = st.act[key] || (st.act[key] = { xp: 0, coins: 0, ms: 0, cleanMs: 0 }); e.ms += dt;
      if (source === 'training') { e.cleanMs += dt; e.xp += dx; if (b.c > s.lc) e.coins += b.c - s.lc; }
      if (S.on) { const k = category(); st.breakdown[k] = (st.breakdown[k] || 0) + dt; }
      const ms = st.modeStats[S.mode] || (st.modeStats[S.mode] = { minutes: 0, xp: 0, trainingXP: 0, idleMinutes: 0 });
      ms.minutes += dt / 60000; if (source === 'training') ms.trainingXP += dx; if (x != null && s.lx != null && x > s.lx) ms.xp += x - s.lx; if (isIdle()) ms.idleMinutes += dt / 60000;
    }
    s.lc = b.c; s.lg = b.g; s.src = b.src; s.lx = x; s.lt = t; s.lv = lv; s.lastKey = currentKey; s.lastOn=!!S.on; s.lastSkillXP = g && g.xp ? {...g.xp} : null;
    s.hist.push([t, x, b.c, s.trainingXP, s.cIn, s.cOut, s.cleanMs]); while (s.hist.length && t - s.hist[0][0] > 15 * 60000) s.hist.shift();
    // per-skill XP history for level ETAs
    if (source !== 'training') st.sx = []; else if (g && g.xp) { st.sx = st.sx || []; st.sx.push([t, Object.assign({}, g.xp)]); while (st.sx.length && t - st.sx[0][0] > 10 * 60000) st.sx.shift(); }
    finishReward(t);
  }
  // time to the next level of the skill being trained
  function levelEta() {
    const a = activity(), g = gameState(); if (!a || !g || !g.xp || !st.next) return null;
    let sk = nice(a.skill); if (sk === 'Combat') sk = nice(g.activeSkill === 'hitpoints' ? 'Health' : (g.activeLoadout || g.activeSkill || 'melee'));
    const n = st.next[sk]; if (!n || n.xpAt == null) return null;
    const key = skillKey(sk), left = n.toNext - ((g.xp[key] || 0) - n.xpAt);
    if (left <= 0) return { sk, lvl: n.lvl + 1, mins: 0 };
    const h = st.sx || []; if (h.length < 10) return null;
    const dxp = (g.xp[key] || 0) - (h[0][1][key] || 0), dh = (now() - h[0][0]) / 3.6e6;
    const r = dh > 0.02 ? dxp / dh : 0; if (r <= 0) return null;
    return { sk, lvl: n.lvl + 1, mins: Math.round(left / r * 60), rate: r };
  }
  const RATE = Object.freeze({ totalXP: 1, netCoins: 2, trainingXP: 3, earnedCoins: 4, spentCoins: 5 });
  function historyRate(h, key) {
    const idx = RATE[key]; if (idx == null || !h || h.length < 3) return null;
    const a = h[0], b = h[h.length - 1], dt = (b[0] - a[0]) / 3.6e6;
    return dt > 0.02 && Number.isFinite(a[idx]) && Number.isFinite(b[idx]) ? (b[idx] - a[idx]) / dt : null;
  }
  function cleanTrainingRate(h) {
    if(!h||h.length<3)return null;
    const a=h[0],b=h[h.length-1],ms=b[6]-a[6],xp=b[3]-a[3];
    return Number.isFinite(ms)&&ms>=60000&&Number.isFinite(xp)&&xp>=0?xp*3600000/ms:null;
  }
  function rate(key) { const h=st.stats&&st.stats.hist;return key==='cleanTrainingXP'?cleanTrainingRate(h):historyRate(h,key); }
  const measured = key => { const e = st.act[key]; return e && /: /.test(key) && e.cleanMs > 180000 ? { xph: e.xp / (e.cleanMs / 3.6e6), cph: e.coins / (e.cleanMs / 3.6e6) } : null; };

  // ---------- popups ----------
  const SAFE_CLOSE = /Keep your progress safe|^Unlocked at total level|New tab:|New skill unlocked|Quest Complete|Rare find|Level up|announcement|Sanctum opens/i;
  function visibleReviewDialog(heading){
    const root=document.getElementById('root');if(!root)return null;
    for(const h of root.querySelectorAll('h1,h2,h3,h4,[role="heading"]')){
      if(!vis(h)||T(h)!==heading)continue;
      let p=h.parentElement;
      for(let i=0;p&&p!==root&&i<6;i++,p=p.parentElement){
        const t=T(p);
        if(t.length<=2000&&btns(p).some(b=>/^(Cancel|Close|Confirm|Buy\b)/i.test(T(b))))return p;
      }
    }
    return null;
  }
  function handlePopups() {
    const collect = btn(/^Collect Gains$/); if (collect) { rewardPress(collect, 'Collect offline gains', 'offlineWindow'); st.objective = null; return true; }

    const conf = overlay(/Confirm Purchase/)||visibleReviewDialog('Confirm Purchase');
    if (conf) {handleConfirm(conf);return true;}
    st.confSeen = 0;

    const req = overlay(/Requirement Missing/); if (req) return handleRequirement(req);
    const bait = overlay(/Get Bait/)||visibleReviewDialog('Get Bait'); if (bait) return handleBait(bait);

    const chain = overlay(/Start Quest Chain\?/);
    if (chain) { const b = btn(/^Start Quest$/, chain); if (b && allowsStory(S)) { press(b, 'Started quest chain'); return true; } }

    for (const o of overlays()) {
      const t = o.innerText || '';
      const reward = btn(/^Claim Reward$/, o);
      if (reward && S.earnGems) { rewardPress(reward, 'Claim announcement reward', 'announcementWindow'); return true; }
      if (SAFE_CLOSE.test(t)) {
        const x = btn(/^(Maybe later|Later|Close Announcement|Not now|Got it)$/, o) || btns(o).find(b => b.getAttribute('aria-label') === 'Close');
        if (x) { press(x); diag('popup', 'closed', t.slice(0, 60)); return true; }
      }
      // unknown overlay: leave it for the player, but recover if it blocks for 45s
      const id = t.slice(0, 40); st.popupSeen[id] = st.popupSeen[id] || now();
      if (now() - st.popupSeen[id] > 90000) {
        const x = btns(o).find(b => b.getAttribute('aria-label') === 'Close') || btn(/^(Close|Cancel|Later)$/, o);
        if (x) { press(x, 'Closed a screen left open', id); delete st.popupSeen[id]; return true; }
      }
    }
    return false;
  }
  function handleConfirm(conf) {
    if (/bait|feather|worm/i.test(T(conf))) {
      st.task='Confirm bait type, quantity and total in game';st.buyAt=0;return true;
    }
    if (now() - st.buyAt < 8000) {
      const ten = st.bulk && !st.qtyDone && btn(/^10$/, conf);
      const unit = num((conf.innerText.match(/Price:\s*([\d,]+)/) || [, '0'])[1]);
      if (ten && !conf.querySelector('img[src*="currency_gems"]') && unit * 20 <= coins() - S.coinReserve) { st.qtyDone = true; press(ten); return true; }
      const c = btn(/^(Confirm|Buy\b)/, conf);
      if (c) {
        const isGem = !!conf.querySelector('img[src*="currency_gems"]');
        const expected = num((conf.innerText.match(/Price:\s*([\d,]+)/) || conf.innerText.match(/Buy · ([\d,]+)/) || [, '0'])[1]);
        const before = isGem ? gems() : coins();
        const reserve=isGem?S.gemReserve:S.coinReserve;
        const allowed=isGem?S.spendGems:S.spendCoins;
        if(!allowed||!Number.isSafeInteger(expected)||expected<=0||before-expected<reserve){
          st.task='Purchase requires manual review';st.buyAt=0;
          diag('purchase-review','Confirmation price or permission unavailable',{expected,isGem});return true;
        }
        const label=lines(conf)[1]||'item';
        press(c, 'Purchase requested: '+label+' · '+expected+' '+(isGem?'gems':'coins'));
        auditPurchase(isGem, expected, before);
        st.buyAt = 0; st.shopTry = null; st.bulk = st.qtyDone = false; return true;
      }
      return false;
    }
    st.task='Purchase confirmation open · review in game';st.buyAt=0;return true;
  }
  // Responsible reporting: compare what a purchase said it costs with what left the balance.
  function auditPurchase(isGem, expected, before) {
    if (!expected) return;
    setTimeout(() => {
      const after = isGem ? gems() : coins(), spent = before - after;
      const result=document.visibilityState!=='visible'?'unobserved':spent===expected?'matched balance delta':'balance delta differs';
      diag(result==='balance delta differs'?'anomaly':'purchase-audit',result,{isGem,shown:expected,charged:spent});
    }, 2500);
  }
  function handleRequirement(req) {
    const L = lines(req); const item = L[L.indexOf('Requirement Missing') + 1] || '?';
    const cb = S.spendCoins && btns(req).find(b => !b.disabled && /^Buy for/.test(T(b)) && b.querySelector('img[src*="currency_gold"]'));
    if (cb && price(cb) <= coins() - S.coinReserve && !skipped('buy:' + item)) { skipFor('buy:' + item, 120000); st.buyAt = now(); press(cb, 'Buying ' + item); return true; }
    const goTo = btn(/^Go to /, req);
    if (goTo && st.gstack.length < 4) {
      const parent = st.gstack[st.gstack.length - 1];
      const need = parent ? Math.max(1, parent.need - (parent.have || 0)) : remainingObjective();
      press(goTo, 'Need ' + item + ' → ' + T(goTo).replace('Go to ', ''));
      const secs = secsOf(item) || 4, n = need ? Math.ceil(need * 1.1) : 0;
      const ms = n ? Math.min(30 * 60000, Math.max(S.gatherSecs * 1000, n * secs * 1500)) : S.gatherSecs * 1000;
      st.gstack.push({ item, need: n, until: now() + ms, started: false, tries: 0 });
      return true;
    }
    const x = btn(/^Close$/, req) || btns(req).find(b => b.getAttribute('aria-label') === 'Close');
    if (x) { press(x, "Can't get " + item); skipFor('obj:' + (st.objective && st.objective.text), 300000); st.objective = null; }
    return true;
  }
  function secsOf(item) { for (const sv of Object.values(st.survey)) { const r = sv.rows.find(r => r.name.toLowerCase() === item.toLowerCase()); if (r && r.secs) return r.secs; } return 0; }
  function remainingObjective() { const o = st.objective; return o && o.need > o.done ? o.need - o.done : 0; }
  function handleBait(bait) {
    // Do not infer bait type or quantity from the first currency button.
    const detail=T(bait).slice(0,180);
    st.task='Bait needed · select the correct bait and quantity in game';
    st.needBait=0;st.buyAt=0;st.bulk=false;st.qtyDone=false;
    if(st.baitReview!==detail){st.baitReview=detail;diag('purchase-review','Manual bait selection required',{objective:st.objective?.text||null,detail});}
    return true;
  }

  // ---------- gathering (inventory-aware, with dependency stack) ----------
  function gatherStep() {
    const g = st.gstack[st.gstack.length - 1]; if (!g) return false;
    if (!g.started) {
      const r = rowNamed(g.item);
      if (r && r.state === 'running') { g.started = true; g.t0 = now(); return true; }
      if (r && r.state === 'start') { press(r.btn, 'Gathering ' + g.item + (g.need ? ` (need ${g.need})` : '')); g.started = true; g.t0 = now(); return true; }
      if (r && r.state === 'getit' && S.spendCoins) { press(r.btn, 'Getting a tool for ' + g.item); return true; }
      const more = btn(/^Show \d+ more/, mainEl()); if (more) { more.click(); return true; }
      if (++g.tries > 6) { log("Can't find " + g.item + ' to gather'); st.gstack.pop(); }
      return true;
    }
    const have = haveItem(g.item); g.have = have || 0;
    const enough = g.need ? have != null && have >= g.need : now() - g.t0 > S.gatherSecs * 1000;
    if (!enough && now() < g.until && !isIdle()) return true;
    log(`Gathered ${g.item}: ${have == null ? '?' : have}${g.need ? '/' + g.need : ''}`);
    st.gstack.pop();
    const parent = st.gstack[st.gstack.length - 1];
    if (parent) parent.started = false; else st.pendingResume = true; // go back to the step that needed it
    return true;
  }

  // ---------- objectives: story quests & dailies ----------
  function parseObjective(text) { const m = text.match(/^(?:(?:Combat|Mining|Smithing|Fishing|Cooking|Woodcutting|Firemaking|Crafting|Fletching|Farming|Spellcrafting|Brewing|Thieving|Prayer|Exploring|Ranged|Magic|Melee) )?(.+?) ([\d,]+) \/ ([\d,]+)/); return m ? { text: m[1], done: num(m[2]), need: num(m[3]) } : null; }
  const target = objText => objText.replace(/^(Catch|Cook|Chop|Burn|Defeat|Mine|Smelt|Smith|Craft|Fletch|Brew|Pickpocket|Steal from|Explore|Survey|Grow|Harvest|Offer|Bury|Collect|Gather|Make)\s+[\d,]*\s*/i, '').replace(/ using \w+$/i, '').trim();
  function readQuestPage() {
    const t = (mainEl() || {}).innerText || '';
    const row = [...document.querySelectorAll('main *')].map(e => [e, T(e)]).filter(([e, s]) => s.length < 90 && /[\d,]+ \/ [\d,]+/.test(s) && !/Done/.test(s) && vis(e)).sort((a, b) => b[1].length - a[1].length)[0];
    const o = row && parseObjective(row[1]);
    st.qinfo = { title: (t.match(/^(.+·\s*Quest \d+ of \d+)/m) || [, ''])[1].trim(), obj: o ? o.text : '', done: o ? o.done : 0, need: o ? o.need : 0, at: now() };
    return o;
  }
  // Board schema from the 2.154.0 read-only research report. Copy only selected fields.
  const MILESTONES = [{threshold:20,gems:10,need:9},{threshold:40,gems:20,need:17},{threshold:60,gems:40,need:26},{threshold:80,gems:60,need:34},{threshold:100,gems:100,need:42}];
  function completedCounts(days,t) {
    if(!Array.isArray(days)||days.length!==7||!days.every(d=>d&&Number.isFinite(Date.parse(d.unlocksAtUtc))&&Array.isArray(d.quests)&&d.quests.length===6&&d.quests.every(q=>q&&typeof q.claimed==='boolean'&&(q.claimed||Number.isSafeInteger(q.currentAmount)&&q.currentAmount>=0&&Number.isSafeInteger(q.targetAmount)&&q.targetAmount>0))))return null;
    const unlocked=days.filter(d=>Date.parse(d.unlocksAtUtc)<=t);
    const claimed=unlocked.reduce((n,d)=>n+d.quests.filter(q=>q.claimed).length,0);
    const ready=unlocked.reduce((n,d)=>n+d.quests.filter(q=>!q.claimed&&q.currentAmount>=q.targetAmount).length,0);
    return {claimed,ready,completed:claimed+ready,pct:Math.floor((claimed+ready)*100/42)};
  }
  function boardSnapshot(g) {
    const b=g&&g.questBoard;
    if(!b||typeof b.weekId!=='string'||!/^\d{4}-W\d{1,2}$/.test(b.weekId)||!Array.isArray(b.milestonesClaimed)||b.milestonesClaimed.length!==5||!b.milestonesClaimed.every(v=>typeof v==='boolean'))return null;
    const days=Array.isArray(b.days)&&b.days.length===7?b.days:null;
    const valid=!!days&&days.every((d,i)=>d&&d.dayIndex===i&&Number.isFinite(Date.parse(d.unlocksAtUtc))&&Array.isArray(d.quests)&&d.quests.length===6&&d.quests.every(q=>q&&typeof q.claimed==='boolean'));
    const claimed=valid?days.reduce((n,d)=>n+d.quests.filter(q=>q.claimed).length,0):null;
    const reported=g.boardQuestsClaimed;
    const countConsistent=claimed!==null&&(reported==null||(Number.isInteger(reported)&&reported===claimed));
    const completion=valid?completedCounts(days,Date.now()):null;
    return {weekId:b.weekId,flags:b.milestonesClaimed.slice(),claimed,countConsistent,completion,days:valid?days.map(d=>({dayIndex:d.dayIndex,unlocksAtUtc:d.unlocksAtUtc,claimed:d.quests.filter(q=>q.claimed).length})):null};
  }
  function boardMilestone(board,threshold,domStatus,disabled) {
    const i=MILESTONES.findIndex(m=>m.threshold===threshold);
    if(i<0)return 'unknown';
    if(board&&board.flags[i]===true)return 'claimed';
    if(domStatus==='claimed')return board?'conflict':'claimed';
    if(!board||!board.countConsistent)return 'unknown';
    if(board.claimed<MILESTONES[i].need)return 'locked';
    if(disabled||domStatus==='unavailable')return 'unavailable';
    return board.flags[i]===false?'claimable':'unknown';
  }
  // Read-only completion review remains independent of reward permission.
  function milestoneReview(board,threshold,pct) {
    const i=MILESTONES.findIndex(m=>m.threshold===threshold);
    if(i<0||!board)return 'unknown';
    if(board.flags[i]===true)return 'claimed';
    if(!board.countConsistent||!board.completion)return 'unknown';
    if(board.completion.completed<MILESTONES[i].need)return 'not reached';
    return Number.isFinite(pct)&&Math.abs(board.completion.pct-pct)<=1?'completed threshold; verify chest':'progress conflict';
  }
  function milestoneIdentity(text,aria,left) {
    const mm=String(text||'').match(/^(20|40|60|80|100)%\s+(\d+)$/);
    const label=String(aria||'').match(/^(?:Claim\s+)?(10|20|40|60|100) Gems!?$/i);
    const byText=mm&&MILESTONES.find(x=>x.threshold===+mm[1]&&x.gems===+mm[2]);
    const byAria=label&&MILESTONES.find(x=>x.gems===+label[1]);
    if(mm&&!byText||byText&&byAria&&byText!==byAria)return null;
    if(byText)return {marker:byText,source:'percent text'};
    if(byAria&&typeof left==='string'&&left.endsWith('%')&&Math.abs(parseFloat(left)-(MILESTONES.indexOf(byAria)*20+10))<.01)return {marker:byAria,source:'label and position'};
    return null;
  }
  function syncBoardWeek(board) {
    if(!board)return;
    if(st.boardWeek!==board.weekId){
      st.boardWeek=board.weekId;st.milestoneAttempts={};st.milestoneSeen={};st.dayDone={};st.dailiesDone=0;
      diag('board','Observed weekly board '+board.weekId);
    }
  }
  function readDailies() {
    const m = mainEl(); if (!m) return null;
    if(screenState(m.innerText||'',false)!=='ready')return null;
    const rows = [], seen = new Set();
    for (const b of btns(m)) {
      if (!/^(Start|Claim|Stop|ACTIVE)$/i.test(T(b))) continue;
      let r = b.parentElement; while (r && !(/[\d,]+ \/ [\d,]+/.test(T(r)) && /XP/.test(T(r)))) r = r.parentElement;
      if (!r || seen.has(r) || T(r).length > 160) continue; seen.add(r);
      const mm = T(r).match(/^(?:(Combat|Mining|Smithing|Fishing|Cooking|Woodcutting|Firemaking|Crafting|Fletching|Farming|Spellcrafting|Brewing|Thieving|Prayer|Exploring|Ranged|Magic|Melee) )?(.+?) ([\d,]+) \/ ([\d,]+) \+([\d,]+) XP (\d+)/);
      if (mm) rows.push({ skill: mm[1] || skillOfVerb(mm[2]), text: mm[2], done: num(mm[3]), need: num(mm[4]), xp: num(mm[5]), gems: +mm[6], btn: b, state: T(b).toLowerCase() });
    }
    const pct = num(((m.innerText || '').match(/(?:Resets in [^\n]+|Weekly progress)\n\s*(\d+)%/) || [, '0'])[1]);
    // 4.1.3: day buttons — "Day 1 0/6" (past), "Day 5 Today", "Day 6 in 16h" / "Day 7" (future). The selected one has a yellow border.
    const days = btns(m).filter(b => /^Day \d/.test(T(b))).map(b => {
      const t = T(b), cnt = t.match(/(\d+)\/(\d+)/), today = /Today/.test(t);
      return { b, label: t, n: num(t), today, past: !!cnt && !today, done: cnt ? +cnt[1] >= +cnt[2] : false, selected: /border-yellow-500|bg-yellow-900/.test(b.className) };
    });
    if(!days.length)return null;
    const board=boardSnapshot(gameState());
    syncBoardWeek(board);
    const milestones = readMilestones(m, pct, board);
    st.daily = { rows, pct, at: now(), days: days.map(d => d.label), board, milestones: milestones.map(({btn,...data})=>data), milestoneReview:MILESTONES.map(m=>({threshold:m.threshold,status:milestoneReview(board,m.threshold,pct),controlObserved:milestones.some(x=>x.threshold===m.threshold)})) };
    return { rows, pct, days, milestones, board, m };
  }
  // how many known objectives would this item progress? (multi-objective bonus)
  const VERB = { Catch: 'Fishing', Cook: 'Cooking', Chop: 'Woodcutting', Burn: 'Firemaking', Mine: 'Mining', Smelt: 'Smithing', Smith: 'Smithing', Craft: 'Crafting', Fletch: 'Fletching', Brew: 'Brewing', Defeat: 'Combat', Pickpocket: 'Thieving', Survey: 'Exploring', Offer: 'Prayer', Bury: 'Prayer', Harvest: 'Farming' };
  const skillOfVerb = t => VERB[t.split(' ')[0]] || '';
  function overlap(objText) {
    const w = words(target(objText)); let n = 0;
    const all = [];
    if (st.qinfo && st.qinfo.obj) all.push(st.qinfo.obj);
    if (st.daily) for (const r of st.daily.rows) if (r.done < r.need) all.push(r.text);
    for (const o of all) { const ow = words(target(o)); if (w.length && w.every(x => ow.includes(x))) n++; }
    return n;
  }

  // press Start only when that objective isn't already being worked on (no restarts)
  function ensureObjective(o, startBtn, src) {
    const key = src + ':' + o.text;
    if (skipped('obj:' + o.text)) return false;
    const a = activity(), tw = words(target(o.text)), aw = a ? words(a.item) : [];
    const prev = st.objective && st.objective.key === key ? st.objective : null;
    const progressed = prev && o.done > prev.done;
    const lastProg = progressed ? now() : prev ? prev.lastProg : 0;
    st.objective = { key, text: o.text, done: o.done, need: o.need, src, lastProg, pressed: prev ? prev.pressed : 0 };
    const looksSame = !!(a && tw.length && tw.every(w => aw.includes(w)));
    if (!isIdle()) {
      if (looksSame && (!lastProg || now() - lastProg < 180000)) return false;  // already doing it: never restart
      if (lastProg && now() - lastProg < 120000) return false;                  // counting up: leave it
      if (st.objective.pressed && now() - st.objective.pressed < 60000) return false;
    }
    st.objective.pressed = now();
    decide(src === 'daily' ? `Daily quest${st.dailyDay ? ' (Day ' + st.dailyDay + ')' : ''} "${o.text}" (${o.done}/${o.need}) scored best` : `Story quest step "${o.text}" (${o.done}/${o.need})`, src === 'daily' ? st.dailyAlts : null);
    press(startBtn, (src === 'daily' ? 'Daily: ' : 'Quest step: ') + o.text);
    if(src==='quest')st.objectiveCheck={key,text:o.text,at:now(),targetWords:tw,skill:skillOfVerb(o.text)};
    return true;
  }

  // ---------- jobs ----------
  function questJob() {
    { const r = reach('quests', 'QUESTS', () => { const qt = btns(mainEl() || document).find(b => b.getAttribute('aria-label') === 'Quests' && b.closest('main')); if (qt) qt.click(); return !!qt; }); if (r !== true) { if (r === null) st.questsDone = now(); return r === false; } }
    const m = mainEl();
    if (/No Active Quest/.test(m.innerText)) {
      const nodes = btns(m).filter(b => !b.disabled && /, (Available|In progress|Active)$/i.test(b.getAttribute('aria-label') || ''));
      // prefer main-story chains over side chains (rewards are not shown before starting)
      const pick = nodes.sort((a, b) => (/\bSide\b/.test(T(a.parentElement)) ? 1 : 0) - (/\bSide\b/.test(T(b.parentElement)) ? 1 : 0))[0];
      if (pick) { press(pick, 'Picking quest chain: ' + pick.getAttribute('aria-label').replace(/, [\w ]+$/, '')); return true; }
      st.questsDone = now(); return false;
    }
    const claim = btn(/^Complete Quest$|^Hand in(?! · \d+ of \d+ done)/, m); if (claim) { rewardPress(claim, T(claim).split(' · ')[0], 'storyWindow'); return true; }
    const o = readQuestPage(); if (!o) return false;
    const start = btns(m).find(b => !b.disabled && T(b) === 'Start');
    if (start) return ensureObjective(o, start, 'quest');
    const getIt = btns(m).find(b => !b.disabled && /^Get It/.test(T(b)));
    if (getIt && S.spendCoins && !skipped('getit')) { skipFor('getit', 60000); press(getIt, 'Quest needs ' + T(getIt).replace(/^Get It\s*/, '')); return true; }
    // level lock: the step shows "Train · Lv. N" instead of Start
    const lock = btns(m).find(b => /^Train\b/.test(T(b)) || /Lv\.? ?\d+/.test(T(b)) && /lock|Train/i.test(b.innerHTML));
    if (lock || isIdle()) {
      const need = lock ? num((T(lock).match(/Lv\.? ?(\d+)/) || [, '0'])[1]) : 0;
      const sk = skillOfVerb(o.text) || (T(m).match(/\b(Mining|Smithing|Fishing|Cooking|Woodcutting|Firemaking|Crafting|Fletching|Farming|Spellcrafting|Brewing|Thieving|Prayer|Exploring)\b/) || [])[1];
      if (sk && sk !== 'Combat') {
        st.train = { skill: sk, level: need || 0, until: now() + (need ? 8 * 3600000 : 180000), quest: o.text };
        log(`Quest needs ${sk}${need ? ' Lv. ' + need : ' a higher level'} — training it first`);
        return true;
      }
      if (sk === 'Combat') { log('Quest needs a higher combat level — not automated yet'); st.questsDone = now(); }
    }
    return false;
  }

  // Inspect each chest's own markers, not the whole board (which may contain other claimed chests).
  function milestoneStatus(e,pct,threshold) {
    const label = e.labels.join(' ').toLowerCase();
    const classes = e.classes.join(' ').toLowerCase();
    const glyph = e.text + ' ' + e.labels.join(' ');
    const check = e.shapes.some(v => {
      const p = String(v).toLowerCase().replace(/[\s,]+/g,'');
      return /^(m20[6]l?9[1]7l?4[1]2|20[6]9[1]74[1]2|m5[1]2l4[4]l1[0]-1[0]|m5[1]2l4[4]1[0]-1[0]|m4\.5[1]2\.75l6[6]9-13\.5)$/.test(p);
    });
    if (/\b(?:already\s+claimed|claimed|collected|redeemed)\b/.test(label.replace(/\b(?:not\s+claimed|unclaimed|not\s+collected)\b/g,'')) ||
        /[✓✔☑]/.test(glyph) || /\b(?:lucide-check(?:-circle(?:-2)?|-check)?|icon-check|check-circle|checkmark|check-circle-fill)\b/.test(classes) || check ||
        (e.greenBadge && e.hasSmallIcon)) return 'claimed';
    if (threshold>pct) return 'locked';
    if(e.disabled || /\b(?:locked|unavailable)\b/.test(label)) return 'unavailable';
    if (/\b(?:unclaimed|not\s+claimed|claimable|ready\s+to\s+claim|claim\s+(?:reward|milestone|\d+%|\d+\s+gems))\b/.test(label) || e.goldRing) return 'claimable';
    return 'unknown';
  }
  function explicitMilestoneStatus(board,pct,marker,evidence,domStatus,aria){
    const i=MILESTONES.indexOf(marker);
    if(i<0||!board||!board.countConsistent||!Array.isArray(board.flags))return 'unknown';
    if(board.flags[i]===true)return 'claimed';
    if(domStatus==='claimed')return 'conflict';
    if(!board.completion||board.claimed!==board.completion.claimed||Math.abs(board.completion.pct-pct)>1)return 'review only';
    if(board.completion.completed<marker.need||pct<marker.threshold)return 'locked';
    if(evidence.disabled||domStatus==='unavailable')return 'unavailable';
    if(board.flags[i]!==false||board.claimed<marker.need)return 'review only';
    return aria==='Claim '+marker.gems+' Gems'&&evidence.text==='Claim! '+marker.gems&&domStatus==='claimable'?'claimable':'review only';
  }
  function readMilestones(m,pct,board) {
    const out=[];
    for(const b of btns(m)) {
      const identity=milestoneIdentity(T(b),b.getAttribute('aria-label'),b.style.left);
      if(!identity)continue;
      const {threshold,gems}=identity.marker;
      const nodes=[b,...b.querySelectorAll('*')].slice(0,100);
      const labels=nodes.flatMap(n=>['aria-label','title','alt','data-state','data-status','data-claimed'].map(a=>{
        const v=n.getAttribute(a);return a==='data-claimed'&&v==='true'?'claimed':v;
      }).filter(Boolean)).slice(0,30);
      const classes=nodes.map(n=>n.getAttribute('class')||'').filter(Boolean).slice(0,35);
      const shapes=nodes.filter(n=>/^(path|polyline)$/i.test(n.tagName)).map(n=>n.getAttribute('d')||n.getAttribute('points')||'').slice(0,16);
      const greenBadge=nodes.some(n=>{const c=n.getAttribute('class')||'';return /(?:bg|border)-(?:green|emerald|lime|teal)-\d+/.test(c)&&/rounded-full/.test(c)&&!!n.querySelector('svg');});
      const hasSmallIcon=nodes.some(n=>n.tagName.toLowerCase()==='svg'&&(/(?:check|w-[2345]\b|size-[2345]\b)/.test(n.getAttribute('class')||'')||(+n.getAttribute('width')>0&&+n.getAttribute('width')<=24)));
      const goldRing=classes.some(c=>/(?:border|ring)-(?:yellow|amber|gold)-\d+/.test(c));
      const evidence={text:T(b),labels,classes,shapes,greenBadge,hasSmallIcon,goldRing,disabled:b.disabled||b.getAttribute('aria-disabled')==='true'};
      const domStatus=milestoneStatus(evidence,pct,threshold);
      // Recognize the exact observed claim label, with board and completion checks.
      const oldLabel=/^\d+ Gems$/i.test(b.getAttribute('aria-label')||'')||/^(20|40|60|80|100)%\s+\d+$/.test(T(b));
      const status=oldLabel?boardMilestone(board,threshold,domStatus,evidence.disabled):explicitMilestoneStatus(board,pct,identity.marker,evidence,domStatus,b.getAttribute('aria-label'));
      out.push({threshold,gems,status,review:milestoneReview(board,threshold,pct),identity:identity.source,source:board?'board':'unverified',domStatus,evidence,btn:b});
    }
    return out;
  }
  // A claimed or unknown chest is never clicked. Keep the existing per-session attempt guard as a second layer.
  function canTryMilestone(attempts, threshold, pct, status='claimable') { return status==='claimable' && threshold <= pct && !attempts[threshold]; }
  function dailiesJob() {
    { const r = reach('dailies', 'QUESTS', () => { const d = btns(mainEl() || document).find(b => b.getAttribute('aria-label') === 'Dailies' && b.closest('main')); if (d) d.click(); return !!d; }); if (r !== true) { if (r === null) st.dailiesDone = now(); return r === false; } }
    const d = readDailies(); if (!d) { st.task='Waiting for the weekly board'; return false; }
    // claim finished quests and reached milestones
    const c = d.rows.find(r => r.state === 'claim'); if (c) { rewardPress(c.btn, 'Claim daily: ' + c.text, 'dailyWindow', c.gems, c.xp); return true; }
    st.milestoneAttempts = st.milestoneAttempts || {};
    st.milestoneSeen=st.milestoneSeen||{};
    for(const chest of d.milestones) {
      const {threshold,gems,status,evidence,btn:b}=chest;
      if(st.milestoneSeen[threshold]!==status){
        st.milestoneSeen[threshold]=status;
        diag('milestone-state',threshold+'%: '+status,{threshold,gems,status,evidence});
      }
      if(S.earnGems&&d.board&&canTryMilestone(st.milestoneAttempts,threshold,d.pct,status)){
        if(rewardPress(b,'Claim '+threshold+'% milestone','milestoneWindow',gems))st.milestoneAttempts[threshold]=now();
        return true;
      }
    }
    // 4.1.3: finish Today first, then unfinished past days (oldest first), one day at a time
    st.dayDone = st.dayDone || {};
    const viewing = d.days.find(x => x.selected) || d.days.find(x => x.today);
    const todayBtn = d.days.find(x => x.today);
    if (todayBtn && viewing && !viewing.today && !recent(st.dayDone[todayBtn.n])) { press(todayBtn.b, 'Dailies: back to today (Day ' + todayBtn.n + ')'); return true; }
    const open = d.rows.filter(r => r.done < r.need && !skipped('obj:' + r.text));
    const workable = open.filter(r => r.state === 'start' || r.state === 'stop' || r.state === 'active');
    if (!workable.length) {
      if (viewing) { st.dayDone[viewing.n] = now(); diag('dailies', `Day ${viewing.n} has nothing left to start`); }
      const next = d.days.filter(x => x.past && !x.done && !recent(st.dayDone[x.n])).sort((a, b) => a.n - b.n)[0];
      if (next) { decide(`Day ${viewing ? viewing.n : '?'} dailies are finished; moving to unfinished Day ${next.n} (${next.label.replace(/^Day \d+ /, '')})`); press(next.b, `Dailies: starting Day ${next.n}`); return true; }
      st.dailiesDone = now(); return false;
    }
    // score: gems+XP per estimated minute, bonus when the item also counts for the story quest
    const est = r => {
      const tw = words(target(r.text));
      const matches = x => { const w = words(x.name); return w.length && w.every(v => tw.includes(v)); };
      const sv = st.survey[r.skill];
      const row = r.skill === 'Combat' ? (st.combat || []).find(matches) : sv && sv.rows.find(matches);
      return Math.max(0, r.need - r.done) * (row && row.secs > 0 ? row.secs : 4) / 60;
    };
    open.forEach(r => { r.score = (r.gems * 400 + r.xp) / Math.max(1, est(r)) * (1 + 0.5 * Math.max(0, overlap(r.text) - 1)); });
    st.dailyDay = viewing ? viewing.n : null;
    st.dailyAlts = open.slice().sort((a, b) => b.score - a.score).slice(0, 4).map(r => `${r.text}: ${r.xp.toLocaleString()} XP + ${r.gems} gems, ~${Math.round(est(r))} min${overlap(r.text) > 1 ? ', also counts for the story quest' : ''}`);
    const best = open.filter(r => r.state === 'start' || r.state === 'stop' || r.state === 'active').sort((a, b) => b.score - a.score)[0];
    if (!best) return false;
    if (best.state !== 'start') { st.objective = Object.assign(st.objective || {}, { text: best.text, done: best.done, need: best.need, src: 'daily' }); return false; }
    return ensureObjective(best, best.btn, 'daily');
  }

  function newsJob() {
    if (!S.earnGems) return false;
    { const r = reach('news', 'NEWS'); if (r !== true) return r === false; }
    const m = mainEl();
    if (!st.newsTabbed) { st.newsTabbed = true; const nt = btns(m).find(b => T(b) === 'News'); if (nt) { nt.click(); return true; } }
    const claim = btns(m).find(b => !b.disabled && T(b) === 'Claim'); if (claim) { rewardPress(claim, 'Claim news reward', 'newsWindow'); st.allNews = false; return true; }
    const post = btns(m).find(b => lines(b).includes('Claim') && !skipped('post:' + T(b).slice(0, 30)));
    if (post) { skipFor('post:' + T(post).slice(0, 30), 120000); press(post); return true; }
    const all = btns(m).find(b => T(b) === 'All news'); if (all && !st.allNews) { st.allNews = true; all.click(); return true; }
    st.newsTabbed = st.allNews = false; return false;
  }
  function eventsJob() {
    { const r = reach('events', 'EVENTS'); if (r !== true) return r === false; }
    observeCompatibility();
    const t = (mainEl().innerText || '').split('This week')[0];
    const ev = {};
    for (const m of t.matchAll(/([+-]\d+)% (\w+) (Speed|XP)/g)) { const k = m[2]; ev[k] = ev[k] || { speed: 0, xp: 0 }; ev[k][m[3].toLowerCase()] += +m[1] / 100; }
    st.events = ev; diag('events', 'live bonuses', ev); return false;
  }
  const eventMult = skill => { const e = st.events[skill]; return e ? (1 + (e.xp || 0)) / Math.max(0.2, 1 - (e.speed || 0)) : 1; };

  // visit each skill page once and note its rows (XP per action and timer).
  // 4.1.1: 25-second budget, 3 tries per skill, every failure recorded with its reason. Results kept 6 h (also
  // across reloads). The survey never blocks progress: it runs while the hero is busy, or once when Max XP has nothing to go on.
  function surveyJob() {
    readSkillLevels();
    const skills = Object.keys(st.levels).filter(s => !/Pets/.test(s));
    const finish = why => {
      const ok = Object.keys(st.surveyOk), bad = Object.keys(st.surveyFail);
      st.surveyStart = 0; st.surveyIdx = 0; st.surveyTries = {}; st.surveyUsed = 0; st.surveyLast = 0; st.surveyResult = { at: now(), ok, failed: Object.assign({}, st.surveyFail), why };
      diag('survey', why, { ok, failed: st.surveyFail, rows: Object.fromEntries(Object.entries(st.survey).map(([k, v]) => [k, v.rows.filter(r => r.state !== 'locked').length])) });
      if (bad.length || !ok.length) log(`Survey ${why}: ${ok.length} ok, ${bad.length} failed`);
      saveCache(); return false;
    };
    if (!st.surveyStart) { st.surveyStart = now(); st.surveyIdx = 0; st.surveyTries = {}; st.surveyUsed = 0; st.surveyLast = 0; }
    // the 25 s budget counts only time actually spent surveying (it can pause while the hero is idle)
    const t = now(); if (st.surveyLast && t - st.surveyLast < 3000) st.surveyUsed += t - st.surveyLast; st.surveyLast = t;
    if (!skills.length) {
      if (st.surveyUsed > 8000) { st.surveyFail['(skill list)'] = 'no skill tiles found on the Skills page'; detectFail('skill list', 'no skill tiles found'); return finish('failed'); }
      st.navAt = now(); nav('SKILLS'); return true;
    }
    if (st.surveyUsed > 25000) { const sk = skills[st.surveyIdx]; if (sk) st.surveyFail[sk] = 'timed out'; return finish('timed out after 25 s'); }
    if (st.surveyIdx >= skills.length) return finish('done');
    const sk = skills[st.surveyIdx];
    if (!same(openSkill(), sk)) {
      st.surveyTries[sk] = (st.surveyTries[sk] || 0) + 1;
      if (st.surveyTries[sk] > 3) { st.surveyFail[sk] = `page did not open (wiki: ${wikiPath() || 'none'}, header: ${(skillHeader() || {}).name || 'none'})`; detectFail(sk, 'survey could not open its page'); st.surveyIdx++; return true; }
      goSkill(sk); return true;
    }
    const h = skillHeader(); if (h) { st.levels[sk] = h.lvl; noteToNext(h); }
    if (!/^(Melee|Ranged|Magic|Health|Prayer)$/.test(sk)) {
      const seenN = new Set();
      const rows = skillRows().filter(r => !seenN.has(r.name) && seenN.add(r.name)).map(r => ({ name: r.name, xp: r.xp, secs: r.secs, metrics: r.metrics, state: r.state, best: r.best, noInput: r.noInput, count: r.count, inputs: r.inputs }));
      if (rows.length) { const missing = rows.filter(r => r.state !== 'locked' && !r.xp); if (missing.length) diag('detect-fail', 'Missing XP text: ' + sk, skillRows().filter(r => missing.some(x => x.name === r.name)).map(r => ({ name: r.name, text: T(r.row).slice(0, 220), lines: lines(r.row).slice(0, 16) }))); st.survey[sk] = { at: now(), level: st.levels[sk], rows }; st.surveyOk[sk] = now(); delete st.surveyFail[sk]; }
      else { st.surveyFail[sk] = 'page opened but no activity rows found'; detectFail(sk, 'no activity rows'); }
    } else st.surveyOk[sk] = now();
    st.surveyIdx++; return true;
  }
  const surveyLabel = () => { const n = Object.keys(st.levels).length; return `Surveying skills (${n ? Math.min(n, (st.surveyIdx || 0) + 1) + '/' + n : 'opening Skills'})`; };

  // ---------- cache (kept across reloads, 6 h) ----------
  const CKEY = 'dsb_v4_beta_cache_425';
  function cacheFresh(c,build,t){return !!c&&c.v===2&&typeof build==='string'&&!!build&&c.build===build&&Number.isFinite(c.at)&&t>=c.at&&t-c.at<=21600000;}
  function topVerified() {
    const mine = Object.entries(st.act).filter(([k, v]) => /: /.test(k) && v.xp > 0 && v.cleanMs > 60000).map(([k, v]) => ({ key: k, xph: Math.round(v.xp / (v.cleanMs / 3.6e6)) }));
    return mine.concat(st.verified || []).filter((v, i, a) => a.findIndex(x => x.key === v.key) === i).sort((a, b) => b.xph - a.xph).slice(0, 8);
  }
  function saveCache() { try { localStorage.setItem(CKEY, JSON.stringify({ v: 2, build: gameState()?.contentVersion || null, at: now(), survey: st.survey, combat: st.combat, food: st.food, surveyOk: st.surveyOk, levels: st.levels, verified: topVerified() })); } catch (e) {} }
  function loadCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CKEY) || '{}'); if (!cacheFresh(c,gameState()?.contentVersion,now()))return;
      st.verified = c.verified || []; Object.assign(st.levels, c.levels || {});
      st.survey = c.survey || {}; st.surveyOk = c.surveyOk || {}; if (c.combat) { st.combat = c.combat; st.food = c.food || 0; }
      if (Object.keys(st.survey).length) st.surveyResult = { at: c.at, ok: Object.keys(st.surveyOk), failed: {}, why: 'from cache' };
      diag('cache', 'loaded', { survey: Object.keys(st.survey), verified: st.verified.map(v => v.key) });
    } catch (e) {}
  }

  // combat targets: the game shows its own XP/h and food/h per monster
  function combatSurveyJob() {
    { const r = reach('combat', 'COMBAT'); if (r !== true) return r === false; }
    const m = mainEl(), tl = totalLvl();
    const areas = btns(m).filter(b => /Lvl \d+.\d+ .*total level ([\d,]+)/.test(T(b)));
    st.combatOpened = st.combatOpened || {};
    st.combatAcc = st.combatAcc || {};
    for (const r of combatRows()) st.combatAcc[r.name] = r;           // keep rows even if an area collapses again
    for (const a of areas) { const req = num(T(a).match(/total level ([\d,]+)/)[1]); const nm = T(a).split(' Lvl ')[0]; if (req <= tl && !st.combatOpened[nm]) { st.combatOpened[nm] = 1; a.click(); return true; } }
    st.combat = Object.values(st.combatAcc); st.combatOpened = {}; st.combatAcc = {}; st.combatAt = now();
    st.food = num(((m.innerText || '').match(/([\d,]+) food\s*\n?\s*ready/) || [, '0'])[1]);
    diag('combat', 'targets', st.combat.map(c => `${c.name} L${c.lvl} ${Math.round(c.xph)}xp/h ${c.food}food/h`));
    return false;
  }
  function combatRows() {
    const out = [], seen = new Set(), m = mainEl(); if (!m) return out;
    for (const f of btns(m).filter(b => /^(Fight|Stop)$/i.test(T(b)))) {
      let r = f.parentElement; while (r && !(/Lvl \d+/.test(T(r)) && /XP\/h/.test(T(r)))) r = r.parentElement;
      if (!r || T(r).length > 200) continue;
      const mm = T(r).match(/^(.+?) Lvl (\d+) ([\d.]+)s .*?([\d.]+)([kM]?) XP\/h ([\d,]+) food\/h/);
      if (!mm || seen.has(mm[1])) continue; seen.add(mm[1]);
      out.push({ name: mm[1], lvl: +mm[2], secs: +mm[3], xph: +mm[4] * (mm[5] === 'M' ? 1e6 : mm[5] === 'k' ? 1000 : 1), food: num(mm[6]), best: /Best XP/.test(T(r)), state: /^Stop$/i.test(T(f)) ? 'running' : 'start' });
    }
    return out;
  }
  function runCombat(c, why) {
    if (runningItem(c.name)) return false;
    { const r = reach('combat', 'COMBAT'); if (r !== true) return r === false; }
    const m = mainEl();
    const f = btns(m).find(b => /^Fight$/.test(T(b)) && (() => { let r = b.parentElement; while (r && !/Lvl \d+/.test(T(r))) r = r.parentElement; return r && T(r).startsWith(c.name + ' Lvl'); })());
    if (f) { press(f, `${why}: fight ${c.name} (~${Math.round(c.score).toLocaleString()} XP/h)`); st.choiceAt = now(); st.objective = null; return true; }
    // open the areas one by one until the monster shows up
    const areas = btns(m).filter(b => /Lvl \d+.\d+ .*total level/.test(T(b)) && !skipped('area:' + T(b).slice(0, 20)));
    if (areas[0]) { skipFor('area:' + T(areas[0]).slice(0, 20), 20000); areas[0].click(); return true; }
    return false;
  }

  const GATHER = /Woodcutting|Fishing|Mining|Thieving|Exploring/;
  function bestXpChoice() {
    const cands = [];
    for (const [skill, sv] of Object.entries(st.survey)) {
      for (const r of sv.rows) {
        if (!(r.state === 'start' || r.state === 'running') || !r.xp || !r.secs) continue;
        const processing = !GATHER.test(skill);
        if (processing && (r.noInput || (r.inputs != null && r.inputs < 20))) continue; // needs a stock of inputs
        const key = skill.toUpperCase() + ': ' + r.name.toUpperCase();
        const m = measured(key), ev = eventMult(skill);
        const nominal = r.xp / r.secs * 3600 * ev * (processing ? 0.85 : 1);
        cands.push({ kind: 'skill', skill, name: r.name, score: m && m.xph > 0 ? m.xph : nominal, basis: m && m.xph > 0 ? 'measured' : `${r.xp} XP / ${r.secs}s${ev !== 1 ? ' × event ' + ev.toFixed(2) : ''}${processing ? ' × 0.85 input upkeep' : ''}` });
      }
    }
    // combat: only targets your food can sustain for ~30 minutes (Auto-Heal eats food)
    for (const c of st.combat || []) {
      if (c.food > Math.max(10, (st.food || 0) * 2)) continue;
      const m = measured('COMBAT: ' + c.name.toUpperCase());
      cands.push({ kind: 'combat', skill: 'Combat', name: c.name, score: m && m.xph > 0 ? m.xph : c.xph, basis: m && m.xph > 0 ? 'measured' : `game estimate, ${c.food} food/h` });
    }
    cands.sort((a, b) => b.score - a.score);
    st.cands = cands.slice(0, 4).map(c => `${c.skill} · ${c.name} ${Math.round(c.score).toLocaleString()} XP/h (${c.basis})`);
    return cands[0] || null;
  }
  function runChoice(c, why) {
    if (!c) return false;
    if (c.kind === 'combat') return runCombat(c, why);
    if (runningItem(c.name)) return false;
    if (openSkill() !== c.skill) { goSkill(c.skill); return true; }
    const r = rowNamed(c.name);
    if (r && r.state === 'start') {
      // processing picks gather about 5 minutes of inputs at a time (not a stale quest count)
      st.objective = { key: 'xp:' + c.name, text: c.name, done: 0, need: Math.ceil(300 / (r.secs || 3)), src: 'xp' };
      press(r.btn, `${why}: ${c.name} (~${Math.round(c.score).toLocaleString()} XP/h)`); st.choiceAt = now(); return true;
    }
    if (r && r.state === 'getit' && S.spendCoins) { press(r.btn, 'Getting a tool for ' + c.name); return true; }
    return false;
  }
  function maxXpJob() {
    const c = bestXpChoice();
    if (!c) {
      // no rates yet: survey once now (25 s max), then fall back to grinding instead of waiting
      if (st.surveyStart || !st.surveyResult || now() - st.surveyResult.at > 10 * 60000) { st.task = surveyLabel(); if (surveyJob()) return true; }
      const sk = bestGatherSkill();
      st.task = `No XP rates yet — grinding ${sk}`; decide(`Max XP has no surveyed activities (${st.surveyResult ? st.surveyResult.why : 'no survey'}); grinding ${sk} until rates are known`);
      return grindJob(sk);
    }
    const a = activity(); const curKey = a && a.key; const cur = curKey && measured(curKey);
    // hysteresis: only switch when the new pick is clearly better (15%) or we are idle
    if (!isIdle() && a && cur && cur.xph >= c.score / 1.15) return false;
    if (!isIdle() && a && a.item.toLowerCase() === c.name.toLowerCase()) return false;
    if (!isIdle() && st.choiceAt && now() - st.choiceAt < 5 * 60000) return false;
    st.task = `Best XP/h: ${c.skill} · ${c.name}`;
    decide(`Max XP picked ${c.skill} · ${c.name}`, st.cands);
    return runChoice(c, 'Max XP');
  }
  function goldJob() {
    // coins come straight from Thieving and combat drops; the bot never sells items
    const th = st.survey.Thieving && st.survey.Thieving.rows.find(r => r.best && r.state !== 'locked');
    if (th) { st.task = 'Gold: Thieving ' + th.name; return runChoice({ skill: 'Thieving', name: th.name, score: 0 }, 'Gold'); }
    const bestMeasured = Object.entries(st.act).map(([k, v]) => ({ k, cph: v.ms > 180000 ? v.coins / (v.ms / 3.6e6) : 0 })).sort((a, b) => b.cph - a.cph)[0];
    st.task = bestMeasured && bestMeasured.cph > 0 ? `Gold: best measured ${bestMeasured.k} (${Math.round(bestMeasured.cph).toLocaleString()}/h)` : 'Gold: no coin source measured yet — using Max XP';
    return maxXpJob();
  }
  const bestGatherSkill = () => { readSkillLevels(); return ['Woodcutting', 'Mining', 'Fishing'].filter(s => st.levels[s] != null && !skipped('skill:' + s)).sort((a, b) => st.levels[b] - st.levels[a])[0] || 'Woodcutting'; };
  // 4.1.1: open the skill (bounded), then start its "Best now" row, else its best startable row
  function grindJob(skill) {
    if (!skill) { st.task = 'Open a skill, tap Grind this skill'; return false; }
    if (skipped('skill:' + skill)) return false;
    const a = activity();
    if (!same(openSkill(), skill)) {
      if (a && same(a.skill, skill)) return false;                       // already training it
      // while busy with something else, re-check every 20 s; once navigating, keep going without waiting
      if (!isIdle() && !(st.grindNav === skill && now() - st.grindNavAt < 15000) && !due('grindvisit:' + skill, 20000)) return false;
      st.grindNav = skill; st.grindNavAt = now();
      const n = st.grindMiss[skill] = (st.grindMiss[skill] || 0) + 1;
      if (n > 8) { st.grindMiss[skill] = 0; detectFail(skill, 'could not open the skill page to train it'); log(`Can't open ${skill} — skipping it for 5 min`); skipFor('skill:' + skill, 5 * 60000); return false; }
      goSkill(skill); return true;
    }
    st.grindMiss[skill] = 0;
    const rows = skillRows();
    if (!rows.length) { detectFail(skill, 'skill page has no activity rows'); return false; }
    if (rows.some(r => r.state === 'running')) return false;
    const g = rows.find(r => r.state === 'getit' && !skipped('tool:' + r.name)); if (g && S.spendCoins && g.best) { skipFor('tool:' + g.name, 600000); press(g.btn, 'Getting a tool for ' + g.name); return true; }
    const startable = rows.filter(r => r.state === 'start' && !r.noInput);
    const pick = startable.find(r => r.best) || startable.sort((x, y) => (y.xp / (y.secs || 9)) - (x.xp / (x.secs || 9)))[0];
    if (pick && !runningItem(pick.name)) { press(pick.btn, `Grinding ${skill}: ${pick.name}`); st.choiceAt = now(); return true; }
    detectFail(skill, 'no startable activity on the skill page'); return false;
  }

  // ---------- shop: purchases ranked by benefit ----------
  function shopCard(name) {
    const el = [...document.querySelectorAll('main *')].reverse().find(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().startsWith(name)));
    if (!el) return null; let c = el; while (c.parentElement && c.parentElement.querySelectorAll('button img[src*="currency_"]').length <= 2) c = c.parentElement; return c;
  }
  function meetsNeeds(card) {
    const t = card.innerText;
    if (/Owned|Bought|Maxed|Purchased/.test(t)) return false;
    const tl = t.match(/Needs total level ([\d,]+)/); if (tl && totalLvl() < num(tl[1])) return false;
    const sk = t.match(/(?:Needs|Requires) (\w+)(?: Level)? (\d+)/); if (sk && sk[1] !== 'total' && st.levels[sk[1]] != null && st.levels[sk[1]] < +sk[2]) return false;
    return true;
  }
  const skillShare = sk => { let tot = 0, mine = 0; for (const [k, v] of Object.entries(st.act)) { tot += v.ms; if (k.startsWith(sk.toUpperCase())) mine += v.ms; } return tot ? mine / tot : 0; };
  // Return on investment: estimated XP-equivalent gained over the next 72 hours of play, per coin or gem.
  // Coin and gem purchases are ranked separately; neither currency is ever converted into the other.
  const HORIZON = 72;
  function upgradeList() {
    const xph = Math.max(5000, rate('trainingXP') || 0), br = st.breakdown || {}, tot = Object.values(br).reduce((a, b) => a + b, 0) || 1;
    const idle = Math.max(0.03, (br.idle || 0) / tot), quest = (br.quest || 0) / tot;
    const share = sk => Math.max(0.05, skillShare(sk));
    const L = [
      { name: 'Ultimate Backup', cur: 'coins', gain: idle * xph * HORIZON * 1.5, note: `you were idle ${Math.round(idle * 100)}% of the time (offline idle counts too)` },
      { name: 'Offline time +1h', cur: 'coins', gain: xph * 3, note: '+1 h of offline progress per day, about 3 h over 72 h' },
      { name: "Thomas's Seasoned Flame", cur: 'coins', gain: share('Firemaking') * xph * HORIZON * 0.02, note: 'small Firemaking XP bonus' },
      { name: 'Double Feathers', cur: 'coins', gain: share('Fishing') * xph * HORIZON * 0.01, note: 'saves bait coins' },
      { name: 'Offline time +1h', cur: 'gems', gain: xph * 3, note: '+1 h of offline progress per day' },
      { name: 'All Quests Active', cur: 'gems', gain: Math.max(0.15, quest) * xph * HORIZON * 0.3, note: 'quests progress together; story and event quests pay gems' },
      { name: 'Axe Upgrades', cur: 'gems', gain: share('Woodcutting') * xph * HORIZON * 0.053, note: '−5% woodcutting time per axe' },
      { name: "Keith's Steady Hands", cur: 'gems', gain: 0.03 * xph * HORIZON, note: 'failed processing keeps materials' }
    ];
    const top = ['Woodcutting', 'Fishing', 'Mining', 'Cooking', 'Firemaking', 'Smithing', 'Thieving', 'Exploring'].sort((a, b) => skillShare(b) - skillShare(a))[0];
    if (skillShare(top) > 0.2) L.push({ name: top + ' Gloves', cur: 'gems', gain: skillShare(top) * xph * HORIZON * 0.05, note: `+5% ${top} XP (your most-trained skill)` });
    return L;
  }
  function shopJob() {
    { const r = reach('shop', 'SHOP'); if (r !== true) return r === false; }
    const m = mainEl();
    const free = btn(/^Free$/, m); if (free) { st.buyAt = now(); press(free, 'Claiming free upgrade'); return true; }
    // daily gem claim (Shop → Daily, appears at total level 200)
    if (S.earnGems && !skipped('dailyclaim')) {
      const tab = btns(m).find(b => /^Daily\b/.test(T(b)) && !/Quest/.test(T(b)));
      if (tab && !st.dailyTabbed) { st.dailyTabbed = true; tab.click(); return true; }
      const c = btn(/^Claim\b/, m); if (c && st.dailyTabbed) { if (rewardPress(c, 'Claim daily shop reward', 'shopRewardWindow')) { skipFor('dailyclaim', 3 * 3600000); st.dailyTabbed = false; } return true; }
      if (st.dailyTabbed) { st.dailyTabbed = false; skipFor('dailyclaim', 3 * 3600000); const all = btns(m).find(b => T(b) === 'All'); if (all) { all.click(); return true; } }
    }
    if (st.shopTry && now() - st.shopTry.at > 3000) { skipFor('shop:' + st.shopTry.name + st.shopTry.cur, 3600000); st.shopTry = null; }
    const opts = [];
    for (const u of upgradeList()) {
      if ((u.cur === 'coins' && !S.spendCoins) || (u.cur === 'gems' && !S.spendGems)) continue;
      if (skipped('shop:' + u.name + u.cur)) continue;
      const card = shopCard(u.name); if (!card || !meetsNeeds(card)) continue;
      const b = u.cur === 'coins' ? coinBtn(card) : gemBtn(card); if (!b) continue;
      const cost = price(b); if (!cost) continue;
      opts.push({ ...u, b, cost, roi: u.gain / cost });
    }
    st.goal = null; st.shopWhy = [];
    for (const cur of ['coins', 'gems']) {
      const list = opts.filter(o => o.cur === cur).sort((a, b) => b.roi - a.roi); if (!list.length) continue;
      const have = cur === 'coins' ? coins() - S.coinReserve : gems() - S.gemReserve;
      const best = list[0], afford = list.filter(o => o.cost <= have);
      // buy the best if affordable; otherwise an affordable one that's at least 60% as good; otherwise save for the best
      const pick = best.cost <= have ? best : afford.find(o => o.roi >= best.roi * 0.6);
      st.shopWhy.push(...list.slice(0, 3).map(o => `${o.name} (${cur}): ${Math.round(o.gain).toLocaleString()} XP-eq / ${o.cost.toLocaleString()} = ${o.roi.toFixed(2)} per ${cur === 'coins' ? 'coin' : 'gem'} — ${o.note}`));
      if (pick) {
        st.buyAt = now(); st.shopTry = { name: pick.name, cur, at: now() };
        decide(`Bought ${pick.name}: best return on ${cur} you can afford`, st.shopWhy);
        press(pick.b, `Buying ${pick.name} (${pick.cost.toLocaleString()} ${cur})`); return true;
      }
      if (!st.goal || cur === 'coins') st.goal = { name: best.name, price: best.cost + (cur === 'coins' ? S.coinReserve : S.gemReserve), cur };
    }
    const gk = st.goal ? st.goal.name + st.goal.cur : '';
    if (gk !== st.goalKey) { st.goalKey = gk; if (st.goal) diag('shop', 'saving for', { goal: st.goal, ranking: st.shopWhy }); }
    return false;
  }

  // ---------- stuck while busy (no progress at all for 3 min) ----------
  // 4.1.1: idle is handled by the watchdog; this never wipes timers (that caused the shop/survey loops)
  function stuckCheck() {
    if (isIdle()) { st.stuck.since = now(); return false; }
    const a = activity(), sig = [a && a.key, coins(), gems(), xpTotal(), (topText().match(/(\d+)%/) || [])[1]].join('|');
    if (sig !== st.stuck.sig) { st.stuck.sig = sig; st.stuck.since = now(); return false; }
    if (now() - st.stuck.since < 180000) return false;
    st.stuck.since = now(); st.stuck.tries = now() - st.stuck.last < 15 * 60000 ? st.stuck.tries + 1 : 1; st.stuck.last = now();
    diag('stuck', 'busy but nothing changed for 3 min', { activity: a && a.key, tries: st.stuck.tries, gstack: st.gstack.map(g => g.item), objective: st.objective && st.objective.text, page: page(), wiki: wikiPath() });
    const x = overlays().map(o => btns(o).find(b => b.getAttribute('aria-label') === 'Close') || btn(/^(Close|Cancel|Later)$/, o)).find(Boolean);
    if (x) { x.click(); log('Stuck — closed a screen that was in the way'); return true; }
    clearWork(); log('Stuck — dropped the current step and re-planning (try ' + st.stuck.tries + ')');
    return true;
  }
  // drop in-progress work (not timers, not measurements)
  function clearWork() { st.storyBlocked=null;st.objectiveCheck=null; st.gstack = []; st.objective = null; st.train = null; st.cont = null; st.hk = null; st.surveyStart = 0; st.surveyIdx = 0; st.rescueIdx = 0; st.rescueAt = 0; st.rescueLogged = null; st.reach = {}; st.grindMiss = {}; }
  // 4.1.1: a mode change clears everything that belonged to the old mode, including its explanation
  function resetMode() { clearWork(); st.why = null; st.task = ''; st.qinfo = null; st.dailiesDone = st.questsDone = 0; st.timers.questcheck = st.timers.dailiescheck = 0; st.idleSince = 0; st.choiceAt = 0; for (const k of ['mode','verified','daily','quest','grind']) delete st.skip['rescue:' + k]; }

  // ---------- housekeeping: only while the hero is busy, one job at a time, 45 s cap ----------
  function shopWanted() {
    if (!(S.spendCoins || S.spendGems || S.earnGems)) return false;
    const last = st.hkDone.shop || 0; if (!last) return true;
    if (st.goal && now() - last > 2 * 60000) { const have = st.goal.cur === 'gems' ? gems() - S.gemReserve : coins() - S.coinReserve; if (have >= st.goal.price) return true; }
    return now() - last > 30 * 60000;
  }
  const HK = [
    { k: 'news', label: 'Collecting news rewards', every: 30 * 60000, when: () => S.earnGems && /hybrid|dailies/.test(S.mode) && canNav('NEWS'), fn: () => newsJob() },
    { k: 'shop', label: 'Checking the shop', every: 0, when: () => shopWanted() && canNav('SHOP'), fn: () => shopJob() },
    { k: 'events', label: 'Reading live events', every: 30 * 60000, when: () => /maxxp|hybrid/.test(S.mode) && canNav('EVENTS'), fn: () => eventsJob() },
    { k: 'survey', label: '', every: 60 * 60000, when: () => /maxxp|hybrid/.test(S.mode), fn: () => surveyJob() },
    { k: 'combat', label: 'Checking combat targets', every: 60 * 60000, when: () => /maxxp|hybrid/.test(S.mode) && canNav('COMBAT'), fn: () => combatSurveyJob() }
  ];
  function housekeeping() {
    if (st.hk) {
      const j = HK.find(x => x.k === st.hk);
      let busy = false; try { busy = j.fn(); } catch (e) { diag('error', j.k + ': ' + e.message); }
      if (!busy || now() - st.hkStart > 45000) { if (busy) diag('hk-timeout', j.k + ' took over 45 s — stopped'); st.hk = null; st.hkDone[j.k] = now(); if (j.k === 'survey' && busy) { st.surveyStart = 0; st.surveyIdx = 0; } return false; }
      st.task = j.k === 'survey' ? surveyLabel() : j.label; return true;
    }
    for (const j of HK) {
      const refresh = j.k === 'survey' && st.surveyRefresh && now() - (st.hkDone.survey || 0) > 120000;
      if (!refresh && j.every && now() - (st.hkDone[j.k] || 0) < j.every) continue;
      if (!j.when()) continue;
      if (!refresh && j.k === 'survey' && st.surveyResult && now() - st.surveyResult.at < j.every) { st.hkDone.survey = st.surveyResult.at; continue; }
      if (j.k === 'survey') st.surveyRefresh = 0; st.hk = j.k; st.hkStart = now(); return housekeeping();
    }
    return false;
  }

  // ---------- idle watchdog: never sit idle ----------
  // order: the mode itself → an activity measured earlier → a daily → the story quest → grinding the best gathering skill.
  // Each fallback gets 25 s; one that fails is skipped for 10 min, so recovery never repeats the same failing move.
  const RESCUE = [
    ['mode', 'the current mode', () => modeAct(true)],
    ['verified', 'a previously measured activity', () => allowsTrainingFallback(S) && S.mode !== 'grind' && runVerified()],
    ['daily', 'a daily quest', () => allowsDaily(S) && !recent(st.dailiesDone) && dailiesJob()],
    ['quest', 'the story quest', () => allowsStory(S) && !recent(st.questsDone) && questJob()],
    ['grind', 'grinding a gathering skill', () => allowsTrainingFallback(S) && grindJob(S.mode === 'grind' ? S.grindSkill : bestGatherSkill())]
  ];
  function rescue() {
    const idleFor = Math.round((now() - st.idleSince) / 1000);
    if (now() - st.rescueAt > 25000) { if (st.rescueAt) { const f = RESCUE[st.rescueIdx]; if (f) { skipFor('rescue:' + f[0], 10 * 60000); diag('watchdog', `fallback "${f[0]}" did not start anything in 25 s — skipping it for 10 min`); } st.rescueIdx++; } st.rescueAt = now(); }
    while (st.rescueIdx < RESCUE.length && skipped('rescue:' + RESCUE[st.rescueIdx][0])) st.rescueIdx++;
    if (st.rescueIdx >= RESCUE.length) {
      if (st.rescueLogged !== 'all') { st.rescueLogged = 'all'; diag('watchdog', 'every fallback failed — retrying from the top in 2 min', { idleSeconds: idleFor, page: page(), wiki: wikiPath(), tiles: skillTiles().map(t => t.name) }); log('Nothing could start — retrying in 2 min'); }
      st.task = 'Idle — nothing could start, retrying soon';
      if (now() - st.rescueAt > 120000) { st.rescueIdx = 0; st.rescueAt = 0; st.rescueLogged = null; for (const f of RESCUE) delete st.skip['rescue:' + f[0]]; }
      return false;
    }
    const [k, label, fn] = RESCUE[st.rescueIdx];
    if (st.rescueLogged !== k) { st.rescueLogged = k; diag('watchdog', `idle ${idleFor} s — trying ${k}`); if (k !== 'mode') log(`Idle ${idleFor} s — trying ${label}`); }
    if (k !== 'mode') { st.task = `Idle — starting ${label}`; decide(`Hero idle ${idleFor} s; fallback: ${label}`); }
    let acted = false; try { acted = fn(); } catch (e) { diag('error', 'rescue ' + k + ': ' + e.message); }
    if (!acted && k !== 'mode') { skipFor('rescue:' + k, 10 * 60000); diag('watchdog', `fallback "${k}" had nothing to start`); st.rescueIdx++; st.rescueAt = now(); }
    if (!acted && k === 'mode' && now() - st.rescueAt > 8000) { st.rescueIdx++; st.rescueAt = now(); }
    return acted;
  }
  function runVerified() {
    for (const v of topVerified()) {
      if (skipped('verified:' + v.key)) continue;
      const [sk, item] = v.key.split(': ');
      if (runningItem(item)) return false;
      skipFor('verified:' + v.key, 120000);
      if (sk === 'COMBAT') return runCombat({ name: nice(item), score: v.xph }, 'Fallback');
      return runChoice({ kind: 'skill', skill: nice(sk), name: nice(item), score: v.xph }, 'Fallback');
    }
    return false;
  }

  // ---------- main tick ----------
  function tick() {
    try {
      accountTime();
      if(document.getElementById('boot-screen')){st.task='Waiting for game to load';return;}
      if(due('compatibility',15000)){observeCompatibility();readSkillLevels();}
      if(!S.on){sample();return;}
      sample(); if(st.rewardPending||document.visibilityState!=='visible')return;
      if(eventFocusActive(S)){const e=currentEventFocus();st.task='Limited-time events · manual';st.why={text:e.title,alts:[e.detail],at:now()};st.idleSince=0;st.stuck.since=now();return;}
      const state=screenState((mainEl()||{}).innerText||'',false);
      if(state==='board-loading'){st.task='Waiting for weekly board to load';st.stuck.since=now();st.idleSince=0;return;}
      step();
    } catch (e) { diag('error', e.message, e.stack && e.stack.slice(0, 300)); log('err: ' + e.message); }
  }
  const recent = t => t && now() - t < 10 * 60000;
  // keep calling a job every tick while it is navigating/acting; otherwise re-check on a timer
  function run(name, resume) {
    const fn = name === 'quest' ? questJob : dailiesJob, every = name === 'quest' ? 30000 : 45000;
    if (st.cont === name || resume || isIdle() || due(name + 'check', every)) {
      if (st.cont !== name) st.contSince = now();
      st.cont = fn() ? name : null;
      if (st.cont && now() - st.contSince > 60000 && isIdle()) { diag('watchdog', name + ' kept navigating for 60 s without starting anything'); st.cont = null; if (name === 'quest') st.questsDone = now(); else st.dailiesDone = now(); }
    }
    return !!st.cont;
  }
  function modeAct(idle) {
    if(eventFocusActive(S))return false;
    const resume = st.pendingResume || idle; st.pendingResume = false;
    switch (S.mode) {
      case 'quest': st.task = 'Story quests'; return run('quest', resume);
      case 'dailies': st.task = 'Daily quests · today then past days'; return run('dailies', resume);
      case 'hybrid': {
        for (const k of hybridOrder(S)) {
          if (k === 'xp') {
            st.task = 'Hybrid: XP training';
            const acted = maxXpJob();
            if (acted || !isIdle()) return acted;
          } else if (k === 'dailies' && !recent(st.dailiesDone)) {
            st.task = 'Hybrid: daily quests'; return run('dailies', resume);
          } else if (k === 'quest' && !recent(st.questsDone)) {
            st.task = 'Hybrid: story quests'; return run('quest', resume);
          }
        }
        return false;
      }
      case 'maxxp': return maxXpJob();
      case 'grind': st.task = 'Grinding ' + (S.grindSkill || '—'); return grindJob(S.grindSkill);
    }
    return false;
  }
  function objectiveObservation(check,a,t){
    if(!check||t-check.at<20000)return 'pending';
    if(a&&check.targetWords.length&&check.targetWords.every(w=>words(a.item).includes(w))&&(!check.skill||same(check.skill,a.skill)))return 'activity matched';
    return 'activity not verified';
  }
  function step() {
    if(eventFocusActive(S))return;
    if(st.objectiveCheck&&now()-st.objectiveCheck.at>=20000){
      const check=st.objectiveCheck;st.objectiveCheck=null;
      const a=activity(),status=objectiveObservation(check,a,now());
      if(status==='activity not verified'){st.storyBlocked={objective:check.text,at:now(),observed:a?.key||null};}
      diag(status==='activity matched'?'objective-check':'objective-fail',status,{objective:check.text,observed:a?.key||null,note:'Activity match alone does not verify quest credit; dependency gathering may be legitimate.'});
    }
    if (handlePopups()) return;
    if(st.storyBlocked&&allowsStory(S)){
      const q=st.storyBlocked,a=activity();
      const tw=words(target(q.objective));
      if(a&&tw.length&&tw.every(w=>words(a.item).includes(w))&&same(a.skill,skillOfVerb(q.objective))){st.storyBlocked=null;st.pendingResume=true;}
      else {st.task='Story blocked · '+q.objective;const evidence=st.prerequisiteObservation,detail=evidence&&now()-evidence.at<=120000?evidence.lines.join(' · '):'Check the required bait or other prerequisite in game.';st.why={text:'Story activity not verified',alts:['Current: '+(a?.key||'idle')+'. '+detail+' Then use the story Start button manually.'],at:now()};return;}
    }
    const claimTop = btn(/^Quest done!/); if (claimTop && allowsStory(S)) { rewardPress(claimTop, 'Claim quest', 'storyWindow'); return; }
    const auto = S.respectAuto && automationActive();
    if (auto) { if (page() === 'dailies' && due('observeDaily', 10000)) readDailies(); st.idleSince = 0; st.task = auto === 'daily' ? "The game's helper is running this quest step (it gathers materials itself) — waiting" : auto === 'queue' ? 'Your Task Queue is running — bot only claims rewards' : 'Weekly Quester is running — bot only claims rewards'; return; }
    if (stuckCheck()) return;

    // bait
    if (/Missing bait/i.test(topText()) && now() - st.baitBought > 20000) st.needBait = st.needBait || now();
    if (st.needBait && now() - st.needBait < 30000 && S.spendCoins) {
      st.task='Missing bait · open the required fishing row and choose bait manually';st.needBait=0;return;
    }
    st.needBait = 0;

    if (st.gstack.length) { st.task = 'Gathering ' + st.gstack.map(g => g.item).reverse().join(' ← '); gatherStep(); return; }

    if (st.train) {
      const t = st.train, lv = skillLevel(t.skill);
      if ((t.level && lv != null && lv >= t.level) || now() >= t.until || skipped('skill:' + t.skill)) {
        log(t.level && lv >= t.level ? `${t.skill} reached Lv. ${lv} — back to the quest` : skipped('skill:' + t.skill) ? `Can't open ${t.skill} — leaving the quest for now` : `Back to the quest to re-check`);
        if (skipped('skill:' + t.skill)) st.questsDone = now();
        st.train = null; st.cont = null; st.timers.questcheck = 0; st.pendingResume = true;
      } else {
        st.task = `Training ${t.skill}${t.level ? ` to Lv. ${t.level}` : ''} for "${t.quest || 'the quest'}"${lv != null ? ` (now Lv. ${lv})` : ''}`;
        decide(`Quest step "${t.quest}" is locked behind ${t.skill} Lv. ${t.level || '?'}; training ${t.skill} first`);
        if (grindJob(t.skill) || !isIdle()) return;
        // could not start training while idle: fall through to the watchdog
      }
    }

    // 1. hero idle: fix that first; housekeeping waits
    if (isIdle()) {
      st.idleSince = st.idleSince || now();
      if (st.hk) { diag('hk-abort', st.hk + ' paused because the hero is idle'); st.hkDone[st.hk] = now() - (HK.find(x => x.k === st.hk).every || 0) + 5 * 60000; st.hk = null; }
      if (now() - st.idleSince < 20000) { modeAct(true); return; }
      rescue(); return;
    }
    if (st.idleSince) { diag('idle-end', `hero busy again after ${Math.round((now() - st.idleSince) / 1000)} s`); st.idleSince = 0; st.rescueIdx = 0; st.rescueAt = 0; st.rescueLogged = null; }

    // Story focus gives the current quest precedence over background maintenance.
    if(st.cont==='quest'||S.mode==='quest'||(S.mode==='hybrid'&&S.hybridFocus==='story'&&S.hybridStory&&!recent(st.questsDone))){modeAct(false);return;}
    // 2. hero busy: housekeeping (one page at a time), then the mode's periodic checks
    if (housekeeping()) return;
    modeAct(false);
  }

  // ---------- wake lock ----------
  let wakeLock = null;
  async function setWake(on) { try { if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); else if (wakeLock) { await wakeLock.release(); wakeLock = null; } } catch (e) { log('Screen lock: ' + e.message); } }
  const onVis = () => { accountTime(); st.visibilityGap = true; if (document.visibilityState !== 'visible') return; if (S.wake) setWake(true); st.timers.questcheck = st.timers.dailiescheck = 0; st.stuck.since = now(); };
  document.addEventListener('visibilitychange', onVis);

  // ---------- diagnostics export ----------
  function carnivalSummary(g) {
    const c=g&&g.carnival;
    if(!c||typeof c.eventId!=='string')return null;
    return Object.fromEntries(['eventId','contributed','personalTiersClaimed','sharedTiersClaimed','sharedTiersReached'].filter(k=>typeof c[k]==='number'||typeof c[k]==='string').map(k=>[k,c[k]]));
  }
  function exportText() {
    accountTime();observeCompatibility();
    if (page() === 'dailies') readDailies();
    const s = st.stats || {};
    const rep = {
      version: VERSION, exportedAt: new Date().toISOString(), settings: S,
      session: { minutes: +((now() - st.t0) / 60000).toFixed(1), xpPerHour: rate('totalXP'), trainingXpPerHour: rate('trainingXP'), cleanTrainingXpPerHour: rate('cleanTrainingXP'), cleanTrainingMinutes: +((s.cleanMs||0)/60000).toFixed(2), coinsPerHour: rate('netCoins'), netCoinsPerHour: rate('netCoins'), grossCoinsPerHour: rate('earnedCoins'), spentCoinsPerHour: rate('spentCoins'), coinsEarned: s.cIn, coinsSpent: s.cOut, gemsEarned: s.gIn, gemsSpent: s.gOut, gemSources:s.gemSources||null, levelsGained: (s.lv || 0) - (s.lv0 || 0), gameStateReadable: !!gameState() },
      activities: Object.fromEntries(Object.entries(st.act).map(([k, v]) => [k, { minutes: +(v.ms / 60000).toFixed(1), cleanMinutes: +(v.cleanMs / 60000).toFixed(1), xpPerHour: v.cleanMs ? Math.round(v.xp / (v.cleanMs / 3.6e6)) : null, coinsPerHour: v.cleanMs ? Math.round(v.coins / (v.cleanMs / 3.6e6)) : null }])),
      compatibility: st.compatibility || null, eventObservation: st.eventObservation || null, boardObservation: st.boardObservation || null, seasonal: st.seasonal || null, knowledge: st.knowledge || null, advisor: {focus:S.advisorFocus,board:st.advisorBoard||null,recommendations:currentAdvisor(),scope:'manual recommendations only',primaryEventFocus:eventFocusActive(S)?currentEventFocus():null},
      events: st.events, surveyFreshness:{note:'Survey rows are snapshots, not current inventory. Live stock is separate and unknown stays null.',source:st.surveyResult||null,skills:Object.fromEntries(Object.entries(st.survey).map(([k,v])=>[k,{stale:!!v.stale,level:v.level??null,observedLevel:st.levels[k]??null}])),liveStock:Object.fromEntries([...new Set(Object.values(st.survey).flatMap(v=>v.rows.filter(r=>r.count!==null).map(r=>r.name)))].map(name=>[name,invCount(stockReportName(name))])),stockAliases:'Report only: tree names map to logs; Raw Pilchard maps to raw_sardine. Unresolved values remain null.',cookingCoverage:{observed:(st.survey.Cooking?.rows||[]).map(x=>x.name),expectedMissing:['Herring','Trout','Pike','Salmon','Tuna'].filter(n=>!(st.survey.Cooking?.rows||[]).some(x=>x.name===n)),note:'Known survey gaps, not proof the recipes are unavailable.'}}, survey: Object.fromEntries(Object.entries(st.survey).map(([k, v]) => [k, v.rows])), quest: st.qinfo, dailies: st.daily && { pct: st.daily.pct, observedAt: new Date(st.daily.at).toISOString(), days: st.daily.days, board: st.daily.board, milestones: st.daily.milestones, milestoneReview:st.daily.milestoneReview, rows: st.daily.rows.map(r => ({ text: r.text, done: r.done, need: r.need, xp: r.xp, state: r.state })) },
      xpAccounting: { buckets: s.xpBuckets, pending: st.rewardPending || null, note: 'Reward-window XP includes concurrent training; paused, unobserved and reward windows are excluded from clean activity rates. Total and training XP/h use elapsed wall time; cleanTrainingXpPerHour uses only attributed training time. Same-skill bonus XP may still be misattributed; see rateReview.', rateReview:reviewRates() }, rewardAudit: st.rewardAudit || [],
      tracking: { source: s.src, start: { coins: s.c0, gems: s.g0, totalLevel: s.lv0 }, now: { coins: s.lc, gems: s.lg, totalLevel: s.lv }, coinsCheck: (s.c0 + s.cIn - s.cOut) === s.lc ? 'ok' : 'mismatch', gemsCheck: (s.g0 + s.gIn - s.gOut) === s.lg ? 'ok' : 'mismatch' },
      sessionTimeMinutes: Object.fromEntries(Object.entries(st.sessionClock?.totals||{}).map(([k,v])=>[k,+(v/60000).toFixed(2)])),
      timeBreakdownMinutes: Object.fromEntries(Object.entries(st.breakdown || {}).map(([k, v]) => [k, +(v / 60000).toFixed(1)])),
      requirements:{scope:'Fishing only; read-only observations, not action authorization',observed:st.fishingRequirements||null,story:fishingObjectiveReport(st.storyBlocked?.objective||st.qinfo?.obj,st.fishingRequirements,gameState()?.contentVersion||null)}, prerequisiteObservation:st.prerequisiteObservation||null,storyBlocked:st.storyBlocked||null, rewardAvailability:{enabled:!!S.earnGems,claimableWeekly:(st.daily?.milestones||[]).filter(x=>x.status==='claimable').map(x=>({threshold:x.threshold,gems:x.gems})),note:'Available does not mean collected.'}, currentDecision: st.why, decisions: st.decisions, xpCandidates: st.cands, shopRanking: st.shopWhy, combatTargets: st.combat, food: st.food, levelEta: levelEta(), levels: st.levels,
      survey2: { result: st.surveyResult, ok: Object.keys(st.surveyOk), failed: st.surveyFail },
      detection: { contentVersion: gameState()?.contentVersion || null, layout: document.querySelector('nav.fixed.bottom-0') ? 'phone' : 'desktop', compactSkillTiles: localStorage.getItem('skill_menu_small_v1') === '1', board: boardSnapshot(gameState()), seasonalTabs: [...(mainEl()||document).querySelectorAll('button[role="tab"]')].map(b=>({label:b.getAttribute('aria-label')||T(b),selected:b.getAttribute('aria-selected')==='true'})).slice(0,20), carnival: carnivalSummary(gameState()), wiki: wikiPath(), page: page(), openSkill: openSkill(), tiles: skillTiles().map(t => t.name + ' ' + t.lvl), tabs: navTabs() },
      modeStats: Object.fromEntries(Object.entries(st.modeStats).map(([k, v]) => [k, { minutes: +v.minutes.toFixed(1), xpPerHour: v.minutes > 1 ? Math.round(v.xp / (v.minutes / 60)) : null, trainingXpPerHour: v.minutes > 1 ? Math.round(v.trainingXP / (v.minutes / 60)) : null, idlePct: v.minutes ? Math.round(100 * v.idleMinutes / v.minutes) : 0 }])),
      efficiencyRanking: Object.entries(st.act).filter(([k, v]) => /: /.test(k) && v.cleanMs > 60000).map(([k, v]) => ({ activity: k, minutes: +(v.cleanMs / 60000).toFixed(1), xpPerHour: Math.round(v.xp / (v.cleanMs / 3.6e6)) })).sort((a, b) => b.xpPerHour - a.xpPerHour),
      failures: st.diag.filter(d => /fail|watchdog|stuck|timeout|abort|error/.test(d.type)).slice(-60),
      anomalies: st.diag.filter(d => d.type === 'anomaly'), log: st.diag.slice(-250)
    };
    return JSON.stringify(rep, null, 1);
  }
  function showExport() {
    const txt = exportText();
    const ok = () => {log('Diagnostic log copied');const b=A('export');if(b){b.textContent='Copied';setTimeout(()=>{if(b.isConnected)b.textContent='Export';},2000);}};
    try { navigator.clipboard.writeText(txt).then(ok, () => overlayText(txt)); } catch (e) { overlayText(txt); }
  }
  function overlayText(txt) {
    const prior=document.getElementById('dsb4x');if(prior)prior.remove();
    const o = document.createElement('div'); o.id = 'dsb4x';
    o.style.cssText = 'position:fixed;inset:10% 6% auto 6%;z-index:2147483647;background:#120c07;border:1px solid #b8892a;border-radius:12px;padding:10px;color:#f1e4c3;font:12px -apple-system,system-ui';
    o.innerHTML = '<div style="margin-bottom:6px">Select all and copy this report.</div><textarea style="width:100%;height:50dvh;background:#000;color:#ddd;font:11px ui-monospace,Menlo"></textarea><button style="margin-top:6px;min-height:36px;width:100%;background:#2e2112;color:#f1e4c3;border:1px solid #5e4519;border-radius:8px">Close</button>';
    o.querySelector('textarea').value = txt; o.querySelector('button').onclick = () => o.remove(); document.body.appendChild(o);
    const ta = o.querySelector('textarea'); ta.focus(); ta.select();
  }

  // ---------- panel (middle right, collapsible) ----------
  const css = `
#dsb4{--bg:#11161b;--surface:#1c232a;--line:#303a43;--muted:#9aa8b4;--accent:#a9d7aa;position:fixed;right:8px;top:50%;transform:translateY(-50%);z-index:2147483646;width:320px;max-width:calc(100vw - 16px);max-height:74vh;max-height:min(74dvh,calc(100dvh - 120px));display:flex;flex-direction:column;overflow:hidden;background:var(--bg);color:#eff3f5;border:1px solid #3d4953;border-radius:16px;box-shadow:0 10px 35px #0009;font:13px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;-webkit-user-select:none;user-select:none;color-scheme:dark}
#dsb4 *{box-sizing:border-box}#dsb4 button,#dsb4 input{font:inherit;color:inherit}#dsb4 button{border:1px solid var(--line);background:var(--surface);border-radius:10px;padding:8px 10px;min-height:44px;touch-action:manipulation;text-align:center;cursor:pointer}#dsb4 button:focus-visible,#dsb4 input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
#dsb4 .hd{display:flex;gap:8px;align-items:center;padding:10px 12px;border-bottom:1px solid var(--line);flex:none}#dsb4 .brand{flex:1;min-width:0}#dsb4 .brand strong{display:block;font-size:15px;letter-spacing:-.3px}#dsb4 .ver{font-size:10px;color:var(--muted)}#dsb4 .dot{width:9px;height:9px;border-radius:50%;background:#a9d7aa;flex:none}#dsb4.off .dot{background:#d99b97}#dsb4 .hd button{min-width:44px;padding:6px}#dsb4 .pause{color:#d6dfd7}#dsb4 .bd{flex:1;min-height:0;overflow-y:auto;padding:12px;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
#dsb4 .tabs{display:grid;grid-template-columns:repeat(5,1fr);gap:0;border-top:1px solid var(--line);padding:4px;background:var(--bg);flex:none}#dsb4 .tabs button{background:none;border:0;border-radius:8px;font-size:11px;padding:5px 1px;color:var(--muted)}#dsb4 .tabs button.on{background:#25312b;color:var(--accent)}#dsb4 .hide{display:none!important}#dsb4 .page{display:flex;flex-direction:column;gap:12px}#dsb4 .eyebrow{font-size:10px;letter-spacing:1px;text-transform:uppercase;color:var(--muted);font-weight:650}#dsb4 .heading{font-size:16px;font-weight:650;letter-spacing:-.3px}#dsb4 .muted{font-size:11px;color:var(--muted)}#dsb4 .card{padding:11px;background:var(--surface);border:1px solid var(--line);border-radius:12px;display:flex;flex-direction:column;gap:5px}
#dsb4 .row{display:flex;justify-content:space-between;align-items:center;gap:8px}#dsb4 .bar{height:5px;background:#364149;border-radius:10px;overflow:hidden;margin:3px 0}#dsb4 .bar i{display:block;height:100%;background:var(--accent);width:0;transition:width .3s}#dsb4 .metrics{display:grid;grid-template-columns:1fr 1fr;gap:7px}#dsb4 .metric{padding:9px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}#dsb4 .metric b{display:block;font-size:19px;letter-spacing:-.6px;font-variant-numeric:tabular-nums}#dsb4 .metric span{font-size:10px;color:var(--muted)}#dsb4 .choices{display:grid;grid-template-columns:1fr 1fr;gap:6px}#dsb4 .choices button{text-align:left;font-weight:600}#dsb4 .choices button small{display:block;font-weight:400;color:var(--muted);font-size:10px}#dsb4 .choices button:first-child{grid-column:1/-1}#dsb4 button.on{background:#24362d;border-color:#6b9a75;color:#c8e7cd}#dsb4 .priority{display:flex;flex-direction:column;gap:6px}#dsb4 .priority button{text-align:left}#dsb4 .priority button small{display:block;color:var(--muted);font-size:11px}#dsb4 .switch{text-align:left;display:flex;align-items:center;justify-content:space-between;gap:9px;width:100%;background:transparent;border:0;border-radius:5px;padding:8px 0}#dsb4 .switch small{display:block;color:var(--muted);font-size:10px}#dsb4 .switch i{width:34px;height:20px;border-radius:12px;background:#3c4650;position:relative;flex:none}#dsb4 .switch i:after{content:'';width:14px;height:14px;position:absolute;top:3px;left:3px;border-radius:50%;background:#c4ccd3}#dsb4 .switch.on i{background:#77ac82}#dsb4 .switch.on i:after{left:17px;background:#102019}#dsb4 .switch.on{background:transparent;border:0;color:inherit}
#dsb4 input{width:86px;min-height:40px;border:1px solid var(--line);border-radius:8px;background:var(--bg);padding:6px;text-align:right;font-size:16px}#dsb4 .log{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px;color:#b4c0ca}#dsb4 .primary{background:#b0d9b2;color:#14231a;border-color:#b0d9b2;font-weight:650}#dsb4 .section{border-top:1px solid var(--line);padding-top:9px}#dsb4.min{width:auto;right:0;border-radius:12px 0 0 12px}#dsb4.min .bd,#dsb4.min .tabs,#dsb4.min .brand{display:none}#dsb4.min .hd{border:0;padding:6px;gap:5px}#dsb4.min .hd button{min-width:44px}#dsb4 .subtle{color:var(--muted)}
#dsb4 .grip{display:flex;align-items:center;justify-content:center;gap:4px;flex:none;width:30px;min-height:44px;touch-action:none;cursor:grab;color:var(--muted);-webkit-touch-callout:none}#dsb4 .grip svg{width:12px;height:20px;flex:none;pointer-events:none}#dsb4 .grip .dot{width:7px;height:7px;pointer-events:none}#dsb4.dragging .grip{cursor:grabbing}#dsb4.dragging{transition:none}#dsb4.min .hd{padding:4px;gap:4px}#dsb4.min .grip{width:28px}#dsb4.min .hd button{min-width:44px}
`;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  const P = document.createElement('div'); P.id = 'dsb4'; document.body.appendChild(P);
  const switchRow = (key,label,help) => `<button class="switch" data-a="${key}" role="switch" aria-checked="false"><span>${label}<small>${help}</small></span><i aria-hidden="true"></i></button>`;
  P.innerHTML = `<div class="hd"><div class="grip" data-drag title="Drag to move" aria-label="Drag panel to move"><svg viewBox="0 0 12 20" fill="currentColor" aria-hidden="true"><circle cx="3" cy="4" r="1.5"/><circle cx="9" cy="4" r="1.5"/><circle cx="3" cy="10" r="1.5"/><circle cx="9" cy="10" r="1.5"/><circle cx="3" cy="16" r="1.5"/><circle cx="9" cy="16" r="1.5"/></svg><span class="dot"></span></div><div class="brand"><strong>DS Bot</strong><span class="ver">4.5.8 beta · <span data-f="status"></span></span></div><button class="pause" data-a="pause" aria-label="Start bot">▶</button><button data-a="min" aria-label="Collapse panel">−</button></div>
<div class="bd">
<div class="page" data-page="home"><div class="row"><div class="eyebrow">Overview</div><div class="muted" data-f="dur"></div></div><div class="card"><div class="eyebrow">Current activity</div><div class="heading" data-f="act"></div><div class="bar"><i data-f="actbar"></i></div><div class="muted" data-f="actsub"></div><div class="section"><div class="eyebrow">Plan</div><div data-f="task"></div></div></div>
<div class="metrics"><div class="metric"><span>Total XP / hr</span><b data-f="totalXP"></b></div><div class="metric"><span>Clean XP / hr</span><b data-f="cleanXP"></b></div><div class="metric"><span>Levels gained</span><b data-f="levels"></b></div><div class="metric"><span>Gems earned</span><b data-f="gems"></b></div></div>
<div class="card" data-f="qsec"><div class="eyebrow" data-f="qtitle"></div><div data-f="qobj"></div><div class="muted" data-f="requirements"></div><div class="bar"><i data-f="qbar"></i></div></div><div class="row"><div><div class="eyebrow">Active mode</div><div class="heading" data-f="modeName"></div><div class="muted" data-f="focusSummary"></div></div><button data-tab="modes">Change</button></div></div>
<div class="page hide" data-page="modes"><div class="heading">Play mode</div><div class="choices"><button data-mode="hybrid">Hybrid<small>Personal priorities</small></button><button data-mode="maxxp">Max XP<small>Training only</small></button><button data-mode="dailies">Dailies<small>Weekly board</small></button><button data-mode="quest">Story<small>Quest chains</small></button><button data-mode="grind">Manual grind<small>One skill</small></button></div><div data-f="hybridSettings"><div class="section"><div class="eyebrow">Primary focus</div><div class="priority"><button data-focus="events">Limited-time events<small>Manual event checklist · no automatic starts</small></button><button data-focus="daily">Dailies first<small>XP and gems, then story</small></button><button data-focus="story">Story first<small>Unlocks before dailies</small></button><button data-focus="xp">XP first<small>Quests only if training cannot start</small></button></div></div><div class="section">${switchRow('hybridDaily','Daily quests','Work through the weekly board')}${switchRow('hybridStory','Story quests','Progress the main chains')}</div></div><div class="card" data-f="grindSettings"><div class="eyebrow">Selected skill</div><div data-f="grindName"></div><button data-a="skill">Use open skill</button></div><div class="card" data-f="advisorSection"><div class="row"><div class="eyebrow">Recommendation filters</div><button data-a="observe">Refresh</button></div><div class="muted">These filters only sort suggestions; Primary focus controls the current mode.</div><div class="priority"><button data-advisor="balanced">Balanced<small>Review the most relevant observed goals</small></button><button data-advisor="events">Limited-time events</button><button data-advisor="unlocks">Skill unlocks</button><button data-advisor="rewards">Quest rewards</button><button data-advisor="training">Training progress</button></div><div class="section">${switchRow('advisorEvents','Event suggestions','Include recent event observations')}${switchRow('advisorUnlocks','Skill unlock suggestions','Include reported quest prerequisites')}${switchRow('advisorRewards','Reward suggestions','Include observed unclaimed rewards')}${switchRow('advisorTraining','Training suggestions','Include observed activity rate')}</div><div class="section"><div class="eyebrow">Suggested next steps</div><div class="log" data-f="advisorPlan"></div></div></div><div class="card"><div class="row"><div class="eyebrow">Progression reference</div><button data-a="observe">Refresh</button></div><div data-f="knowledgeStatus"></div><div class="muted" data-f="knowledgeBuild"></div><div class="log" data-f="knowledgeSkills"></div><div class="section"><div class="eyebrow">Unlock paths</div><div class="log" data-f="knowledgePaths"></div></div><div class="muted">Reference only. Verify requirements and prices in the game.</div></div></div>
<div class="page hide" data-page="events"><div class="row"><div class="heading">Events</div><button data-a="observe">Refresh</button></div><div class="muted">Manual event checklist. Open each event in the game, verify its requirements, and refresh.</div><div class="card"><div class="eyebrow">Community event</div><div data-f="carnivalName"></div><div class="muted" data-f="carnivalProgress"></div><div class="muted" data-f="bakeDeadline"></div><div class="bar"><i data-f="bakeBar"></i></div><div data-f="bakeNext"></div><div class="section"><div class="eyebrow">Recipe requirements</div><div class="log" data-f="bakeRecipes"></div></div></div><div class="card"><div class="eyebrow">Elemental Apprenticeship</div><div class="muted" data-f="personalDeadline"></div><div class="log" data-f="circles"></div><div class="bar"><i data-f="personalBar"></i></div><div class="log" data-f="eventObjectives"></div></div><div class="card"><div class="eyebrow">Observed event tabs</div><div class="log" data-f="eventTabs"></div><div class="muted" data-f="eventAge"></div><div class="log" data-f="eventText"></div></div><div class="card"><div class="eyebrow">Last observed bonuses</div><div class="log" data-f="eventBonuses"></div></div><div class="card"><div class="eyebrow">Weekly board</div><div data-f="carryover"></div><div class="muted">Carryover rewards are informational in this build.</div></div></div><div class="page hide" data-page="settings"><div class="heading">Settings</div><div class="card"><div class="eyebrow">Rewards & spending</div>${switchRow('earnGems','Free gem rewards','News, shop and available weekly chests')}${switchRow('spendCoins','Spend coins','Tools and upgrades')}${switchRow('spendGems','Spend gems','Allow premium currency purchases')}<label class="row">Keep coins<input data-i="coinReserve" inputmode="numeric" aria-label="Coin reserve"></label><label class="row">Keep gems<input data-i="gemReserve" inputmode="numeric" aria-label="Gem reserve"></label></div><div class="card"><div class="eyebrow">Appearance</div><div class="muted">Drag the dotted handle to move the panel.</div><button data-a="resetPosition">Reset panel position</button></div><div class="card"><div class="eyebrow">Behavior</div>${switchRow('respectAuto','Respect game automation','Do not interrupt the built-in queue')}${switchRow('wake','Keep screen awake','When supported by Safari')}<div class="row"><button data-a="g-">−</button><span data-f="gs"></span><button data-a="g+">+</button></div></div></div>
<div class="page hide" data-page="logs"><div class="row"><div class="heading">Diagnostics</div><button class="primary" data-a="export">Export</button></div><div class="card"><div class="eyebrow">Session</div><div class="row"><span>Gold earned</span><b data-f="goldIn"></b></div><div class="row"><span>Gems in reward windows</span><b data-f="rewardGems"></b></div><div class="row"><span>Other observed gems</span><b data-f="otherGems"></b></div><div class="row"><span>Unobserved gems</span><b data-f="gapGems"></b></div><div class="muted">Other gains may include manual promo codes; source not proven.</div><div class="row"><span>Gold spent</span><b data-f="goldOut"></b></div><div class="row"><span>Net gold / hr</span><b data-f="net"></b></div><div class="row"><span>Failures / anomalies</span><b data-f="errors"></b></div><div class="muted" data-f="tracking"></div><div class="section"><div class="eyebrow">Session time</div><div class="row"><span>Foreground</span><b data-f="foregroundTime"></b></div><div class="row"><span>Paused</span><b data-f="pausedTime"></b></div><div class="row"><span>Unobserved / suspended</span><b data-f="gapTime"></b></div></div></div><div class="card"><div class="eyebrow">Decision</div><div data-f="why"></div></div><div class="card"><div class="eyebrow">Recent activity</div><div class="log" data-f="log"></div></div><div class="card hide" data-f="gsec"><div class="eyebrow">Saving for</div><div data-f="goal"></div><div class="bar"><i data-f="gbar"></i></div></div></div>
</div><nav class="tabs" aria-label="Bot panels"><button data-tab="home">Home</button><button data-tab="modes">Modes</button><button data-tab="events">Events</button><button data-tab="settings">Settings</button><button data-tab="logs">Logs</button></nav>`;
  const F = n => P.querySelector(`[data-f="${n}"]`), A = n => P.querySelector(`[data-a="${n}"]`);
  const set = (n,v) => { const e = F(n); v=String(v == null ? '' : v).replace(/\bNaN\b|\bundefined\b|\bnull\b/g,'—'); if(e && e.textContent !== v) e.textContent=v; };
  const pct = (a,b) => Math.max(0,Math.min(100,b ? a/b*100 : 0)).toFixed(0)+'%';
  const short = n => !Number.isFinite(n) ? '—' : Math.abs(n)>=1e6 ? (n/1e6).toFixed(1).replace(/\.0$/,'')+'M' : Math.abs(n)>=1e4 ? (n/1e3).toFixed(1).replace(/\.0$/,'')+'k' : Math.round(n).toLocaleString();
  const modeNames={hybrid:'Hybrid',maxxp:'Max XP',dailies:'Daily quests',quest:'Story quests',grind:'Manual grind'};
  const priorityNames={dailies:'Dailies',quest:'Story',xp:'XP',eventReview:'Limited-time events (manual)'};
  let minimized=false, panelTab='home';
  // Normalized coordinates keep the panel reachable after rotation, resizing or expansion.
  function panelBounds(v,w,h) {
    const inset=6;
    const left=v.x+Math.min(inset,Math.max(0,v.w-w)/2), top=v.y+Math.min(inset,Math.max(0,v.h-h)/2);
    return {left,top,spanX:Math.max(0,v.x+v.w-w-left-inset),spanY:Math.max(0,v.y+v.h-h-top-inset)};
  }
  function unit(n,fallback) {return Number.isFinite(n)?Math.max(0,Math.min(1,n)):fallback;}
  function panelPoint(pos,b) {
    return {x:b.left+unit(pos&&pos.x,1)*b.spanX,y:b.top+unit(pos&&pos.y,.5)*b.spanY};
  }
  function panelFraction(x,y,b,previous) {
    return {x:b.spanX?unit((x-b.left)/b.spanX,1):unit(previous&&previous.x,1),y:b.spanY?unit((y-b.top)/b.spanY,.5):unit(previous&&previous.y,.5)};
  }
  const grip=P.querySelector('[data-drag]');
  const vv=window.visualViewport;
  let drag=null, positionFrame=0;
  function viewport() {return vv?{x:vv.offsetLeft,y:vv.offsetTop,w:vv.width,h:vv.height}:{x:0,y:0,w:window.innerWidth,h:window.innerHeight};}
  function boundsNow() {const q=P.getBoundingClientRect();return panelBounds(viewport(),q.width,q.height);}
  function placePanel() {
    const q=panelPoint(S.panelPosition,boundsNow());
    P.style.right='auto';P.style.transform='none';P.style.left=q.x+'px';P.style.top=q.y+'px';
  }
  function queuePosition() {if(positionFrame)return;positionFrame=requestAnimationFrame(()=>{positionFrame=0;placePanel();});}
  grip.addEventListener('pointerdown',e=>{
    if(drag||!e.isPrimary||e.button!==0)return;
    const q=P.getBoundingClientRect();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:q.left,top:q.top};
    grip.setPointerCapture(e.pointerId);P.classList.add('dragging');e.preventDefault();
  });
  grip.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    S.panelPosition=panelFraction(drag.left+e.clientX-drag.x,drag.top+e.clientY-drag.y,boundsNow(),S.panelPosition);
    placePanel();e.preventDefault();
  });
  function endDrag(e) {
    if(!drag||drag.id!==e.pointerId)return;
    drag=null;P.classList.remove('dragging');save();queuePosition();
  }
  grip.addEventListener('pointerup',endDrag);grip.addEventListener('pointercancel',endDrag);grip.addEventListener('lostpointercapture',endDrag);
  window.addEventListener('resize',queuePosition);
  if(vv){vv.addEventListener('resize',queuePosition);vv.addEventListener('scroll',queuePosition);}
  const positionObserver=typeof ResizeObserver==='function'?new ResizeObserver(queuePosition):null;
  if(positionObserver)positionObserver.observe(P);
  function stopPosition(){window.removeEventListener('resize',queuePosition);if(vv){vv.removeEventListener('resize',queuePosition);vv.removeEventListener('scroll',queuePosition);}if(positionObserver)positionObserver.disconnect();if(positionFrame)cancelAnimationFrame(positionFrame);}
  function setTab(t) { if(!['home','modes','events','settings','logs'].includes(t))return; panelTab=t; P.querySelectorAll('[data-page]').forEach(e=>e.classList.toggle('hide',e.dataset.page!==t)); P.querySelectorAll('.tabs [data-tab]').forEach(e=>{const on=e.dataset.tab===t;e.classList.toggle('on',on);e.setAttribute('aria-current',on?'page':'false');}); P.querySelector('.bd').scrollTop=0; }
  P.querySelectorAll('[data-i]').forEach(i=>{i.value=S[i.dataset.i];i.addEventListener('change',()=>{S[i.dataset.i]=Math.max(0,num(i.value));i.value=S[i.dataset.i];save();});});
  function update(){
    P.classList.toggle('off',!S.on);P.classList.toggle('min',minimized);set('status',S.on?(eventFocusActive(S)?'Event review':'Running'):'Paused');
    A('min').textContent=minimized?'DS':'−';A('min').setAttribute('aria-label',minimized?'Expand panel':'Collapse panel');A('pause').textContent=S.on?'Ⅱ':'▶';A('pause').setAttribute('aria-label',S.on?'Pause bot':'Start bot');if(minimized)return;
    const a=activity(),p=(topText().match(/(\d+)%/)||[,0])[1],m=a&&measured(a.key),eta=levelEta(),left=lines(topBar()).find(l=>/ left$/.test(l));
    set('act',isIdle()?'Idle':a?nice(a.skill)+' · '+nice(a.item):'Working');F('actbar').style.width=isIdle()?'0%':p+'%';set('actsub',[left,m?short(m.xph)+' XP/h':'',eta?eta.sk+' '+eta.lvl+' in '+eta.mins+'m':''].filter(Boolean).join(' · '));
    set('task',!S.on?'Paused · adjust settings, then tap ▶ to start':st.storyBlocked&&allowsStory(S)?'Action required · story prerequisite':st.task||'Getting ready');set('why',st.why?st.why.text+((eventFocusActive(S)||st.storyBlocked)&&st.why.alts?.length?' · '+st.why.alts[0]:''):'No decision recorded');
    const req=fishingObjectiveReport(st.storyBlocked?.objective||st.qinfo?.obj,st.fishingRequirements,st.compatibility?.build||null);
    set('requirements',req?fishingRequirementMessage(req)+' · '+req.note:'Fishing requirements appear when a fishing quest is observed.');
    const stat=st.stats||{},mins=Math.round((now()-st.t0)/60000);set('dur',mins+' min');set('totalXP',short(rate('totalXP')));set('cleanXP',short(rate('cleanTrainingXP'))+(reviewRates().some(x=>x.status==='review required')?' ⚠':''));set('levels','+'+((stat.lv||0)-(stat.lv0||0)));set('gems','+'+short(stat.gIn||0));set('goldIn',short(stat.cIn||0));set('goldOut',short(stat.cOut||0));set('net',short(rate('netCoins')));set('errors',st.diag.filter(d=>/fail|watchdog|stuck|timeout|abort|error|anomaly/.test(d.type)).length);set('tracking',stat.src==='game'?'Read-only game statistics':'Screen-based statistics');set('log',st.logs.join('\n')||'No recent entries');
    const gs=stat.gemSources||{};set('rewardGems',short(gs.rewardWindow||0));set('otherGems',short(gs.otherObserved||0));set('gapGems',short(gs.unobserved||0));
    const tm=st.sessionClock?.totals||{},fmtTime=v=>((v||0)/60000).toFixed(1)+' min';set('foregroundTime',fmtTime(tm.foreground));set('pausedTime',fmtTime(tm.paused));set('gapTime',fmtTime(tm.suspendedOrUnobserved));
    const o=st.objective,q=st.qinfo,showO=o&&o.text&&o.src!=='xp',showQ=q&&q.obj&&allowsStory(S);F('qsec').classList.toggle('hide',!(showO||showQ));if(showO||showQ){const v=showO?o:{text:q.obj,done:q.done,need:q.need,src:'quest'};set('qtitle',v.src==='daily'?'Daily quest':(q&&q.title)||'Story quest');set('qobj',v.text+' · '+(v.done||0)+' / '+(v.need||'?'));F('qbar').style.width=pct(v.done,v.need);}
    const g=st.goal,have=g?(g.cur==='gems'?gems():coins()):0;F('gsec').classList.toggle('hide',!g);if(g){set('goal',g.name+' · '+short(have)+' / '+short(g.price)+' '+g.cur);F('gbar').style.width=pct(have,g.price);}
    if(panelTab==='modes'){
      const k=st.knowledge;
      const recommendations=eventFocusActive(S)?currentAdvisor(now(),{...S,advisorFocus:'events',advisorEvents:true,advisorRewards:false,advisorUnlocks:false,advisorTraining:false}):currentAdvisor();
      F('advisorSection').classList.toggle('hide',S.mode!=='hybrid');
      set('advisorPlan',recommendations.length?recommendations.map((x,i)=>(i+1)+'. '+x.title+'\n'+x.why).join('\n\n'):eventFocusActive(S)?currentEventFocus().detail:'No recent supported observations. Open the relevant game page and refresh.');
      set('knowledgeStatus',k?k.unlockedCount===null?'Unlock count unavailable':k.unlockedCount+' / '+k.skills.length+' reference skills unlocked':'Refresh to observe progression');
      set('knowledgeBuild',k?(k.referenceMatches?'Reference build matches':'Reference build not matched; unlock paths hidden')+' · '+k.source:'');
      set('knowledgeSkills',k?k.skills.filter(x=>x.state==='unlocked'||x.state==='observed tile').map(x=>x.name+(x.level!==null?' · Lv. '+x.level:'')).join('\n')||'No observed skills':'');
      set('knowledgePaths',k&&k.referenceMatches?k.skills.filter(x=>x.state==='not listed'&&x.chain).map(x=>x.name+' — '+x.chain+' / '+x.step).slice(0,8).join('\n')||'No confirmed missing unlocks':'Verify unlocks in game');
    }
    if(panelTab==='events'){
      const c=st.compatibility&&st.compatibility.carnival,e=st.eventObservation,b=st.boardObservation;
      set('carnivalName',c?nice(c.eventId.replace(/_\d{4}_\d{2}$/,'').replace(/_/g,' ')):'No community event observed');
      set('carnivalProgress',c?['Points: '+(c.contributed??'—'),'Personal tiers claimed: '+(c.personalTiersClaimed??'—'),'Shared tiers claimed: '+(c.sharedTiersClaimed??'—')].join(' · '):'Open the game Events or Quests page.');
      const seasonal=st.seasonal||{},bp=seasonal.bake,ap=seasonal.pages&&seasonal.pages.apprenticeship,wp=seasonal.pages&&seasonal.pages.bakeoff;
      const deadline=p=>p&&p.clock?(now()>=p.clock.estimateAt?'Observed timer may have ended':'Approx. '+Math.ceil((p.clock.estimateAt-now())/3600000)+'h remaining')+' · last read '+Math.max(0,Math.round((now()-p.at)/60000))+'m ago':'Open the event to observe its timer';
      set('bakeDeadline',deadline(wp));set('personalDeadline',deadline(ap));
      set('bakeNext',bp?(bp.referenceMatches?(bp.qualified===true?'Qualification threshold reached':bp.qualified===false?'First bake: 1 point':'Qualification unknown')+(bp.nextTier!==null?' · '+bp.pointsRemaining+' points to next tier':''):'Reference data not verified for this build'):'No Bake-Off state observed');
      F('bakeBar').style.width=bp&&bp.nextTier&&bp.points!==null?pct(bp.points,bp.nextTier):'0%';
      set('bakeRecipes',seasonal.recipes&&seasonal.recipes.length?seasonal.recipes.map(r=>r.name+' · Lv. '+r.levelRequired+' · '+r.points+' pts\n'+r.ingredients.map(i=>i.name+' '+(i.have??'?')+'/'+i.need).join(' · ')+'\n'+r.status+(r.batches!==null?' · '+r.batches+' possible from known stock':'')).join('\n\n'):'Recipe data unavailable for current observed event/build');
      const cs=ap&&ap.circles||[],obs=ap&&ap.objectives||[];
      set('circles',cs.length?cs.map(x=>x.name+' · '+(x.locked?'Locked':x.done!==null?x.done+'/'+x.total:'Progress unknown')).join('\n'):'No circle progress observed');
      const known=cs.filter(x=>x.done!==null&&x.total!==null);F('personalBar').style.width=known.length===3?pct(known.reduce((n,x)=>n+x.done,0),known.reduce((n,x)=>n+x.total,0)):'0%';
      set('eventObjectives',obs.length?obs.map(x=>x.text+(x.done!==null?' · '+x.done+'/'+x.total:'')).join('\n'):'Open Apprenticeship to observe objectives');
      set('eventTabs',seasonal.discovered&&seasonal.discovered.length?seasonal.discovered.map(x=>x.label+' · '+(x.kind==='unknown'?'unclassified':x.kind)).join('\n'):e&&e.tabs&&e.tabs.length?e.tabs.map(x=>x.label+(x.selected?' · viewed':'')).join('\n'):'No event tabs observed');
      set('eventAge',e&&(e.at||e.tabsAt)?'Last observed '+Math.round((now()-(e.at||e.tabsAt))/60000)+' min ago':'Not yet observed');
      set('eventText',e&&e.lines&&e.lines.length?e.lines.join('\n'):'No deadline or objective text captured');
      set('eventBonuses',Object.entries(st.events).map(([k,v])=>k+': '+[v.speed?Math.round(v.speed*100)+'% speed':'',v.xp?Math.round(v.xp*100)+'% XP':''].filter(Boolean).join(' · ')).join('\n')||'No bonuses observed');
      set('carryover',b?(b.state==='board-loading'?'Board loading':b.state==='board-locked'?'Board locked':b.carryover?'Prior-week rewards visible':'No carryover section observed'):'Open Dailies to observe the board');
    }
    set('modeName',modeNames[S.mode]);set('focusSummary',S.mode==='hybrid'?hybridOrder(S).map(k=>priorityNames[k]).join(' → '):'');set('grindName',S.grindSkill||'Open a game skill first');F('hybridSettings').classList.toggle('hide',S.mode!=='hybrid');F('grindSettings').classList.toggle('hide',S.mode!=='grind');set('gs','Gather '+S.gatherSecs+'s');
    P.querySelectorAll('[data-mode],[data-focus]').forEach(b=>{const on=b.dataset.mode?b.dataset.mode===S.mode:b.dataset.focus===S.hybridFocus;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));});
    P.querySelectorAll('[data-advisor]').forEach(b=>{const on=b.dataset.advisor===S.advisorFocus;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));});
    for(const k of ['advisorEvents','advisorUnlocks','advisorRewards','advisorTraining','hybridDaily','hybridStory','earnGems','spendCoins','spendGems','respectAuto','wake']){A(k).classList.toggle('on',!!S[k]);A(k).setAttribute('aria-checked',String(!!S[k]));}
  }
  P.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!P.contains(b))return;const a=b.dataset.a;
    if(b.dataset.tab){setTab(b.dataset.tab);if(b.dataset.tab==='events'||b.dataset.tab==='modes'){observeCompatibility();update();}return;}if(b.dataset.mode){S.mode=b.dataset.mode;resetMode();diag('mode',S.mode);log('Mode: '+modeNames[S.mode]);}if(b.dataset.focus){S.hybridFocus=b.dataset.focus;resetMode();if(eventFocusActive(S)){S.advisorFocus='events';observeCompatibility();}diag('focus',S.hybridFocus);}
    if(b.dataset.advisor&&['balanced','events','unlocks','rewards','training'].includes(b.dataset.advisor))S.advisorFocus=b.dataset.advisor;
    if(['advisorEvents','advisorUnlocks','advisorRewards','advisorTraining'].includes(a))S[a]=!S[a];
    if(a==='pause'){accountTime();sample();S.on=!S.on;accountTime();clearWork();st.idleSince=0;st.stuck.since=now();st.stuck.tries=0;diag('toggle',S.on?'started':'paused');}
    if(a==='skill'){const sk=openSkill();if(sk){S.grindSkill=sk;S.mode='grind';resetMode();log('Grinding '+sk);}else log('Open a skill page first');}
    if(a==='wake'){S.wake=!S.wake;setWake(S.wake);}if(['hybridDaily','hybridStory','spendCoins','spendGems','earnGems','respectAuto'].includes(a)){S[a]=!S[a];if(a==='hybridDaily'||a==='hybridStory')resetMode();if(['spendCoins','spendGems','earnGems'].includes(a))st.hkDone.shop=0;}
    if(a==='observe')observeCompatibility();if(a==='g-')S.gatherSecs=Math.max(30,S.gatherSecs-30);if(a==='g+')S.gatherSecs=Math.min(600,S.gatherSecs+30);if(a==='export')showExport();if(a==='min')minimized=!minimized;if(a==='resetPosition'){S.panelPosition=null;}save();update();queuePosition();
  });
  setTab('home');
  const ui = setInterval(() => { try { update(); } catch (e) {} }, 1000);
  const timer = setInterval(tick, 1000);
  window.__dsb4 = {
    version: VERSION, S, st,
    toggle() { minimized = !minimized; update(); queuePosition(); },
    stop() { stopPosition(); clearInterval(timer); clearInterval(ui); document.removeEventListener('visibilitychange', onVis); P.remove(); style.remove(); setWake(false); delete window.__dsb4; },
    exportText
  };
  if (S.wake) setWake(true);
  loadCache(); readSkillLevels();
  if(!document.getElementById('boot-screen'))sample(); update(); placePanel(); log('Bot ' + VERSION + ' loaded paused' + (gameState() ? '' : ' (stats from screen only)'));
})();
