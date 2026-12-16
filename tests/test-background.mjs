import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../edge-extension/background.js', import.meta.url), 'utf8');

const flush = async () => {
  for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve));
};

async function boot(initialStore = {}) {
  let rules = [];
  let completedListener = null;
  let storageListener = null;
  const store = { ...initialStore };
  const uaHistory = [];

  const chrome = {
    storage: {
      local: {
        async get(defaults) {
          return { ...defaults, ...store };
        },
        async set(values) {
          Object.assign(store, values);
        }
      },
      onChanged: {
        addListener(fn) {
          storageListener = fn;
        }
      }
    },
    declarativeNetRequest: {
      async updateDynamicRules({ removeRuleIds, addRules = [] }) {
        rules = rules.filter(rule => !removeRuleIds.includes(rule.id));
        for (const rule of addRules) {
          rules.push(rule);
          uaHistory.push(rule.action.requestHeaders.find(h => h.header === 'user-agent')?.value);
        }
      }
    },
    webRequest: {
      onCompleted: {
        addListener(fn) {
          completedListener = fn;
        }
      }
    },
    scripting: {
      async executeScript() {
        return [{ result: true }];
      }
    },
    tabs: {
      async query() {
        return [];
      },
      async get() {
        return {};
      },
      async sendMessage() {},
      onUpdated: { addListener() {} },
      onActivated: { addListener() {} }
    },
    runtime: {
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: { addListener() {} }
    }
  };

  vm.runInNewContext(source, { chrome, console, Promise, setTimeout });
  await flush();

  return {
    get rules() {
      return rules;
    },
    get uaHistory() {
      return uaHistory;
    },
    get store() {
      return store;
    },
    complete(details) {
      completedListener({ method: 'POST', ...details });
    },
    changeUaRotate(value) {
      storageListener({ uaRotate: { oldValue: !value, newValue: value } }, 'local');
    }
  };
}

function assertTimingOnlyRule(rule) {
  assert.equal(rule.id, 7301);
  assert.equal(rule.action.requestHeaders[0].header, 'user-agent');
  assert.equal(rule.condition.urlFilter, '/topics/timings');
  assert.equal(JSON.stringify(rule.condition.resourceTypes), JSON.stringify(['xmlhttprequest', 'ping', 'other']));
  assert.equal(JSON.stringify(rule.condition.requestDomains), JSON.stringify(['linux.do']));
}

// 1. Fresh install: full feature set out of the box — rotation is ON by default.
{
  const env = await boot();
  assert.equal(env.rules.length, 1);
  assertTimingOnlyRule(env.rules[0]);
  const firstUA = env.uaHistory.at(-1);
  assert.ok(firstUA);

  // 19 successful timings do not rotate; the 20th does.
  for (let i = 0; i < 19; i++) env.complete({ statusCode: 200 });
  await flush();
  assert.equal(env.store.uaCount, 19);
  assert.equal(env.rules[0].action.requestHeaders[0].value, firstUA);

  env.complete({ statusCode: 200 });
  await flush();
  assert.equal(env.store.uaIndex, 1);
  assert.notEqual(env.rules[0].action.requestHeaders[0].value, firstUA);
  assert.equal(env.store.uaCount, 0);

  // A 429 rotates immediately.
  env.complete({ statusCode: 429 });
  await flush();
  assert.equal(env.store.uaIndex, 2);

  // Non-POST and non-2xx requests never count or rotate (except 429).
  env.complete({ method: 'GET', statusCode: 429 });
  env.complete({ statusCode: 500 });
  await flush();
  assert.equal(env.store.uaIndex, 2);

  // Turning it off in the popup removes the rule and stops rotating.
  env.changeUaRotate(false);
  await flush();
  assert.equal(env.rules.length, 0);
  assert.equal(env.store.uaCount, 0);
  env.complete({ statusCode: 200 });
  env.complete({ statusCode: 429 });
  await flush();
  assert.equal(env.rules.length, 0);
  assert.equal(env.store.uaIndex, 2);

  // Turning it back on re-installs the timing-only rule and resumes rotating.
  env.changeUaRotate(true);
  await flush();
  assert.equal(env.rules.length, 1);
  assertTimingOnlyRule(env.rules[0]);
  const resumedUA = env.rules[0].action.requestHeaders[0].value;
  env.complete({ statusCode: 429 });
  await flush();
  assert.equal(env.store.uaIndex, 3);
  assert.notEqual(env.rules[0].action.requestHeaders[0].value, resumedUA);
}

// 2. A saved opt-out is respected on startup: no rule, no rotation, no counting.
{
  const env = await boot({ uaRotate: false });
  assert.equal(env.rules.length, 0);
  for (let i = 0; i < 25; i++) env.complete({ statusCode: 200 });
  env.complete({ statusCode: 429 });
  await flush();
  assert.equal(env.rules.length, 0);
  assert.equal(env.store.uaCount, undefined);
  assert.equal(env.store.uaIndex, undefined);
}

console.log('OK: UA rotation ON by default, timing-only DNR rule, 20-request/429 rotation, popup opt-out and re-enable, saved opt-out respected');
