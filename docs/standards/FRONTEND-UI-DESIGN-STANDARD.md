# Pantheon Ops 前端 UI 设计规范

> **定位**：本规范面向 `pantheon-ops` 全部 `business/*` 业务域页面，严格继承锁定底座 `pantheon-base-v0.20.0` 的视觉 Token 与壳层契约，并以已对齐底座的 **CMDB 模块**（`CmdbHostList` / `CmdbGroupList` / `CmdbLabelSchemaList`）与 **Base 系统域**（`UserList`）为规范参照。
> **机械门禁**：本规范关键约束已固化为 `npm run check:business-ui-contract`（脚本见 `scripts/check-business-ui-contract.mjs`）与前端 `prebuild` 契约门禁。

---

## 一、设计原则

1. **继承 Base、不造轮子**：所有业务域页面沿用 `pantheon-base` 的字体、间距、语义色彩、圆角、暗色主题与响应式断点，不引入新 UI 框架或第二套基础皮肤。
2. **CMDB 与 Base 为参照，效率优先**：统一基础壳体、搜索筛选、表格、分页与弹窗规范，同时允许运维专属工作台（部署编排、日志/链路探索、K8s 上下文）在规范框架内保留业务高效交互。
3. **非颜色冗余表达**：所有运行态/告警/权限状态必须同时具备文本 + 语义色彩 + 形状/圆点/图标，不得仅靠颜色区分。
4. **明暗主题与窄屏一等公民**：任何页面改动必须在 `1440×900`（亮/暗）与 `390×844`（窄屏）下无横向溢出、无白块刺眼、无截断遮挡。

---

## 二、标准页面解剖结构

### 2.1 标准列表页（单表 / 主表 CRUD）

全部业务列表页自上而下严格采用 5 段式纵向流（`Space direction="vertical" size={16} className="system-page-template"`）：

```text
<PageContainer>
  <Space direction="vertical" size={16} className="system-page-template">
    1. <GovernanceSummaryBar />              // 标题、简述、核心 KPI（页级指标须明示“当前页”）
    2. [<K8sContextBar />]                   // 可选：集群/命名空间等全局上下文切换条
    3. <SearchToolbar />                     // 受控 keyword + inlineFilters + advancedFilters + 真实 onClearAll
    4. <TableBatchActionBar / ListHeaderActions />  // 主新增动作、刷新/导入导出、多选批量动作
    5. <Card className="page-panel system-list__table-card">
         <AppTable className="system-list__table" pagination={buildStandardPagination(...)} />
       </Card>
  </Space>
</PageContainer>
```

**强制规则**：

- **禁止**在功能模块内渲染 `<PageHeader>`（由壳层面包屑与 `GovernanceSummaryBar` 承担标题层级，底座 `check-shell-visual-contract.mjs` 强制拦截）。
- **禁止**在表格外裸露 `<AppTable>`（必须包裹 `<Card className="page-panel system-list__table-card">`）。
- **禁止**将主新增操作按钮随意堆放于无过滤功能的空壳 `<SearchToolbar onClearAll={() => undefined} extra={...} />` 中。

### 2.2 多 Tab 运维工作台（如 K8s 治理、告警中心、监控中心、ArgoCD）

- **禁止双层嵌套 Tabs**（例如 Tab 内再套 3~5 个子 Tab）；超出一级业务域的能力必须拆分为独立可路由菜单页。
- **筛选条必须作用域对齐**：只影响某个 Tab 的 `SearchToolbar` 必须放在该 TabPane 内部，禁止挂在 `<Tabs>` 外部导致切换其他 Tab 后出现“无效筛选条”。
- 每个独立 Tab 拥有独立的 `loading` / `error` 状态，并在切换激活时按需拉取数据，禁止首屏并发全拉导致状态互相覆盖。

### 2.3 详情页（主机详情、集群详情、任务详情、业务域详情、分发任务详情）

```text
<PageContainer>
  <Space direction="vertical" size={16} className="system-page-template">
    1. <BusinessPageHeader title={...} subtitle={...} extra={...} />   // 单一主标题 + 返回/关键操作
    2. <MetricCardGrid items={...} />                                   // 统一 KPI 卡片网格（不再重复主标题）
    3. 核心工作区（执行工作台 / 拓扑 / Tabs 分组信息）
    4. 历史事件 / 变更时间线 / 关联资源
  </Space>
</PageContainer>
```

- **禁止**在 `BusinessPageHeader` 与下方 Hero Card 中重复渲染两次相同的对象主标题。
- 异常/403/404 统一使用 `BusinessDetailError`。

---

## 三、搜索与筛选区规范（以 CMDB 为基准）

1. **统一组件**：列表搜索与筛选必须使用 Base `SearchToolbar`（`FilterPanel` 与旧搜索/重置按钮行已退役禁止）。
2. **受控清空**：使用 `onKeywordChange` 必须同时传入受控 `keyword`；`onClearAll` 必须执行真实重置动作，**严禁**写 `onClearAll={() => undefined}` 或 `onClearAll={() => {}}` 应付门禁。
3. **筛选归位**：高频筛选放入 `inlineFilters`，低频筛选放入 `advancedFilters` 弹层；**严禁**把下拉筛选条摆放在 `SearchToolbar` 之外的独立 `<Space>` 中（会破坏 `<=768px` 自动折叠）。
4. **时间范围统一**：可观测性等时序页面统一使用 `TimeRangeFilter`，禁止与原生 `<Input type="datetime-local">` 双重堆叠。

---

## 四、表格、分页与行操作规范

1. **统一表格壳体**：表格必须使用 `AppTable` 并附加 `className="system-list__table"`，置于 `<Card className="page-panel system-list__table-card">` 内。
2. **标准分页**：除已登记豁免的固定小配置表外，所有列表分页必须通过 `buildStandardPagination(...)` 构造，严禁省略 `pagination`（会退化为裸 Arco 分页）。
3. **行操作统一**：
   - 优先使用 `SystemRowActions` 或 `<Space size={4} className="system-list__actions">`；
   - 行内按钮统一 `type="text" size="small"`（禁止混用 `size="mini"` 描边按钮）；
   - 超过 4 个高频动作时折叠低频操作进抽屉或下拉菜单，禁止在操作列堆叠 6~7 个按钮；
   - 删除及不可逆危险操作必须 `status="danger"` + `<Popconfirm>` 或二次确认弹窗。
4. **四态完备**：列表与独立子面板必须显式处理 `PageLoading`、`PageEmpty`、`PageError`（含 `onRetry`）与 `403` 提示，禁止 `.catch(() => [])` 静默吞错。
5. **时间展示**：全部时间字段统一走 `formatDateTime(...)`，禁止在页面内私自写正则时间格式化函数或直接裸渲染原始 ISO 字符串。

---

## 五、弹窗、抽屉与表单规范

1. **零裸弹窗/抽屉**：全部业务域 `.tsx` **严禁**直接渲染 Arco `<Modal>` 或 `<Drawer>`，必须使用 `AppModal`（带 `.app-dialog` 与默认 `maskClosable={false}`）或 `AppDrawer`（带 `.app-drawer` 与默认 `maskClosable={false}`）。
2. **表单布局与提交栏**：表单分组使用 `FormSection`，自定义底部操作栏统一右对齐使用 `SubmitBar`（禁止左对齐裸 `<Space>` 按钮）。
3. **密钥输入**：单行密码/Secret/Token 统一使用 `PasswordInput`；多行私钥/Kubeconfig/证书统一使用 `SecretTextArea`。
4. **危险/复杂变更**：超过 3 个配置段或涉及目标主机/集群变更的创建流（部署任务、文件分发）应使用分步向导 `<Steps>` + 执行前预览确认，不得堆砌 300+ 行单页滚动表单。

---

## 六、视觉 Token、CSS 与主题规范

1. **语义 Token 唯一事实源**：
   - 文本：`--text-primary`、`--text-secondary`、`--text-tertiary`（严禁使用不存在的 `--color-text-secondary`）。
   - 表面与边框：`--panel-bg-solid`、`--panel-muted`、`--panel-border`、`--surface-lift`。
   - 语义色：`--brand-primary`、`--color-success`、`--color-warning`、`--color-error`、`--color-info`。
   - 间距：`--space-xs`（4px）、`--space-sm`（8px）、`--space-md`（12px）、`--space-lg`（16px）、`--space-xl`（24px）。
2. **暗色主题保护**：业务 CSS 中 `color-mix()` **禁止**混入硬编码 `#fff`/`#000`，必须使用 `var(--panel-bg-solid)` 等自适应表面 Token。
3. **禁止裸 Arco 色彩表达式**：禁止 `rgb(var(--primary-6))`、禁止 `--color-text-1` 等编号 Arco Token。
4. **禁止跨模块 CSS 依赖**：禁止如 `k8s` / `bizscope` 引入 `../cmdb/cmdb.css`；跨业务域共用样式统一沉淀到 `frontend/src/modules/business/shared/ops-shared.css`。
5. **内联样式预算**：新增业务 `.tsx` 文件内联 `style={{...}}` 不得超过 **6 处**，布局/间距/视觉样式优先写入模块化 CSS。

---

## 七、UI 设计门禁与验收要求

每次新增或修改业务 UI 页面，必须通过以下三道防线：

1. **静态契约门禁（CI 阻断）**：
   - `npm run check:business-ui-contract`（零容忍规则 + 基线棘轮）
   - `cd frontend && npm run build`（自动运行 `check:ui-contract`、`check:search-toolbar-contract`、`check:shell-visual-contract`、`check:password-toggle`、`check:i18n-hardcode`、`check:menu-contract`、`check:important-budget`）
2. **PR 治理自查**：按 `.github/PULL_REQUEST_TEMPLATE.md` 逐项勾选统一容器、`SearchToolbar`、`AppTable`/分页、`AppModal`/`AppDrawer`、语义 Token 与跨模块影响。
3. **真实浏览器验收**：至少验证 `1440×900`（亮/暗主题）与 `390×844` 窄屏、0 控制台错误、0 未捕获异常、0 横向溢出，并保留修改前后截图证据。特殊业务布局如需豁免单条规则，须在代码行尾追加 `business-ui-allow: <rule-id>` 并在 PR 说明业务原因。
