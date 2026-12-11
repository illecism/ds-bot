/* DragonScape Idle Bot v3 — quests, grind, auto-buy tools/upgrades (coins, optional gems), speed bait, bulk gather, collects offline gains. Tap bookmarklet again to show/hide panel. */
(() => {
  if (window.__dsb) { window.__dsb.toggle(); return; }

  const KEY = 'dsb_settings_v1';
  let S = { on: true, mode: 'quest', gatherSecs: 90, grindSkill: '', wake: false, buy: true, gems: false };
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  if (S.buy === undefined) S.buy = true;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

  const st = { prog: {}, gather: null, pending: null, lastQuestVisit: 0, lastShop: 0, buyAt: 0, skip: {}, logs: [], wakeLock: null, last: '' };
  const now = () => Date.now();
  // coin-only permanent upgrades, in buy order
  // shop upgrades in buy order. Coins: progress upgrades. Gems (only with "Spend gems" on): speed upgrades.
  const COIN_UPS = ['Ultimate Backup', 'Offline time +1h', "Thomas's Seasoned Flame", 'Double Feathers'];
  const GEM_UPS = ['All Quests Active', 'Axe Upgrades', 'Task Queue', "Keith's Steady Hands"];

  // ---------- DOM helpers ----------
  const vis = el => !!(el && el.getClientRects().length);
  const T = el => (el.innerText || '').trim().replace(/\s+/g, ' ');
  const num = s => +(String(s).match(/[\d,]+/) || ['0'])[0].replace(/,/g, '');
  const price = b => { const m = T(b).match(/[\d,]+/g); return m ? num(m[m.length - 1]) : 0; };
  const btns = (root = document) => [...root.querySelectorAll('button')].filter(b => vis(b) && !b.closest('#dsb'));
  const btn = (re, root) => btns(root).find(b => !b.disabled && re.test(T(b)));
  const topBar = () => document.querySelector('.fixed.top-0');
  const topText = () => (topBar() || {}).innerText || '';
  const isIdle = () => /Nothing running|Idle\.\.\./i.test(topText());
  const wealth = () => { const w = btns().find(b => /^Wealth/.test(T(b))); return w ? (T(w).match(/[\d,]+/g) || []).map(num) : []; };
  const coins = () => wealth()[0] || 0;
  const gems = () => wealth()[1] || 0;
  const totalLvl = () => { const b = btns().find(b => b.getAttribute('aria-label') === 'What is total level?'); return b ? num(T(b)) : 0; };
  const rowOf = (b, min = 15) => { let r = b.parentElement; while (r && T(r).length < T(b).length + min) r = r.parentElement; return r; };
  const modal = re => [...document.querySelectorAll('.fixed')].find(f => vis(f) && f !== topBar() && re.test(f.innerText || ''));
  const rail = name => btns().find(b => T(b).toUpperCase() === name);
  const coinBtn = root => btns(root).find(b => !b.disabled && b.querySelector('img[src*="currency_gold"]') && !/^Wealth/.test(T(b)));
  const gemBtn = root => btns(root).find(b => !b.disabled && b.querySelector('img[src*="currency_gems"]') && !/^Wealth/.test(T(b)));
  const press = (b, why) => { b.click(); if (why) log(why); };

  function log(m) {
    if (st.last === m) return; st.last = m;
    st.logs.unshift(new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' ' + m);
    st.logs.length = Math.min(st.logs.length, 4);
    if (typeof update === 'function') update();
  }

  function questBar() {
    const b = btns().find(b => /^Quest\b/.test(T(b)) || /^Quest:/.test(b.getAttribute('aria-label') || ''));
    if (!b) return null;
    const m = T(b).match(/(\d[\d,]*)\s*\/\s*(\d[\d,]*)\s*$/);
    return m ? { done: num(m[1]), need: num(m[2]) } : null;
  }

  function openSkill() {
    const el = [...document.querySelectorAll('main *')].find(e => e.children.length < 8 && /^\S.*\n\s*Lv\. \d+\n.*XP to \d+/.test(e.innerText || ''));
    return el ? el.innerText.split('\n')[0].trim() : '';
  }

  function goSkill(name) {
    const b = btns().find(b => (b.getAttribute('aria-label') || '').toLowerCase().startsWith(name.toLowerCase() + ','));
    if (b) { b.click(); return true; }
    const s = rail('SKILLS'); if (s) s.click();
    return false;
  }

  function itemRow(name) {
    return btns().map(b => rowOf(b, 25)).find(r => r && r.innerText.split('\n').map(s => s.trim()).includes(name));
  }

  function startRow(itemName) {
    for (const b of btns().filter(b => !b.disabled && T(b) === 'Start')) {
      const r = rowOf(b, 25); if (!r) continue;
      const lines = r.innerText.split('\n').map(s => s.trim());
      if (itemName ? lines.includes(itemName) : lines.includes('Best now')) { press(b, 'Start ' + (itemName || lines.find(l => /[a-z]/i.test(l) && !/^\d/.test(l)))); return true; }
    }
    return false;
  }

  // Buy a missing tool shown on a skill page ("Get It")
  function buyTools() {
    if (!S.buy) return false;
    const g = btns().find(b => !b.disabled && /^Get It/.test(T(b)) && !st.skip[T(rowOf(b, 25)).slice(0, 40)]);
    if (!g) return false;
    st.skip[T(rowOf(g, 25)).slice(0, 40)] = now() + 600000; // retry in 10 min if it fails
    press(g); return true;
  }

  // ---------- main tick ----------
  function tick() {
    if (!S.on) return;
    try { step(); } catch (e) { log('err: ' + e.message); }
  }

  function step() {
    // 0. Offline summary / announcements
    const collect = btn(/^Collect Gains$/); if (collect) { press(collect, 'Collected offline gains'); st.pending = S.mode === 'quest' ? 'quest' : null; return; }
    const reward = btn(/^Claim Reward$/); if (reward) { press(reward, 'Claimed free reward'); return; }

    // 1. Purchase confirmation: only confirm purchases the bot started
    const conf = modal(/Confirm Purchase/);
    if (conf) {
      if (now() - st.buyAt < 6000) {
        const ten = st.bulk && !st.qtyDone && btn(/^10$/, conf);
        const unit = num((conf.innerText.match(/Price:\s*([\d,]+)/) || [, '0'])[1]);
        if (ten && !conf.querySelector('img[src*="currency_gems"]') && unit * 20 <= coins()) { st.qtyDone = true; press(ten); return; }
        const c = btn(/^(Confirm|Buy\b)/, conf);
        if (c) { press(c, 'Bought ' + (conf.innerText.split('\n')[1] || '').trim()); st.buyAt = 0; st.shopTry = null; st.bulk = st.qtyDone = false; st.pending = S.mode === 'quest' ? 'quest' : null; }
      } else if (st.buyAt || now() - (st.confAt || now()) > 20000) { const cx = btn(/^Cancel$/, conf); if (cx) press(cx, 'Closed a stuck purchase screen'); st.buyAt = 0; st.bulk = st.qtyDone = false; st.confAt = 0; }
      else st.confAt = st.confAt || now();
      return;
    }
    st.confAt = 0;

    if (st.shopTry && now() - st.shopTry.at > 2500) { st.skip['shop:' + st.shopTry.name] = now() + 3600000; st.shopTry = null; }

    // 2. Missing requirement: buy with coins if possible, else gather it
    const req = modal(/Requirement Missing/);
    if (req) {
      const lines = req.innerText.split('\n').map(s => s.trim()).filter(Boolean);
      const item = lines[lines.indexOf('Requirement Missing') + 1];
      const cb = S.buy && btns(req).find(b => !b.disabled && /^Buy for/.test(T(b)) && b.querySelector('img[src*="currency_gold"]'));
      if (cb && price(cb) <= coins() && !st.skip['buy:' + item]) { st.skip['buy:' + item] = now() + 120000; st.buyAt = now(); press(cb, 'Buying ' + item); return; }
      const goTo = btn(/^Go to /, req);
      if (goTo) {
        const q = questBar();
        press(goTo, 'Need ' + item + ' → ' + T(goTo).replace('Go to ', ''));
        st.gather = { item, until: now() + S.gatherSecs * 4000, target: q && q.need > q.done ? Math.ceil((q.need - q.done) * 1.2) : 0, tries: 0, started: false };
        return;
      }
      const cl = btn(/^Close$/, req) || btns(req).find(b => b.getAttribute('aria-label') === 'Close');
      if (cl) press(cl, "Can't get " + item);
      return;
    }

    const bait = modal(/Get Bait/);
    if (bait) {
      const fast = S.gems && btns(bait).filter(b => !b.disabled && /Speed/.test(T(b)) && b.querySelector('img[src*="currency_gems"]')).sort((a, b) => price(b) - price(a)).find(b => price(b) * 10 <= gems());
      if (fast) { st.buyAt = now(); st.bulk = false; st.needBait = 0; st.baitBought = now(); press(fast, 'Buying speed bait'); return; }
      const cb = S.buy && coinBtn(bait);
      if (cb && price(cb) <= coins()) { st.buyAt = now(); st.bulk = true; st.needBait = 0; st.baitBought = now(); press(cb, 'Buying bait'); }
      else { const x = btns(bait).find(b => b.getAttribute('aria-label') === 'Close') || btn(/^Cancel$/, bait); if (x) press(x, 'Out of bait, not enough coins'); st.needBait = 0; }
      return;
    }

    if (st.gather && !st.gather.started) {
      if (startRow(st.gather.item)) { st.gather.started = true; st.gather.t0 = now(); return; }
      if (buyTools()) return;
      const more = btn(/^Show \d+ more/); if (more) more.click();
      if (++st.gather.tries > 6) { log("Can't gather " + st.gather.item); st.gather = null; }
      return;
    }

    // 3. Close other popups (unlock news, level ups, account nag, equipment panels)
    const x = btns().find(b => !b.disabled && (b.getAttribute('aria-label') === 'Close' || /^(Close|Close Announcement|Maybe later|Not now|Later|Continue|OK|Got it)$/i.test(T(b))));
    if (x) { x.click(); return; }

    // 4. Claim quest rewards
    const sq = btn(/^Start Quest$/); if (sq) { press(sq, 'Started next quest chain'); st.pending = 'quest'; return; }
    const claim = btn(/^Quest done!|^Complete Quest$|^Hand in(?! · \d+ of \d+ done)|^Claim/);
    if (claim) { press(claim, T(claim).split(' · ')[0]); st.pending = 'quest'; return; }

    // 5. Gathering: stop once we have enough (or after the time cap)
    if (st.gather) {
      const r = itemRow(st.gather.item);
      const have = r ? num(r.innerText.split('\n')[0]) : 0; st.gather.have = have;
      const enough = st.gather.target ? have >= st.gather.target : now() - st.gather.t0 > S.gatherSecs * 1000;
      if (!enough && now() < st.gather.until && !isIdle()) return;
      log('Got ' + (have || 'enough') + ' ' + st.gather.item); st.gather = null; if (S.mode === 'quest') st.pending = 'quest';
    }

    // 6. Out of bait: open the bait shop from the Fishing page
    if (/Missing bait/i.test(topText()) && now() - (st.baitBought || 0) > 20000) st.needBait = st.needBait || now();
    if (st.needBait && now() - st.needBait < 30000 && S.buy) {
      const gb = btns().filter(b => b.title === 'Get More Bait');
      if (!gb.length) { goSkill('Fishing'); return; }
      press(gb.find(b => /Best now/.test(rowOf(b, 60).innerText)) || gb[0], 'Getting bait'); return;
    }
    st.needBait = 0;

    // 7. Shop run every 10 min: free stuff + coin upgrades
    if (S.buy && now() - st.lastShop > 600000 && !st.shop) { st.shop = 1; st.lastShop = now(); const s = rail('SHOP'); if (s) s.click(); return; }
    if (st.shop) { st.shop = 0; if (shopping()) return; }

    if (S.mode === 'quest') quest(); else grind(false);
  }

  // a shop card: the biggest block around the name that holds at most 2 price buttons
  function shopCard(name) {
    const el = [...document.querySelectorAll('main *')].reverse().find(e => vis(e) && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().startsWith(name)));
    if (!el) return null;
    let c = el; while (c.parentElement && c.parentElement.querySelectorAll('button img[src*="currency_"]').length <= 2) c = c.parentElement;
    return c;
  }
  function canHave(card) {
    const m = card.innerText.match(/Needs total level ([\d,]+)/);
    return !(m && totalLvl() < num(m[1])) && !/Owned|Bought|Maxed/.test(card.innerText);
  }
  function tryBuy(list, pick, have, label) {
    for (const name of list) {
      if (st.skip['shop:' + name] > now()) continue;
      const card = shopCard(name); if (!card || !canHave(card)) continue;
      const b = pick(card); if (!b) continue;
      if (price(b) <= have) { if (st.goal && st.goal.name === name) st.goal = null; st.buyAt = now(); st.shopTry = { name, at: now() }; press(b, 'Buying ' + name); st.lastShop = 0; return true; }
      st.goal = { name, price: price(b), cur: label };
      log('Saving ' + label + ' for ' + name + ' (' + price(b).toLocaleString() + ')');
      return false; // save up for this one before anything later in the list
    }
    return false;
  }
  function shopping() {
    const free = btn(/^Free$/); if (free) { st.buyAt = now(); press(free, 'Claiming free upgrade'); st.lastShop = 0; return true; }
    if (tryBuy(COIN_UPS, coinBtn, coins(), 'coins')) return true;
    if (S.gems && tryBuy(GEM_UPS, gemBtn, gems(), 'gems')) return true;
    st.pending = S.mode === 'quest' ? 'quest' : null;
    return false;
  }

  function quest() {
    if (st.fallback && now() - st.fallbackAt < 180000) { grind(true); return; }
    st.fallback = null;
    const q = questBar();
    const objectiveDone = q && q.done >= q.need;
    if (!(st.pending === 'quest' || isIdle() || objectiveDone || now() - st.lastQuestVisit > 30000)) return;
    const onQuests = btns().some(b => /^Hand in|^Complete Quest/.test(T(b)) || T(b) === 'Quests');
    if (!onQuests) { const qt = rail('QUESTS'); if (qt) qt.click(); st.pending = 'quest'; return; }
    st.lastQuestVisit = now(); st.pending = null;
    if (/No Active Quest/.test(((document.querySelector('main') || {}).innerText || ''))) {
      const next = btns().find(b => !b.disabled && /, (Available|In progress|Active)$/i.test(b.getAttribute('aria-label') || ''));
      if (next) { press(next, 'Picking quest: ' + next.getAttribute('aria-label').replace(/, \w+( \w+)?$/, '')); return; }
      log('No quest available — grinding'); st.fallback = null; if (S.grindSkill) grind(true); return;
    }
    const mt = (document.querySelector('main') || {}).innerText || '';
    const orow = [...document.querySelectorAll('main *')].map(e => [e, T(e)]).filter(([e, t]) => t.length < 90 && /[\d,]+ \/ [\d,]+/.test(t) && !/Done/.test(t) && vis(e)).sort((a, b) => b[1].length - a[1].length)[0];
    const om = orow && orow[1].match(/^(?:(?:Combat|Mining|Smithing|Fishing|Cooking|Woodcutting|Firemaking|Crafting|Fletching|Farming|Spellcrafting|Brewing|Thieving|Prayer|Exploring|Ranged|Magic|Melee) )?(.+?) ([\d,]+ \/ [\d,]+)/);
    st.qinfo = { title: (mt.match(/^(.+·\s*Quest \d+ of \d+)/m) || [, ''])[1].trim(), obj: om ? om[1] : '', prog: om ? om[2] : '' };
    const start = btns().find(b => !b.disabled && T(b) === 'Start' && !/Done$/.test(T(rowOf(b, 10))));
    if (start) {
      const row = T(rowOf(start, 10));
      const key = row.replace(/[\d,]+ \/ [\d,]+/, '').trim();
      const done = num((row.match(/([\d,]+) \/ [\d,]+/) || [, '0'])[1]);
      const prev = st.prog[key]; st.prog[key] = done;
      if (!isIdle() && prev !== undefined && done > prev) return; // still progressing, leave it running
      press(start, 'Quest step: ' + row.replace(/ Start$/, '').slice(0, 30)); return;
    }
    const getIt = btns().find(b => !b.disabled && /^Get It/.test(T(b)));
    if (getIt && S.buy && !(st.skip.getIt > now())) { st.skip.getIt = now() + 60000; press(getIt, 'Quest needs ' + T(getIt).replace(/^Get It\s*/, '')); return; }
    if (isIdle()) {
      const SK = ['Mining','Smithing','Fishing','Cooking','Woodcutting','Firemaking','Crafting','Fletching','Farming','Spellcrafting','Brewing','Thieving','Prayer','Exploring'];
      const row = btns().map(b => rowOf(b, 10)).find(r => r && !/Done/.test(T(r)) && SK.some(s => T(r).includes(s)));
      const need = row && SK.find(s => T(row).includes(s));
      if (need) { st.fallback = need; st.fallbackAt = now(); log('Quest stuck — training ' + need); }
      grind(true);
    }
  }

  function grind(force) {
    const cur = openSkill();
    const target = (S.mode === 'quest' && st.fallback) || S.grindSkill;
    if (!target) { if (force) log('Tap a skill, then "Grind this skill"'); return; }
    if (cur.toLowerCase() !== target.toLowerCase()) { if (isIdle() || force || now() - (st.lastGrindVisit || 0) > 60000) { st.lastGrindVisit = now(); goSkill(target); } return; }
    if (buyTools()) return;
    startRow();
  }

  // ---------- wake lock (keeps iPhone screen on so the bot keeps running) ----------
  async function setWake(on) {
    try {
      if (on && 'wakeLock' in navigator) { st.wakeLock = await navigator.wakeLock.request('screen'); }
      else if (st.wakeLock) { await st.wakeLock.release(); st.wakeLock = null; }
    } catch (e) { log('Screen lock: ' + e.message); }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (S.wake) setWake(true);
    st.pending = S.mode === 'quest' ? 'quest' : null; // back from another tab: re-check right away
  });

  // ---------- panel (middle right) ----------
  const css = `#dsb{position:fixed;right:6px;top:50%;transform:translateY(-50%);z-index:2147483647;width:212px;max-height:82vh;overflow:auto;font:12px/1.35 -apple-system,system-ui,sans-serif;color:#f1e4c3;background:rgba(18,12,7,.95);border:1px solid #b8892a;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.65);-webkit-user-select:none;user-select:none;-webkit-backdrop-filter:blur(6px)}
#dsb *{box-sizing:border-box}
#dsb .hd{display:flex;align-items:center;gap:7px;padding:8px 8px 7px 10px;border-bottom:1px solid #3a2a12}
#dsb .hd b{font-size:13px;letter-spacing:.2px}#dsb .md{flex:1;color:#b9a77f;font-size:11px;white-space:nowrap;text-align:right}
#dsb .dot{width:9px;height:9px;border-radius:50%;background:#6fae4f;box-shadow:0 0 6px #6fae4f}#dsb.off .dot{background:#ae4f4f;box-shadow:0 0 6px #ae4f4f}
#dsb .bd{padding:8px 10px 10px}
#dsb .k{font-size:10px;color:#a8946a;margin-bottom:2px}
#dsb .sec{padding:7px 0;border-bottom:1px solid #2c2010}#dsb .sec:first-child{padding-top:0}
#dsb .big{font-size:14px;font-weight:650;color:#fff3d2;line-height:1.25}
#dsb .sub{color:#c9b791;margin-top:2px}
#dsb .bar{height:5px;border-radius:3px;background:#2c2010;margin-top:5px;overflow:hidden}#dsb .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#c8962a,#f0cf6a);transition:width .4s}
#dsb .task{color:#f0cf6a;font-weight:600}
#dsb .grid{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:9px}
#dsb button{font:inherit;color:inherit;background:#2e2112;border:1px solid #5e4519;border-radius:8px;min-height:34px;padding:0 6px;touch-action:manipulation}
#dsb button.on{background:#2c4f22;border-color:#5f9a44}#dsb button.no{background:#4f2222;border-color:#9a4444}
#dsb .gat{display:flex;gap:5px;margin-top:5px}#dsb .gat button{width:34px}#dsb .gat span{flex:1;display:grid;place-items:center;border:1px solid #3a2a12;border-radius:8px;color:#c9b791}
#dsb .log{margin-top:8px;font-size:10.5px;color:#9d8c68;white-space:pre-line}
#dsb .hide{display:none}
#dsb.min{width:auto;border-radius:12px 0 0 12px;right:0}#dsb.min .bd,#dsb.min .md,#dsb.min b{display:none}#dsb.min .hd{border:0;padding:10px 8px}`;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  const P = document.createElement('div'); P.id = 'dsb'; document.body.appendChild(P);
  P.innerHTML = `<div class="hd"><span class="dot"></span><b>DS Bot</b><span class="md"></span><button data-a="min" class="mn">–</button></div>
<div class="bd">
<div class="sec"><div class="k">Doing now</div><div class="big" data-f="act"></div><div class="bar"><i data-f="actbar"></i></div><div class="sub" data-f="actsub"></div></div>
<div class="sec"><div class="k">Bot task</div><div class="task" data-f="task"></div></div>
<div class="sec" data-f="qsec"><div class="k" data-f="qtitle">Quest</div><div data-f="qobj"></div><div class="bar"><i data-f="qbar"></i></div></div>
<div class="sec" data-f="gsec"><div class="k">Saving for</div><div data-f="goal"></div><div class="bar"><i data-f="gbar"></i></div></div>
<div class="grid"><button data-a="on"></button><button data-a="mode"></button><button data-a="buy">Spend coins</button><button data-a="gems">Spend gems</button><button data-a="wake">Screen on</button><button data-a="skill">Grind this skill</button></div>
<div class="gat"><button data-a="g-">−</button><span data-f="gs"></span><button data-a="g+">+</button></div>
<div class="log" data-f="log"></div></div>`;
  const F = n => P.querySelector(`[data-f="${n}"]`), A = n => P.querySelector(`[data-a="${n}"]`);
  const set = (n, v) => { const e = F(n); if (e.textContent !== v) e.textContent = v; };
  const pct = (a, b) => Math.max(0, Math.min(100, b ? a / b * 100 : 0)).toFixed(0) + '%';
  const nice = s => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  const short = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n.toLocaleString();
  let minimized = false;

  function taskText() {
    if (!S.on) return 'Paused — tap Start bot';
    if (st.gather) return `Gathering ${st.gather.item}` + (st.gather.target ? ` (${st.gather.have || 0}/${st.gather.target}) for the quest` : '');
    if (st.needBait) return 'Out of bait — buying more';
    if (now() - st.buyAt < 6000) return 'Buying ' + ((st.shopTry && st.shopTry.name) || 'an item');
    if (S.mode === 'quest' && st.fallback) return `Training ${st.fallback} — quest needs a higher level`;
    if (S.mode === 'grind') return S.grindSkill ? `Grinding ${S.grindSkill} (best activity)` : 'Open a skill, tap Grind this skill';
    return isIdle() ? 'Picking the next quest step' : 'Running the quest step';
  }

  function update() {
    P.classList.toggle('off', !S.on); P.classList.toggle('min', minimized);
    A('min').textContent = minimized ? '🐉' : '–';
    if (minimized) return;
    set_md();
    const lines = topText().split('\n').map(x => x.trim()).filter(Boolean);
    const al = lines.find(l => /^[A-Z][A-Z ]+: \S/.test(l));
    const p = (topText().match(/(\d+)%/) || [, 0])[1];
    const left = lines.find(l => / left$/.test(l));
    set('act', isIdle() ? 'Idle' : al ? nice(al.replace(':', ' ·')) : 'Working');
    F('actbar').style.width = isIdle() ? '0%' : p + '%';
    set('actsub', isIdle() ? 'Nothing running' : left || '');
    set('task', taskText());
    const q = st.qinfo, qb = questBar();
    F('qsec').classList.toggle('hide', !(q && (q.obj || q.title)) && !qb);
    if (q) {
      set('qtitle', q.title || 'Quest');
      const pr = qb ? `${qb.done} / ${qb.need}` : q.prog;
      set('qobj', (q.obj || '') + (pr ? '  ·  ' + pr : ''));
      const m = (pr || '').match(/([\d,]+) \/ ([\d,]+)/); F('qbar').style.width = m ? pct(num(m[1]), num(m[2])) : '0%';
    }
    const g = st.goal, have = g ? (g.cur === 'gems' ? gems() : coins()) : 0;
    F('gsec').classList.toggle('hide', !g);
    if (g) { set('goal', `${g.name} · ${short(have)} / ${short(g.price)} ${g.cur}`); F('gbar').style.width = pct(have, g.price); }
    A('on').textContent = S.on ? 'Bot ON' : 'Start bot'; A('on').className = S.on ? 'on' : 'no';
    A('mode').textContent = S.mode === 'quest' ? 'Mode: Quests' : 'Mode: Grind';
    A('buy').className = S.buy ? 'on' : ''; A('gems').className = S.gems ? 'on' : ''; A('wake').className = S.wake ? 'on' : '';
    A('skill').className = S.mode === 'grind' ? 'on' : '';
    set('gs', `Gather ${S.gatherSecs}s`);
    set('log', st.logs.join('\n'));
  }
  function set_md() { set_md.e = set_md.e || P.querySelector('.md'); const t = `${short(coins())} 🪙  ${short(gems())} 💎`; if (set_md.e.textContent !== t) set_md.e.textContent = t; }
  const render = update;

  P.addEventListener('click', e => {
    const a = e.target.closest('button') && e.target.closest('button').dataset.a; if (!a) return;
    if (a === 'on') { S.on = !S.on; st.gather = null; st.pending = S.on && S.mode === 'quest' ? 'quest' : null; }
    if (a === 'mode') { S.mode = S.mode === 'quest' ? 'grind' : 'quest'; st.gather = null; st.pending = S.mode === 'quest' ? 'quest' : null; }
    if (a === 'skill') { const s = openSkill(); if (s) { S.grindSkill = s; S.mode = 'grind'; log('Grinding ' + s); } else log('Open a skill page first'); }
    if (a === 'wake') { S.wake = !S.wake; setWake(S.wake); }
    if (a === 'buy') S.buy = !S.buy;
    if (a === 'gems') { S.gems = !S.gems; st.lastShop = 0; }
    if (a === 'g-') S.gatherSecs = Math.max(30, S.gatherSecs - 30);
    if (a === 'g+') S.gatherSecs = Math.min(600, S.gatherSecs + 30);
    if (a === 'min') minimized = !minimized;
    save(); update();
  });
  const ui = setInterval(() => { try { update(); } catch (e) {} }, 1000);

  const timer = setInterval(tick, 700);
  window.__dsb = {
    toggle() { minimized = !minimized; update(); },
    stop() { clearInterval(timer); clearInterval(ui); P.remove(); style.remove(); setWake(false); delete window.__dsb; },
    S, st
  };
  if (S.wake) setWake(true);
  st.pending = S.mode === 'quest' ? 'quest' : null;
  update(); log('Bot v3 loaded');
})();
