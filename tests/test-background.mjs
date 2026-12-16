import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../edge-extension/background.js', import.meta.url), 'utf8');

let rules = [];
let completedListener = null;
let storageListener = null;
const store = {};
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

const flush = async () => {
  for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve));
};

await flush();

// Default: UA rotation is off, no DNR rule is installed.
assert.equal(rules.length, 0);
for (let i = 0; i < 25; i++) completedListener({ method: 'POST', statusCode: 200 });
completedListener({ method: 'POST', statusCode: 429 });
await flush();
assert.equal(rules.length, 0);
assert.equal(store.uaIndex, undefined);
assert.equal(store.uaCount, undefined);

// Enabling the opt-in setting installs the timing-only rule.
storageListener({ uaRotate: { oldValue: false, newValue: true } }, 'local');
await flush();
assert.equal(rules.length, 1);
assert.equal(rules[0].action.requestHeaders[0].header, 'user-agent');
assert.equal(rules[0].condition.urlFilter, '/topics/timings');
assert.equal(JSON.stringify(rules[0].condition.resourceTypes), JSON.stringify(['xmlhttprequest', 'ping', 'other']));
const firstUA = uaHistory.at(-1);
assert.ok(firstUA);
assert.equal(store.uaCount, 0);

// 19 successful timings do not rotate; the 20th does.
for (let i = 0; i < 19; i++) completedListener({ method: 'POST', statusCode: 200 });
await flush();
assert.equal(store.uaIndex, 0);
assert.equal(rules[0].action.requestHeaders[0].value, firstUA);

completedListener({ method: 'POST', statusCode: 200 });
await flush();
assert.equal(store.uaIndex, 1);
assert.notEqual(rules[0].action.requestHeaders[0].value, firstUA);
assert.equal(store.uaCount, 0);

// A 429 rotates immediately.
completedListener({ method: 'POST', statusCode: 429 });
await flush();
assert.equal(store.uaIndex, 2);

// Turning it off removes the rule and stops rotating.
storageListener({ uaRotate: { oldValue: true, newValue: false } }, 'local');
await flush();
assert.equal(rules.length, 0);
assert.equal(store.uaCount, 0);
completedListener({ method: 'POST', statusCode: 200 });
completedListener({ method: 'POST', statusCode: 429 });
await flush();
assert.equal(rules.length, 0);
assert.equal(store.uaIndex, 2);

console.log('OK: UA rotation off by default, opt-in timing-only DNR rule, 20-request rotation, disable removes rule');
