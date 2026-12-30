# NoteAura 全局 UI 实现规范

> 本文是项目前端的统一视觉与组件规范。Core 模块、插件页面和新组件都应遵循本规范。
> Note Aura 的工作台在 Windows 和 macOS 共用信息层级与交互方式，窗口按钮遵循各平台习惯。
>
> 本文属于实现层规范。产品气质、Tauri 窗口行为、页面模型、Flow 画布和验收门槛以 [NoteAura设计语言.md](./NoteAura设计语言.md) 为准；发生冲突时，设计语言优先。
>
> 文中的尺寸和角色是目标状态。新增页面必须遵循；旧代码与目标不一致时，按设计语言中的迁移优先级逐步收敛，不应继续复制旧值。

---

## 一、技术选型（已定）

| 项 | 选择 | 说明 |
| --- | --- | --- |
| CSS 引擎 | **Tailwind CSS v4** | 通过 `@tailwindcss/vite` 插件接入，无需 `tailwind.config.js`，token 写在 CSS 里。 |
| 组件库 | **shadcn/ui**（`new-york` 风格） | 组件源码复制进仓库（`src/shared/ui/`），完全可改 —— 契合「基于 AI 替换组件、保留细节、控制发展」。 |
| 图标 | **NavigationIcon** 和 **lucide-react** | 侧栏导航使用成对绘制的线框和实心图标。工具动作使用 Lucide。 |
| 工具函数 | `cn()`（`clsx` + `tailwind-merge`） | 位于 `src/shared/lib/utils.ts`，所有组件合并 className 用它。 |

**跨平台原则**　Windows 和 macOS 共用工作台、交互与语义样式。窗口装饰和原生按钮避让在窗口边界内解决。页面和插件按容器大小布局。

---

## 二、设计 token（统一落地于 `src/index.css`）

token 用 CSS 变量定义，并通过 `@theme inline` 暴露给 Tailwind 工具类（`bg-background`、`text-muted-foreground` 等）。颜色采用 **oklch**，明度过渡更线性。

8px 圆角基准和 12px 辅助文字由共享样式提供。`growth` 仍属于迁移项。

### 配色（语义化，禁止在组件里写死十六进制色值）

| Token | 用途 |
| --- | --- |
| `background` / `foreground` | 页面底色 / 主文字 |
| `card` / `card-foreground` | 卡片、面板区块 |
| `popover` / `popover-foreground` | 浮层、下拉 |
| `primary` / `primary-foreground` | 主操作和交互反馈使用的品牌蓝 |
| `growth` / `growth-foreground` | 生长强调：新增、变化轨迹，不替代状态色 |
| `secondary` / `muted` / `accent` | 次要、弱化、强调底色 |
| `muted-foreground` | 次要文字、说明文案 |
| `destructive` | 危险/删除操作（红） |
| `border` / `input` / `ring` | 描边 / 输入框边框 / 焦点环 |
| `sidebar*`、`--na-nav-*` | 导航的文字、图标、指针悬停和选中状态 |

> 用法：`className="bg-card text-card-foreground border"`，永远走语义 token，不写 `bg-[#xxxxxx]`。

### 圆角（4/6/8px 角色）
- 小控件、紧凑工具：4px。
- 按钮、输入、菜单项：6px。
- 独立卡片、popover、dialog：8px。
- `src/index.css` 的目标基准为 `--radius: 0.5rem`（8px）；`rounded-sm / rounded-md / rounded-lg` 分别对应 4/6/8px。
- `rounded-xl` 只允许用于确需更强边界的特殊浮层，不用于普通卡片或页面区块。

### 系统字体

使用 `--font-sans`，优先 `system-ui`。西文和中文按平台选择系统字体，保留 Segoe UI、苹方、微软雅黑等回退。不给文字容器设定依赖某种字体的固定字宽。

### 字号层级（角色化，禁止随意漂移）

NoteAura 是桌面操作型 App，不采用网页营销页的大字号体系。字号管理参考三套行业通用方法：

- **Material Design Type Scale**：用 display/headline/title/body/label 这类角色管理文字，而不是按组件随手定字号。
- **Apple Human Interface Guidelines / SF 字体语义**：桌面工具应优先使用紧凑、清晰、稳定的文本层级；指标和标题突出，列表正文保持扫描效率。
- **Tailwind 默认字号刻度**：实现上仍落在 Tailwind 可理解的 11/12/13/15/18/22 等近似刻度，AI 后续生成页面时理解成本低。

所有字体角色最终落地为 `src/index.css` 中的 `na-*` 类：

| 角色类 | 尺寸 | 用途 |
| --- | --- | --- |
| `na-title-app` | 18 / 24, 600 | App 主标题、Core Shell 顶部标题 |
| `na-title-panel` | 15 / 20, 600 | 当前面板或选中对象标题 |
| `na-title-section` | 13 / 18, 600 | 区块标题、表格/列表组标题 |
| `na-body` | 13 / 18, 400 | 默认正文、列表正文、说明主文本 |
| `na-body-strong` | 13 / 18, 500 | 表格关键值、路径节点、可点击行主文本 |
| `na-caption` | 12 / 16, 400 | 次要说明、路径、时间、辅助信息 |
| `na-label` | 12 / 16, 500 | 指标标签、字段名、短状态说明 |
| `na-tree` | 13 / 16, 400 | 文件树/对象树主行 |
| `na-tree-meta` | 12 / 16, 400 | 文件树副标题、扩展名、计数 |
| `na-metric` | 18 / 24, 600 | 仪表盘核心数字/状态值，保持克制，不做大屏看板感 |
| `na-metric-compact` | 15 / 20, 600 | 侧栏、窄卡片内的小指标 |
| `na-code` | 12 / 18, mono | YAML、路径、命令、事件名 |

强制规则：
- 新页面默认只使用这些角色类；`text-xs/text-sm/text-lg` 仅允许在 shadcn 基础组件或局部兼容旧代码时出现。
- 用户完成任务所必需的信息不得小于 12px；10-11px 仅允许非必要、可放大的短元数据，8-9px 用户文本禁止使用。
- 阅读模式中，正文与树保持 13px；指标必须使用 `na-metric` 或 `na-metric-compact`，不能被做成普通正文。
- 操作模式中，按钮仍遵循组件库默认 14px，但面板内容、运行记录、调试路径继续使用 `na-*`。
- 文件树、侧栏、表格行必须统一紧凑，默认行高 28～32px；不要为了“显得高级”把列表撑大。
- 主内容栏的留白以信息密度服务为准：工具型页面默认 `p-4`，只有文档阅读或长表单才允许 `p-6` 以上。

### 间距
- 沿用 Tailwind 间距刻度（4px 基准）。
- 面板内边距推荐 `p-4`～`p-6`；区块间距 `gap-4`～`gap-5`。

### 阴影
- 工作台只在整张内容板外围使用柔和阴影。文件树、二级导航和正文共享同一个表面，避免逐栏添加边框或阴影。

### 毛玻璃（macOS 标志性）
- 自定义工具类 `glass`（`src/index.css` 中 `@utility glass`）：半透明 + `backdrop-filter: saturate(180%) blur(20px)`。
- 可用于短暂浮层。主导航和顶栏直接使用窗口底色。

---

## 三、明暗模式

- 入口在首次渲染前根据系统外观设置 `html.dark`，并监听后续变化。原生窗口使用系统主题。
- 通过宿主握手和带会话校验的 `noteaura:theme` 消息同步插件主题。切换外观时保留插件实例和输入内容。
- **所有颜色必须同时在亮/暗下成立** —— 用语义 token 自动满足，禁止硬编码颜色绕过。

---

## 四、布局规范

### 列表和详情

优先使用 `SplitView`。它以父容器分配的宽度为准，嵌套时各级独立判断。宽度不足时切换为单栏，提供返回按钮和 Esc。切换布局时保留列表滚动和编辑状态。

详情已有文件名或操作行时，通过 `SplitView` 的子渲染函数把返回按钮放进行首。嵌套列表只显示当前层的返回按钮。每次返回都将焦点还给刚才的列表项。参见 [文件对比](../../src/modules/git/components/DiffPanel.tsx) 和 [版本历史](../../src/modules/git/views/HistoryView.tsx)。

编辑中的版本说明随笔记库和分支保存。失焦、退出模块或切换笔记库前应写入最后一次输入，防止延迟保存期间丢失草稿。保存版本成功后清空对应的说明。

| 位置 | 列表最小宽度 | 默认宽度 | 详情预留宽度 |
| --- | ---: | ---: | ---: |
| 文件改动 | 192px | 232px | 420px |
| 版本历史 | 192px | 256px | 420px |
| 插件管理 | 232px | 288px | 400px |

- 列表上限为可用宽度减去 4px 拖动区和详情预留宽度。拖动区平时透明，指针悬停、拖动和键盘聚焦时高亮。容器变小时临时收窄，重新展开后恢复用户选定的宽度。
- 拖动由 `ResizeHandle` 处理。默认吸附距离为 8px。方向键微调，Shift 加速，Home 和 End 到边界，Enter 或双击复位。
- 设置分类栏占 144px，表单至少保留 480px。工作区小于 624px 时改用原生下拉框，宽窄两种入口共用同一个分类状态。
- 使用命名容器查询调整工具区和表单。只有需要动态计算拖拽边界时才引入 `usePanelWidth`。不要按窗口宽度推算面板宽度。

### 溢出折叠（Pin + Overflow）

侧边栏、工具栏等有限空间的图标/按钮列表,统一使用「固定 + 折叠」模式:

- **固定区（Pinned）**:高频操作项直接展示,始终可见可点击
- **折叠区（Overflow / More）**:低频操作项收入 `...` 按钮后面,点击展开,再次点击或选中后收起
- **可配置**:每个项通过 `pinned: boolean` 字段决定归属,用户后续可自定义顺序和分组
- **全局复用**:Git 二级栏、主侧边栏、工具栏弹窗等凡是「有限空间 + 项可能很多」的场景都用此模式

视觉表达:
- 固定区和折叠区之间留出空白，用“更多”按钮提示还有其他入口。
- 点击“更多”后，归档项以相同的图标样式在下方展开。
- 归档区选中某项后,该项高亮保持,归档区可以保持展开(用户正在使用它)

设计意图:
- 避免侧边栏/工具栏因项目过多而变得臃肿
- 频繁操作零跳转,低频操作一击即达(不是藏在深层菜单里)
- 给用户「这里还有更多能力」的暗示,而非完全隐藏

### 滚动隔离(强制规则)

**每个滚动区域必须在自身容器内独立滚动,不允许冒泡到外层导致整个 APP 晃动。**

规则:
- `body` 设置 `overflow: hidden; overscroll-behavior: none;` — APP 级禁止滚动
- 每个视图面板的根容器必须有 `h-full overflow-hidden` — 切断滚动传播
- 实际需要滚动的区域(文件树/diff 预览/列表)用 `ScrollArea`(Radix) 或 `overflow-y-auto overscroll-contain` — 在内部独立滚动
- `overscroll-contain` 阻止滚动链(到达边界时不会冒泡到父容器)
- 禁止嵌套滚动容器(ScrollArea 内部不再套 overflow-y-auto)

检查清单(新建视图时):
1. 视图根 `<div>` 是否有 `h-full overflow-hidden`?
2. 需要滚动的子区域是否用了 `ScrollArea` 或 `overflow-y-auto overscroll-contain`?
3. 不滚动的固定区域(顶栏/工具条)是否在 flex 布局中用 `shrink-0` 固定?
4. 是否有嵌套的 ScrollArea?→ 去掉外层的,让内层自己管

### 标题与动态内容

应用窗口只有一条顶栏。左侧保留品牌和当前模块，笔记库切换器居中。名称过长时在自身范围内截断，保留完整的可访问名称。窗口按钮始终可见，空白处用于拖动窗口。

文件数、刷新、保存、发布、运行等操作和状态放到所属列表或面板内。例如“待记录”和刷新按钮放在文件列表上方，文件对比直接从应用顶栏下方开始。禁止再加一条横跨窗口的模块标题栏。

### 工作台与原生窗口

| 层次 | 实现和职责 |
| --- | --- |
| 原生窗口 | `src-tauri/tauri.conf.json` 定义默认尺寸 1080 × 720 和最小尺寸 640 × 480。`src-tauri/src/app/titlebar.rs` 在创建主窗口时决定边框和顶栏模式，首帧前传给 WebView。 |
| 外观适配 | `useNativeWindowAppearance` 同步底色和缩放。Windows 读取最大化状态，macOS 测量三色按钮。浏览器和其他系统不渲染额外的窗口按钮。 |
| 共享工作台 | `Workbench` 和 `src/app/workbench.css` 管理两行网格。顶栏与主导航共用窗口底色。下方只有一张浮动内容板，容纳可选的二级导航和模块正文。 |
| 模块和插件 | 使用 `na-module-panel`、`na-module-body` 及独立滚动区。通过 `SecondaryNavigation` 或 `PluginNavigation` 注册二级导航，iframe 填满宿主分配的矩形。 |

**统一尺寸和状态**

- 顶栏高 36，两级图标栏各宽 36，按钮为 28 × 28，图标为 18 × 18。首个按钮的中心对齐。导航宽度和状态由 `src/index.css` 定义，禁止按平台覆盖。
- 图标选中时由线框转实心，浅色用黑、深色用白。去掉常驻色块和竖条。悬停时给出淡底，键盘焦点和系统高对比度模式保留轮廓。带文字的分类用中性浅底与字重区分当前项。
- 导航图标在 [navigation.tsx](../../src/shared/icons/navigation.tsx) 的 18 × 18 画布上成对绘制。线框用圆端点、圆转角，常用线宽为 1.7。实心版保留主要轮廓，用透明留白刻出书脊、指针等特征。相邻笔画之间尽量留出 2 个逻辑像素。空间不足时优先简化细节。
- 入口只声明图标名称。`IconNav` 按 `aria-current` 对应的选中状态切换图形，“更多”跟随 `aria-expanded`。插件仍可声明 `lucide:…` 或 `phosphor:…`，由[宿主映射](../../src/platform/extensions/icons.ts)统一解析。新增图标时同步更新[对照页名称](../../e2e/fixtures/iconLabels.ts)，按[预览步骤](../../e2e/titlebar-regression.md#在网页中预览)检查两种状态。
- 浮板从 (36, 36) 开始，右侧留 8，底部贴边，上方两角半径 14。浅色为白板，深色提高板面亮度。利用阴影和底色区分层次，顶栏和两级导航均无分隔线。
- 沉浸式插件进入全屏时回收导航、圆角、阴影和右侧留白。返回后恢复原状态。桌面窗口控件一直保留。

| 平台 | 窗口控件 |
| --- | --- |
| Windows | 主窗口关闭默认标题栏。右端三个按钮各占 46 × 36，仅主窗口获得最小化、切换最大化和关闭权限。 |
| macOS | 原生 Overlay 保留三色按钮。左侧按实际遮挡避让，全屏隐藏按钮后回收空位。 |
| 浏览器和其他系统 | 保留应用操作，窗口装饰由外部环境管理。 |

尺寸使用逻辑像素。应用顶栏、两级导航与浮板外缘只补偿一次页面缩放，内部内容跟随页面缩放。窗口按钮和笔记库菜单必须能独立点击，双击顶栏留白可切换最大化状态。

**新增界面的检查顺序**

1. 确定最小可用内容宽度。窄窗口采用单栏、下拉或覆盖详情，不能直接丢掉操作。
2. 在工作区内渲染，避免自建窗口壳、平台判断、负边距、系统按钮占位和全页缩放补偿。
3. 只注册当前可用的导航。未打开笔记库时隐藏文件和历史导航。插件申请沉浸浏览时可隐藏导航，桌面端始终保留窗口操作。
4. 按 [顶栏和工作区回归](../../e2e/titlebar-regression.md) 验证缩放、键盘、实际点击和明暗主题。

---

## 五、组件使用约定

1. **优先用 shadcn 组件**：Button、Input、ScrollArea、Separator、Tooltip、Card、Dialog 等，统一从 `@/shared/ui/*` 引入。
2. **新增组件**：用 `npx shadcn@latest add <name>` 拉取到 `src/shared/ui/`，再按需微调。
3. **组件归属**：单一模块使用的组件放 `src/modules/<module>/components/`；跨模块复用的组件才放 `src/shared/components/`；插件面板放对应插件目录。
4. **className 合并**一律用 `cn(...)`。
5. **图标**跟随文字色。侧栏导航使用 `NavigationIcon`，工具动作使用 `lucide-react`，尺寸默认 16/18/20。
6. **不引入**第二套组件库或额外 CSS 框架，避免风格割裂。

---

## 六、Do / Don't

**Do**
- 用语义 token（`bg-card`、`text-muted-foreground`、`border`）。
- 圆角遵循 4/6/8px 角色、阴影柔和，留白服从信息层级。
- 主导航用稳定底色和选中标记。浮层应在无模糊效果时仍可辨认。
- 亮暗双模式同时验证。

**Don't**
- ❌ 硬编码颜色（`bg-[#1e222b]`、`color: #fff`）。
- ❌ 重黑硬阴影、无语义地混用圆角或普通卡片超过 8px。
- ❌ 混入第二套 UI 库。
- ❌ 在组件里写死字体族，应继承 `--font-sans`。

---

## 七、关键文件索引

| 文件 | 作用 |
| --- | --- |
| `src/index.css` | 全局 token、明暗模式、`glass` 工具类、base 样式 |
| `src/shared/lib/utils.ts` | `cn()` className 合并 |
| `components.json` | shadcn/ui 配置（new-york / lucide / 别名） |
| `src/shared/ui/` | shadcn 组件源码（可改） |
| `src/shared/components/` | 跨模块复用的工作台组件 |
| `src/modules/` | 按用户功能组织的 Core 前端模块 |
| `vite.config.ts` | Tailwind 插件 + `@` 路径别名 |

---

## 八、维护原则

窗口能力由宿主提供，空间由容器决定，模块只管理自己的内容和交互。
