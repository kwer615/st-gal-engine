# Gal 导演引擎

独立、零酒馆助手依赖的 SillyTavern Galgame 舞台扩展，核心引擎与宿主解耦，支持多图包热加载与跨分组立绘识别。

## 手机舞台

手机上点对白框右下角的键盘展开输入栏。点向下箭头收起，草稿保留，键盘图标上的小点表示还有草稿。点剧情选项可直接填入并编辑。发送后输入栏收起，生成时可在对白框右下角停止。

点顶部「⋯」可用上一句、快进、回顾、场景、衣橱、开局、主题和隐藏。回顾和场景列表滚动到末尾会继续加载，场景搜索仍覆盖全部结果。桌面保留常驻输入栏和完整工具栏。

旋转手机时，人物按在场人数和对白上方的可用空间等比缩放。横竖屏共用当前立绘、服装、表情和背景。

## 手机屏幕方向

在舞台右上角「设置 → 通用与更新」或酒馆的「扩展 → Gal 导演引擎」选择跟随设备、固定横屏或固定竖屏。选择保存在当前设备的浏览器里。手机方向变化时保留当前进度、输入草稿和打开的面板。

横屏时背景铺满页面，控件和文字避开屏幕缺口。支持的浏览器会尝试全屏隐藏地址栏。如果旋转时没有进入全屏，轻点剧情区或使用工具栏的全屏键。浏览器禁止全屏时仍可在可用区域游玩。退出舞台时释放由舞台申请的全屏和方向锁。

## 功能

1. **平台无关内核**
   - 协议解析、立绘/背景匹配、状态机、衣橱记忆与液态毛玻璃舞台均位于 `core/`，零 Tavern Helper / JS-Slash-Runner / jQuery 依赖。
   - `adapters/sillytavern.js` 仅通过 `SillyTavern.getContext()` 接入酒馆；脱离酒馆时可直接携带 `core/`、`style.css` 与图包 JSON 接入独立前端（见 [`preview.html`](preview.html)）。
2. **结构化图包与跨分组识别**
   - 默认内置斗罗图包（1,105 张立绘 / 312 张背景，索引见 [`data/catalog.json`](data/catalog.json) 与 [`data/catalog-summary.md`](data/catalog-summary.md)），同时支持在舞台设置页通过外部 JSON 地址热切换任意题材图包。
   - 立绘按 **分组 / 成长阶段 / 服装 / 情绪 / 景别 / 朝向 / 画风** 七维匹配，默认全分组互通（跨时代角色可直接识别），左/右站位自动朝内镜像。
3. **导演换装与衣橱抽屉**
   - 支持 `[背景]` `[登场]` `[表情]` `[换装]` `[退场]` `[清场]` `[镜效]` 指令；换装跨回合持久记忆。
   - 舞台右上角纯图标栏内置衣橱、场景与 `⚙` 设置抽屉，支持手动换装、切背景、加载外部图包与切换明暗毛玻璃主题。
4. **主角立绘开关**
   - 主角立绘默认关闭，点击右上角图标或在设置页中随时显隐，无需重 roll。

## 目录结构

```text
.
├── manifest.json              # SillyTavern 扩展清单
├── index.js                   # 扩展入口
├── style.css                  # 液态毛玻璃舞台样式
├── preview.html               # 独立预览页
├── core/
│   ├── protocol.js            # 中文导演指令解析与剥离
│   ├── matcher.js             # 多图包立绘 / 背景匹配器
│   ├── state.js               # 舞台状态机与衣橱记忆
│   └── renderer.js            # 舞台、衣橱、场景与设置渲染器
├── adapters/
│   └── sillytavern.js         # SillyTavern 适配层
├── data/
│   ├── catalog.json           # 默认图包索引
│   └── catalog-summary.md     # 图包分类总表
├── prompts/
│   └── director-protocol.md   # 导演指令规范
├── scripts/
│   └── build-catalog.mjs      # 图包索引构建脚本
└── tests/
    └── engine.test.mjs        # 自动化测试
```

## 安装

1. 打开 SillyTavern → 顶部 **Extensions（扩展）** → **Install extension（安装扩展）**。
2. 粘贴本仓库 Git 地址并安装，完成后刷新浏览器页面。
3. 扩展默认会自动注入导演指令（如当前预设已内置 `<gal_director_protocol>` 则自动防重复）；如需手动放进世界书或预设，可直接复制 [`prompts/director-protocol.md`](prompts/director-protocol.md)。

## 测试与本地预览

```bash
node --test tests/engine.test.mjs
npx http-server . -p 8765
# 打开 http://127.0.0.1:8765/preview.html
```
