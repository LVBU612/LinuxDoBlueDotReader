// Rotation of the User-Agent sent with Discourse's read-timing requests.
// Enabled by default (full feature set out of the box); users can turn it off in the
// toolbar popup. The page itself always keeps the browser's own UA.

const RULE_ID = 7301;
const ROTATE_AFTER = 20;
const TIMING_URLS = [
  'https://linux.do/topics/timings*',
  'https://www.linux.do/topics/timings*'
];

function buildUserAgents() {
  const list = [];
  const add = ua => {
    if (!list.includes(ua)) list.push(ua);
  };

  for (let v = 134; v >= 80; v--) {
    add(`Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`);
    add(`Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`);
    add(`Mozilla/5.0 (X11; Linux x86_64; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`);
  }

  for (let v = 157; v >= 80; v--) {
    add(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36`);
    add(`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36`);
    add(`Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36`);
    add(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36 Edg/${v}.0.0.0`);
    add(`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Safari/537.36 Edg/${v}.0.0.0`);
  }

  for (let v = 21; v >= 14; v--) {
    for (let minor = 6; minor >= 0; minor--) {
      add(`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v}.${minor} Safari/605.1.15`);
    }
  }

  return list;
}

const USER_AGENTS = buildUserAgents();
const DEFAULTS = { uaRotate: true, uaIndex: 0, uaCount: 0 };
let state = { ...DEFAULTS };
let chain = Promise.resolve();

function userAgentFor(index) {
  return USER_AGENTS[index % USER_AGENTS.length];
}

async function installRule(ua) {
  const update = { removeRuleIds: [RULE_ID] };
  if (ua) {
    update.addRules = [
      {
        id: RULE_ID,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [
            { header: 'user-agent', operation: 'set', value: ua }
          ]
        },
        condition: {
          requestDomains: ['linux.do'],
          urlFilter: '/topics/timings',
          resourceTypes: ['xmlhttprequest', 'ping', 'other']
        }
      }
    ];
  }
  await chrome.declarativeNetRequest.updateDynamicRules(update);
}

function syncRule() {
  return installRule(state.uaRotate ? userAgentFor(state.uaIndex) : null);
}

const ready = (async () => {
  const saved = await chrome.storage.local.get(DEFAULTS);
  state.uaRotate = saved.uaRotate !== false;
  state.uaIndex = Math.max(0, Number(saved.uaIndex) || 0);
  state.uaCount = Math.max(0, Number(saved.uaCount) || 0);
  await syncRule();
})();
chain = chain.then(() => ready).catch(error => console.error('[ldbr] UA init error', error));

async function rotate(reason) {
  if (!state.uaRotate) return;
  state.uaIndex = (state.uaIndex + 1) % USER_AGENTS.length;
  state.uaCount = 0;
  await chrome.storage.local.set({ uaIndex: state.uaIndex, uaCount: state.uaCount });
  await installRule(userAgentFor(state.uaIndex));
  console.log(`[ldbr] rotated timing UA (${reason}) to index ${state.uaIndex}`);
}

function handleCompleted(details) {
  if (details.method !== 'POST' || !state.uaRotate) return;
  chain = chain
    .then(async () => {
      if (details.statusCode === 429) {
        await rotate('429');
        return;
      }
      if (details.statusCode < 200 || details.statusCode >= 300) return;
      state.uaCount += 1;
      if (state.uaCount >= ROTATE_AFTER) {
        await rotate('count');
      } else {
        await chrome.storage.local.set({ uaCount: state.uaCount });
      }
    })
    .catch(error => console.error('[ldbr] UA rotation error', error));
}

chrome.webRequest.onCompleted.addListener(handleCompleted, { urls: TIMING_URLS });

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes.uaRotate) return;
  state.uaRotate = changes.uaRotate.newValue === true;
  state.uaCount = 0;
  chain = chain
    .then(async () => {
      await chrome.storage.local.set({ uaIndex: state.uaIndex, uaCount: 0 });
      await syncRule();
      console.log(`[ldbr] timing UA rotation ${state.uaRotate ? 'enabled' : 'disabled'}`);
    })
    .catch(error => console.error('[ldbr] UA setting error', error));
});

chrome.runtime.onInstalled.addListener(() => {
  chain = chain.then(() => syncRule()).catch(console.error);
  injectOpenTopicTabs();
});
chrome.runtime.onStartup.addListener(() => {
  chain = chain.then(() => syncRule()).catch(console.error);
  setTimeout(injectOpenTopicTabs, 1500);
});

function isLinuxDoUrl(url) {
  return /^https:\/\/(www\.)?linux\.do\//.test(url || '');
}

async function ensurePanel(tabId) {
  if (!Number.isInteger(tabId)) return;
  try {
    const [check] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: () => !!document.getElementById('ldbr-panel')
    });
    if (!check?.result) {
      await chrome.scripting.executeScript({
        target: { tabId, frameIds: [0] },
        files: ['content.js']
      });
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    await chrome.tabs.sendMessage(tabId, { type: 'ldbr-show-panel' }, { frameId: 0 }).catch(() => {});
  } catch (error) {
    console.debug('[ldbr] ensure panel skipped', error);
  }
}

async function injectOpenTopicTabs() {
  try {
    const tabs = await chrome.tabs.query({
      url: ['https://linux.do/*', 'https://www.linux.do/*']
    });
    for (const tab of tabs) {
      if (tab.id) await ensurePanel(tab.id);
    }
  } catch (error) {
    console.debug('[ldbr] inject open tabs failed', error);
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && isLinuxDoUrl(tab.url)) {
    ensurePanel(tabId);
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (isLinuxDoUrl(tab.url)) await ensurePanel(tabId);
  } catch {}
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== 'ldbr-ensure-panel') return;
  ensurePanel(message.tabId)
    .then(() => sendResponse({ ok: true }))
    .catch(error => sendResponse({ ok: false, error: String(error) }));
  return true;
});
