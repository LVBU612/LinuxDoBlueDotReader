const isLinuxDoUrl = url => /^https:\/\/(www\.)?linux\.do\//.test(url || '');

const stateDot = document.querySelector('#stateDot');
const stateTitle = document.querySelector('#stateTitle');
const detail = document.querySelector('#detail');
const showPanel = document.querySelector('#showPanel');
const refreshPage = document.querySelector('#refreshPage');

const uaRotate = document.querySelector('#uaRotate');
const uaRotateState = document.querySelector('#uaRotateState');

function renderUaOption(enabled) {
  uaRotate.checked = enabled;
  uaRotateState.dataset.on = enabled ? 'true' : 'false';
  uaRotateState.textContent = enabled
    ? '当前：已开启（默认，仅对阅读计时请求轮换 User-Agent，请遵守站点规则）'
    : '当前：已关闭（使用浏览器原本的 User-Agent）';
}

async function initSettings() {
  const saved = await chrome.storage.local.get({ uaRotate: true });
  renderUaOption(saved.uaRotate !== false);
  uaRotate.addEventListener('change', async () => {
    const enabled = uaRotate.checked;
    uaRotate.disabled = true;
    try {
      await chrome.storage.local.set({ uaRotate: enabled, uaIndex: 0, uaCount: 0 });
      renderUaOption(enabled);
    } catch (error) {
      renderUaOption(!enabled);
      uaRotateState.textContent = '保存失败：' + error;
    } finally {
      uaRotate.disabled = false;
    }
  });
}

initSettings().catch(error => {
  uaRotate.disabled = true;
  uaRotateState.textContent = '读取设置失败：' + error;
});

function setStatus(state, title, text) {
  stateDot.dataset.state = state;
  stateTitle.textContent = title;
  detail.textContent = text || '';
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function init() {
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url) {
    setStatus('error', '没有活动标签页', '请先打开 Linux.do 页面。');
    showPanel.disabled = true;
    refreshPage.disabled = true;
    return;
  }

  refreshPage.addEventListener('click', async () => {
    await chrome.tabs.reload(tab.id);
    window.close();
  });

  if (!isLinuxDoUrl(tab.url)) {
    setStatus('idle', '当前不是 Linux.do 页面', '请打开 Linux.do 页面，悬浮面板会出现在页面右下角。');
    showPanel.disabled = true;
    return;
  }

  let current = null;
  try {
    current = await chrome.tabs.sendMessage(tab.id, { type: 'ldbr-get-status' }, { frameId: 0 });
  } catch {}

  if (current?.ok) {
    const state = current.status || 'idle';
    const labels = { running: '运行中', paused: '已停止', done: '已完成', idle: '待机', error: '异常' };
    const progress = `已消除 ${current.done} / ${current.target}  ·  本页未读 ${current.unread}`;
    const topic = current.topicId
      ? (current.marker ? `\n帖子 ${current.topicId} 读至 ${current.marker}${current.highest ? `/${current.highest}` : ''}` : `\n帖子 ${current.topicId}`)
      : '\n主页 / 列表页：点击悬浮面板的“开始 / 继续”会自动打开最新未读帖子。';
    setStatus(state, `悬浮面板已连接 · ${labels[state] || state}`, progress + topic);
    showPanel.textContent = '显示悬浮面板';
  } else {
    setStatus('error', '当前页面还没有悬浮面板', '可能是页面在扩展更新前打开的；可以注入面板，或先刷新当前页。');
    showPanel.textContent = '注入悬浮面板';
  }

  showPanel.addEventListener('click', async () => {
    showPanel.disabled = true;
    const result = await chrome.runtime.sendMessage({ type: 'ldbr-ensure-panel', tabId: tab.id }).catch(error => ({ ok: false, error: String(error) }));
    if (result?.ok) {
      window.close();
    } else {
      showPanel.disabled = false;
      setStatus('error', '注入失败', '可以点击“刷新当前页”后重试。');
    }
  });
}

init().catch(error => {
  setStatus('error', '检查页面失败', String(error));
  showPanel.disabled = true;
  refreshPage.disabled = true;
});
