# 隐私说明（Privacy Policy）

**Linux.do 蓝点阅读助手（Linux.do Blue Dot Reader）** 是一个在你的浏览器本地运行的开源工具，不会收集、上传或分享任何个人数据。

## 我们收集什么

**什么都不收集。** 扩展 / 用户脚本不包含分析 SDK、埋点、广告、崩溃上报或任何远程日志，也不会向作者或第三方服务器发送任何信息。

## 数据保存在哪里

所有数据都只保存在你当前浏览器本地（页面用 `localStorage`，扩展设置用 `chrome.storage.local`），包括：

- 目标数量（默认 2000）与阅读进度；
- 当前主题与已处理楼层的标记；
- 少量运行设置（扩展版：是否开启计时请求 UA 轮换，默认关闭）。

这些数据不会离开你的设备。清除浏览器站点数据或卸载扩展即可删除。

## 网络访问

- 扩展只匹配 `https://linux.do/*` 和 `https://www.linux.do/*`，不会读取其他网站的页面或 Cookie。
- 所有网络请求都由 Linux.do 页面本身按正常使用方式发出（读取页面、加载帖子、`/unread.json`、阅读计时等）；扩展不连接任何第三方服务器。
- 授权说明：
  - `storage`：只在本地保存上述设置与进度。
  - `scripting` / `tabs`：用于在已打开的 Linux.do 页面补注入悬浮面板、提供工具栏弹窗状态。
  - `declarativeNetRequest` / `declarativeNetRequestWithHostAccess` / `webRequest`：仅在你于工具栏弹窗中手动开启「计时请求 UA 轮换」（默认关闭）后，才会为阅读计时请求（`POST /topics/timings`）添加 User-Agent 修改规则并统计请求次数；关闭时不会安装任何规则，也不处理计时请求。开启该功能属于规避站点限流，存在合规与账号风险，请自行判断（详见 README 的说明）。
  - `host_permissions`（仅 linux.do）：上述功能需要作用于 Linux.do 页面。

## 权限变更

若未来版本需要新增权限或改变数据处理方式，会在本文件与 Release 说明中明确告知。

## 联系

如有隐私相关问题，请在本仓库提交 Issue：
https://github.com/LVBU612/LinuxDoBlueDotReader/issues
