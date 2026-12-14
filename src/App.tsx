import { useEffect, useRef, useState, type ReactNode } from "react";

const icons = {
  inbox: (
    <>
      <path d="M4 4h16l2 11v4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-4L4 4Z" />
      <path d="M2 15h6l2 3h4l2-3h6" />
    </>
  ),
  file: (
    <>
      <path d="M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
      <path d="M14 3v6h5M8 13h8m-8 4h6" />
    </>
  ),
  bug: (
    <>
      <rect x="7" y="6" width="10" height="14" rx="5" />
      <path d="m8 3 2 3m6-3-2 3M7 10 3 8m14 2 4-2M6 14H3m15 0h3M7 17l-4 3m14-3 4 3M8 11h8" />
    </>
  ),
  settings: (
    <>
      <path d="m10 2-1 3-2 1-3-.5L2.5 8l2 2v4l-2 2L4 18.5l3-.5 2 1 1 3h4l1-3 2-1 3 .5 1.5-2.5-2-2v-4l2-2L20 5.5l-3 .5-2-1-1-3z" />
      <circle cx="12" cy="12" r="3.4" />
    </>
  ),
  back: <path d="M20 12H4m7-7-7 7 7 7" />,
  folder: <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />,
  refresh: (
    <>
      <path d="M20 4v6h-6" />
      <path d="M20 10a8 8 0 1 0 0 5" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  cloud: (
    <>
      <path d="M7 18H6a4 4 0 0 1-1-8 7 7 0 0 1 13-1 4.5 4.5 0 0 1 .5 9H17m-5-6v9m-3-3 3 3 3-3" />
    </>
  ),
  down: <path d="m6 9 6 6 6-6" />,
  left: <path d="m15 6-6 6 6 6" />,
  right: <path d="m9 6 6 6-6 6" />,
  undo: (
    <>
      <path d="m9 5-5 5 5 5" />
      <path d="M4 10h10a5 5 0 1 1 0 10h-3" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7" />
    </>
  ),
  upload: (
    <>
      <path d="M7 18H6a4 4 0 0 1-1-8 7 7 0 0 1 13-1 4.5 4.5 0 0 1 .5 9H17m-5-6v9m-3-6 3-3 3 3" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 4H6a2 2 0 0 0-2 2v10" />
    </>
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
};

type IconName = keyof typeof icons;

function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

function IconButton({
  icon,
  label,
  onClick,
  disabled,
  className,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={`icon-button ${className ?? ""}`}
    >
      <Icon name={icon} />
    </button>
  );
}

type Module = { id: number; name: string; count?: number; children?: Module[] };
const modules: Module[] = [
  { id: 0, name: "未分组" },
  {
    id: 967,
    name: "智慧节能",
    count: 72,
    children: [
      { id: 968, name: "机房总览", count: 13 },
      { id: 969, name: "节能对比", count: 10 },
      { id: 970, name: "节能报表", count: 8 },
      { id: 971, name: "寻优日志", count: 11 },
      { id: 972, name: "主动寻优", count: 9 },
      { id: 973, name: "负荷预测", count: 9 },
      { id: 974, name: "节能大屏", count: 12 },
    ],
  },
  {
    id: 975,
    name: "冷源系统管理",
    count: 73,
    children: [
      { id: 976, name: "设备特性", count: 9 },
      { id: 977, name: "点位映射", count: 9 },
      { id: 978, name: "冷源系统", count: 8 },
      { id: 982, name: "拓扑编辑画布", count: 47 },
    ],
  },
  { id: 979, name: "端到端流程", count: 14 },
  { id: 980, name: "独立产品线授权", count: 15 },
];
const leaves = modules.flatMap((module) => module.children ?? [module]);
const overview = [
  "冷源系统切换与刷新加载",
  "刷新连点稳定性",
  "参数调整时序展示",
  "室外气象切换",
  "日期切换与统计口径",
  "时序指令甘特图与寻优日志跳转",
  "看板加载与 KPI 卡片核查",
  "负荷预测曲线与能耗分解核查",
  "能耗分解交互",
  "负荷预测图表交互",
];
const comparison = ["分项对比区结构核查", "对比图与悬浮提示", "导出", "明细表与分页默认态"];
const sampleTitles = [
  "页面加载",
  "默认状态核查",
  "筛选条件切换",
  "列表分页",
  "详情展示",
  "数据刷新",
  "空数据状态",
  "异常提示",
  "数据一致性核查",
  "信息展示",
  "日期范围选择",
  "搜索结果核查",
];
type TestCase = { id: number; title: string; moduleId: number };
const initialCases: TestCase[] = [
  ...overview.map((title) => ({ title: `机房总览-${title}`, moduleId: 968 })),
  ...comparison.map((title) => ({ title: `节能对比-${title}`, moduleId: 969 })),
  ...leaves.flatMap(({ id, name, count }) =>
    Array.from(
      {
        length: (count ?? 0) - (id === 968 ? overview.length : id === 969 ? comparison.length : 0),
      },
      (_, index) => ({
        title: `${name}-${sampleTitles[index % sampleTitles.length]}${index >= sampleTitles.length ? `（${Math.floor(index / sampleTitles.length) + 1}）` : ""}`,
        moduleId: id,
      }),
    ),
  ),
].map((item, index) => ({ ...item, id: 17844 + index }));

const referenceSteps = [
  ["展开顶部冷源系统下拉框", "下拉候选列出后台冷源系统创建的工程清单；进入页面时下拉框已有选中项"],
  [
    "选择另一工程，点击「刷新」",
    "四张 KPI 卡、负荷预测曲线、能耗分解、时序指令甘特图、室外气象全部按所选工程数据加载展示",
  ],
  ["切换回原工程，点击「刷新」", "各数据区恢复按原工程数据展示"],
];

export default function App() {
  const [cases, setCases] = useState(initialCases);
  const [removed, setRemoved] = useState<TestCase[]>([]);
  const [activeId, setActiveId] = useState<number | null>(17844);
  const [opened, setOpened] = useState([967, 975]);
  const [selectedModules, setSelectedModules] = useState<number[]>([]);
  const [appliedModules, setAppliedModules] = useState<number[]>([]);
  const [selectedCases, setSelectedCases] = useState<number[]>([]);
  const [moduleQuery, setModuleQuery] = useState("");
  const [caseQuery, setCaseQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [showModules, setShowModules] = useState(true);
  const [notice, setNotice] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (
        event.key === "/" &&
        !(
          event.target instanceof HTMLElement &&
          event.target.closest("input, select, textarea, [contenteditable]")
        )
      ) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }
    document.addEventListener("keydown", focusSearch);
    return () => document.removeEventListener("keydown", focusSearch);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const active = cases.find(({ id }) => id === activeId);
  const filtered = cases.filter(
    ({ id, title, moduleId }) =>
      (!appliedModules.length || appliedModules.includes(moduleId)) &&
      (scope !== "selected" || selectedCases.includes(id)) &&
      `${id} ${title}`.includes(caseQuery.trim()),
  );
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, lastPage);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageIds = visible.map(({ id }) => id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedCases.includes(id));
  const allModuleIds = leaves.map(({ id }) => id);
  const pages = Array.from({ length: lastPage }, (_, index) => index + 1).filter(
    (value) =>
      lastPage <= 7 ||
      value <= 2 ||
      value === lastPage ||
      Math.abs(value - currentPage) <= 1 ||
      (currentPage <= 4 && value <= 5),
  );

  function goToPage(value: number) {
    setPage(value);
    rowsRef.current?.scrollTo(0, 0);
  }

  function toggleIds(previous: number[], ids: number[], checked: boolean) {
    return checked
      ? [...new Set([...previous, ...ids])]
      : previous.filter((id) => !ids.includes(id));
  }

  function resetModules() {
    setSelectedModules([]);
    setAppliedModules([]);
    setModuleQuery("");
    setOpened([967, 975]);
    goToPage(1);
  }

  function removeCases(ids: number[]) {
    setRemoved(cases.filter(({ id }) => ids.includes(id)));
    setCases(cases.filter(({ id }) => !ids.includes(id)));
    setSelectedCases(selectedCases.filter((id) => !ids.includes(id)));
    if (activeId !== null && ids.includes(activeId)) setActiveId(null);
    setNotice(`已删除 ${ids.length} 条用例，可撤销`);
  }

  function undoRemove() {
    setCases([...cases, ...removed].sort((a, b) => a.id - b.id));
    setRemoved([]);
    setNotice("已撤销删除");
  }

  function exportCases() {
    const content = [
      "ID,标题,状态",
      ...cases
        .filter(({ id }) => selectedCases.includes(id))
        .map(({ id, title }) => `${id},"${title.replaceAll('"', '""')}",未改`),
    ].join("\n");
    const url = URL.createObjectURL(
      new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "测试用例.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice("已导出所选用例");
  }

  async function copyCase(testCase: TestCase) {
    try {
      await navigator.clipboard.writeText(`${testCase.id} ${testCase.title}`);
      setNotice("已复制用例信息");
    } catch {
      setNotice("无法访问剪贴板");
    }
  }

  function renderModule(module: Module, child = false, parentMatches = false): ReactNode {
    const query = moduleQuery.trim();
    const label = `${module.id}-${module.name}`;
    const matches = parentMatches || label.includes(query);
    if (!matches && !module.children?.some((item) => `${item.id}-${item.name}`.includes(query)))
      return null;
    const ids = module.children?.map(({ id }) => id) ?? [module.id];
    const expanded = opened.includes(module.id) || !!query;
    return (
      <div key={module.id}>
        <div className={`module-row ${child ? "child" : ""}`}>
          {module.children && (
            <button
              type="button"
              className={`tree-trigger ${expanded ? "expanded" : ""}`}
              aria-label={`${expanded ? "折叠" : "展开"}${module.name}`}
              aria-expanded={expanded}
              onClick={() => setOpened(toggleIds(opened, [module.id], !expanded))}
            >
              <Icon name="right" />
            </button>
          )}
          <label>
            <input
              type="checkbox"
              checked={ids.every((id) => selectedModules.includes(id))}
              onChange={(event) =>
                setSelectedModules(toggleIds(selectedModules, ids, event.target.checked))
              }
            />
            <span>{label}</span>
            {module.count !== undefined && <span className="module-count">{module.count}</span>}
          </label>
        </div>
        {expanded && module.children?.map((item) => renderModule(item, true, matches))}
      </div>
    );
  }

  return (
    <div className="workbench">
      <header className="topbar">
        <h1>测试工作台</h1>
        <div className="product">
          <strong>产品</strong>
          <div className="product-value">
            节能优化 V2.0（59）<span>· 已结束</span>
            <Icon name="down" />
          </div>
          <IconButton
            icon="refresh"
            label="刷新工作台"
            onClick={() => {
              resetModules();
              setCaseQuery("");
              setScope("all");
              setSelectedCases([]);
              setActiveId(cases[0]?.id ?? null);
              setNotice("已刷新工作台");
            }}
          />
        </div>
      </header>

      <div className={`workspace ${showModules ? "" : "hide-modules"}`}>
        <nav className="rail" aria-label="工作台侧栏">
          <div className="rail-inbox">
            <IconButton icon="inbox" label="通知" onClick={() => setNotice("暂无新通知")} />
            <span>1</span>
          </div>
          <IconButton
            icon="file"
            label="测试用例"
            className="rail-current"
            onClick={() => {
              setShowModules(true);
              setScope("all");
              goToPage(1);
            }}
          />
          <IconButton icon="bug" label="缺陷" onClick={() => setNotice("暂无关联缺陷")} />
          <IconButton
            icon="settings"
            label="工作台设置"
            onClick={() => setNotice("当前使用默认工作台设置")}
          />
          <IconButton
            icon={showModules ? "back" : "right"}
            label={showModules ? "收起模块面板" : "展开模块面板"}
            className="rail-back"
            onClick={() => setShowModules(!showModules)}
          />
        </nav>

        {showModules && (
          <aside className="modules" aria-label="模块">
            <div className="module-heading">
              <Icon name="folder" />
              <h2>模块</h2>
              <span className="muted">已选 {selectedModules.length} 模块</span>
              <IconButton icon="refresh" label="刷新模块" onClick={resetModules} />
              <button
                type="button"
                className="all-modules"
                onClick={() =>
                  setSelectedModules(
                    selectedModules.length === allModuleIds.length ? [] : allModuleIds,
                  )
                }
              >
                {selectedModules.length === allModuleIds.length ? "取消全选" : "全选"}
              </button>
            </div>
            <label className="module-search">
              <Icon name="search" />
              <input
                value={moduleQuery}
                onChange={(event) => setModuleQuery(event.target.value)}
                placeholder="搜索模块（ID / 名称）"
                aria-label="搜索模块"
              />
            </label>
            <button
              type="button"
              className="pull"
              disabled={!selectedModules.length && !appliedModules.length}
              onClick={() => {
                setAppliedModules([...selectedModules]);
                goToPage(1);
                setActiveId(
                  cases.find(
                    (item) => !selectedModules.length || selectedModules.includes(item.moduleId),
                  )?.id ?? null,
                );
              }}
            >
              <Icon name="cloud" />
              拉取所选模块
            </button>
            <div className="module-tree">{modules.map((module) => renderModule(module))}</div>
          </aside>
        )}

        <main className="main">
          <div className="toolbar">
            <label className="scope">
              <select
                aria-label="用例范围"
                value={scope}
                onChange={(event) => {
                  setScope(event.target.value);
                  goToPage(1);
                }}
              >
                <option value="all">全部</option>
                <option value="selected">已选</option>
              </select>
              <span>{filtered.length}</span>
              <Icon name="down" />
            </label>
            <label className="case-search">
              <input
                ref={searchRef}
                value={caseQuery}
                onChange={(event) => {
                  setCaseQuery(event.target.value);
                  goToPage(1);
                }}
                placeholder="搜索标题 / ID"
                aria-label="搜索标题或 ID"
              />
              <kbd>/</kbd>
            </label>
            <div className="tools">
              <IconButton
                icon="undo"
                label="撤销删除"
                disabled={!removed.length}
                onClick={undoRemove}
              />
              <IconButton
                icon="trash"
                label="删除所选用例"
                disabled={!selectedCases.length}
                onClick={() => removeCases(selectedCases)}
              />
              <IconButton
                icon="upload"
                label="导出所选用例"
                disabled={!selectedCases.length}
                onClick={exportCases}
              />
            </div>
          </div>

          <div className={`panels ${active ? "has-details" : ""}`}>
            <section className="cases" aria-label="测试用例列表">
              <div className="case-header case-grid">
                <input
                  type="checkbox"
                  aria-label="选择当前页全部用例"
                  checked={allPageSelected}
                  onChange={(event) =>
                    setSelectedCases(toggleIds(selectedCases, pageIds, event.target.checked))
                  }
                />
                <span>ID</span>
                <span>标题</span>
                <span>状态</span>
              </div>
              <div className="case-rows" ref={rowsRef}>
                {visible.map((testCase) => (
                  <div
                    key={testCase.id}
                    className={`case-row case-grid ${activeId === testCase.id ? "active" : ""}`}
                    onClick={() => setActiveId(testCase.id)}
                  >
                    <input
                      type="checkbox"
                      aria-label={`选择用例 ${testCase.id}`}
                      checked={selectedCases.includes(testCase.id)}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) =>
                        setSelectedCases(
                          toggleIds(selectedCases, [testCase.id], event.target.checked),
                        )
                      }
                    />
                    <span className="case-id">{testCase.id}</span>
                    <button
                      className="case-title"
                      type="button"
                      title={testCase.title}
                      onClick={() => setActiveId(testCase.id)}
                    >
                      {testCase.title}
                    </button>
                    <span className="case-status">未改</span>
                  </div>
                ))}
                {!visible.length && <p className="empty">没有符合条件的用例</p>}
              </div>
              <footer className="pagination">
                <div className="selection-summary">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCases(toggleIds(selectedCases, pageIds, !allPageSelected))
                    }
                  >
                    {allPageSelected ? "取消全选" : "全选"}
                  </button>
                  <span>
                    {selectedCases.length
                      ? `已选 ${selectedCases.length} 条`
                      : `${filtered.length} 条`}
                  </span>
                </div>
                <div className="page-controls">
                  <IconButton
                    icon="left"
                    label="上一页"
                    disabled={currentPage === 1}
                    onClick={() => goToPage(currentPage - 1)}
                  />
                  {pages.map((value, index) => (
                    <span className="page-item" key={value}>
                      {index > 0 && value - pages[index - 1] > 1 && (
                        <span className="ellipsis">···</span>
                      )}
                      <button
                        type="button"
                        aria-current={currentPage === value ? "page" : undefined}
                        onClick={() => goToPage(value)}
                      >
                        {value}
                      </button>
                    </span>
                  ))}
                  <IconButton
                    icon="right"
                    label="下一页"
                    disabled={currentPage === lastPage}
                    onClick={() => goToPage(currentPage + 1)}
                  />
                  <label className="page-size">
                    <select
                      aria-label="每页条数"
                      value={pageSize}
                      onChange={(event) => {
                        setPageSize(Number(event.target.value));
                        goToPage(1);
                      }}
                    >
                      {[10, 20, 50].map((size) => (
                        <option key={size} value={size}>
                          {size} 条/页
                        </option>
                      ))}
                    </select>
                    <Icon name="down" />
                  </label>
                </div>
              </footer>
            </section>

            {active && (
              <section className="details" aria-label="用例详情">
                <div className="detail-title">
                  <IconButton
                    icon="copy"
                    label="复制用例信息"
                    onClick={() => void copyCase(active)}
                  />
                  <span>{active.id}</span>
                  <h2>{active.title}</h2>
                  <IconButton icon="close" label="关闭详情" onClick={() => setActiveId(null)} />
                </div>
                <div className="detail-meta">
                  <span className="status-dot">未改</span>
                  <span>—</span>
                  <span>功能测试</span>
                  <span className="priority" title="优先级 1">
                    1
                  </span>
                  <span className="manual">手工</span>
                </div>
                <div className="detail-content" key={active.id}>
                  <h3>前置</h3>
                  <p className="precondition">
                    {active.id === 17844
                      ? "账号具备「智慧节能→机房总览」菜单权限；后台冷源系统存在 2 个及以上工程且均有运行数据"
                      : "账号具备对应模块的菜单权限，且已有可用测试数据。"}
                  </p>
                  <h3>步骤</h3>
                  <ol className="steps">
                    {(active.id === 17844
                      ? referenceSteps
                      : [
                          [
                            `打开「${leaves.find(({ id }) => id === active.moduleId)?.name ?? "测试用例"}」页面`,
                            "页面正常加载并展示对应工程的数据。",
                          ],
                          [`检查${active.title.split("-").at(-1)}`, "页面展示和操作结果符合预期。"],
                        ]
                    ).map(([action, expected], index) => (
                      <li key={action}>
                        <div>
                          <span>{index + 1}</span>
                          <p>{action}</p>
                        </div>
                        <div className="expected">
                          <span>预</span>
                          <p>{expected}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
                <footer className="detail-footer">
                  <IconButton
                    icon="copy"
                    label="复制用例信息"
                    onClick={() => void copyCase(active)}
                  />
                  <IconButton
                    icon="trash"
                    className="danger"
                    label="删除当前用例"
                    onClick={() => removeCases([active.id])}
                  />
                  <button type="button" className="close-detail" onClick={() => setActiveId(null)}>
                    <Icon name="close" />
                    关闭
                  </button>
                </footer>
              </section>
            )}
          </div>
        </main>
      </div>
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
