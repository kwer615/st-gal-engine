# 斗罗 Gal 导演引擎 (`douluo-gal-engine`)

独立、零酒馆助手依赖的 SillyTavern 第三方扩展插件 + 可脱离酒馆独立运行的 Galgame 舞台内核。

## 核心特点

1. **零酒馆助手依赖、随时脱离酒馆**：
   - 全部核心逻辑（协议解析、七维图库匹配、状态机、衣橱记忆、液态毛玻璃渲染器）均位于 `core/`，不依赖 Tavern Helper / JS-Slash-Runner / jQuery。
   - 仅 `adapters/sillytavern.js`（约 300 行）负责通过官方 `SillyTavern.getContext()` 对接酒馆。未来脱离酒馆时，只需把 `core/` + `data/catalog.json` + `style.css` 整包带走，直接接入自建 Web / Electron / Tauri 前端即可（见 [`preview.html`](preview.html)）。
2. **1,105 张立绘七维预分类 + 312 张背景四维预分类（严格零盲猜）**：
   - 所有立绘预先结构化归档至 [`data/catalog.json`](data/catalog.json)（可读总表见 [`data/catalog-summary.md`](data/catalog-summary.md)），按 **纪元 / 成长阶段(5档) / 服装(9档) / 情绪(11档) / 景别(3档) / 朝向(3档) / 画风(2档)** 建立确定性索引。
   - 不做盲目模糊猜人、不跨纪元乱切背景；站位朝向自动朝内（左侧朝左或右侧朝右时自动镜像对望）。
3. **支持导演换装 + 手动衣橱锁装**：
   - AI 输出 `[换装:小舞|装=礼服|阶=青年]` 后自动记忆并持续生效。
   - 右上角衣橱图标支持实时浏览当前登场角色的全部服装/阶段/差分并手动锁定，点「恢复自动」即可交还导演控制。
4. **主角立绘默认关闭，可随时手动开关**：
   - `showProtagonistSprite` 默认 `false`。即使 AI 发出了主角 `[登场]` 指令也会静默缓冲在后台；点击右上角第一个人物图标即可零延迟显示/隐藏主角，无需重 roll。
5. **清透液态毛玻璃 + 极简纯图标顶栏**：
   - 暗色 / 亮色自适应清透毛玻璃对话框，右上角全部使用极简 SVG 图标，无花哨堆砌，GPU 变换不掉帧。

## 目录结构

```text
extensions/douluo-gal-engine/
├── manifest.json              # SillyTavern 官方扩展清单
├── index.js                   # 酒馆扩展入口
├── style.css                  # 独立 .dge-* 液态毛玻璃样式
├── preview.html               # 脱离酒馆独立预览台
├── core/                      # 100% 平台无关内核（未来直接带走）
│   ├── protocol.js            # 方案 A 中文导演标签解析与剥离
│   ├── matcher.js             # 七维立绘 / 四维背景确定性匹配器
│   ├── state.js               # 舞台状态机、换装记忆、主角显隐缓冲
│   └── renderer.js            # 液态毛玻璃舞台 + 衣橱抽屉渲染器
├── adapters/
│   └── sillytavern.js         # SillyTavern 薄适配层（仅用 getContext）
├── data/
│   ├── catalog.json           # 1,105 张立绘 + 312 张背景结构化分类库
│   └── catalog-summary.md     # 人类可读分类总表
├── prompts/
│   └── director-protocol.md   # 可直接贴入世界书/预设的导演指令规范
├── scripts/
│   └── build-catalog.mjs      # 从图库清单重新生成 catalog.json
└── tests/
    └── engine.test.mjs        # 自动化回归测试套件
```

## 上传到 GitHub 并在酒馆一键安装

1. 在 GitHub 新建仓库（例如 `https://github.com/kwer615/douluo-gal-engine`）。
2. 将 `extensions/douluo-gal-engine/` 目录内全部文件推送到该仓库根目录（确保 `manifest.json` 在仓库根目录）。
3. 打开 SillyTavern → 顶部 **Extensions（扩展）** → **Install extension（安装扩展）** → 粘贴你的 GitHub 仓库地址并确认。
4. 将 [`prompts/director-protocol.md`](prompts/director-protocol.md) 中的 `<gal_director_protocol>` 放进角色卡世界书或系统预设即可开始使用。

## 本地预览与测试

```bash
# 运行自动化测试（Node 20+）
node --test extensions/douluo-gal-engine/tests/engine.test.mjs

# 脱离酒馆本地浏览器预览（在仓库根目录起任意静态服务）
npx http-server extensions/douluo-gal-engine -p 8765
# 然后浏览器打开 http://127.0.0.1:8765/preview.html
```
