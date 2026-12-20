# orca_skin · 《欲色浸染 · 七罪魔女圣堂版》

给 [Orca](https://github.com/) 桌面端（Electron）做的一款非侵入式 **CDP 注入**主题皮肤：
七大罪 · 七位魔族意象级魔女群像壁纸 + 现代克制的暗红磨砂玻璃 UI。

> 不修改 `app.asar`，不碰 Orca 安装文件，不写注册表 —— 只在 Orca 带 `--remote-debugging-port` 启动时，
> 通过 Chrome DevTools Protocol 往渲染进程注入一层样式与壁纸；`--remove` 可无损卸载。

## 特性

- **美术**：写实暗黑电影质感 · 深绯红宫调的哥特圣殿阶梯群像 —— 七位各自成席的罪印魔女
  （傲慢金羽王冠 / 色欲绯红玫瑰 / 暴怒余烬火幕 / 贪婪契约金链 / 暴食紫焰圣杯 / 嫉妒幽绿迷雾 / 怠惰弯月睡纱），
  无光环、无月亮、无彩色发光雾，与黑红 UI 同色系。
- **现代磨砂玻璃**：无框悬浮磨砂顶栏 + 三阶通透梯度（侧栏轻透 → 正文柔雾 → 输入坞/气泡收实），
  低模糊（3–11px）+ 镜面高光细边 + 微粒蚀刻；对比度 ≥ AA。
- **开箱即用**：默认「色欲」那套绯红 × 暗金配色，没有任何切换按钮/DOM 控件要你折腾。
- **明暗同源**：补齐 Orca 语义令牌（`--sidebar` / `--worktree-sidebar` / `--shell-frame` /
  `--app-canvas` / `--tab-active` / `--panel-surface` / `--dialog-surface` / `--floating-surface` 等）
  与真实类名（`.app-shell-frame`、`[data-workspace-shell-content]`、`.pane-card`、`.bg-chat-canvas`、
  `.bg-chat-pane`、`.bg-sidebar`、`.bg-worktree-sidebar`、`.titlebar-left`、`.bg-shell-frame`），
  浅色 / 深色主题都能正确透出壁纸。
- **零依赖**：`inject.mjs` 只用 Node.js 22+ 原生的 `fetch` 与 `WebSocket`。

## 目录

| 路径 | 说明 |
|---|---|
| `theme.css` | 皮肤样式本体（约 21KB） |
| `inject.mjs` | 零依赖 CDP 注入器（注入 / `--status` / `--watch` / `--remove` / `--sin=`） |
| `manifest.json` | 主题元数据、七位魔女色板、素材清单 |
| `preview.html` | 独立静态预览页（浏览器直接打开） |
| `apply-skin.ps1` | Windows 一键入口（`-Status` / `-Apply` / `-Apply -Watch` / `-Revert` / `-Restart`） |
| `assets/wallpaper-main.jpg` | 16:9 主壁纸（1344×756） |
| `assets/sidebar-wash.jpg` | 侧栏彩窗底纹（864×1152） |
| `assets/emblem-seal.png` | 右下角七芒星盘纹章（256×256 透明底） |

素材在注入时会自动转成 `data:` URI 内联，并拆成独立变量规则（避免超长单条 CSS 规则被 Chromium 丢弃）。

## 使用

需要 Node.js 22+ 与 Orca 桌面端（Electron，实测 1.4.315 / Electron 45.6.1）。

### 方式一：一键脚本（Windows）

```powershell
# 查看状态（安全，不改任何东西）
.\apply-skin.ps1 -Status

# 带调试端口 9336 重启 Orca 并注入（会断当前会话）
.\apply-skin.ps1 -Restart

# 端口已打开时热注入，不重启
.\apply-skin.ps1 -Apply
.\apply-skin.ps1 -Apply -Watch   # 改 theme.css / assets 即时热重载

# 无损卸载（含 localStorage 残留）
.\apply-skin.ps1 -Revert
```

### 方式二：手动

```bash
# 1) 用调试端口启动 Orca
Orca.exe --remote-debugging-port=9336

# 2) 注入皮肤（默认色欲配色，无切换 UI）
node inject.mjs --port=9336 --target=Orca
node inject.mjs --port=9336 --target=Orca --status
node inject.mjs --port=9336 --target=Orca --watch
node inject.mjs --port=9336 --target=Orca --remove
```

可选：`--sin=<lust|pride|wrath|greed|gluttony|envy|sloth>` 手动指定初始罪印色相（无任何界面控件）。

> Orca 更新或重启后调试端口消失、注入失效——重新 `-Restart` / `-Apply` 即可；
> 想长期保留可把 `--remote-debugging-port=9336` 加进 Orca 启动快捷方式并配 `inject.mjs` 自启。

## 安全与限制

- 远程调试端口对本机所有进程开放：任何程序都能连上来读主窗口 DOM、执行 JS。**只在信任本机的环境使用，看完可 `--remove` 或正常重启 Orca 收掉。**
- 不修改 `app.asar`、不写注册表、不建开机启动；装饰层 `pointer-events: none`，不挡原生按钮与输入。
- 终端 xterm 内容区是 canvas 画字，无法透出壁纸（Orca 限制）。
- 探针/验收在空白工作区完成，真实聊天气泡样式以实际观感为准。

## 许可

代码与样式：MIT。壁纸与素材为本项目生成，随项目一并按 MIT 发布。
