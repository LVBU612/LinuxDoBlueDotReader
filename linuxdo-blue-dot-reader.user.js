// ==UserScript==
// @name         Linux.do 蓝点阅读助手
// @namespace    linuxdo-blue-dot-reader
// @version      1.7.1
// @author       LVBU612
// @description  Linux.do 蓝点阅读助手用户脚本版：自动阅读、自动切换、未读清空后找最新。脚本版不支持计时 UA 轮换，完整 Edge/Chrome 扩展版见 GitHub。
// @match        https://linux.do/*
// @match        https://www.linux.do/*
// @run-at       document-idle
// @grant        none
// @noframes
// @license      MIT
// ==/UserScript==

// GreasyFork 用户脚本版：阅读功能与 Edge/Chrome 扩展版同步；阅读计时请求的 UA 轮换只在 Edge/Chrome 扩展版中提供。

(() => {
  'use strict';
  if (window.top !== window.self) return;

  const topicId = location.pathname.match(/^\/t\/topic\/(\d+)/)?.[1] || null;

  const GLOBAL_KEY = `ldbr:global:v1:${location.host}`;
  const LEGACY_KEY = topicId ? `ldbr:v4:${location.host}:${topicId}` : `ldbr:v4:${location.host}`;
  const PANEL_ID = 'ldbr-panel';
  if (document.getElementById(PANEL_ID) || globalThis.__ldbrContentLoaded) return;
  globalThis.__ldbrContentLoaded = true;
  const POST_SELECTOR = [
    'article[data-post-id]',
    'article[id^="post_"]',
    '.topic-post[data-post-id]',
    '.topic-post[id^="post_"]'
  ].join(',');
  const BATCH_SIZE = 100;
  const MAX_RETRIES = 6;
  const FAST_DWELL_MS = 140;
  const SLOW_DWELL_MS = 280;
  const SETTLE_MS = 700;
  const STALL_RELOAD_MS = 60000;
  const LATEST_REFRESH_MS = 20000;

  let running = false;
  let busy = false;
  let timer = 0;
  let retryCount = 0;
  let dwellMs = FAST_DWELL_MS;
  let lastProgressAt = Date.now();
  let starting = false;
  let latestRetryTimer = 0;

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const idOf = post => String(post.dataset.postId || post.id.match(/^post_(\d+)$/)?.[1] || '');
  const posts = () => [...document.querySelectorAll(POST_SELECTOR)].filter(post => idOf(post));
  const postById = id => posts().find(post => idOf(post) === String(id));
  const readState = post => post.querySelector('.read-state');
  const isUnread = post => {
    const state = readState(post);
    return !!state && !state.classList.contains('read');
  };
  const unreadIds = () => new Set(posts().filter(isUnread).map(idOf));
  const visible = el => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
  };

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch { return {}; }
  }

  function writeGlobal(next) {
    const previous = readJson(GLOBAL_KEY);
    const state = {
      target: 2000,
      done: 0,
      status: 'idle',
      topics: {},
      currentTopicId: previous.currentTopicId || topicId,
      ...previous,
      ...next,
      savedAt: Date.now(),
      host: location.host
    };
    localStorage.setItem(GLOBAL_KEY, JSON.stringify(state));
    return state;
  }

  function readMarker() {
    for (const a of document.querySelectorAll('a')) {
      const text = `${a.textContent || ''} ${a.getAttribute('title') || ''}`;
      const m = text.match(/跳转到您离开的地方[^0-9]*(\d+)/);
      if (m) return Number(m[1]);
    }
    const bodyText = document.body?.innerText || '';
    const m = bodyText.match(/跳转到您离开的地方[^0-9]*(\d+)/);
    if (m) return Number(m[1]);
    return null;
  }

  function highestPostNumber() {
    for (const a of document.querySelectorAll('a')) {
      if (!/跳转到最后一条回复/.test(a.textContent || '')) continue;
      const href = a.getAttribute('href') || '';
      const m = href.match(/\/t\/topic\/\d+\/(\d+)/);
      if (m) return Number(m[1]);
    }
    return null;
  }

  function ensureGlobal() {
    let g = readJson(GLOBAL_KEY);
    if (!g || typeof g !== 'object') g = {};
    if (!g.topics || typeof g.topics !== 'object') g.topics = {};
    let changed = false;
    if (!Number.isSafeInteger(g.target) || g.target <= 0) {
      const legacy = readJson(LEGACY_KEY);
      g.target = Number.isSafeInteger(legacy.target) && legacy.target > 0 ? legacy.target : 2000;
      changed = true;
    }
    if (!Number.isSafeInteger(g.done) || g.done < 0) {
      const legacy = readJson(LEGACY_KEY);
      g.done = Number.isSafeInteger(legacy.done) && legacy.done >= 0 ? legacy.done : 0;
      changed = true;
    }
    if (!g.status) {
      const legacy = readJson(LEGACY_KEY);
      g.status = legacy.status || 'idle';
      changed = true;
    }
    if (topicId && !g.topics[topicId]) {
      g.topics[topicId] = { creditedMarker: readMarker() ?? 0, finished: false };
      changed = true;
    }
    if (topicId && g.currentTopicId !== topicId) {
      g.currentTopicId = topicId;
      changed = true;
    }
    if (changed) g = writeGlobal(g);
    return g;
  }

  function progress() {
    const g = ensureGlobal();
    const target = Number.isSafeInteger(g.target) && g.target > 0 ? g.target : 2000;
    const done = Number.isSafeInteger(g.done) && g.done >= 0 ? g.done : 0;
    return {
      target,
      done,
      status: g.status || 'idle',
      topics: g.topics || {},
      currentTopicId: g.currentTopicId || topicId,
      raw: g
    };
  }

  function creditMarker(marker) {
    if (!topicId || !Number.isFinite(marker)) return 0;
    const g = ensureGlobal();
    const t = g.topics[topicId] || (g.topics[topicId] = { creditedMarker: marker, finished: false });
    if (marker <= (Number(t.creditedMarker) || 0)) return 0;
    const delta = marker - (Number(t.creditedMarker) || 0);
    t.creditedMarker = marker;
    const remaining = Math.max(0, g.target - g.done);
    const added = Math.min(delta, remaining);
    g.done = Math.min(g.target, g.done + added);
    if (g.done >= g.target) g.status = 'done';
    writeGlobal({ done: g.done, status: g.status, topics: g.topics });
    if (added > 0) lastProgressAt = Date.now();
    return added;
  }

  function syncProgress() {
    return creditMarker(readMarker());
  }

  function cloudflareDetected() {
    const text = `${document.title}\n${document.body?.innerText || ''}`.toLowerCase();
    return /cloudflare|just a moment|checking your browser|验证您是真人|challenge platform/.test(text) || /\/challenge(?:\/|$)/.test(location.pathname);
  }

  function findDateArea(post) {
    return post.querySelector('.post-infos') || post.querySelector(
      '.post-info.post-date, a.post-date, time, [class*="post-date"], [class*="relative-date"]'
    );
  }

  function isPostReadable(post) {
    return !!findDateArea(post) && !!readState(post);
  }

  function currentSnapshot() {
    const all = posts();
    return {
      total: all.length,
      unread: all.filter(isUnread).length,
      unreadIds: all.filter(isUnread).map(idOf),
      readStates: all.filter(post => !!readState(post)).length
    };
  }

  function panel() {
    let root = document.getElementById(PANEL_ID);
    if (root) return root;
    const style = document.createElement('style');
    style.textContent = `
      #${PANEL_ID}{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:min(380px,calc(100vw - 24px));max-height:calc(100vh - 24px);display:flex;flex-direction:column;overflow:hidden;background:linear-gradient(160deg,#172332 0%,#0e1721 100%);color:#e8f2fc;border:1px solid rgba(123,166,214,.28);border-radius:16px;box-shadow:0 22px 60px rgba(0,0,0,.58),0 2px 8px rgba(0,0,0,.35);font:13px/1.55 "Segoe UI","Microsoft YaHei",system-ui,sans-serif;color-scheme:dark;overflow-wrap:anywhere;animation:ldbr-in .16s ease-out}
      @keyframes ldbr-in{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
      #${PANEL_ID} *{box-sizing:border-box}
      #${PANEL_ID}.ldbr-collapsed{width:min(300px,calc(100vw - 24px))}
      #${PANEL_ID}.ldbr-collapsed .ldbr-body{display:none}
      #${PANEL_ID} .ldbr-header{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 14px 12px;border-bottom:1px solid rgba(255,255,255,.07);flex:0 0 auto}
      #${PANEL_ID} .ldbr-brand{display:flex;align-items:center;gap:10px;min-width:0}
      #${PANEL_ID} .ldbr-logo{width:32px;height:32px;border-radius:11px;flex:0 0 auto;background:radial-gradient(circle at 50% 50%,#93c5fd 0 31%,#2563eb 33% 100%);box-shadow:0 0 0 1px rgba(147,197,253,.35),0 0 20px rgba(59,130,246,.35)}
      #${PANEL_ID} .ldbr-titles{min-width:0}
      #${PANEL_ID} .ldbr-title{font-size:14px;font-weight:700;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #${PANEL_ID} .ldbr-subtitle{font-size:11px;color:#8fa6bd;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #${PANEL_ID} .ldbr-header-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}
      #${PANEL_ID} .ldbr-state{font-size:11px;line-height:1.2;padding:3px 8px;border-radius:999px;background:rgba(148,163,184,.14);color:#a9bbce;white-space:nowrap}
      #${PANEL_ID} .ldbr-state[data-state="running"]{background:rgba(34,197,94,.14);color:#86efac}
      #${PANEL_ID} .ldbr-state[data-state="done"]{background:rgba(59,130,246,.18);color:#93c5fd}
      #${PANEL_ID} .ldbr-state[data-state="error"]{background:rgba(248,113,113,.15);color:#fca5a5}
      #${PANEL_ID} .ldbr-icon-btn{appearance:none;border:1px solid rgba(148,163,184,.22);background:rgba(148,163,184,.08);color:#b8c9dc;width:26px;height:26px;padding:0;border-radius:8px;font:18px/1 system-ui;cursor:pointer;flex:0 0 auto}
      #${PANEL_ID} .ldbr-icon-btn:hover{background:rgba(148,163,184,.17);color:#fff}
      #${PANEL_ID} .ldbr-body{display:flex;flex-direction:column;gap:12px;padding:12px 14px 14px;overflow:auto;overscroll-behavior:contain}
      #${PANEL_ID} .ldbr-progress{background:rgba(7,13,20,.5);border:1px solid rgba(125,166,214,.16);border-radius:10px;padding:10px 11px}
      #${PANEL_ID} .ldbr-progress-line{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:7px}
      #${PANEL_ID} #ldbr-progress-main{font-size:14px;font-weight:700;color:#f2f8ff}
      #${PANEL_ID} #ldbr-percent{font-size:12px;color:#8fb4d6;font-variant-numeric:tabular-nums}
      #${PANEL_ID} .ldbr-bar{height:7px;border-radius:99px;background:#1b2b3c;overflow:hidden;margin-bottom:8px}
      #${PANEL_ID} .ldbr-bar i{display:block;height:100%;width:0;border-radius:inherit;background:linear-gradient(90deg,#2563eb,#60a5fa);box-shadow:0 0 12px rgba(59,130,246,.45);transition:width .25s ease}
      #${PANEL_ID} .ldbr-muted{font-size:12px;color:#9bb0c6;line-height:1.5}
      #${PANEL_ID} .ldbr-target-row{display:flex;align-items:center;gap:8px}
      #${PANEL_ID} .ldbr-target-row label{font-size:12px;color:#a9bbce;flex:1 1 auto}
      #${PANEL_ID} #ldbr-target{width:96px;padding:6px 8px;border:1px solid #355069;border-radius:7px;background:#0b131c;color:#e8f2fc;font:inherit;font-weight:600;text-align:center;-moz-appearance:textfield}
      #${PANEL_ID} #ldbr-target::-webkit-inner-spin-button,#${PANEL_ID} #ldbr-target::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
      #${PANEL_ID} #ldbr-target:focus{outline:2px solid #3b82f6;outline-offset:1px}
      #${PANEL_ID} .ldbr-btn{appearance:none;border:1px solid transparent;border-radius:8px;padding:8px 10px;font:inherit;font-weight:600;cursor:pointer;color:#e8f2fc;background:#223143;transition:background .15s,border-color .15s,transform .05s}
      #${PANEL_ID} .ldbr-btn:hover{background:#2a3d53}
      #${PANEL_ID} .ldbr-btn:active{transform:translateY(1px)}
      #${PANEL_ID} .ldbr-btn:focus-visible,#${PANEL_ID} .ldbr-icon-btn:focus-visible{outline:2px solid #60a5fa;outline-offset:2px}
      #${PANEL_ID} .ldbr-btn-primary{background:linear-gradient(180deg,#3b82f6,#2563eb);border-color:rgba(147,197,253,.22);box-shadow:0 6px 16px rgba(37,99,235,.28)}
      #${PANEL_ID} .ldbr-btn-primary:hover{background:linear-gradient(180deg,#4f8ff7,#2f6df0)}
      #${PANEL_ID} .ldbr-btn-secondary{background:#1b2b3c;border-color:#32485e}
      #${PANEL_ID} .ldbr-btn-ghost{background:transparent;border-color:#2c4054;color:#a9bbce}
      #${PANEL_ID} .ldbr-btn-danger{background:rgba(185,28,28,.22);border-color:rgba(248,113,113,.22);color:#fecaca}
      #${PANEL_ID} .ldbr-btn-danger:hover{background:rgba(185,28,28,.32)}
      #${PANEL_ID} .ldbr-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px}
      #${PANEL_ID} #ldbr-start,#${PANEL_ID} #ldbr-reset{grid-column:1 / -1}
      #${PANEL_ID} .ldbr-status{white-space:pre-wrap;max-height:170px;overflow:auto;color:#d6e6f7;background:rgba(7,13,20,.5);border:1px solid rgba(125,166,214,.12);border-radius:8px;padding:8px 10px;font-size:12px}
      #${PANEL_ID} .ldbr-status:empty{display:none}
      #${PANEL_ID} .ldbr-body::-webkit-scrollbar{width:8px}
      #${PANEL_ID} .ldbr-body::-webkit-scrollbar-thumb{background:#2c4054;border-radius:99px}
    `;
    document.head.appendChild(style);
    root = document.createElement('section');
    root.id = PANEL_ID;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Linux.do 蓝点阅读助手');
    root.innerHTML = `
      <header class="ldbr-header">
        <div class="ldbr-brand">
          <span class="ldbr-logo" aria-hidden="true"></span>
          <div class="ldbr-titles">
            <div class="ldbr-title">Linux.do 蓝点阅读助手</div>
            <div class="ldbr-subtitle">蓝点消失才计数 · v1.7.1</div>
          </div>
        </div>
        <div class="ldbr-header-actions">
          <span id="ldbr-state" class="ldbr-state" data-state="idle">待机</span>
          <button id="ldbr-min" class="ldbr-icon-btn" type="button" title="折叠" aria-label="折叠" aria-expanded="true">−</button>
        </div>
      </header>
      <div class="ldbr-body">
        <div id="ldbr-progress" class="ldbr-progress">
          <div class="ldbr-progress-line"><strong id="ldbr-progress-main">已消除 0 / 2000</strong><span id="ldbr-percent">0%</span></div>
          <div class="ldbr-bar"><i id="ldbr-bar"></i></div>
          <div id="ldbr-progress-sub" class="ldbr-muted">正在等待帖子加载…</div>
        </div>
        <div class="ldbr-target-row">
          <label for="ldbr-target">目标数量</label>
          <input id="ldbr-target" type="number" min="1" step="1" value="2000">
          <button id="ldbr-set" class="ldbr-btn ldbr-btn-secondary" type="button">保存</button>
        </div>
        <div class="ldbr-actions">
          <button id="ldbr-start" class="ldbr-btn ldbr-btn-primary" type="button">开始 / 继续</button>
          <button id="ldbr-stop" class="ldbr-btn ldbr-btn-secondary" type="button">停止</button>
          <button id="ldbr-diagnose" class="ldbr-btn ldbr-btn-ghost" type="button">诊断</button>
          <button id="ldbr-reset" class="ldbr-btn ldbr-btn-danger" type="button">清零</button>
        </div>
        <div id="ldbr-status" class="ldbr-status" role="status"></div>
      </div>
    `;
    document.body.appendChild(root);
    root.querySelector('#ldbr-set').onclick = () => {
      const target = Number(root.querySelector('#ldbr-target').value);
      if (!Number.isSafeInteger(target) || target <= 0) return render('目标必须是正整数');
      const g = ensureGlobal();
      writeGlobal({
        target,
        status: g.done >= target && g.status === 'done' ? 'done' : 'idle'
      });
      render(g.done >= target ? `目标已完成：${g.done}/${target}` : '目标已保存');
    };
    root.querySelector('#ldbr-start').onclick = () => start();
    root.querySelector('#ldbr-stop').onclick = () => stop();
    root.querySelector('#ldbr-diagnose').onclick = () => diagnose();
    root.querySelector('#ldbr-reset').onclick = () => reset();
    root.querySelector('#ldbr-min').onclick = () => setPanelCollapsed(!root.classList.contains('ldbr-collapsed'));
    return root;
  }

  function render(message = '') {
    const root = panel();
    const s = progress();
    const snap = currentSnapshot();
    const marker = readMarker();
    const highest = highestPostNumber();
    const percent = s.target > 0 ? Math.max(0, Math.min(100, Math.round((s.done / s.target) * 100))) : 0;
    root.querySelector('#ldbr-target').value = s.target;
    root.querySelector('#ldbr-progress-main').textContent = `已消除 ${s.done} / ${s.target}`;
    root.querySelector('#ldbr-percent').textContent = `${percent}%`;
    root.querySelector('#ldbr-bar').style.width = `${percent}%`;
    root.querySelector('#ldbr-progress-sub').textContent = topicId
      ? `当前页面 ${snap.total} 楼 · 未读蓝点 ${snap.unread}` +
        (marker ? ` · 帖子 ${topicId} 读至 ${marker}${highest ? `/${highest}` : ''}` : ` · 帖子 ${topicId}`)
      : '主页 / 未读列表等页面 · 点击“开始 / 继续”自动打开最新未读帖子';
    root.querySelector('#ldbr-start').textContent = topicId ? '开始 / 继续' : '开始 / 找最新帖子';
    const stateEl = root.querySelector('#ldbr-state');
    const labels = { running: '运行中', paused: '已停止', done: '已完成', idle: '待机', error: '异常' };
    stateEl.textContent = labels[s.status] || s.status || '待机';
    stateEl.dataset.state = s.status || 'idle';
    if (message) root.querySelector('#ldbr-status').textContent = message;
  }

  function diagnose() {
    const s = progress();
    const snap = currentSnapshot();
    const marker = readMarker();
    const highest = highestPostNumber();
    const g = s.raw;
    if (!topicId) {
      render([
        '当前页面不是帖子页',
        `状态 ${s.status}`,
        `全局进度 ${s.done}/${s.target}，当前记录帖子 ${s.currentTopicId || '无'}`,
        '点击“开始 / 继续”会从 /unread.json 打开最新未读帖子，没有未读时退回 /latest.json',
        `已知主题 ${Object.keys(g.topics || {}).length} 个，只统计消失的蓝点`
      ].join('\n'));
      return;
    }
    const topic = g.topics?.[topicId] || {};
    render([
      `主题 ${topicId}`,
      `状态 ${s.status}`,
      `全局进度 ${s.done}/${s.target}，当前帖子 ${topicId}`,
      `站点已读标记 ${marker ?? '未识别'}，最后楼层 ${highest ?? '未识别'}，本主题已计数至 ${topic.creditedMarker ?? '无'}`,
      `当前页面 ${snap.total} 楼，read-state ${snap.readStates}，未读 ${snap.unread}`,
      `已知主题 ${Object.keys(g.topics || {}).length} 个，只统计消失的蓝点`
    ].join('\n'));
  }

  function stop(message = '已停止，进度已保存') {
    running = false;
    busy = false;
    clearTimeout(timer);
    clearTimeout(latestRetryTimer);
    latestRetryTimer = 0;
    writeGlobal({ status: 'paused', topics: ensureGlobal().topics });
    render(message);
  }

  function reset() {
    stop('已清零');
    if (!topicId) {
      writeGlobal({ done: 0, status: 'idle', topics: {}, currentTopicId: null });
      render('已清零');
      return;
    }
    const marker = readMarker();
    writeGlobal({
      done: 0,
      status: 'idle',
      topics: { [topicId]: { creditedMarker: marker ?? 0, finished: false } }
    });
    render('已清零');
  }

  function topicIsComplete() {
    const marker = readMarker();
    const highest = highestPostNumber();
    return Number.isFinite(marker) && Number.isFinite(highest) && marker >= highest;
  }

  async function triggerLoadAndAdvance() {
    const before = posts().length;
    const loadButtons = [...document.querySelectorAll('button,[role="button"],a,.load-more')]
      .filter(el => {
        const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        return text.length <= 80 && /加载下方更多帖子|加载更多|更多楼层|load\s*more|more posts/i.test(text);
      });
    let clicked = false;
    for (const button of loadButtons) {
      if (visible(button)) {
        try { button.click(); clicked = true; break; } catch {}
      }
    }
    window.scrollBy({ top: Math.max(700, innerHeight * 0.88), behavior: 'auto' });
    for (let i = 0; i < (clicked ? 16 : 8); i++) {
      await sleep(250);
      if (posts().length > before) break;
    }
    return posts().length - before;
  }

  async function findNextTopic() {
    const g = ensureGlobal();
    const seenUrls = new Set();
    let url = '/unread.json';
    for (let i = 0; i < 20; i++) {
      if (seenUrls.has(url)) break;
      seenUrls.add(url);
      const res = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (!res.ok) throw new Error(`未读列表请求失败 HTTP ${res.status}`);
      const data = await res.json();
      const topics = data?.topic_list?.topics || [];
      for (const t of topics) {
        if (String(t.id) === topicId) continue;
        if (!(Number(t.unread_posts) > 0)) continue;
        if (g.topics[String(t.id)]?.finished) continue;
        return t;
      }
      const more = data?.topic_list?.more_topics_url;
      if (!more) break;
      url = String(more).replace(/^\/unread(\?|$)/, '/unread.json$1');
      if (!url.includes('.json')) url = `/unread.json?${String(more).split('?')[1] || 'page=1'}`;
    }
    return null;
  }

  async function findLatestTopic() {
    try {
      const next = await findNextTopic();
      if (next) return next;
    } catch {}
    const res = await fetch('/latest.json', { credentials: 'same-origin', headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) throw new Error(`最新列表请求失败 HTTP ${res.status}`);
    const data = await res.json();
    const topics = data?.topic_list?.topics || [];
    const g = ensureGlobal();
    return topics.find(t =>
      (Number(t.unread_posts) > 0 || Number(t.unread) > 0 || t.last_read_post_number == null) &&
      !g.topics[String(t.id)]?.finished
    ) || null;
  }

  function navigateToTopic(next) {
    const current = ensureGlobal();
    const nextId = String(next.id);
    const marker = Number(next.last_read_post_number) || 0;
    const previous = current.topics[nextId];
    current.topics[nextId] = {
      ...(previous || {}),
      creditedMarker: Math.max(Number(previous?.creditedMarker) || 0, marker),
      finished: false
    };
    writeGlobal({
      currentTopicId: nextId,
      status: 'running',
      topics: current.topics
    });
    running = false;
    busy = false;
    clearTimeout(timer);
    clearTimeout(latestRetryTimer);
    latestRetryTimer = 0;
    const startAt = Math.max(1, marker);
    location.href = `/t/topic/${nextId}/${startAt}`;
  }

  function scheduleLatestRefresh() {
    if (latestRetryTimer) return;
    const s = progress();
    if (s.status !== 'running' || s.done >= s.target) return;
    const seconds = Math.round(LATEST_REFRESH_MS / 1000);
    render(`当前没有未读帖子，${seconds} 秒后刷新“最新”页面继续寻找…`);
    latestRetryTimer = setTimeout(() => {
      latestRetryTimer = 0;
      const current = progress();
      if (current.status !== 'running' || current.done >= current.target) return;
      location.reload();
    }, LATEST_REFRESH_MS);
  }

  function waitForLatest() {
    const s = progress();
    if (s.status !== 'running' || s.done >= s.target) return;
    if (location.pathname === '/latest' || location.pathname === '/latest/') {
      scheduleLatestRefresh();
      return;
    }
    writeGlobal({ status: 'running', topics: ensureGlobal().topics });
    render('未读列表已空，正在打开 Linux.do“最新”页面寻找新帖子…');
    location.href = '/latest';
  }

  async function finishCurrentTopic() {
    if (syncProgress() > 0) render();
    const g = ensureGlobal();
    if (g.done >= g.target) return finishDone();
    g.topics[topicId] = { ...(g.topics[topicId] || {}), finished: true };
    writeGlobal({ topics: g.topics, status: 'running' });
    render('当前帖子蓝点已清空，正在切换到下一个未读帖子…');
    await sleep(1000);
    let next;
    try {
      next = await findLatestTopic();
    } catch (error) {
      stop(`切换帖子失败：${error.message}`);
      return;
    }
    if (!next) {
      waitForLatest();
      return;
    }
    render(`切换到帖子 ${next.id}：${next.title || ''}`);
    navigateToTopic(next);
  }

  function finishDone() {
    running = false;
    busy = false;
    clearTimeout(timer);
    clearTimeout(latestRetryTimer);
    latestRetryTimer = 0;
    const g = ensureGlobal();
    writeGlobal({ status: 'done', done: Math.min(g.target, Math.max(g.done, g.target)), topics: g.topics });
    render(`已完成：${Math.min(g.target, Math.max(g.done, g.target))}/${g.target}`);
  }

  async function readBatch() {
    if (cloudflareDetected()) throw new Error('检测到 Cloudflare 挑战页，需要用户完成验证后再继续');
    await sleep(0);
    let totalAdded = syncProgress();
    if (totalAdded > 0) render();
    const g = ensureGlobal();
    if (g.done >= g.target) {
      finishDone();
      return totalAdded;
    }
    if (topicIsComplete()) return totalAdded;

    const candidates = posts().filter(post => isUnread(post));
    if (!candidates.length) {
      const before = posts().length;
      await triggerLoadAndAdvance();
      totalAdded += syncProgress();
      if (totalAdded > 0) render();
      if (topicIsComplete()) return totalAdded;
      if (!unreadIds().size && posts().length === before) {
        await sleep(1200);
        const beforeSecond = posts().length;
        await triggerLoadAndAdvance();
        totalAdded += syncProgress();
        if (totalAdded > 0) render();
        if (topicIsComplete()) return totalAdded;
        if (!unreadIds().size && posts().length === beforeSecond) {
          const exhausted = new Error('当前页面没有可继续消除的未读蓝点');
          exhausted.code = 'NO_UNREAD';
          throw exhausted;
        }
      }
      return totalAdded;
    }

    const batch = candidates.slice(0, BATCH_SIZE);
    for (const post of batch) {
      if (!running) return totalAdded;
      const id = idOf(post);
      if (!id || !isUnread(post)) continue;
      post.scrollIntoView({ behavior: 'auto', block: 'center' });
      await sleep(dwellMs);
      totalAdded += syncProgress();
      if (!running) return totalAdded;
      const current = ensureGlobal();
      if (current.done >= current.target) {
        finishDone();
        return totalAdded;
      }
      if (topicIsComplete()) return totalAdded;
    }
    await sleep(SETTLE_MS);
    totalAdded += syncProgress();
    const next = progress();
    render(`本批候选 ${batch.length}，本批消除 ${totalAdded}，当前 ${next.done}/${next.target}`);
    if (next.done >= next.target) {
      finishDone();
      return totalAdded;
    }
    return totalAdded;
  }

  async function loop() {
    if (!running || busy) return;
    busy = true;
    try {
      const added = await readBatch();
      if (added > 0) {
        lastProgressAt = Date.now();
        retryCount = 0;
        dwellMs = FAST_DWELL_MS;
      }
      const g = ensureGlobal();
      if (g.done >= g.target) { finishDone(); return; }
      if (topicIsComplete()) { await finishCurrentTopic(); return; }
      if (Date.now() - lastProgressAt >= STALL_RELOAD_MS) {
        render('超过 60 秒没有蓝点消失，自动刷新页面后继续');
        writeGlobal({ status: 'running', topics: ensureGlobal().topics });
        running = false;
        busy = false;
        clearTimeout(timer);
        await sleep(800);
        try { location.reload(); } catch {}
        return;
      }
      if (added === 0 && retryCount > 0) dwellMs = SLOW_DWELL_MS;
    } catch (error) {
      if (error.code === 'NO_UNREAD') {
        await finishCurrentTopic();
        return;
      }
      retryCount += 1;
      if (/Cloudflare|挑战页/.test(error.message)) {
        stop(error.message + '；不要自动绕过 CAPTCHA，请完成验证后点击“开始/继续”');
      } else if (error.status === 429 || /HTTP 429/.test(error.message)) {
        const waitSeconds = Math.max(60, Number(error.waitSeconds) || 0);
        retryCount = 0;
        lastProgressAt = Date.now();
        const retryAt = Date.now() + waitSeconds * 1000;
        render(
          `站点限流，等待约 ${Math.round(waitSeconds)} 秒后自动继续：${error.message}\n` +
          `同一浏览器的新窗口/标签页共享会话，通常无效；换不同浏览器/设备或 User-Agent 可能恢复，但不保证。`
        );
        writeGlobal({ status: 'running', retryAfter: retryAt, topics: ensureGlobal().topics });
        await sleep(waitSeconds * 1000);
      } else if (retryCount > MAX_RETRIES) {
        stop(`无法自动恢复：${error.message}`);
        writeGlobal({ status: 'error', error: error.message, topics: ensureGlobal().topics });
      } else {
        dwellMs = SLOW_DWELL_MS;
        render(`第 ${retryCount}/${MAX_RETRIES} 次重试：${error.message}`);
        if (retryCount === MAX_RETRIES) {
          writeGlobal({ status: 'running', topics: ensureGlobal().topics });
          running = false;
          busy = false;
          clearTimeout(timer);
          await sleep(800);
          try { location.reload(); } catch {}
          return;
        }
      }
    } finally {
      busy = false;
    }
    if (running) timer = setTimeout(loop, 180);
  }

  async function startFromList() {
    if (starting) return;
    starting = true;
    try {
      const s = progress();
      if (s.done >= s.target) {
        finishDone();
        return;
      }
      const retryAt = Number(s.raw.retryAfter) || 0;
      if (retryAt > Date.now()) {
        render(`站点限流中，需等到 ${new Date(retryAt).toLocaleString()} 后再继续；同一浏览器新窗口通常无效`);
        return;
      }
      if (cloudflareDetected()) {
        render('检测到 Cloudflare 挑战，请先完成验证后再开始');
        return;
      }
      writeGlobal({ status: 'running', topics: ensureGlobal().topics });
      render('正在寻找最新未读帖子…');
      const next = await findLatestTopic();
      if (!next) {
        waitForLatest();
        return;
      }
      const latest = progress();
      if (latest.status !== 'running' || latest.done >= latest.target) return;
      render(`正在打开帖子 ${next.id}：${next.title || ''}`);
      navigateToTopic(next);
    } catch (error) {
      stop(`打开最新帖子失败：${error.message}`);
    } finally {
      starting = false;
    }
  }

  function start() {
    if (!topicId) return startFromList();
    if (!posts().length) return render('未找到楼层，请确认当前是帖子页');
    if (!posts().some(isPostReadable)) return render('无法识别楼层阅读标记，已停止以避免误计数');
    const s = progress();
    if (s.done >= s.target) return finishDone();
    const retryAt = Number(s.raw.retryAfter) || 0;
    if (retryAt > Date.now()) {
      return render(`站点限流中，需等到 ${new Date(retryAt).toLocaleString()} 后再继续；同一浏览器新窗口通常无效`);
    }
    if (cloudflareDetected()) return render('检测到 Cloudflare 挑战，请先完成验证后再开始');
    running = true;
    busy = false;
    retryCount = 0;
    dwellMs = FAST_DWELL_MS;
    lastProgressAt = Date.now();
    const g = ensureGlobal();
    writeGlobal({ status: 'running', currentTopicId: topicId, topics: g.topics });
    render('已开始：按站点已读标记统计消失的蓝点');
    loop();
  }

  window.addEventListener('beforeunload', () => {
    if (running) writeGlobal({ status: 'running', topics: ensureGlobal().topics });
  });

  ensureGlobal();
  syncProgress();
  render();

  let autoStartTries = 0;
  let autoStartTimer = 0;
  function maybeAutoStart() {
    const g = progress();
    if (g.status !== 'running' || g.done >= g.target) return;
    const retryAt = Number(g.raw.retryAfter) || 0;
    if (retryAt > Date.now()) {
      render(`Linux.do 限流中，预计 ${new Date(retryAt).toLocaleString()} 后自动继续；同一浏览器新窗口通常无效`);
      clearTimeout(autoStartTimer);
      autoStartTimer = setTimeout(maybeAutoStart, Math.min(retryAt - Date.now() + 1000, 2147483647));
      return;
    }
    if (!topicId) {
      if (!starting && g.status === 'running') {
        clearTimeout(autoStartTimer);
        startFromList();
      }
      return;
    }
    if (!running && posts().length && posts().some(isPostReadable)) {
      start();
      return;
    }
    if (autoStartTries++ < 120) {
      clearTimeout(autoStartTimer);
      autoStartTimer = setTimeout(maybeAutoStart, 1500);
    }
  }
  autoStartTimer = setTimeout(maybeAutoStart, 1200);

  function setPanelCollapsed(collapsed) {
    const root = panel();
    root.classList.toggle('ldbr-collapsed', collapsed);
    const button = root.querySelector('#ldbr-min');
    if (!button) return;
    button.textContent = collapsed ? '+' : '−';
    button.title = collapsed ? '展开' : '折叠';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-expanded', String(!collapsed));
  }

  function showPanel() {
    setPanelCollapsed(false);
    render();
  }

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message?.type === 'ldbr-show-panel') {
        showPanel();
        return;
      }
      if (message?.type === 'ldbr-get-status') {
        const s = progress();
        const snap = currentSnapshot();
        sendResponse({
          ok: true,
          topicId,
          status: s.status,
          done: s.done,
          target: s.target,
          unread: snap.unread,
          currentPosts: snap.total,
          marker: readMarker(),
          highest: highestPostNumber()
        });
        return true;
      }
    });
  }
})();
