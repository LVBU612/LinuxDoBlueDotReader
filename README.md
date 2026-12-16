# Linux.do 蓝点阅读助手

**自动阅读 · 自动切换 · 悬浮面板** —— 让 Linux.do 的未读蓝点自己消失。

一个开源的 Linux.do 阅读增强工具，提供 **Edge / Chrome 扩展版** 和 **用户脚本版（Firefox 等）** 两种形态：按站点已读标记自动滚动楼层、跳过没有蓝点的楼层，当前帖读完自动切换到下一个未读主题；未读清空时还会自动去「最新」页等待新帖。

[![GitHub Release](https://img.shields.io/github/v/release/LVBU612/LinuxDoBlueDotReader?label=release)](https://github.com/LVBU612/LinuxDoBlueDotReader/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![GreasyFork](https://img.shields.io/badge/GreasyFork-1.7.1-670000.svg)](https://greasyfork.org/zh-CN/scripts/610997-linux-do-%E8%93%9D%E7%82%B9%E9%98%85%E8%AF%BB%E5%8A%A9%E6%89%8B)

> **English**: Linux.do Blue Dot Reader — an open-source (MIT) Edge / Chrome extension and userscript that auto-reads unread posts, skips read floors, jumps to the next unread topic, and shows a floating reading dashboard.

---

## ✨ 功能亮点

- **自动阅读 / 自动切换**：逐层滚动未读楼层，没有蓝点的楼层自动跳过；当前帖读完或没有蓝点可读时，自动从 `/unread.json` 选择下一个未读主题并跳转；未读列表为空时自动打开「最新」页，没有新帖就每 20 秒刷新等待。
- **从任何页面开始**：在主页、未读列表、最新页点「开始 / 继续」，自动打开最新未读帖子（没有未读时退回最新主题）。
- **悬浮阅读面板**：固定在页面右下角，显示当前楼层、进度条、状态标签；深色样式、可折叠、窄窗口自适应；进度跨主题累计并保存在本地，刷新后自动恢复。
- **工具栏弹窗**（扩展版）：点工具栏图标可查看当前状态、显示 / 隐藏悬浮面板、刷新当前页，并可随时关闭 / 重新开启「计时请求 UA 轮换」（默认开启）。
- **只统计真正消失的蓝点**：基于站点已读标记，不把原本已读的楼层算作进度。
- **遇限流会等待，不硬刷**：长时间没有进度会自动刷新；收到 429 会暂停并等待 `Retry-After`；遇到 Cloudflare 验证会停下提示人工完成，不会自动绕过 CAPTCHA。
- **不收集任何数据**：只在 Linux.do 域名下工作，没有统计、埋点或数据上传，详见 [隐私说明](PRIVACY.md)。

---

## 📦 安装（所有人适用）

### 方式一：Edge / Chrome 扩展版（推荐，功能最全）

适用于 Microsoft Edge、Google Chrome 及其他 Chromium 内核浏览器。

> 扩展目前通过 GitHub Releases 分发，尚未上架扩展商店，因此需要打开「开发人员模式」加载解压后的扩展。项目完全开源（MIT），你可以先审查代码再安装。

1. 打开 **[最新 Release](https://github.com/LVBU612/LinuxDoBlueDotReader/releases/latest)**，在 **Assets** 里下载 `LinuxDoBlueDotReader-版本号-extension.zip`。
2. 把它解压到一个固定文件夹（之后不要删除或移动）。
3. 打开扩展管理页：
   - **Edge**：地址栏输入 `edge://extensions` 回车
   - **Chrome**：地址栏输入 `chrome://extensions` 回车
4. 打开页面上的 **开发人员模式 / 开发者模式** 开关。
5. 点击 **加载解压缩的扩展**，选择第 2 步解压出来的文件夹（文件夹里应该能直接看到 `manifest.json`）。
6. 打开 [linux.do](https://linux.do/) ，页面右下角出现悬浮面板即安装成功。
   - 如果工具栏没有图标：点地址栏右侧的「扩展」按钮（拼图图标），把「Linux.do 蓝点阅读助手」固定到工具栏。

### 方式二：用户脚本版（Firefox 及其他浏览器）

1. 先安装脚本管理器扩展：**Tampermonkey** 或 **Violentmonkey**（Firefox、Chrome、Edge 等均可）。
2. 前往 GreasyFork 安装：**[Linux.do 蓝点阅读助手](https://greasyfork.org/zh-CN/scripts/610997-linux-do-%E8%93%9D%E7%82%B9%E9%98%85%E8%AF%BB%E5%8A%A9%E6%89%8B)**。
3. 打开 [linux.do](https://linux.do/) ，右下角出现悬浮面板即安装成功。

> **两种方式二选一即可，不要同时启用用户脚本和扩展**，否则会出现两个面板和重复请求。
> 用户脚本版包含完整的阅读功能，但没有工具栏弹窗、后台自动补注入，也不包含阅读计时请求的 User-Agent 轮换（浏览器的用户脚本无法修改站点自身请求的请求头）。扩展版默认开启 UA 轮换，并提供完整的工具栏弹窗与后台补注入，想要全部能力请使用扩展版。

---

## 🚀 使用

1. 打开 Linux.do 任意页面，右下角会显示悬浮面板。
2. 设置目标数量（默认 2000），点「保存目标」。
3. 点「开始 / 继续」：
   - 在帖子页：从当前位置继续向下阅读；
   - 在主页 / 未读列表 / 最新页：自动找到最新未读帖子并打开。
4. 读完当前帖会自动跳到下一个未读帖；进度保存在本地，刷新页面或重开浏览器后可以接着来。

---

## ❓ 常见问题

### 蓝点为什么没有消失？—— Linux.do 的 429 限流

Linux.do 的已读状态由页面向 `POST /topics/timings` 上报。短时间大量滚动、刷新会触发服务端限流：

```
HTTP 429
Slow down, you're making too many requests.
Retry-After: 84815（示例，单位秒，可能接近 24 小时）
```

- 这是**浏览器会话 / 请求频率**相关的限制，**不代表账号被封**；同一账号换一个浏览器或设备通常仍可正常上报。
- 收到 429 时最有效的做法是**等待 `Retry-After` 指示的时间并放慢阅读速度**；扩展收到 429 会自动暂停，不会并发重试。
- 页面上的蓝点和「跳转到您离开的地方」可能先被客户端本地更新，真实状态以 `https://linux.do/unread.json` 中该帖的 `last_read_post_number` / `unread_posts` 为准。

### 关于 UA 轮换（默认开启，请务必阅读）

从 1.4.0 起，**扩展版**会在阅读计时请求（仅 `POST /topics/timings`）上轮换 User-Agent，用于避开按 UA 分组的限流；1.7.2 起该功能**默认开启**，让所有用户开箱即用完整能力，同时在工具栏弹窗提供了开关，可随时自行关闭。这样做并没有降低请求频率，**属于规避站点限流机制，可能不符合 Linux.do 的站点规则，也可能导致账号被进一步限制**。是否使用请自行判断并遵守站点规则，项目不对使用后果负责。用户脚本版不包含此功能。

- **默认状态**：开启。安装后即对 `POST /topics/timings` 轮换 UA；页面本身及其他请求不受影响。
- **如何关闭**：点击工具栏图标，取消勾选「计时请求轮换 User-Agent」即可立即生效——扩展会移除请求头规则并停止轮换，计时请求恢复浏览器原本的 User-Agent，无需卸载或重新加载；重新勾选即可再次开启。
- 如收到 429，最稳妥的做法仍是等待 `Retry-After` 指示的时间并放慢阅读节奏。

### 扩展申请了哪些权限？会收集数据吗？

- `host_permissions` 只包含 `https://linux.do/*` 和 `https://www.linux.do/*`，不访问其他网站。
- `storage`：仅用于本地保存设置与阅读进度。
- `declarativeNetRequest` / `webRequest`：用于对 `POST /topics/timings` 修改并观察请求头，实现「计时请求 UA 轮换」（默认开启，可在工具栏弹窗中随时关闭；关闭后不生效）。
- `scripting` / `tabs`：用于在已打开的 Linux.do 页面补注入悬浮面板、提供工具栏弹窗状态。
- 项目不包含统计、埋点或任何数据上传。

### 遇到问题 / 想参与改进

- 有 Bug 或想要新功能：请到 [Issues](https://github.com/LVBU612/LinuxDoBlueDotReader/issues) 提交，附上浏览器版本、扩展 / 脚本版本和复现步骤（**请勿粘贴 Cookie、Token 等敏感信息**）。
- 使用交流：欢迎在 Linux.do 相关帖子下反馈。

---

## 🛠 源码与目录结构

完整源码就在本仓库中，每个 Release 也附带 `LinuxDoBlueDotReader-版本号-source.zip` 打包副本：

```
edge-extension/                   Edge / Chrome 扩展（Manifest V3）
  ├─ manifest.json
  ├─ background.js                后台：计时 UA 轮换（默认开启，可关闭）、补注入、工具栏弹窗
  ├─ content.js                   内容脚本：阅读逻辑与悬浮面板
  ├─ popup.html / popup.css / popup.js   工具栏弹窗：状态、显示面板、刷新、UA 轮换开关
  └─ icons/                       工具栏与扩展图标（16 / 32 / 48 / 128）
linuxdo-blue-dot-reader.user.js   用户脚本版（GreasyFork）
tests/test-background.mjs         后台逻辑测试：node tests/test-background.mjs
README.md / GREASYFORK.md / PRIVACY.md / LICENSE (MIT)
```

想自行构建扩展：直接加载本仓库中的 `edge-extension/` 文件夹即可（无需先解压 Release 压缩包）。

---

## 📄 许可证

[MIT License](LICENSE) © 2026 LVBU612
