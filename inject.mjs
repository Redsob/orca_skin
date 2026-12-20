#!/usr/bin/env node
/**
 * Orca Desktop CDP Skin Injector v2.1.0 — 《欲色浸染 · 七罪魔女圣堂版》 (yuse-jinran)
 * 零外部依赖（需 Node.js 22+ 原生 fetch / WebSocket）。
 * 不触碰 app.asar，不重启 Orca，仅通过 Chrome DevTools Protocol 热注入/热卸载。
 * 开箱即用：默认色欲（lust）罪印，不创建任何切换 UI / 悬浮胶囊。
 *
 * 用法：
 *   node inject.mjs                                # 默认以「色欲」主题注入 127.0.0.1:9222
 *   node inject.mjs --port=9336 --target=Orca      # 指定端口并只挑主窗口
 *   node inject.mjs --sin=wrath                    # 可选：换一套罪印色相 (lust|pride|wrath|greed|gluttony|envy|sloth)
 *   node inject.mjs --port=9222 --watch            # 监听 theme.css 与 assets/ 变化实时热重载
 *   node inject.mjs --no-dock                      # 兼容旧参数（v2.1 已无胶囊，等同默认）
 *   node inject.mjs --status                       # 只读查询当前注入状态（不改动页面）
 *   node inject.mjs --remove                       # 无损卸载全部样式、标记与本地偏好
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKIN_ID = 'yuse-jinran';
const STYLE_EL_ID = 'orca-skin-yuse-jinran';
// v2.1 起不再创建任何可见切换 UI；仅保留 ID 用于卸载历史残留（v2 旧胶囊）。
const LEGACY_DOCK_EL_ID = 'orca-yuse-sin-dock';
const SIN_STORAGE_KEY = 'orca_yuse_sin';
const SINS = [
  { id: 'lust',     label: '色欲' },
  { id: 'pride',    label: '傲慢' },
  { id: 'wrath',    label: '暴怒' },
  { id: 'greed',    label: '贪婪' },
  { id: 'gluttony', label: '暴食' },
  { id: 'envy',     label: '嫉妒' },
  { id: 'sloth',    label: '怠惰' },
];
const ASSETS = [
  { varName: '--yuse-wallpaper-main', file: 'assets/wallpaper-main.jpg', mime: 'image/jpeg' },
  { varName: '--yuse-sidebar-wash',   file: 'assets/sidebar-wash.jpg',   mime: 'image/jpeg' },
  { varName: '--yuse-emblem-seal',    file: 'assets/emblem-seal.png',    mime: 'image/png' },
];
const VAR_NAMES = ASSETS.map(a => a.varName);

function parseArgs(argv) {
  const opts = {
    host: process.env.ORCA_CDP_HOST || '127.0.0.1',
    port: Number(process.env.ORCA_CDP_PORT || 9222),
    target: process.env.ORCA_CDP_TARGET || '',
    sin: process.env.ORCA_SKIN_SIN || 'lust',
    dock: false,
    watch: false,
    remove: false,
    status: false,
    help: false,
    verbose: false,
  };
  for (const arg of argv.slice(2)) {
    if (arg === '--watch' || arg === '-w') opts.watch = true;
    else if (arg === '--remove' || arg === '--unload') opts.remove = true;
    else if (arg === '--no-dock') opts.dock = false;
    else if (arg === '--status' || arg === '-s') opts.status = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--verbose' || arg === '-v') opts.verbose = true;
    else if (arg.startsWith('--port=')) opts.port = Number(arg.slice('--port='.length));
    else if (arg.startsWith('--host=')) opts.host = arg.slice('--host='.length);
    else if (arg.startsWith('--target=')) opts.target = arg.slice('--target='.length);
    else if (arg.startsWith('--sin=')) opts.sin = arg.slice('--sin='.length).toLowerCase();
  }
  if (!SINS.some(s => s.id === opts.sin)) opts.sin = 'lust';
  return opts;
}

function fileToDataUri(relPath, mime) {
  const full = path.join(__dirname, relPath);
  if (!fs.existsSync(full)) return 'none';
  const b64 = fs.readFileSync(full).toString('base64');
  return `url("data:${mime};base64,${b64}")`;
}

/**
 * 把每个素材拆成独立 CSS 规则注入。
 * Chromium 会静默丢弃超长的单条自定义属性声明（v2 原始 emblem-seal 2.5MB → base64 3.35MB 实测被丢，
 * --yuse-emblem-seal 计算值为空）；拆分后即使某个素材将来变大也只会影响它自己，不会连带拖垮其它变量。
 * 当前三个素材已压缩到 110–193 KB，base64 单条最大约 257 KB，远低于限制。
 */
function buildPayloadCss() {
  const rawCss = fs.readFileSync(path.join(__dirname, 'theme.css'), 'utf8');
  const sizes = {};
  const varsRules = ASSETS.map(a => {
    const uri = fileToDataUri(a.file, a.mime);
    sizes[a.varName] = uri.length;
    return `html[data-orca-skin="${SKIN_ID}"] { ${a.varName}: ${uri}; }`;
  });
  const css = `${varsRules.join('\n')}\n\n${rawCss}`;
  return { css, sizes };
}

function buildInjectExpr(cssText, { sin = 'lust' } = {}) {
  return `(() => {
    const css = ${JSON.stringify(cssText)};
    const sins = ${JSON.stringify(SINS)};
    const sinId = ${JSON.stringify(sin)};
    document.documentElement.setAttribute('data-orca-skin', ${JSON.stringify(SKIN_ID)});
    const activeSin = sins.some(s => s.id === sinId) ? sinId : 'lust';
    document.documentElement.setAttribute('data-orca-sin', activeSin);

    let el = document.getElementById(${JSON.stringify(STYLE_EL_ID)});
    if (!el) {
      el = document.createElement('style');
      el.id = ${JSON.stringify(STYLE_EL_ID)};
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = css;

    // v2.1：不创建任何可见切换 UI；顺手清掉旧版可能残留的胶囊 DOM。
    const legacyDock = document.getElementById(${JSON.stringify(LEGACY_DOCK_EL_ID)});
    if (legacyDock) legacyDock.remove();

    const cs = getComputedStyle(document.documentElement);
    const vars = {};
    for (const v of ${JSON.stringify(VAR_NAMES)}) vars[v] = cs.getPropertyValue(v).trim().length;
    return { ok: true, id: el.id, sin: activeSin, dock: null, bytes: css.length, vars, title: document.title };
  })()`;
}

function buildStatusExpr() {
  return `(() => {
    const el = document.getElementById(${JSON.stringify(STYLE_EL_ID)});
    const de = document.documentElement;
    const cs = getComputedStyle(de);
    const vars = {};
    for (const v of ${JSON.stringify(VAR_NAMES)}) vars[v] = cs.getPropertyValue(v).trim().length;
    const dockEl = document.getElementById(${JSON.stringify(LEGACY_DOCK_EL_ID)});
    return {
      injected: !!el,
      attr: de.getAttribute('data-orca-skin'),
      sin: de.getAttribute('data-orca-sin'),
      dock: null,
      legacyDockPresent: !!dockEl,
      chars: el ? el.textContent.length : 0,
      emblemVarLen: vars['--yuse-emblem-seal'] || 0,
      vars,
      title: document.title,
    };
  })()`;
}

function buildRemoveExpr() {
  return `(() => {
    document.documentElement.removeAttribute('data-orca-skin');
    document.documentElement.removeAttribute('data-orca-sin');
    const el = document.getElementById(${JSON.stringify(STYLE_EL_ID)});
    if (el) el.remove();
    const dock = document.getElementById(${JSON.stringify(LEGACY_DOCK_EL_ID)});
    if (dock) dock.remove();
    let removedPref = false;
    try {
      removedPref = localStorage.getItem(${JSON.stringify(SIN_STORAGE_KEY)}) !== null;
      localStorage.removeItem(${JSON.stringify(SIN_STORAGE_KEY)});
    } catch {}
    return { ok: true, removedStyle: !!el, removedDock: !!dock, removedPref, title: document.title };
  })()`;
}

async function discoverTarget(host, port, filter) {
  const listUrl = `http://${host}:${port}/json/list`;
  let res;
  try {
    res = await fetch(listUrl, { signal: AbortSignal.timeout(5000) });
  } catch (err) {
    throw new Error(`无法连接 CDP ${host}:${port}（${err?.message || err}）。Orca 是否带 --remote-debugging-port 启动？`);
  }
  if (!res.ok) throw new Error(`CDP /json/list 返回 HTTP ${res.status}`);
  const targets = await res.json();
  const pages = targets.filter(t =>
    t.type === 'page'
    && t.webSocketDebuggerUrl
    && !String(t.url || '').startsWith('devtools://')
  );
  if (!pages.length) {
    throw new Error(`未在 ${host}:${port} 找到可注入的 Electron page 目标`);
  }
  if (filter) {
    const kw = filter.toLowerCase();
    const hit = pages.find(t =>
      String(t.title || '').toLowerCase().includes(kw)
      || String(t.url || '').toLowerCase().includes(kw)
    );
    if (hit) return hit;
    // --target=Orca 时标题可能被系统本地化；退回到主窗口选择规则而不是误挑 popout
    if (kw === 'orca') {
      const main = pages.find(t => /renderer\/index\.html/.test(String(t.url || '')) && /Orca/i.test(String(t.title || '')))
        || pages.find(t => /renderer\/index\.html/.test(String(t.url || '')))
        || pages.find(t => /app\.asar/.test(String(t.url || '')));
      if (main) return main;
    }
    throw new Error(`未找到匹配 --target=${filter} 的窗口`);
  }
  // 优先主窗口（renderer/index.html），别误挑 popout / browser pane / space 页
  const main = pages.find(t => /renderer\/index\.html/.test(String(t.url || '')) && /Orca/i.test(String(t.title || '')))
    || pages.find(t => /renderer\/index\.html/.test(String(t.url || '')))
    || pages.find(t => /app\.asar/.test(String(t.url || '')));
  return main || pages[0];
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.seq = 0;
    this.pending = new Map();
  }

  connect() {
    if (typeof WebSocket === 'undefined') {
      throw new Error('当前 Node.js 版本不支持全局 WebSocket，请使用 Node.js 22+ 运行。');
    }
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', err => reject(new Error(`WebSocket 连接失败: ${err?.message || 'unknown'}`)));
      ws.addEventListener('message', ev => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
          else res(msg.result);
        }
      });
    });
  }

  send(method, params = {}) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP 超时: ${method}`));
        }
      }, 20000);
    });
  }

  close() {
    if (this.ws && this.ws.readyState <= 1) this.ws.close();
  }
}

async function evaluate(client, expression) {
  const res = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Runtime.evaluate 异常');
  }
  return res.result?.value;
}

async function applyOnce(client, opts) {
  if (opts.remove) {
    const value = await evaluate(client, buildRemoveExpr());
    console.log('[orca-skin v2.1] 已卸载《欲色浸染》:', value);
    return;
  }
  const { css, sizes } = buildPayloadCss();
  const expr = buildInjectExpr(css, { sin: opts.sin });
  const value = await evaluate(client, expr);
  console.log('[orca-skin v2.1] 已注入《欲色浸染 · 七罪魔女圣堂版》:', value);
  if (opts.verbose) console.log('[orca-skin v2.1] 素材内联长度:', sizes);
}

const HELP = `用法: node inject.mjs [选项]
  --port=9222           CDP 端口（默认 9222，也可用 ORCA_CDP_PORT）
  --host=127.0.0.1      CDP 主机
  --target=Orca         按标题/URL 过滤目标窗口（默认优先主窗口 renderer/index.html）
  --sin=lust            可选：指定罪印色相 lust|pride|wrath|greed|gluttony|envy|sloth（默认 lust 开箱即用）
  --no-dock             兼容旧参数（v2.1 不再创建任何切换 UI，等同默认）
  --status, -s          只读查询注入状态
  --watch, -w           监听 theme.css / assets 改动热重载
  --remove, --unload    卸载样式、标记、旧胶囊残留与本地偏好
  --verbose             额外输出素材内联长度
  --help, -h            显示本帮助`;

async function main() {
  const opts = parseArgs(process.argv);
  if (opts.help) { console.log(HELP); return; }
  if (!Number.isInteger(opts.port) || opts.port <= 0 || opts.port > 65535) {
    throw new Error(`--port 不是合法端口号: ${opts.port}`);
  }
  const target = await discoverTarget(opts.host, opts.port, opts.target);
  console.log(`[orca-skin v2.1] 目标窗口: ${target.title || '(untitled)'} (${target.url})`);

  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();

  if (opts.status) {
    console.log('[orca-skin v2.1] 状态:', await evaluate(client, buildStatusExpr()));
    client.close();
    return;
  }

  await applyOnce(client, opts);

  if (!opts.watch || opts.remove) {
    client.close();
    return;
  }

  console.log('[orca-skin v2.1] 热重载监听中（Ctrl+C 退出）...');
  let timer = null;
  const trigger = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      applyOnce(client, opts).catch(err => {
        console.error('[orca-skin v2.1] 热重载失败:', err.message);
      });
    }, 180);
  };
  fs.watch(path.join(__dirname, 'theme.css'), trigger);
  fs.watch(path.join(__dirname, 'assets'), trigger);
}

main().catch(err => {
  console.error('[orca-skin v2.1] 执行失败:', err.message);
  process.exit(1);
});
