/* DS Bot v4.1 (experimental) — DragonScape Idle progression optimizer.
   Modes: Hybrid, Max XP, Gem Farming, Quest, Gold Farming, Manual Grind.
   Reads the game's own screen and (read-only) its in-memory state. Never edits saves, balances or timers.
   Tap the bookmarklet again to collapse/expand. window.__dsb4.stop() removes it. */
(() => {
  if (window.__dsb4) { window.__dsb4.toggle(); return; }
  if (window.__dsb && window.__dsb.stop) { try { window.__dsb.stop(); } catch (e) {} }

  const VERSION = '4.1.0-exp';
  const KEY = 'dsb_v4_settings';
  const DEF = { on: true, mode: 'hybrid', gatherSecs: 90, grindSkill: '', wake: false, spendCoins: true, spendGems: false, earnGems: true, coinReserve: 0, gemReserve: 0, respectAuto: true, drawer: false, showLog: false };
  const S = Object.assign({}, DEF);
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} };

  const now = () => Date.now();
  const st = {
    t0: now(), logs: [], diag: [], skip: {}, timers: {}, last: '',
    gstack: [],
    objective: null,
    qinfo: null, daily: null, events: {}, survey: {}, levels: {}, act: {},
    conf: null, confSeen: 0, popupSeen: {}, stuck: { sig: '', since: now(), tries: 0, last: 0 },
    stats: null, goal: null, pendingPage: null, buyAt: 0, shopTry: null, needBait: 0, baitBought: 0
  };

  // ---------- DOM helpers (defensive) ----------
  const vis = el => !!(el && el.getClientRects().length);
  const T = el => ((el && el.innerText) || '').trim().replace(/\s+/g, ' ');
  const lines = el => ((el && el.innerText) || '').split('\n').map(s => s.trim()).filter(Boolean);
  const num = s => +(String(s).match(/[\d,]+(\.\d+)?/) || ['0'])[0].replace(/,/g, '');
  const price = b => { const m = T(b).match(/[\d,]+/g); return m ? num(m[m.length - 1]) : 0; };
  const mainEl = () => document.querySelector('main');
  const panelEl = () => document.getElementById('dsb4');
  const btns = (root = document) => [...root.querySelectorAll('button')].filter(b => vis(b) && !b.closest('#dsb4'));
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
    if (navFail[name] > 5) { skipFor('nav:' + name, 30 * 60000); navFail[name] = 0; diag('nav', 'cannot find tab', name); }
    return false;
  };
  const canNav = name => !skipped('nav:' + name);
  // overlays = visible fixed layers that are not the top bar, bottom nav or our panel
  const overlays = () => [...document.querySelectorAll('.fixed')].filter(f => vis(f) && f !== topBar() && !/bottom-0/.test(f.className) && !f.closest('#dsb4') && btns(f).length);
  const overlay = re => overlays().find(f => re.test(f.innerText || ''));
  const coinBtn = root => btns(root).find(b => !b.disabled && b.querySelector('img[src*="currency_gold"]') && !/^Wealth/.test(T(b)));
  const gemBtn = root => btns(root).find(b => !b.disabled && b.querySelector('img[src*="currency_gems"]') && !/^Wealth/.test(T(b)));
  const press = (b, why, data) => { b.click(); if (why) log(why, data); };
  const due = (k, ms) => { if ((st.timers[k] || 0) > now()) return false; st.timers[k] = now() + ms; return true; };
  const skipped = k => (st.skip[k] || 0) > now();             // FIX: compare expiry, not existence
  const skipFor = (k, ms) => { st.skip[k] = now() + ms; };
  const singular = s => s.toLowerCase().replace(/(ies)$/, 'y').replace(/(ches|shes|xes)$/, m => m.slice(0, -2)).replace(/([^s])s$/, '$1');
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

  // ---------- page awareness ----------
  function page() {
    const m = mainEl(); if (!m) return '';
    const t = m.innerText || '';
    if (/Daily Quests/.test(t) && /\bDay \d/.test(t)) return 'dailies';
    if (/Quest \d+ of \d+|No Active Quest/.test(t)) return 'quests';
    if (/Search the Shop|Permanent upgrades/.test(t)) return 'shop';
    if (/Featured event/.test(t)) return 'events';
    if (btns(m).some(b => T(b) === 'Contact support') || (btns(m).some(b => T(b) === 'News') && btns(m).some(b => T(b) === 'Inbox'))) return 'news';
    if (openSkill()) return 'skill';
    if (/Targets/.test(t) && /Dungeons/.test(t)) return 'combat';
    return 'other';
  }
  // FIX 4.1: an event badge (e.g. "+25% Mining Speed") can sit between "Lv. N" and "XP to N" in the header
  const HEAD = /^([A-Z][A-Za-z' ]+)\n\s*Lv\. (\d+)\n(?:[^\n]*\n){0,4}?[^\n]*?([\d,]+) XP to (\d+)/;
  function skillHeader() {
    const m = mainEl(); if (!m) return null;
    for (const e of m.querySelectorAll('*')) { if (e.children.length > 14) continue; const t = e.innerText || ''; if (t.length > 400) continue; const h = t.match(HEAD); if (h) return { name: h[1].trim(), lvl: +h[2], toNext: num(h[3]), next: +h[4] }; }
    return null;
  }
  function openSkill() { const h = skillHeader(); return h ? h.name : ''; }
  function goSkill(name) {
    const b = btns().find(b => (b.getAttribute('aria-label') || '').toLowerCase().startsWith(name.toLowerCase() + ','));
    if (b) { b.click(); return true; }
    nav('SKILLS'); return false;
  }
  // current level of a skill: from its page header ("Mining / Lv. 12") or the skill list labels
  function skillLevel(sk) {
    readSkillLevels();
    const h = skillHeader(); if (h && h.name === sk) { st.levels[sk] = h.lvl; noteToNext(h); }
    return st.levels[sk] != null ? st.levels[sk] : null;
  }
  function readSkillLevels() {
    for (const b of btns()) { const m = (b.getAttribute('aria-label') || '').match(/^([A-Za-z]+), Lv\. (\d+)$/); if (m) st.levels[m[1]] = +m[2]; }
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
  function skillRows() {
    const out = [], seen = new Set(), names = new Set(), m = mainEl(); if (!m) return out;
    for (const act of btns(m).filter(b => ACT.test(T(b)))) {
      const r = rowFor(act); if (!r || seen.has(r)) continue; seen.add(r);
      const L = lines(r); if (L.length < 3) continue;
      const hasCount = /^\d[\d,]*$/.test(L[0]), name = hasCount ? L[1] : L[0];
      if (names.has(name)) continue; names.add(name);
      const xp = (T(r).match(/\+([\d,]+) XP/) || [])[1], secs = (L.find(l => /^[\d.]+s$/.test(l)) || '');
      const a = T(act), raw = L.find(l => /^[\d,]+ raw$/.test(l));
      out.push({ row: r, count: hasCount ? num(L[0]) : null, name, best: L.includes('Best now'), xp: xp ? num(xp) : 0, secs: secs ? parseFloat(secs) : 0,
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
  const nice = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  const SKEY = { Health: 'hitpoints', Spellcrafting: 'runecrafting' };
  const skillKey = sk => SKEY[sk] || sk.toLowerCase();
  function balances() { // FIX 4.1: exact numbers from game memory when readable; never count a failed read as spending
    const g = gameState(); if (g && typeof g.gold === 'number' && typeof g.gems === 'number') return { c: g.gold, g: g.gems, src: 'game' };
    const w = wealth(); return w.length >= 2 ? { c: w[0], g: w[1], src: 'screen' } : null;
  }
  function category() {
    if (S.respectAuto && automationActive()) return 'quest';
    if (isIdle()) return 'idle';
    if (st.gstack.length) return 'gathering';
    if (st.train) return 'training';
    if (st.objective && /quest|daily/.test(st.objective.src)) return 'quest';
    return 'training';
  }
  function noteToNext(h) { const g = gameState(); st.next = st.next || {}; st.next[h.name] = { toNext: h.toNext, lvl: h.lvl, xpAt: g && g.xp ? g.xp[skillKey(h.name)] : null, at: now() }; }
  function sample() {
    const b = balances(), x = xpTotal(), lv = totalLvl(), a = activity(), t = now(), g = gameState();
    if (!b) return;
    if (!st.stats) { st.stats = { c0: b.c, g0: b.g, x0: x, lv0: lv, cIn: 0, cOut: 0, gIn: 0, gOut: 0, lc: b.c, lg: b.g, lx: x, hist: [], src: b.src }; st.breakdown = {}; return; }
    const s = st.stats, dt = t - (s.lt || t);
    if (b.c > s.lc) s.cIn += b.c - s.lc; else if (b.c < s.lc) s.cOut += s.lc - b.c;
    if (b.g > s.lg) s.gIn += b.g - s.lg; else if (b.g < s.lg) s.gOut += s.lg - b.g;
    if (x != null && s.lx != null && x > s.lx && a) { const e = st.act[a.key] || (st.act[a.key] = { xp: 0, coins: 0, ms: 0 }); e.xp += x - s.lx; }
    if (a) { const e = st.act[a.key] || (st.act[a.key] = { xp: 0, coins: 0, ms: 0 }); e.ms += dt; if (b.c > s.lc) e.coins += b.c - s.lc; }
    if (dt > 0 && dt < 120000 && S.on) { const k = category(); st.breakdown[k] = (st.breakdown[k] || 0) + dt; }
    s.lc = b.c; s.lg = b.g; s.src = b.src; if (x != null) s.lx = x; s.lt = t; s.lv = lv;
    s.hist.push([t, x, b.c]); while (s.hist.length && t - s.hist[0][0] > 15 * 60000) s.hist.shift();
    // per-skill XP history for level ETAs
    if (g && g.xp) { st.sx = st.sx || []; st.sx.push([t, Object.assign({}, g.xp)]); while (st.sx.length && t - st.sx[0][0] > 10 * 60000) st.sx.shift(); }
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
  function rate(idx) { const h = st.stats && st.stats.hist; if (!h || h.length < 3 || h[0][idx] == null) return null; const a = h[0], b = h[h.length - 1]; const dt = (b[0] - a[0]) / 3.6e6; return dt > 0.02 ? (b[idx] - a[idx]) / dt : null; }
  const measured = key => { const e = st.act[key]; return e && e.ms > 180000 ? { xph: e.xp / (e.ms / 3.6e6), cph: e.coins / (e.ms / 3.6e6) } : null; };

  // ---------- popups ----------
  const SAFE_CLOSE = /Keep your progress safe|^Unlocked at total level|New tab:|New skill unlocked|Quest Complete|Rare find|Level up|announcement|Sanctum opens/i;
  function handlePopups() {
    const collect = btn(/^Collect Gains$/); if (collect) { press(collect, 'Collected offline gains'); st.objective = null; return true; }

    const conf = overlay(/Confirm Purchase/);
    if (conf) return handleConfirm(conf);
    st.confSeen = 0;

    const req = overlay(/Requirement Missing/); if (req) return handleRequirement(req);
    const bait = overlay(/Get Bait/); if (bait && now() - (st.baitAt || 0) < 10000) return handleBait(bait);

    const chain = overlay(/Start Quest Chain\?/);
    if (chain) { const b = btn(/^Start Quest$/, chain); if (b && /quest|hybrid|gems/.test(S.mode)) { press(b, 'Started quest chain'); return true; } }

    for (const o of overlays()) {
      const t = o.innerText || '';
      const reward = btn(/^Claim Reward$/, o);
      if (reward && S.earnGems) { press(reward, 'Claimed announcement reward'); return true; }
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
    if (now() - st.buyAt < 8000) {
      const ten = st.bulk && !st.qtyDone && btn(/^10$/, conf);
      const unit = num((conf.innerText.match(/Price:\s*([\d,]+)/) || [, '0'])[1]);
      if (ten && !conf.querySelector('img[src*="currency_gems"]') && unit * 20 <= coins() - S.coinReserve) { st.qtyDone = true; press(ten); return true; }
      const c = btn(/^(Confirm|Buy\b)/, conf);
      if (c) {
        const isGem = !!conf.querySelector('img[src*="currency_gems"]');
        const expected = num((conf.innerText.match(/Price:\s*([\d,]+)/) || conf.innerText.match(/Buy · ([\d,]+)/) || [, '0'])[1]);
        const before = isGem ? gems() : coins();
        press(c, 'Bought ' + (lines(conf)[1] || 'item'));
        auditPurchase(isGem, expected, before);
        st.buyAt = 0; st.shopTry = null; st.bulk = st.qtyDone = false; return true;
      }
      return false;
    }
    st.confSeen = st.confSeen || now();
    if (st.buyAt || now() - st.confSeen > 20000) { const x = btn(/^Cancel$/, conf); if (x) press(x, 'Closed a stuck purchase screen'); st.buyAt = 0; st.confSeen = 0; return true; }
    return false; // the player opened it: leave it alone for 20s
  }
  // Responsible reporting: compare what a purchase said it costs with what left the balance.
  function auditPurchase(isGem, expected, before) {
    if (!expected) return;
    setTimeout(() => {
      const after = isGem ? gems() : coins(), spent = before - after;
      if (spent > 0 && Math.abs(spent - expected) > Math.max(1, expected * 0.01)) diag('anomaly', 'Purchase charged a different amount than shown', { isGem, shown: expected, charged: spent });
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
    const fast = S.spendGems && btns(bait).filter(b => !b.disabled && /Speed/.test(T(b)) && b.querySelector('img[src*="currency_gems"]')).sort((a, b) => price(b) - price(a)).find(b => price(b) * 10 <= gems() - S.gemReserve);
    if (fast) { st.buyAt = now(); st.bulk = false; st.needBait = 0; st.baitBought = now(); press(fast, 'Buying speed bait'); return true; }
    const cb = S.spendCoins && coinBtn(bait);
    if (cb && price(cb) <= coins() - S.coinReserve) { st.buyAt = now(); st.bulk = true; st.needBait = 0; st.baitBought = now(); press(cb, 'Buying bait'); return true; }
    const x = btns(bait).find(b => b.getAttribute('aria-label') === 'Close') || btn(/^Cancel$/, bait);
    if (x) press(x, 'Out of bait — not enough coins above reserve'); st.needBait = 0; return true;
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
  function readDailies() {
    const m = mainEl(); if (!m) return null;
    const rows = [], seen = new Set();
    for (const b of btns(m)) {
      if (!/^(Start|Claim|Stop|ACTIVE)$/i.test(T(b))) continue;
      let r = b.parentElement; while (r && !(/[\d,]+ \/ [\d,]+/.test(T(r)) && /XP/.test(T(r)))) r = r.parentElement;
      if (!r || seen.has(r) || T(r).length > 160) continue; seen.add(r);
      const mm = T(r).match(/^(?:(Combat|Mining|Smithing|Fishing|Cooking|Woodcutting|Firemaking|Crafting|Fletching|Farming|Spellcrafting|Brewing|Thieving|Prayer|Exploring|Ranged|Magic|Melee) )?(.+?) ([\d,]+) \/ ([\d,]+) \+([\d,]+) XP (\d+)/);
      if (mm) rows.push({ skill: mm[1] || skillOfVerb(mm[2]), text: mm[2], done: num(mm[3]), need: num(mm[4]), xp: num(mm[5]), gems: +mm[6], btn: b, state: T(b).toLowerCase() });
    }
    const pct = num(((m.innerText || '').match(/(?:Resets in [^\n]+|Weekly progress)\n\s*(\d+)%/) || [, '0'])[1]);
    const days = btns(m).filter(b => /^Day \d/.test(T(b))).map(b => ({ b, label: T(b), open: /\d+\/6/.test(T(b)) ? num(T(b).split(' ').pop()) < 6 : /Today/.test(T(b)) }));
    st.daily = { rows, pct, at: now(), days: days.map(d => d.label) };
    return { rows, pct, days, m };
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
    decide(src === 'daily' ? `Daily quest "${o.text}" (${o.done}/${o.need}) scored best` : `Story quest step "${o.text}" (${o.done}/${o.need})`, src === 'daily' ? st.dailyAlts : null);
    press(startBtn, (src === 'daily' ? 'Daily: ' : 'Quest step: ') + o.text);
    return true;
  }

  // ---------- jobs ----------
  function questJob() {
    if (page() !== 'quests') { if (due('navq', 4000)) { const qt = btns(mainEl() || document).find(b => b.getAttribute('aria-label') === 'Quests'); if (qt && page() === 'dailies') qt.click(); else nav('QUESTS'); } return true; }
    const m = mainEl();
    if (/No Active Quest/.test(m.innerText)) {
      const nodes = btns(m).filter(b => !b.disabled && /, (Available|In progress|Active)$/i.test(b.getAttribute('aria-label') || ''));
      // prefer main-story chains over side chains (rewards are not shown before starting)
      const pick = nodes.sort((a, b) => (/\bSide\b/.test(T(a.parentElement)) ? 1 : 0) - (/\bSide\b/.test(T(b.parentElement)) ? 1 : 0))[0];
      if (pick) { press(pick, 'Picking quest chain: ' + pick.getAttribute('aria-label').replace(/, [\w ]+$/, '')); return true; }
      st.questsDone = now(); return false;
    }
    const claim = btn(/^Complete Quest$|^Hand in(?! · \d+ of \d+ done)/, m); if (claim) { press(claim, T(claim).split(' · ')[0]); return true; }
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

  function dailiesJob() {
    if (page() !== 'dailies') {
      if (page() === 'quests' || page() === 'dailies') { const d = btns(mainEl()).find(b => b.getAttribute('aria-label') === 'Dailies'); if (d) { d.click(); return true; } }
      if (due('navd', 4000)) nav('QUESTS'); return true;
    }
    const d = readDailies(); if (!d) return false;
    // claim finished quests and reached milestones
    const c = d.rows.find(r => r.state === 'claim'); if (c) { press(c.btn, 'Claimed daily: ' + c.text); return true; }
    for (const b of btns(d.m)) { const mm = T(b).match(/^(\d+)% (\d+)$/); if (mm && +mm[1] <= d.pct && !b.disabled && !skipped('ms' + mm[1])) { skipFor('ms' + mm[1], 3600000); press(b, `Claimed ${mm[1]}% milestone (+${mm[2]} gems)`); return true; } }
    const open = d.rows.filter(r => r.done < r.need && !skipped('obj:' + r.text));
    if (!open.length) {
      const day = d.days.find(x => x.open && !skipped('day:' + x.label));
      if (day) { skipFor('day:' + day.label, 600000); press(day.b, 'Checking ' + day.label.replace(/\s.*/, '') + ' ' + day.label.split(' ')[1]); return true; }
      st.dailiesDone = now(); return false;
    }
    // score: gems+XP per estimated minute, bonus when the item also counts for the story quest
    const est = r => { const sv = st.survey[r.skill]; const row = sv && sv.rows.find(x => words(x.name).some(w => words(target(r.text)).includes(w))); return (r.need - r.done) * (row && row.secs ? row.secs : 4) / 60; };
    open.forEach(r => { r.score = (r.gems * 400 + r.xp) / Math.max(1, est(r)) * (1 + 0.5 * Math.max(0, overlap(r.text) - 1)); });
    st.dailyAlts = open.slice().sort((a, b) => b.score - a.score).slice(0, 4).map(r => `${r.text}: ${r.xp.toLocaleString()} XP + ${r.gems} gems, ~${Math.round(est(r))} min${overlap(r.text) > 1 ? ', also counts for the story quest' : ''}`);
    const best = open.filter(r => r.state === 'start' || r.state === 'stop' || r.state === 'active').sort((a, b) => b.score - a.score)[0];
    if (!best) return false;
    if (best.state !== 'start') { st.objective = Object.assign(st.objective || {}, { text: best.text, done: best.done, need: best.need, src: 'daily' }); return false; }
    return ensureObjective(best, best.btn, 'daily');
  }

  function newsJob() {
    if (!S.earnGems) return false;
    if (page() !== 'news') { nav('NEWS'); return true; }
    const m = mainEl();
    if (!st.newsTabbed) { st.newsTabbed = true; const nt = btns(m).find(b => T(b) === 'News'); if (nt) { nt.click(); return true; } }
    const claim = btns(m).find(b => !b.disabled && T(b) === 'Claim'); if (claim) { press(claim, 'Claimed news reward'); st.allNews = false; return true; }
    const post = btns(m).find(b => lines(b).includes('Claim') && !skipped('post:' + T(b).slice(0, 30)));
    if (post) { skipFor('post:' + T(post).slice(0, 30), 120000); press(post); return true; }
    const all = btns(m).find(b => T(b) === 'All news'); if (all && !st.allNews) { st.allNews = true; all.click(); return true; }
    st.newsTabbed = st.allNews = false; return false;
  }
  function eventsJob() {
    if (page() !== 'events') { nav('EVENTS'); return true; }
    const t = (mainEl().innerText || '').split('This week')[0];
    const ev = {};
    for (const m of t.matchAll(/([+-]\d+)% (\w+) (Speed|XP)/g)) { const k = m[2]; ev[k] = ev[k] || { speed: 0, xp: 0 }; ev[k][m[3].toLowerCase()] += +m[1] / 100; }
    st.events = ev; diag('events', 'live bonuses', ev); return false;
  }
  const eventMult = skill => { const e = st.events[skill]; return e ? (1 + (e.xp || 0)) / Math.max(0.2, 1 - (e.speed || 0)) : 1; };

  // visit each skill page once and note the best rows (XP per action and timer)
  // FIX 4.1: each skill gets 4 tries and the whole survey 2 minutes, so it can never loop forever
  function surveyJob() {
    readSkillLevels();
    const skills = Object.keys(st.levels).filter(s => !/Pets/.test(s));
    if (!skills.length) { if (!nav('SKILLS') && ++st.surveyMiss > 6) { st.surveyMiss = 0; return false; } st.surveyMiss = st.surveyMiss || 1; return true; }
    if (!st.surveyStart) st.surveyStart = now();
    st.surveyIdx = st.surveyIdx || 0;
    const done = () => { st.surveyIdx = 0; st.surveyStart = 0; st.surveyTries = {}; diag('survey', 'done', Object.fromEntries(Object.entries(st.survey).map(([k, v]) => [k, v.rows.filter(r => r.state !== 'locked').map(r => `${r.name} ${r.xp}xp/${r.secs}s ${r.state}`)]))); return false; };
    if (now() - st.surveyStart > 120000) { diag('survey', 'timed out at ' + skills[st.surveyIdx]); return done(); }
    if (st.surveyIdx >= skills.length) return done();
    const sk = skills[st.surveyIdx];
    const h = skillHeader();
    if (!h || h.name !== sk) {
      st.surveyTries = st.surveyTries || {}; st.surveyTries[sk] = (st.surveyTries[sk] || 0) + 1;
      if (st.surveyTries[sk] > 4) { diag('survey', 'could not open ' + sk); st.surveyIdx++; return true; }
      goSkill(sk); return true;
    }
    st.levels[sk] = h.lvl; noteToNext(h);
    if (!/^(Melee|Ranged|Magic|Health|Prayer)$/.test(sk)) {
      const seenN = new Set();
      st.survey[sk] = { at: now(), rows: skillRows().filter(r => !seenN.has(r.name) && seenN.add(r.name)).map(r => ({ name: r.name, xp: r.xp, secs: r.secs, state: r.state, best: r.best, noInput: r.noInput, count: r.count, inputs: r.inputs })) };
    }
    st.surveyIdx++; return true;
  }

  // combat targets: the game shows its own XP/h and food/h per monster
  function combatSurveyJob() {
    if (page() !== 'combat') { if (!nav('COMBAT') && ++st.combatMiss > 6) { st.combatMiss = 0; return false; } return true; }
    st.combatMiss = 0;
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
    if (page() !== 'combat') { nav('COMBAT'); return true; }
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
    const c = bestXpChoice(); if (!c) { st.task = 'Waiting for skill survey'; st.timers.survey = 0; return false; }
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
  function grindJob(skill) {
    if (!skill) { st.task = 'Open a skill, tap Grind this skill'; return false; }
    if (openSkill() !== skill) { if (isIdle() || due('grindvisit', 60000)) goSkill(skill); return isIdle(); }
    const rows = skillRows();
    const g = rows.find(r => r.state === 'getit' && !skipped('tool:' + r.name)); if (g && S.spendCoins) { skipFor('tool:' + g.name, 600000); press(g.btn, 'Getting a tool for ' + g.name); return true; }
    const best = rows.find(r => r.best); if (best && best.state === 'start' && !runningItem(best.name)) { press(best.btn, 'Grinding ' + best.name); return true; }
    return false;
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
    const xph = Math.max(5000, rate(1) || 0), br = st.breakdown || {}, tot = Object.values(br).reduce((a, b) => a + b, 0) || 1;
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
    if (page() !== 'shop') { nav('SHOP'); return true; }
    const m = mainEl();
    const free = btn(/^Free$/, m); if (free) { st.buyAt = now(); press(free, 'Claiming free upgrade'); return true; }
    // daily gem claim (Shop → Daily, appears at total level 200)
    if (S.earnGems && !skipped('dailyclaim')) {
      const tab = btns(m).find(b => /^Daily\b/.test(T(b)) && !/Quest/.test(T(b)));
      if (tab && !st.dailyTabbed) { st.dailyTabbed = true; tab.click(); return true; }
      const c = btn(/^Claim\b/, m); if (c && st.dailyTabbed) { press(c, 'Claimed daily shop reward'); skipFor('dailyclaim', 3 * 3600000); st.dailyTabbed = false; return true; }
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
    if (st.goal) diag('shop', 'saving for', { goal: st.goal, ranking: st.shopWhy });
    return false;
  }

  // ---------- stuck detection & recovery ----------
  function stuckCheck() {
    const a = activity(), sig = [a && a.key, coins(), gems(), xpTotal(), (topText().match(/(\d+)%/) || [])[1], page()].join('|');
    if (sig !== st.stuck.sig) { st.stuck.sig = sig; st.stuck.since = now(); return false; }
    const limit = isIdle() ? 45000 : 180000;
    if (now() - st.stuck.since < limit) return false;
    st.stuck.since = now(); st.stuck.tries = now() - st.stuck.last < 15 * 60000 ? st.stuck.tries + 1 : 1; st.stuck.last = now();
    diag('stuck', 'no progress', { idle: isIdle(), tries: st.stuck.tries, gstack: st.gstack.map(g => g.item), objective: st.objective && st.objective.text });
    if (st.stuck.tries >= 4) { S.on = false; save(); log('Stuck 4 times in 15 min — paused. Export the log and send it.'); return true; }
    st.gstack = []; st.objective = null; st.train = null; st.timers = {}; st.surveying = st.combatSurveying = st.inShop = st.inNews = st.inEvents = false; st.surveyIdx = 0; st.surveyStart = 0;
    const x = overlays().map(o => btns(o).find(b => b.getAttribute('aria-label') === 'Close') || btn(/^(Close|Cancel|Later)$/, o)).find(Boolean);
    if (x) x.click();
    log('Stuck — recovering (try ' + st.stuck.tries + ')');
    return true;
  }

  // ---------- main tick ----------
  function tick() {
    sample();
    if (!S.on) return;
    try { step(); } catch (e) { diag('error', e.message, e.stack && e.stack.slice(0, 300)); log('err: ' + e.message); }
  }
  const recent = t => t && now() - t < 10 * 60000;
  // keep calling a job every tick while it is navigating/acting; otherwise re-check on a timer
  function run(name, resume) {
    const fn = name === 'quest' ? questJob : dailiesJob, every = name === 'quest' ? 30000 : 45000;
    if (st.cont === name || resume || isIdle() || due(name + 'check', every)) st.cont = fn() ? name : null;
  }
  function step() {
    if (handlePopups()) return;
    const claimTop = btn(/^Quest done!/); if (claimTop && /quest|hybrid|gems/.test(S.mode)) { press(claimTop, 'Claimed quest'); return; }
    if (stuckCheck()) return;
    const auto = S.respectAuto && automationActive();
    if (auto) { st.task = auto === 'daily' ? 'Game is running this daily (it gathers materials itself) — waiting' : auto === 'queue' ? 'Your Task Queue is running — bot only claims rewards' : 'Weekly Quester is running — bot only claims rewards'; return; }

    // bait
    if (/Missing bait/i.test(topText()) && now() - st.baitBought > 20000) st.needBait = st.needBait || now();
    if (st.needBait && now() - st.needBait < 30000 && S.spendCoins) {
      const gb = btns().filter(b => b.title === 'Get More Bait');
      if (!gb.length) { goSkill('Fishing'); return; }
      st.baitAt = now(); press(gb[0], 'Getting bait'); return;
    }
    st.needBait = 0;

    if (st.gstack.length) { st.task = 'Gathering ' + st.gstack.map(g => g.item).reverse().join(' ← '); gatherStep(); return; }

    // housekeeping on timers (each visits one page briefly)
    if (S.earnGems && /gems|hybrid/.test(S.mode) && canNav('NEWS') && (st.inNews || due('news', 30 * 60000))) { st.inNews = newsJob(); if (st.inNews) return; }
    if ((S.spendCoins || S.spendGems) && canNav('SHOP') && (st.inShop || due('shop', 10 * 60000))) { st.inShop = shopJob(); if (st.inShop) return; }
    if (/maxxp|hybrid|gold/.test(S.mode) && canNav('EVENTS') && (st.inEvents || due('events', 15 * 60000))) { st.inEvents = eventsJob(); if (st.inEvents) return; }
    if (/maxxp|hybrid|gold|gems/.test(S.mode) && (st.surveying || due('survey', 20 * 60000))) { st.surveying = surveyJob(); if (st.surveying) { st.task = `Surveying skills for XP rates (${st.surveyIdx + 1}/${Object.keys(st.levels).length || '?'})`; return; } }
    if (/maxxp|hybrid|gold/.test(S.mode) && canNav('COMBAT') && (st.combatSurveying || due('combatsurvey', 20 * 60000))) { st.combatSurveying = combatSurveyJob(); if (st.combatSurveying) { st.task = 'Checking combat targets'; return; } }

    if (st.train) {
      const t = st.train, lv = skillLevel(t.skill);
      if ((t.level && lv != null && lv >= t.level) || now() >= t.until) {
        log(t.level && lv >= t.level ? `${t.skill} reached Lv. ${lv} — back to the quest` : `Back to the quest to re-check`);
        st.train = null; st.cont = null; st.timers.questcheck = 0; st.pendingResume = true;
      } else {
        st.task = `Training ${t.skill}${t.level ? ` to Lv. ${t.level}` : ''} for "${t.quest || 'the quest'}"${lv != null ? ` (now Lv. ${lv})` : ''}`;
        decide(`Quest step "${t.quest}" is locked behind ${t.skill} Lv. ${t.level || '?'}; training its best activity first`);
        grindJob(t.skill); return;
      }
    }

    const resume = st.pendingResume; st.pendingResume = false;
    switch (S.mode) {
      case 'quest': st.task = 'Story quests'; run('quest', resume); break;
      case 'gems':
        st.task = 'Gems: dailies, then story quests';
        if (!recent(st.dailiesDone)) run('dailies', resume); else run('quest', resume);
        break;
      case 'hybrid':
        st.task = 'Hybrid: dailies → story → best XP';
        if (!recent(st.dailiesDone)) run('dailies', resume);
        else if (!recent(st.questsDone)) run('quest', resume);
        else maxXpJob();
        break;
      case 'maxxp': maxXpJob(); break;
      case 'gold': goldJob(); break;
      case 'grind': st.task = 'Grinding ' + (S.grindSkill || '—'); grindJob(S.grindSkill); break;
    }
  }

  // ---------- wake lock ----------
  let wakeLock = null;
  async function setWake(on) { try { if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); else if (wakeLock) { await wakeLock.release(); wakeLock = null; } } catch (e) { log('Screen lock: ' + e.message); } }
  const onVis = () => { if (document.visibilityState !== 'visible') return; if (S.wake) setWake(true); st.timers.questcheck = st.timers.dailiescheck = 0; st.stuck.since = now(); };
  document.addEventListener('visibilitychange', onVis);

  // ---------- diagnostics export ----------
  function exportText() {
    const s = st.stats || {};
    const rep = {
      version: VERSION, exportedAt: new Date().toISOString(), settings: S,
      session: { minutes: Math.round((now() - st.t0) / 60000), xpPerHour: rate(1), coinsPerHour: rate(2), coinsEarned: s.cIn, coinsSpent: s.cOut, gemsEarned: s.gIn, gemsSpent: s.gOut, levelsGained: (s.lv || 0) - (s.lv0 || 0), gameStateReadable: !!gameState() },
      activities: Object.fromEntries(Object.entries(st.act).map(([k, v]) => [k, { minutes: +(v.ms / 60000).toFixed(1), xpPerHour: v.ms ? Math.round(v.xp / (v.ms / 3.6e6)) : 0, coinsPerHour: v.ms ? Math.round(v.coins / (v.ms / 3.6e6)) : 0 }])),
      events: st.events, survey: Object.fromEntries(Object.entries(st.survey).map(([k, v]) => [k, v.rows])), quest: st.qinfo, dailies: st.daily && { pct: st.daily.pct, rows: st.daily.rows.map(r => ({ text: r.text, done: r.done, need: r.need, xp: r.xp })) },
      tracking: { source: s.src, start: { coins: s.c0, gems: s.g0, totalLevel: s.lv0 }, now: { coins: s.lc, gems: s.lg, totalLevel: s.lv }, coinsCheck: (s.c0 + s.cIn - s.cOut) === s.lc ? 'ok' : 'mismatch', gemsCheck: (s.g0 + s.gIn - s.gOut) === s.lg ? 'ok' : 'mismatch' },
      timeBreakdownMinutes: Object.fromEntries(Object.entries(st.breakdown || {}).map(([k, v]) => [k, +(v / 60000).toFixed(1)])),
      currentDecision: st.why, decisions: st.decisions, xpCandidates: st.cands, shopRanking: st.shopWhy, combatTargets: st.combat, food: st.food, levelEta: levelEta(), levels: st.levels,
      anomalies: st.diag.filter(d => d.type === 'anomaly'), log: st.diag.slice(-250)
    };
    return JSON.stringify(rep, null, 1);
  }
  function showExport() {
    const txt = exportText();
    const ok = () => log('Diagnostic log copied');
    try { navigator.clipboard.writeText(txt).then(ok, () => overlayText(txt)); } catch (e) { overlayText(txt); }
  }
  function overlayText(txt) {
    const o = document.createElement('div'); o.id = 'dsb4x';
    o.style.cssText = 'position:fixed;inset:10% 6% auto 6%;z-index:2147483647;background:#120c07;border:1px solid #b8892a;border-radius:12px;padding:10px;color:#f1e4c3;font:12px -apple-system,system-ui';
    o.innerHTML = '<div style="margin-bottom:6px">Select all and copy this report.</div><textarea style="width:100%;height:50vh;background:#000;color:#ddd;font:11px ui-monospace,Menlo"></textarea><button style="margin-top:6px;min-height:36px;width:100%;background:#2e2112;color:#f1e4c3;border:1px solid #5e4519;border-radius:8px">Close</button>';
    o.querySelector('textarea').value = txt; o.querySelector('button').onclick = () => o.remove(); document.body.appendChild(o);
    const ta = o.querySelector('textarea'); ta.focus(); ta.select();
  }

  // ---------- panel (middle right, collapsible) ----------
  const css = `#dsb4{position:fixed;right:6px;top:50%;transform:translateY(-50%);z-index:2147483646;width:220px;max-height:80vh;max-height:calc(100dvh - 150px);overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;font:12px/1.35 -apple-system,system-ui,sans-serif;color:#f1e4c3;background:rgba(18,12,7,.96);border:1px solid #b8892a;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.65);-webkit-user-select:none;user-select:none}
#dsb4 *{box-sizing:border-box}
#dsb4 .hd{display:flex;align-items:center;gap:6px;padding:8px 8px 7px 10px;border-bottom:1px solid #3a2a12}
#dsb4 .hd b{font-size:13px;white-space:nowrap}#dsb4 .hd em{white-space:nowrap;font-style:normal;font-size:9px;color:#1e1406;background:#e8b83a;border-radius:4px;padding:1px 4px}#dsb4 .md{flex:1;color:#b9a77f;font-size:11px;text-align:right;white-space:nowrap}
#dsb4 .dot{width:9px;height:9px;border-radius:50%;background:#6fae4f;box-shadow:0 0 6px #6fae4f}#dsb4.off .dot{background:#ae4f4f;box-shadow:0 0 6px #ae4f4f}
#dsb4 .bd{padding:8px 10px 10px}#dsb4 .k{font-size:10px;color:#a8946a;margin-bottom:2px}
#dsb4 .sec{padding:6px 0;border-bottom:1px solid #2c2010}#dsb4 .sec:first-child{padding-top:0}
#dsb4 .big{font-size:14px;font-weight:650;color:#fff3d2;line-height:1.25}#dsb4 .sub{color:#c9b791}
#dsb4 .bar{height:5px;border-radius:3px;background:#2c2010;margin-top:4px;overflow:hidden}#dsb4 .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#c8962a,#f0cf6a);transition:width .4s}
#dsb4 .task{color:#f0cf6a;font-weight:600}
#dsb4 .stats{display:grid;grid-template-columns:1fr 1fr;gap:2px 8px;font-size:11px}#dsb4 .stats span{color:#a8946a}
#dsb4 select{width:100%;min-height:34px;font:inherit;color:#f1e4c3;background:#2e2112;border:1px solid #5e4519;border-radius:8px;padding:0 6px;margin-top:8px}
#dsb4 .grid{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-top:6px}
#dsb4 button{font:inherit;color:inherit;background:#2e2112;border:1px solid #5e4519;border-radius:8px;min-height:34px;padding:0 6px;touch-action:manipulation}
#dsb4 button.on{background:#2c4f22;border-color:#5f9a44}#dsb4 button.no{background:#4f2222;border-color:#9a4444}
#dsb4 .row{display:flex;gap:5px;margin-top:5px;align-items:center}#dsb4 .row label{flex:1;font-size:11px;color:#c9b791}#dsb4 .row input{width:84px;min-height:30px;font:16px/1 -apple-system;color:#f1e4c3;background:#1d150b;border:1px solid #5e4519;border-radius:7px;padding:0 6px;text-align:right}
#dsb4 .log{margin-top:8px;font-size:10.5px;color:#9d8c68;white-space:pre-line}
#dsb4 .why{margin-top:3px;font-size:10.5px;color:#b9a77f}
#dsb4 .bd3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;margin-top:6px}#dsb4 .bd3 button{min-height:32px;font-size:11px;padding:0 3px}
#dsb4 .brk{display:flex;height:6px;border-radius:3px;overflow:hidden;margin-top:5px;background:#2c2010}#dsb4 .brk i{display:block;height:100%}
#dsb4 .lg{font-size:10px;color:#a8946a;margin-top:3px}
#dsb4.open .sx{display:none}
#dsb4 .hide{display:none}
#dsb4.min{width:auto;border-radius:12px 0 0 12px;right:0}#dsb4.min .bd,#dsb4.min .md,#dsb4.min b,#dsb4.min em{display:none}#dsb4.min .hd{border:0;padding:10px 8px}`;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  const P = document.createElement('div'); P.id = 'dsb4'; document.body.appendChild(P);
  P.innerHTML = `<div class="hd"><span class="dot"></span><b>DS Bot</b><em>v4 beta</em><span class="md" data-f="md"></span><button data-a="min">–</button></div>
<div class="bd">
<div class="sec"><div class="k">Doing now</div><div class="big" data-f="act"></div><div class="bar"><i data-f="actbar"></i></div><div class="sub" data-f="actsub"></div></div>
<div class="sec"><div class="k">Bot task</div><div class="task" data-f="task"></div><div class="why" data-f="why"></div></div>
<div class="sec" data-f="qsec"><div class="k" data-f="qtitle"></div><div data-f="qobj"></div><div class="bar"><i data-f="qbar"></i></div></div>
<div class="sec sx"><div class="k">This session · <span data-f="dur"></span></div><div class="stats" data-f="stats"></div><div class="brk" data-f="brk"></div><div class="lg" data-f="lg"></div></div>
<div class="sec sx" data-f="gsec"><div class="k">Saving for</div><div data-f="goal"></div><div class="bar"><i data-f="gbar"></i></div></div>
<select data-a="mode"><option value="hybrid">Hybrid (XP + gems)</option><option value="maxxp">Max XP</option><option value="gems">Gem Farming</option><option value="quest">Quest Mode</option><option value="gold">Gold Farming (beta)</option><option value="grind">Manual Grind</option></select>
<div class="grid"><button data-a="on"></button><button data-a="drawer">Settings</button></div>
<div data-f="drawer">
<div class="bd3"><button data-a="spendCoins">Spend coins</button><button data-a="spendGems">Spend gems</button><button data-a="earnGems">Earn gems</button><button data-a="respectAuto">Respect auto</button><button data-a="wake">Screen on</button><button data-a="skill">Grind skill</button></div>
<div class="row"><label>Keep coins</label><input data-i="coinReserve" inputmode="numeric"></div>
<div class="row"><label>Keep gems</label><input data-i="gemReserve" inputmode="numeric"></div>
<div class="row"><button data-a="g-">−</button><label style="text-align:center" data-f="gs"></label><button data-a="g+">+</button></div>
<div class="bd3"><button data-a="export">Export</button><button data-a="showLog">Log</button><button data-a="drawer">Done</button></div>
</div>
<div class="log" data-f="log"></div></div>`;
  const F = n => P.querySelector(`[data-f="${n}"]`), A = n => P.querySelector(`[data-a="${n}"]`);
  const set = (n, v) => { const e = F(n); if (e && e.textContent !== v) e.textContent = v; };
  const pct = (a, b) => Math.max(0, Math.min(100, b ? a / b * 100 : 0)).toFixed(0) + '%';
  const short = n => n == null || isNaN(n) ? '—' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : Math.abs(n) >= 1e4 ? Math.round(n / 1e3) + 'k' : Math.round(n).toLocaleString();
  let minimized = false;
  P.querySelectorAll('[data-i]').forEach(i => { i.value = S[i.dataset.i]; i.addEventListener('change', () => { S[i.dataset.i] = Math.max(0, num(i.value)); i.value = S[i.dataset.i]; save(); }); });
  A('mode').value = S.mode;
  A('mode').addEventListener('change', e => { S.mode = e.target.value; st.gstack = []; st.objective = null; st.timers = {}; st.dailiesDone = st.questsDone = 0; save(); log('Mode: ' + e.target.selectedOptions[0].text); update(); });

  function update() {
    P.classList.toggle('off', !S.on); P.classList.toggle('min', minimized);
    A('min').textContent = minimized ? '🐉' : '–';
    if (minimized) return;
    set('md', `${short(coins())} 🪙 ${short(gems())} 💎`);
    const a = activity(), p = (topText().match(/(\d+)%/) || [, 0])[1], left = lines(topBar()).find(l => / left$/.test(l));
    set('act', isIdle() ? 'Idle' : a ? nice(a.skill) + ' · ' + nice(a.item) : 'Working');
    F('actbar').style.width = isIdle() ? '0%' : p + '%';
    const m = a && measured(a.key);
    const eta = levelEta();
    set('actsub', isIdle() ? 'Nothing running' : [left, m ? short(m.xph) + ' XP/h' : '', eta ? `${eta.sk} ${eta.lvl} in ${eta.mins >= 60 ? Math.floor(eta.mins / 60) + 'h ' + (eta.mins % 60) + 'm' : eta.mins + 'm'}` : ''].filter(Boolean).join(' · '));
    set('why', st.why && S.on ? 'Why: ' + st.why.text : '');
    set('task', !S.on ? 'Paused — tap Start bot' : st.task || '…');
    const o = st.objective, q = st.qinfo;
    const showO = o && o.text && o.src !== 'xp', showQ = q && q.obj;
    F('qsec').classList.toggle('hide', !(showO || showQ));
    if (showO || showQ) {
      const src = showO ? o : { text: q.obj, done: q.done, need: q.need, src: 'quest' };
      set('qtitle', src.src === 'daily' ? 'Daily quest · 10 gems' : (q && q.title) || 'Quest');
      set('qobj', `${src.text} · ${src.done || 0} / ${src.need || '?'}`);
      F('qbar').style.width = pct(src.done, src.need);
    }
    const s = st.stats || {}, xph = rate(1), cph = rate(2);
    const mins = Math.round((now() - st.t0) / 60000);
    set('dur', mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' : mins + 'm');
    const html = `<span>XP/h</span><b>${xph == null ? '—' : short(xph)}</b><span>Levels</span><b>+${(s.lv || 0) - (s.lv0 || 0)}</b><span>Gems</span><b>+${short(s.gIn || 0)} / −${short(s.gOut || 0)}</b><span>Coins</span><b>+${short(s.cIn || 0)} / −${short(s.cOut || 0)}</b><span>Coins/h</span><b>${cph == null ? '—' : short(cph)}</b><span>Tracking</span><b>${s.src === 'game' ? 'exact' : 'from screen'}</b>`;
    const se = F('stats'); if (se.innerHTML !== html) se.innerHTML = html;
    const br = st.breakdown || {}, tot = Object.values(br).reduce((x, y) => x + y, 0);
    const COL = { quest: '#e8b83a', training: '#6fae4f', gathering: '#5b8fd1', idle: '#8a3b3b' };
    const bh = tot ? Object.entries(COL).map(([k, c]) => `<i style="width:${(100 * (br[k] || 0) / tot).toFixed(1)}%;background:${c}"></i>`).join('') : '';
    const be = F('brk'); if (be.innerHTML !== bh) be.innerHTML = bh;
    set('lg', tot ? Object.keys(COL).filter(k => br[k]).map(k => `${k[0].toUpperCase() + k.slice(1)} ${Math.round(100 * br[k] / tot)}%`).join(' · ') : '');
    const g = st.goal, have = g ? (g.cur === 'gems' ? gems() : coins()) : 0;
    F('gsec').classList.toggle('hide', !g);
    if (g) { set('goal', `${g.name} · ${short(have)} / ${short(g.price)} ${g.cur}`); F('gbar').style.width = pct(have, g.price); }
    A('on').textContent = S.on ? 'Bot ON' : 'Start bot'; A('on').className = S.on ? 'on' : 'no';
    for (const k of ['spendCoins', 'spendGems', 'earnGems', 'respectAuto', 'wake', 'showLog']) A(k).className = S[k] ? 'on' : '';
    A('skill').className = S.mode === 'grind' ? 'on' : '';
    A('drawer').className = S.drawer ? 'on' : '';
    F('drawer').classList.toggle('hide', !S.drawer); P.classList.toggle('open', !!S.drawer);
    set('gs', `Gather ${S.gatherSecs}s`);
    set('log', S.showLog ? st.logs.join('\n') : st.logs.slice(0, 2).join('\n'));
  }

  P.addEventListener('click', e => {
    const b = e.target.closest('button'); const a = b && b.dataset.a; if (!a) return;
    if (a === 'on') { S.on = !S.on; st.gstack = []; st.timers = {}; st.stuck.since = now(); st.stuck.tries = 0; }
    if (a === 'skill') { const s = openSkill(); if (s) { S.grindSkill = s; S.mode = 'grind'; A('mode').value = 'grind'; log('Grinding ' + s); } else log('Open a skill page first'); }
    if (a === 'wake') { S.wake = !S.wake; setWake(S.wake); }
    if (['spendCoins', 'spendGems', 'earnGems', 'respectAuto', 'showLog', 'drawer'].includes(a)) { S[a] = !S[a]; if (a === 'spendGems' || a === 'spendCoins') st.timers.shop = 0; }
    if (a === 'g-') S.gatherSecs = Math.max(30, S.gatherSecs - 30);
    if (a === 'g+') S.gatherSecs = Math.min(600, S.gatherSecs + 30);
    if (a === 'export') showExport();
    if (a === 'min') minimized = !minimized;
    save(); update();
  });

  const ui = setInterval(() => { try { update(); } catch (e) {} }, 1000);
  const timer = setInterval(tick, 1000);
  window.__dsb4 = {
    version: VERSION, S, st,
    toggle() { minimized = !minimized; update(); },
    stop() { clearInterval(timer); clearInterval(ui); document.removeEventListener('visibilitychange', onVis); P.remove(); style.remove(); setWake(false); delete window.__dsb4; },
    exportText
  };
  if (S.wake) setWake(true);
  sample(); update(); log('Bot ' + VERSION + ' loaded' + (gameState() ? '' : ' (stats from screen only)'));
})();
