# Linux.do 蓝点阅读助手

一个用于 Linux.do 的 Edge / Chrome 扩展：按站点已读标记消除未读蓝点，读完一个帖子后自动切换到下一个未读帖子，并跳过没有蓝点的楼层。主页和未读列表也会显示悬浮面板，从那里启动时会自动打开最新未读帖子。

English: **Linux.do Blue Dot Reader** — a Chromium extension (Edge / Chrome) and userscript that auto-reads unread posts, switches to new topics, refreshes the Latest page when nothing is left, and provides a floating reading dashboard.

## 从 GitHub 安装完整版（推荐）

完整版是 **Edge / Chrome 扩展**，包含全部功能，包括阅读计时请求 UA 轮换、工具栏弹窗和后台自动补注入；不需要先安装油猴脚本。Chrome 和 Edge 使用同一个扩展包。

1. 打开 [Releases](https://github.com/LVBU612/LinuxDoBlueDotReader/releases/latest)，下载 `LinuxDoBlueDotReader-1.7.0-extension.zip`。
2. 解压到一个文件夹。
3. 打开 `edge://extensions`（Edge）或 `chrome://extensions`（Chrome），开启开发人员模式，点击“加载解压缩的扩展”，选择解压出的文件夹（里面应有 `manifest.json`）。
4. 打开 Linux.do 页面，右下角会出现悬浮面板。

GreasyFork 上的[用户脚本版](https://greasyfork.org/zh-CN/scripts/610997-linux-do-%E8%93%9D%E7%82%B9%E9%98%85%E8%AF%BB%E5%8A%A9%E6%89%8B)可以在 Firefox、Chrome、Edge 等浏览器使用，但**不能自动轮换阅读计时请求的 User-Agent**（浏览器不允许用户脚本修改站点自身请求的这个请求头）。需要 UA 轮换和完整功能，请下载上面的 GitHub 扩展版。**不要同时启用用户脚本和扩展**，以免出现两个面板和重复请求。

## Edge / Chrome 扩展

在 Edge 打开 `edge://extensions`，开启“开发人员模式”，选择“加载解压缩的扩展”，指向本目录的 `edge-extension` 文件夹。刷新 Linux.do 页面后，右下角会显示面板。

> 仓库里的 `linuxdo-blue-dot-reader.user.js` 是 GreasyFork 用户脚本版（1.6.0），阅读功能和界面与扩展版同步；它没有 Edge 扩展后台的阅读计时请求 UA 轮换，也没有工具栏弹窗。不要在 Violentmonkey/Tampermonkey 和扩展中同时启用，以免出现两个面板/重复请求。

## 使用

1. 在任意 Linux.do 页面设置目标数量（默认 2000）。
2. 点击“保存目标”，再点击“开始/继续”。
3. 扩展会逐层滚动未读楼层；没有蓝点的楼层自动跳过。
4. 当前主题读完或没有蓝点可读时，自动从 `/unread.json` 选择下一个未读主题并跳转；未读列表为空时，自动打开 Linux.do 的“最新”页继续找新帖子，仍没有新帖子就每 20 秒刷新“最新”页等待。
5. 在主页、未读列表等非帖子页点击“开始 / 继续”，会从 `/unread.json` 打开最新未读帖子；没有未读时退回 `/latest.json` 的最新主题。
6. 页面刷新后会从 `localStorage` 恢复目标、进度和已完成楼层；进度是跨主题累计的。
7. 遇到 Cloudflare 挑战会暂停并提示人工完成验证；不会自动绕过 CAPTCHA。

## 面板与入口

- 浏览器工具栏的扩展图标会打开一个小弹窗，显示当前帖子状态；可以“显示悬浮面板”或刷新当前页。如果工具栏没有图标，请点地址栏右侧的“扩展”按钮，把 Linux.do 蓝点阅读助手固定到工具栏。
- 悬浮面板会注入 Linux.do 各页面（主页、未读列表、帖子页等），固定在页面右下角；宽屏/窄窗口自适应，支持折叠。帖子页显示当前楼层/已读位置，非帖子页显示全局进度，并在开始后自动查找最新未读帖子。
- 扩展安装、更新、浏览器启动、切换标签或标签加载完成时，后台会检查已打开的 Linux.do 页面并补注入面板；如果页面是在扩展更新之前打开的，刷新一次即可加载新界面。
- 当前脚本做了重复注入保护，不会因为后台补注入而出现两个面板。

## 为什么蓝点不消失：Linux.do 的 429 限流

Linux.do 的已读状态由页面向 `POST /topics/timings` 上报。短时间大量滚动、刷新或直接补报会触发服务端限流，返回：

```
HTTP 429
Slow down, you're making too many requests.
Retry-After: 84815（示例，单位秒，可能接近 24 小时）
```

本次实测显示，它**不是账号级限制**，而是和发起请求的浏览器会话/浏览器标识有关：

- 同一个 Linux.do 账号、同一台电脑（同一公网 IP）的 Edge 被 429 后，Chrome 和手机仍能正常写入已读位置（实测 Chrome 把另一个主题的 `last_read_post_number` 从 3646 推到了 3658）。
- **新开 Edge 窗口/标签页无效**：它们共享同一个浏览器会话和 User-Agent，仍然命中同一个限制。
- **换 Chrome、手机等不同浏览器/设备在本次实测可以恢复写入**。进一步在同一页面、同一组 Cookie 下实测：Chrome UA 收到 429，切到 Firefox UA 后立即返回 200，说明至少 User-Agent 是限流分组维度之一。
- 1.4.0 起，扩展利用这一点做了**仅针对阅读计时请求的 UA 轮换**：后台 Service Worker 通过 `declarativeNetRequest` 只给 `POST /topics/timings` 设置 User-Agent，页面本身和其他请求仍使用用户的正常浏览器 UA；每约 20 次成功计时请求换一个 UA，收到 429 时立即换下一个。
- 实测：在 Edge 的 Edg UA 已被 429 的会话里打开一个小主题，页面自身的阅读计时请求经后台改 UA 后被服务端接受，该主题从 `/unread.json` 未读列表消失；页面本身仍按 Edge UA 正常加载。`tests/test-background.mjs` 另外验证了规则只匹配 `/topics/timings`、第 20 次成功后确实切换 UA。
- 在触发限流的那个 Edge 会话里，F12 手动重放 `/topics/timings` 仍是同一个受限上下文；站点没有另一个可替代的「逐帖标记已读」接口。
- 429 与具体帖子无关：在同一个浏览器会话里换其他帖子也会受限，换主题不会重置限流。
- 页面上的蓝点和“跳转到您离开的地方（帖子 N）”可能先被客户端**本地**更新；服务端可能拒绝了上报。**服务端 `/unread.json` 的 `last_read_post_number` / `unread_posts` 才是真实状态**，刷新后会回到服务端状态。
- 扩展现在不再主动批量调用 `/topics/timings` 补报，只依赖页面自身的阅读上报；这样可以避免扩展主动制造额外请求。扩展自身的其它请求若收到 429，仍会显示等待时间并保存 `retryAfter`，不会并发重试或刷新后提前开始。
- **已知限制**：本版本面板上的“已消除”仍读取页面本地的已读标记；限流或上报失败时可能领先于服务端。发布前如果要严格保证“只统计服务器确认消失的蓝点”，应改为用 `/unread.json` 的 `last_read_post_number` 差值计数（当前只有 `/unread.json` 验证说明，没有改计数器）。

### 注意：UA 轮换属于规避站点限流

1.4.0 的计时请求 UA 轮换是故意绕开 Linux.do 按 UA 分组的限流，不是降低了请求频率。它能让用户留在原来的 Edge/Chrome 浏览器里继续运行，但如果要在公开仓库分发，请清楚这可能违反站点规则，也可能导致账号被进一步限制。是否把这段代码保留在公开版本，需要项目维护者自行决定；更保守的做法是只保留检测 429、等待 `Retry-After` 后自动恢复。

如果不希望启用这个轮换，可以删除 `background.js`，并从 `manifest.json` 去掉 `background`、`declarativeNetRequest`、`declarativeNetRequestWithHostAccess`、`storage`、`webRequest` 以及 `host_permissions`。

开源使用时请保留这段说明：本次 429 是浏览器会话/请求频率相关的，不是账号永久封禁；同一浏览器新窗口无效。1.4.0 默认启用计时请求 UA 轮换，但不要把它宣传成无限绕过，降低请求频率、遵守站点限制才是根本。

## 验证服务器状态

可以在浏览器打开 <https://linux.do/unread.json>，搜索当前帖子 id：

- `last_read_post_number`：服务端确认已读到的楼层。
- `unread_posts`：服务端仍认为未读的楼层数。
- `highest_post_number`：帖子最高楼。

页面本地显示已读但服务器未接受时，以这里为准。
