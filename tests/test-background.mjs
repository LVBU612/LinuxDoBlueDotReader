import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../edge-extension/background.js', import.meta.url), 'utf8');

let rules = [];
let completedListener = null;
const store = { uaIndex: 0, uaCount: 0 };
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
    }
  },
  declarativeNetRequest: {
    async updateDynamicRules({ removeRuleIds, addRules }) {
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
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
};

await flush();
assert.equal(rules.length, 1);
assert.equal(rules[0].action.requestHeaders[0].header, 'user-agent');
assert.equal(rules[0].condition.urlFilter, '/topics/timings');
assert.equal(JSON.stringify(rules[0].condition.resourceTypes), JSON.stringify(['xmlhttprequest', 'ping', 'other']));
const firstUA = uaHistory.at(-1);

for (let i = 0; i < 19; i++) completedListener({ method: 'POST', statusCode: 200 });
await flush();
assert.equal(store.uaIndex, 0);
assert.equal(rules[0].action.requestHeaders[0].value, firstUA);

completedListener({ method: 'POST', statusCode: 200 });
await flush();
assert.equal(store.uaIndex, 1);
assert.notEqual(rules[0].action.requestHeaders[0].value, firstUA);
assert.equal(store.uaCount, 0);

console.log('OK: timing-only DNR rule and 20-request UA rotation');
