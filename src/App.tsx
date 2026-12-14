import { useEffect, useRef, useState, type FormEvent } from "react";
import ApiReference, { apiOperationCount } from "./ApiReference";
import initialCases from "./test-cases.json";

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
  book: (
    <>
      <path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Z" />
      <path d="M12 6v14" />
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
  prototype: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M8 9v11m4-7h5m-5 3h3" />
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

const statuses = {
  passed: "通过",
  failed: "失败",
  running: "运行中",
} as const;
type Status = keyof typeof statuses;
type TestCase = (typeof initialCases)[number] & { status: Status };
const workbenchCases: TestCase[] = initialCases.map((testCase) => ({
  ...testCase,
  status: testCase.result === "失败" ? "failed" : testCase.result === "通过" ? "passed" : "running",
}));
const environments = ["开发环境", "测试环境", "预发布环境", "生产环境"];

function isWebAddress(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
    );
  } catch {
    return false;
  }
}
const prototypeUrl = "https://modelhub.sergyyang.xyz/";
const moduleNames = [...new Set(initialCases.map(({ module }) => module))];
const moduleGroups = [
  { name: "运营端", modules: [] },
  { name: "企业端", modules: [] },
  { name: "政府端", modules: [] },
  { name: "冒烟场景", modules: moduleNames },
  { name: "回归场景", modules: [] },
];
const sourceOrder = new Map(initialCases.map(({ id }, index) => [id, index]));
const csvColumns = {
  module: "模块",
  id: "编号",
  date: "测试日期",
  version: "版本号",
  title: "用例名称",
  priority: "优先级",
  precondition: "前置条件",
  steps: "操作步骤",
  expected: "预期结果",
  result: "实际结果",
  status: "当前状态",
  notes: "备注",
} satisfies Record<keyof TestCase, string>;

export default function App() {
  const [cases, setCases] = useState(workbenchCases);
  const [removed, setRemoved] = useState<TestCase[]>([]);
  const [activeId, setActiveId] = useState<string | null>(initialCases[0]?.id ?? null);
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [appliedModules, setAppliedModules] = useState<string[]>([]);
  const [selectedCases, setSelectedCases] = useState<string[]>([]);
  const [moduleQuery, setModuleQuery] = useState("");
  const [expandedGroups, setExpandedGroups] = useState(["冒烟场景"]);
  const [caseQuery, setCaseQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [showModules, setShowModules] = useState(true);
  const [view, setView] = useState<"cases" | "docs" | "prototype">("cases");
  const showCases = view === "cases";
  const showDocs = view === "docs";
  const [notice, setNotice] = useState("");
  const [settings, setSettings] = useState({ environment: "测试环境", baseUrl: "", docsUrl: "" });
  const [settingsError, setSettingsError] = useState("");
  const settingsRef = useRef<HTMLDialogElement>(null);
  const settingsFormRef = useRef<HTMLFormElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (
        showCases &&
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
  }, [showCases]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const active = cases.find(({ id }) => id === activeId);
  const filtered = cases.filter(
    ({ id, title, module, status }) =>
      (!appliedModules.length || appliedModules.includes(module)) &&
      (scope === "all" || (scope === "selected" ? selectedCases.includes(id) : status === scope)) &&
      `${id} ${title}`.toLowerCase().includes(caseQuery.trim().toLowerCase()),
  );
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, lastPage);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageIds = visible.map(({ id }) => id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedCases.includes(id));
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

  function toggleIds(previous: string[], ids: string[], checked: boolean) {
    return checked
      ? [...new Set([...previous, ...ids])]
      : previous.filter((id) => !ids.includes(id));
  }

  function resetModules() {
    setSelectedModules([]);
    setAppliedModules([]);
    setModuleQuery("");
    setExpandedGroups(["冒烟场景"]);
    goToPage(1);
  }

  function removeCases(ids: string[]) {
    setRemoved(cases.filter(({ id }) => ids.includes(id)));
    setCases(cases.filter(({ id }) => !ids.includes(id)));
    setSelectedCases(selectedCases.filter((id) => !ids.includes(id)));
    if (activeId !== null && ids.includes(activeId)) setActiveId(null);
    setNotice(`已删除 ${ids.length} 条用例，可撤销`);
  }

  function undoRemove() {
    setCases(
      [...cases, ...removed].sort((a, b) => sourceOrder.get(a.id)! - sourceOrder.get(b.id)!),
    );
    setRemoved([]);
    setNotice("已撤销删除");
  }

  function openSettings() {
    setSettingsError("");
    settingsFormRef.current?.reset();
    settingsRef.current?.showModal();
  }

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const environment = String(data.get("environment") ?? "");
    const baseUrl = String(data.get("baseUrl") ?? "").trim();
    const docsUrl = String(data.get("docsUrl") ?? "").trim();
    if (!isWebAddress(baseUrl) || !isWebAddress(docsUrl)) {
      setSettingsError(
        "请输入以 http:// 或 https:// 开头的完整地址，且不要在地址中填写账号或密码。",
      );
      return;
    }
    setSettings({ environment, baseUrl, docsUrl });
    settingsRef.current?.close();
    setNotice("已应用工作台设置");
  }

  function changeStatus(id: string, status: Status) {
    setCases((previous) =>
      previous.map((testCase) => (testCase.id === id ? { ...testCase, status } : testCase)),
    );
    setNotice(`用例状态已更新为「${statuses[status]}」`);
  }

  function exportCases() {
    const columns = Object.keys(csvColumns) as (keyof TestCase)[];
    const escapeCell = (value: string) => {
      const text = /^[=+@\-\t\r\n]/.test(value) ? `'${value}` : value;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const content = [
      columns.map((key) => escapeCell(csvColumns[key])).join(","),
      ...cases
        .filter(({ id }) => selectedCases.includes(id))
        .map((testCase) =>
          columns
            .map((key) => escapeCell(key === "status" ? statuses[testCase.status] : testCase[key]))
            .join(","),
        ),
    ].join("\r\n");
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

  return (
    <div className="workbench">
      <header className="topbar">
        <h1>测试工作台</h1>
        <div className="product">
          <button
            type="button"
            className="environment-chip"
            onClick={openSettings}
            title="配置测试环境"
          >
            {settings.environment}
          </button>
          {view !== "prototype" && (
            <>
              <strong>数据</strong>
              <div className="product-value">
                {showDocs ? "默认模块.swagger.json" : "测试用例.xls"}
                <span>· {showDocs ? apiOperationCount : cases.length} 条</span>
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
            </>
          )}
        </div>
      </header>

      <div className={`workspace ${showModules && showCases ? "" : "hide-modules"}`}>
        <nav className="rail" aria-label="工作台侧栏">
          <div className="rail-inbox">
            <IconButton icon="inbox" label="通知" onClick={() => setNotice("暂无新通知")} />
            <span>1</span>
          </div>
          <IconButton
            icon="file"
            label="测试用例"
            className={showCases ? "rail-current" : undefined}
            onClick={() => {
              if (!showCases) {
                setView("cases");
                return;
              }
              setShowModules(true);
              setScope("all");
              goToPage(1);
            }}
          />
          <IconButton icon="bug" label="缺陷" onClick={() => setNotice("暂无关联缺陷")} />
          <IconButton
            icon="book"
            label="接口文档"
            className={showDocs ? "rail-current" : undefined}
            onClick={() => setView("docs")}
          />
          <IconButton icon="settings" label="工作台设置" onClick={openSettings} />
          <IconButton
            icon="prototype"
            label="原型图"
            className={view === "prototype" ? "rail-current" : undefined}
            onClick={() => setView("prototype")}
          />
          {showCases && (
            <IconButton
              icon={showModules ? "back" : "right"}
              label={showModules ? "收起模块面板" : "展开模块面板"}
              className="rail-back"
              onClick={() => setShowModules(!showModules)}
            />
          )}
        </nav>

        {showModules && showCases && (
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
                    selectedModules.length === moduleNames.length ? [] : moduleNames,
                  )
                }
              >
                {selectedModules.length === moduleNames.length ? "取消全选" : "全选"}
              </button>
            </div>
            <label className="module-search">
              <Icon name="search" />
              <input
                value={moduleQuery}
                onChange={(event) => setModuleQuery(event.target.value)}
                placeholder="搜索分类或模块"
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
                    (item) => !selectedModules.length || selectedModules.includes(item.module),
                  )?.id ?? null,
                );
              }}
            >
              <Icon name="cloud" />
              拉取所选模块
            </button>
            <div className="module-tree">
              {moduleGroups.map(({ name, modules }, index) => {
                const query = moduleQuery.trim().toLowerCase();
                const matchesGroup = name.toLowerCase().includes(query);
                const matchingModules = matchesGroup
                  ? modules
                  : modules.filter((module) => module.toLowerCase().includes(query));
                if (!matchesGroup && !matchingModules.length) return null;
                const expanded = expandedGroups.includes(name);
                const selectedCount = modules.filter((module) =>
                  selectedModules.includes(module),
                ).length;
                const count = cases.filter(({ module }) => modules.includes(module)).length;
                const groupId = `case-module-group-${index}`;
                return (
                  <div className="module-group" key={name}>
                    <div className="module-group-heading">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={groupId}
                        onClick={() =>
                          setExpandedGroups(toggleIds(expandedGroups, [name], !expanded))
                        }
                      >
                        <Icon name={expanded ? "down" : "right"} />
                        <Icon name="folder" />
                        <span>{name}</span>
                        <span className={`module-count${count ? "" : " is-empty"}`}>{count}</span>
                      </button>
                      {modules.length > 0 && (
                        <input
                          type="checkbox"
                          aria-label={`选择${name}的全部模块`}
                          checked={selectedCount === modules.length}
                          ref={(node) => {
                            if (node)
                              node.indeterminate =
                                selectedCount > 0 && selectedCount < modules.length;
                          }}
                          onChange={(event) =>
                            setSelectedModules(
                              toggleIds(selectedModules, modules, event.target.checked),
                            )
                          }
                        />
                      )}
                    </div>
                    <div id={groupId} className="module-children" hidden={!expanded}>
                      {matchingModules.map((module) => (
                        <div className="module-row" key={module}>
                          <label title={module}>
                            <input
                              type="checkbox"
                              checked={selectedModules.includes(module)}
                              onChange={(event) =>
                                setSelectedModules(
                                  toggleIds(selectedModules, [module], event.target.checked),
                                )
                              }
                            />
                            <span>{module}</span>
                            <span className="module-count">
                              {cases.filter((testCase) => testCase.module === module).length}
                            </span>
                          </label>
                        </div>
                      ))}
                      {!matchingModules.length && <p className="module-group-empty">暂无用例</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {showDocs && <ApiReference docsUrl={settings.docsUrl} />}
        {view === "prototype" && (
          <main className="prototype-panel" aria-labelledby="prototype-title">
            <header className="prototype-header">
              <h2 id="prototype-title">原型图</h2>
              <a href={prototypeUrl} target="_blank" rel="noopener noreferrer">
                在新标签页打开 <span aria-hidden="true">↗</span>
              </a>
            </header>
            <iframe
              className="prototype-frame"
              src={prototypeUrl}
              title="ModelHub 原型图"
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            />
          </main>
        )}
        <main className="main" hidden={!showCases}>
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
                {Object.entries(statuses).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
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
                    <span className={`case-status ${testCase.status}`}>
                      {statuses[testCase.status]}
                    </span>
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
                  <div className={`status-control ${active.status}`}>
                    <select
                      aria-label="用例状态"
                      value={active.status}
                      onChange={(event) => changeStatus(active.id, event.target.value as Status)}
                    >
                      {Object.entries(statuses).map(([value, label]) => (
                        <option value={value} key={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <Icon name="down" />
                  </div>
                  {active.priority && (
                    <span className="priority" title={`优先级 ${active.priority}`}>
                      {active.priority}
                    </span>
                  )}
                  {active.date && <span title="测试日期">{active.date}</span>}
                  {active.version && <span title="版本号">{active.version}</span>}
                </div>
                <div className="detail-content" key={active.id}>
                  {(
                    [
                      ["所属模块", active.module],
                      ["前置条件", active.precondition],
                      ["操作步骤", active.steps],
                      ["预期结果", active.expected],
                      ["原始测试结果", active.result],
                      ["备注", active.notes],
                    ] as const
                  )
                    .filter(([label, value]) => label !== "备注" || value)
                    .map(([label, value]) => (
                      <section className="case-field" key={label}>
                        <h3>{label}</h3>
                        <p className="case-field-value">{value || "—"}</p>
                      </section>
                    ))}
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
      <dialog className="settings-dialog" ref={settingsRef} aria-labelledby="settings-title">
        <form key={JSON.stringify(settings)} ref={settingsFormRef} onSubmit={saveSettings}>
          <header className="settings-heading">
            <div>
              <h2 id="settings-title">工作台设置</h2>
              <p>配置当前测试环境和接口文档入口。</p>
            </div>
            <IconButton
              icon="close"
              label="关闭设置"
              onClick={() => settingsRef.current?.close()}
            />
          </header>
          <div className="settings-fields">
            <label>
              <span>测试环境</span>
              <select name="environment" defaultValue={settings.environment}>
                {environments.map((environment) => (
                  <option key={environment}>{environment}</option>
                ))}
              </select>
            </label>
            <label>
              <span>接口基础地址</span>
              <input
                name="baseUrl"
                type="url"
                defaultValue={settings.baseUrl}
                placeholder="https://api.example.com"
                autoComplete="off"
              />
            </label>
            <label>
              <span>接口文档地址</span>
              <input
                name="docsUrl"
                type="url"
                defaultValue={settings.docsUrl}
                placeholder="https://api.example.com/docs"
                autoComplete="off"
              />
              <small>配置后，可从接口文档页面打开外部文档。</small>
            </label>
            {settingsError && (
              <p className="settings-error" role="alert">
                {settingsError}
              </p>
            )}
          </div>
          <footer className="settings-actions">
            <button type="button" onClick={() => settingsRef.current?.close()}>
              取消
            </button>
            <button type="submit">应用设置</button>
          </footer>
        </form>
      </dialog>
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
