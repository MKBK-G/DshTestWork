import {replay,labels,type RunMode} from './playwright'
import ExecutionMenu from './ExecutionMenu'
import Website from './Website'
import FlowPanel from './FlowPanel'

import {catalogCases} from "./catalog"
import {initial,rpc,accountVault} from './local'
import { useEffect, useMemo, useRef, useState } from "react";
import ApiReference, { apiOperationCount } from "./ApiReference";
import CaseApiChain from "./CaseApiChain";
import CaseEditor from "./CaseEditor";
import CasePrototypePath from "./CasePrototypePath";
import FixturePage from "./FixturePage";
import SettingsPage, { defaultSettings, parseMockData } from "./SettingsPage";
import TestReport from "./TestReport";
import { downloadCsv } from "./download-csv";
import {
  catalogGroups,
  emptyTestCase,
  initialModuleGroups,
  moduleKey,
  statuses,
  workbenchCases,

  type TestCase,
} from "./test-case-model";

const icons = {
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
  website: (
    <>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="5.5" rx="8" ry="3" />
      <path d="M4 5.5v13c0 4 16 4 16 0v-13M4 12c0 4 16 4 16 0" />
    </>
  ),
  report: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 16v-3m4 3V8m4 8v-5" />
    </>
  ),
  add: <path d="M12 5v14M5 12h14" />,
  edit: <path d="m14 6 4 4M5 15 16 4l4 4L9 19l-5 1 1-5Z" />,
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

const bugStatuses = {
  open: "未解决",
  resolved: "已解决",
} as const;
type BugStatus = keyof typeof bugStatuses;
type Bug = Omit<TestCase, "status"> & { status: BugStatus; sourceId: string };
type ListRecord = TestCase | Bug;
const recordStatuses = { ...statuses, ...bugStatuses } as const;
const csvColumns = {
  category: "分类",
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
} as const satisfies Partial<Record<keyof TestCase, string>>;

type WorkbenchView = "cases" | "bugs" | "docs" | "prototype" | "website" | "report" | "fixtures" | "settings";
const caseTextFields = [
  ["precondition", "前置条件"],
  ["steps", "操作步骤"],
  ["expected", "预期结果"],
  ["result", "原始测试结果"],
  ["notes", "备注"],
] as const;

function EditableCaseField({
  label,
  value,
  onSave,
  onEdit,
}: {
  label: string;
  value: string;
  onSave?: (value: string) => void;
  onEdit?: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const editable = onSave || onEdit;
  return (
    <section className="case-field">
      <h3>{label}</h3>
      {draft !== null && onSave ? (
        <form
          className="inline-case-editor"
          onSubmit={(event) => {
            event.preventDefault();
            onSave(draft);
            setDraft(null);
          }}
        >
          <textarea
            autoFocus
            aria-label={label}
            rows={Math.min(10, Math.max(3, draft.split("\n").length + 1))}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div>
            <button type="button" className="settings-secondary" onClick={() => setDraft(null)}>
              取消
            </button>
            <button type="submit" className="settings-save">
              保存
            </button>
          </div>
        </form>
      ) : editable ? (
        <button
          type="button"
          className="case-field-value case-editable-value"
          aria-label={`编辑${label}`}
          onClick={() => (onEdit ? onEdit() : setDraft(value))}
        >
          {value || "点击填写"}
          <Icon name="edit" />
        </button>
      ) : (
        <p className="case-field-value">{value || "—"}</p>
      )}
    </section>
  );
}

function useListState(initialId: string | null) {
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [appliedModules, setAppliedModules] = useState<string[]>([]);
  const [activeId, setActiveId] = useState(initialId);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [page, setPage] = useState(1);
  return {
    selectedModules, setSelectedModules, appliedModules, setAppliedModules,
    activeId,
    setActiveId,
    selectedIds,
    setSelectedIds,
    query,
    setQuery,
    scope,
    setScope,
    page,
    setPage,
  };
}

export default function App() {
  const [cases, setCases] = useState<TestCase[]>(initial.cases);
  const [bugs, setBugs] = useState<Bug[]>(initial.bugs);
  const [removedCases, setRemovedCases] = useState<TestCase[]>([]);
  const [removedBugs, setRemovedBugs] = useState<Bug[]>([]);
  const visibleCases = useMemo(() => catalogCases(cases), [cases]);
  const caseList = useListState(visibleCases[0]?.id ?? null);
  const [editing, setEditing] = useState<{
    initial: TestCase;
    isNew: boolean;
    focusModule?: boolean;
  } | null>(null);
  const nextSequence = useRef(1+Math.max(-1,...initial.cases.map((c:any)=>c.sequence)));
  const [moduleGroups, setModuleGroups] = useState<typeof initialModuleGroups>(initial.groups);
  const bugList = useListState(null);
  const [moduleQuery, setModuleQuery] = useState("");
  const [expandedGroups, setExpandedGroups] = useState(["冒烟场景"]);
  const [pageSize, setPageSize] = useState(20);
  const [showModules, setShowModules] = useState(true);
  const [viewHistory, setViewHistory] = useState<WorkbenchView[]>(["cases"]);
  const [docOperation, setDocOperation] = useState<string>();
  const [prototypePage, setPrototypePage] = useState<string>();
  const view = viewHistory.at(-1) ?? "cases";
  const showCases = view === "cases";
  const showBugs = view === "bugs";
  const showList = showCases || showBugs;
  const displayModules = showBugs || (showCases && showModules);
  const showDocs = view === "docs";
  const list = showBugs ? bugList : caseList;
  const {
    selectedModules, setSelectedModules, appliedModules, setAppliedModules,
    activeId,
    setActiveId,
    selectedIds,
    setSelectedIds,
    query,
    setQuery,
    scope,
    setScope,
    page,
    setPage,
  } = list;
  const sources = useMemo(() => new Map(visibleCases.map(c => [c.id, c])), [visibleCases]);
  const visibleBugs = useMemo(() => bugs.flatMap(bug => {
    const source = sources.get(bug.sourceId);
    return source ? [{ ...bug, category: source.category, module: source.module }] : [];
  }), [bugs, sources]);
  const records: ListRecord[] = showBugs ? visibleBugs : visibleCases;
  const sourceId = (row: ListRecord) => "sourceId" in row ? row.sourceId : row.id;
  const example = "示例:SMK-05";
  const inGroup = (row: ListRecord, name: string) =>
    name === "示例" ? sourceId(row) === "SMK-05" : row.category === name;
  const matchesModules = (row: ListRecord, keys: string[]) =>
    !keys.length || keys.includes(moduleKey(row.category, row.module)) ||
    (sourceId(row) === "SMK-05" && keys.includes(example));
  const folders = [...catalogGroups(records), {
    name: "示例" as const, modules: records.some(r => inGroup(r, "示例")) ? ["SMK-05"] : [],
  }];
  const moduleKeys = folders.flatMap(({name, modules}) => modules.map(m => moduleKey(name, m)));
  const itemName = showBugs ? "缺陷" : "用例";
  const statusOptions = Object.entries(showBugs ? bugStatuses : statuses);
  const [notice, setNotice] = useState("");
  const [settings, setSettings] = useState<typeof defaultSettings>({...initial.settings,accounts:accountVault.accounts});
  const revision=useRef(initial.rev)
  const pending=useRef(Promise.resolve())
  const dirty=useRef(0)
  const syncError=useRef(false)
  const last=useRef(JSON.stringify([initial.cases,initial.bugs,initial.groups,{...initial.settings,accounts:{}}]))
  useEffect(()=>{
    const clean={...settings,accounts:{}}
    const snapshot=JSON.stringify([cases,bugs,moduleGroups,clean])
    if(last.current===snapshot)return
    last.current=snapshot;dirty.current++
    pending.current=pending.current.then(async()=>{
      if(!syncError.current)revision.current=await rpc('save',{cases,bugs,groups:moduleGroups,settings:clean,rev:revision.current})
    }).catch(e=>{syncError.current=true;alert('保存失败，请先复制未保存内容。'+e.message)}).finally(()=>{dirty.current--})
  },[cases,bugs,moduleGroups,settings])
  useEffect(()=>{
    if(showCases)rpc('select',{id:caseList.activeId}).catch(()=>{})
  },[caseList.activeId,showCases])
  async function persistScripts(id:string,previous:any,next:any){
    await pending.current
    if(syncError.current||dirty.current)throw Error('工作台有未同步的更改，请先确认同步状态')
    const snapshot=await rpc('load')
    const row=snapshot.cases.find((c:any)=>c.id===id)
    const same=(a:any,b:any)=>JSON.stringify(a)===JSON.stringify(b)
    if(!row)throw Error('未找到当前用例')
    if(!same(row.automationScripts,next)){
      if(snapshot.rev!==revision.current||!same(row.automationScripts,previous)||dirty.current){
        syncExecuted(snapshot)
        throw Error('用例已在其他窗口更新。已保留本次草稿，请核对后再保存。')
      }
      row.automationScripts=next
      await rpc('save',{cases:snapshot.cases,groups:snapshot.groups,bugs:snapshot.bugs,settings:{...snapshot.settings,accounts:{}},rev:snapshot.rev})
    }
    const stored=await rpc('load')
    syncExecuted(stored)
    if(!same(stored.cases.find((c:any)=>c.id===id)?.automationScripts,next))
      throw Error('回读版本不一致，已保留草稿，请重新核对')
  }
  function syncExecuted(x:any){
    if(dirty.current||syncError.current||x.rev<=revision.current)return
    revision.current=x.rev
    last.current=JSON.stringify([x.cases,x.bugs,x.groups,x.settings])
    setCases(x.cases);setBugs(x.bugs);setModuleGroups(x.groups);setSettings(v=>({...x.settings,accounts:v.accounts}))
  }
  useEffect(()=>{
    const id=setInterval(async()=>{
      if(dirty.current||editing||syncError.current||view==='settings'||view==='fixtures'||document.activeElement?.matches('textarea,input,[contenteditable]'))return
      try{
        if(await rpc('rev')<=revision.current)return
        const x=await rpc('load')
        if(dirty.current||x.rev<=revision.current)return
        syncExecuted(x)
        setNotice('已同步 DSH 修改')
      }catch{}
    },2000)
    return ()=>clearInterval(id)
  },[editing,view])

  const preview =
    view === "website"
      ? { title: "网页", url: settings.baseUrl, addressLabel: "网页地址" }
      : view === "prototype"
        ? {
            title: "原型图",
            url:
              prototypePage && /^https?:/i.test(prototypePage)
                ? prototypePage
                : prototypePage && settings.prototypeUrl
                  ? new URL(prototypePage, settings.prototypeUrl).href
                  : settings.prototypeUrl,
            addressLabel: "原型图地址",
          }
        : null;
  const searchRef = useRef<HTMLInputElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (
        showList &&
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
  }, [showList]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const [compiled,setCompiled]=useState<any>()
  const [lastRun,setLastRun]=useState<any>()
  const runningScript=useRef(false)
  const [script,setScript]=useState<{id:string,stage:string,error?:boolean,busy?:boolean,passed?:boolean}|null>(null)
  async function executeCase(id:string,mode:RunMode){
    if(runningScript.current)return
    if(dirty.current||syncError.current){setNotice('请先确认当前修改已保存');return}
    runningScript.current=true
    const update=(stage:string)=>setScript({id,stage,busy:true})
    update('正在启动'+labels[mode])
    try{
      const result=await replay(id,revision.current,update,mode,compiled?.id===id?compiled:undefined,settings.accounts["测试环境"])
      // 回读本批次的新版本，让连续选择另一模式无需等待下一次定时同步。
      if(!dirty.current&&!syncError.current)try{syncExecuted(await rpc('load'))}catch{setNotice('执行记录已保存，请刷新查看用例状态')}
      setLastRun(result)
      setScript({id,stage:result.mode+' · '+result.status+' · '+result.evidence,passed:result.status==='通过',error:result.status!=='通过'})
    }catch(e:any){setScript({id,stage:e.message,error:true})}
    finally{runningScript.current=false}
  }
  const active = records.find(({ id }) => id === activeId);
  const linkedBug =
    active && showCases ? visibleBugs.find(bug => bug.sourceId === active.id) : undefined;
  const filtered = records.filter(
    (record) =>
      matchesModules(record, appliedModules) &&
      (scope === "all" ||
        (scope === "selected" ? selectedIds.includes(record.id) : record.status === scope)) &&
      `${record.id} ${record.title} ${"sourceId" in record ? record.sourceId : ""}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, lastPage);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageIds = visible.map(({ id }) => id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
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

  function removeRecords(ids: string[]) {
    if (showBugs) {
      setRemovedBugs(bugs.filter(({ id }) => ids.includes(id)));
      setBugs(bugs.filter(({ id }) => !ids.includes(id)));
    } else {
      setRemovedCases(cases.filter(({ id }) => ids.includes(id)));
      setCases(cases.filter(({ id }) => !ids.includes(id)));
      if (editing && ids.includes(editing.initial.id)) setEditing(null);
    }
    setSelectedIds(selectedIds.filter((id) => !ids.includes(id)));
    if (activeId !== null && ids.includes(activeId)) setActiveId(null);
    setNotice(`已删除 ${ids.length} 条${itemName}，可撤销`);
  }

  function undoRemove() {
    if (showBugs) {
      setBugs([
        ...bugs,
        ...removedBugs.filter((bug) => !bugs.some(({ sequence }) => sequence === bug.sequence)),
      ]);
      setRemovedBugs([]);
    } else {
      setCases([...cases, ...removedCases].sort((a, b) => a.sequence - b.sequence));
      setRemovedCases([]);
    }
    setNotice("已撤销删除");
  }

  function openView(next: Exclude<WorkbenchView, "cases">) {
    setEditing(null);
    setViewHistory((history) => (history.at(-1) === next ? history : [...history, next]));
  }

  function openApiDocs(operation?: string) {
    setDocOperation(operation);
    openView("docs");
  }

  function openPrototype(page?: string) {
    setPrototypePage(page);
    openView("prototype");
  }

  function openSettings() {
    openView("settings");
  }

  function changeBugStatus(id: string, status: BugStatus) {
    setBugs((previous) => previous.map((bug) => (bug.id === id ? { ...bug, status } : bug)));
    setNotice(`缺陷状态已更新为「${bugStatuses[status]}」`);
  }

  function revealRecord(record: ListRecord) {
    const targetList = "sourceId" in record ? bugList : caseList;
    if (!matchesModules(record, targetList.appliedModules)) {
      targetList.setAppliedModules([]);
      targetList.setSelectedModules([]);
    }
    targetList.setQuery("");
    targetList.setScope("all");
    targetList.setPage(1);
    targetList.setActiveId(record.id);
    if ("sourceId" in record) openView("bugs");
    else setViewHistory(["cases"]);
  }

  function convertToBug(testCase: TestCase) {
    if (testCase.status !== "failed") return;
    const existing = visibleBugs.find(bug => bug.sourceId === testCase.id);
    if (existing) {
      revealRecord(existing);
      return;
    }
    if(!window.confirm("已核实真实产品偏差并完成查重？确认后登记缺陷。"))return;
    let n=testCase.sequence+1;while([...bugs,...removedBugs].some(b=>b.id==="BUG-"+String(n).padStart(3,"0")))n++;
    const bug: Bug = {
      ...testCase,
      id: `BUG-${String(n).padStart(3, "0")}`,
      sourceId: testCase.id,
      status: "open",
    };
    setBugs((previous) => [bug, ...previous]);
    revealRecord(bug);
    setNotice(`已创建缺陷 ${bug.id}`);
  }

  function startNewCase() {
    const sequence = nextSequence.current;
    let number = sequence + 1;
    let id = `TC-${String(number).padStart(3, "0")}`;
    while (
      [...cases, ...removedCases].some((testCase) => testCase.id.toLowerCase() === id.toLowerCase())
    ) {
      id = `TC-${String(++number).padStart(3, "0")}`;
    }
    setEditing({ initial: emptyTestCase(sequence, id), isNew: true });
  }

  function saveCase(testCase: TestCase) {
    if (!editing) return;
    const { isNew, initial } = editing;
    const duplicate = [...cases, ...removedCases].some(
      ({ id, sequence }) =>
        sequence !== testCase.sequence && id.toLowerCase() === testCase.id.toLowerCase(),
    );
    if (duplicate) return "此用例编号已存在，请更换编号。";

    setModuleGroups((groups) =>
      groups.map((group) =>
        group.name === testCase.category && !group.modules.includes(testCase.module)
          ? { ...group, modules: [...group.modules, testCase.module] }
          : group,
      ),
    );
    setExpandedGroups((groups) => toggleIds(groups, [testCase.category], true));
    if (isNew) {
      nextSequence.current++;
      setCases((previous) => [...previous, testCase]);
      setAppliedModules([]);
      setSelectedModules([]);
      caseList.setQuery("");
      caseList.setScope("all");
      goToPage(Math.ceil((visibleCases.length + 1) / pageSize));
    } else {
      setCases((previous) =>
        previous.map((record) => (record.sequence === testCase.sequence ? testCase : record)),
      );
      if (initial.id !== testCase.id) {
        const updateSource = (records: Bug[]) =>
          records.map((bug) =>
            bug.sequence === testCase.sequence ? { ...bug, sourceId: testCase.id } : bug,
          );
        setBugs(updateSource);
        setRemovedBugs(updateSource);
        caseList.setSelectedIds((ids) => ids.map((id) => (id === initial.id ? testCase.id : id)));
      }
    }
    caseList.setActiveId(testCase.id);
    setEditing(null);
    setNotice(isNew ? "已新增用例" : "已保存用例");
  }

  function exportRecords() {
    const rows = selectedIds.length
      ? records.filter(({ id }) => selectedIds.includes(id))
      : filtered;
    if (!rows.length) return;
    const columns = Object.keys(csvColumns) as (keyof typeof csvColumns)[];
    downloadCsv(showBugs ? "缺陷单.csv" : "测试用例.csv", [
      [
        ...columns.map((key) => (showBugs && key === "title" ? "缺陷标题" : csvColumns[key])),
        ...(showBugs ? ["来源用例"] : ["原型操作路径", "接口链路"]),
      ],
      ...rows.map((record) => [
        ...columns.map((key) => (key === "status" ? recordStatuses[record.status] : record[key])),
        ...("sourceId" in record
          ? [record.sourceId]
          : [
              [
                ...record.prototypePath.steps.map(
                  ({ title, path, action }, index) =>
                    `${index + 1}. ${title}：${action}${path ? `（${path}）` : ""}`,
                ),
                record.prototypePath.note,
              ]
                .filter(Boolean)
                .join("\n"),
              record.apiChain
                .map(({ label, operations, note }, index) =>
                  [`${index + 1}. ${label}`, ...operations, note].filter(Boolean).join("\n"),
                )
                .join("\n\n"),
            ]),
      ]),
    ]);
    setNotice(`已导出 ${rows.length} 条${itemName}`);
  }

  async function copyRecord(record: ListRecord) {
    try {
      const source = "sourceId" in record ? `（来源：${record.sourceId}）` : "";
      await navigator.clipboard.writeText(`${record.id} ${record.title}${source}`);
      setNotice(`已复制${itemName}信息`);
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
          {(showList || showDocs) && (
            <>
              <strong>数据</strong>
              <div className="product-value">
                {showDocs ? "默认模块.swagger.json" : showBugs ? "缺陷单" : "测试用例.xls"}
                <span>· {showDocs ? apiOperationCount : records.length} 条</span>
                <Icon name="down" />
              </div>
              <IconButton
                icon="refresh"
                label="刷新工作台"
                onClick={() => {
                  resetModules();
                  setQuery("");
                  setScope("all");
                  setSelectedIds([]);
                  setActiveId(records[0]?.id ?? null);
                  setNotice("已刷新工作台");
                }}
              />
            </>
          )}
        </div>
      </header>

      <div className={`workspace ${displayModules ? "" : "hide-modules"}`}>
        <nav className="rail" aria-label="工作台侧栏">
          <IconButton
            icon="file"
            label="测试用例"
            className={showCases ? "rail-current" : undefined}
            onClick={() => {
              if (!showCases) {
                setViewHistory(["cases"]);
                return;
              }
              setShowModules(true);
              setScope("all");
              goToPage(1);
            }}
          />
          <IconButton
            icon="bug"
            label="缺陷"
            className={showBugs ? "rail-current" : undefined}
            onClick={() => openView("bugs")}
          />
          <IconButton
            icon="book"
            label="接口文档"
            className={showDocs ? "rail-current" : undefined}
            onClick={() => openApiDocs()}
          />
          <IconButton
            icon="prototype"
            label="原型图"
            className={view === "prototype" ? "rail-current" : undefined}
            onClick={() => openPrototype()}
          />
          <IconButton
            icon="website"
            label="网页"
            className={view === "website" ? "rail-current" : undefined}
            onClick={() => openView("website")}
          />
          <IconButton
            icon="report"
            label="测试报告"
            className={view === "report" ? "rail-current" : undefined}
            onClick={() => openView("report")}
          />
          <IconButton
            icon="database"
            label="Mock 数据"
            className={view === "fixtures" ? "rail-current" : undefined}
            onClick={() => openView("fixtures")}
          />
          <IconButton
            icon="settings"
            label="工作台设置"
            className={view === "settings" ? "rail-current" : undefined}
            onClick={openSettings}
          />
          {showCases ? (
            <IconButton
              icon={showModules ? "back" : "right"}
              label={showModules ? "收起模块面板" : "展开模块面板"}
              className="rail-back rail-module-toggle"
              onClick={() => setShowModules(!showModules)}
            />
          ) : (
            <IconButton
              icon="back"
              label="返回上一页"
              className="rail-back"
              onClick={() => setViewHistory((history) => history.slice(0, -1))}
            />
          )}
        </nav>

        {displayModules && (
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
                  setSelectedModules(moduleKeys.length > 0 && selectedModules.length === moduleKeys.length ? [] : moduleKeys)
                }
              >
                {moduleKeys.length > 0 && selectedModules.length === moduleKeys.length ? "取消全选" : "全选"}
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
                  records.find(
                    (item) =>
                      matchesModules(item, selectedModules),
                  )?.id ?? null,
                );
              }}
            >
              <Icon name="cloud" />
              拉取所选模块
            </button>
            <div className="module-tree">
              {folders.map(({ name, modules }, index) => {
                const query = moduleQuery.trim().toLowerCase();
                const matchesGroup = name.toLowerCase().includes(query);
                const matchingModules = matchesGroup
                  ? modules
                  : modules.filter((module) => module.toLowerCase().includes(query));
                if (!matchesGroup && !matchingModules.length) return null;
                const expanded = expandedGroups.includes(name);
                const groupKeys = modules.map((module) => moduleKey(name, module));
                const selectedCount = groupKeys.filter((key) =>
                  selectedModules.includes(key),
                ).length;
                const count = records.filter(row => inGroup(row, name)).length;
                const groupId = `case-module-group-${index}`;
                return (
                  <div className="module-group" key={name}>
                    <div className="module-group-heading">
                      <input
                        type="checkbox"
                        aria-label={`选择${name}的全部模块`}
                        disabled={modules.length === 0}
                        checked={modules.length > 0 && selectedCount === modules.length}
                        ref={(node) => {
                          if (node)
                            node.indeterminate =
                              selectedCount > 0 && selectedCount < modules.length;
                        }}
                        onChange={(event) =>
                          setSelectedModules(
                            toggleIds(selectedModules, groupKeys, event.target.checked),
                          )
                        }
                      />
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
                    </div>
                    <div id={groupId} className="module-children" hidden={!expanded}>
                      {matchingModules.map((module) => (
                        <div className="module-row" key={module}>
                          <label title={module}>
                            <input
                              type="checkbox"
                              checked={selectedModules.includes(moduleKey(name, module))}
                              onChange={(event) =>
                                setSelectedModules(
                                  toggleIds(
                                    selectedModules,
                                    [moduleKey(name, module)],
                                    event.target.checked,
                                  ),
                                )
                              }
                            />
                            <span>{module}</span>
                            <span className="module-count">
                              {
                                records.filter(
                                  (record) => inGroup(record, name) && (name === "示例" || record.module === module),
                                ).length
                              }
                            </span>
                          </label>
                        </div>
                      ))}
                      {!matchingModules.length && (
                        <p className="module-group-empty">暂无{itemName}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        )}

        {showDocs && (
          <ApiReference
            key={docOperation ?? "catalog"}
            initialOperation={docOperation}
            docsUrl={settings.docsUrl}
            mockData={parseMockData(settings.mockJson)}
          />
        )}
        {view === "report" && (
          <TestReport
            cases={visibleCases}
            moduleGroups={catalogGroups(visibleCases)}
            bugCount={visibleBugs.length}
            environment={settings.environment}
          />
        )}
        {view === "fixtures" && (
          <FixturePage mockJson={settings.mockJson} onMock={mockJson => setSettings(old => ({...old,mockJson}))} />
        )}
        {view === "settings" && (
          <SettingsPage
            settings={settings}
            onSave={async (next) => {
              if (!accountVault.tag) throw Error("账号存储未就绪，请重启工作台并确认 Windows 用户。");
              dirty.current++;
              const clean={...next,accounts:{}};
              const task=pending.current.then(async()=>{
                if(syncError.current) throw Error("请刷新工作台后重试。");
                const result=await rpc('settings-save',{settings:clean,accounts:next.accounts,tag:accountVault.tag,rev:revision.current});
                revision.current=result.rev;
                accountVault.tag=result.tag;
                accountVault.accounts=next.accounts;
                last.current=JSON.stringify([cases,bugs,moduleGroups,clean]);
                setSettings(next);
                setNotice("设置已保存，测试账号已在本机加密保存");
              }).finally(()=>{dirty.current--});
              pending.current=task.catch(()=>{});
              await task;
            }}
          />
        )}
        {preview && view === "website" && preview.url ? <Website url={preview.url} key={preview.url} /> : preview && (
          <main className="prototype-panel" aria-labelledby="preview-title">
            <header className="prototype-header">
              <h2 id="preview-title">{preview.title}</h2>
              {preview.url && (
                <a href={preview.url} target="_blank" rel="noopener noreferrer">
                  在新标签页打开 <span aria-hidden="true">↗</span>
                </a>
              )}
            </header>
            {preview.url ? (
              <iframe
                key={view}
                className="prototype-frame"
                src={preview.url}
                title={`${preview.title}预览`}
                referrerPolicy="no-referrer"
                sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              />
            ) : (
              <div className="prototype-empty">
                <p>尚未配置{preview.addressLabel}。</p>
                <button type="button" onClick={openSettings}>
                  前往设置
                </button>
              </div>
            )}
          </main>
        )}
        <main className="main" hidden={!showList}>
          <div className="toolbar">
            <label className="scope">
              <select
                aria-label={`筛选${itemName}范围或状态`}
                title={`按范围或状态筛选${itemName}`}
                value={scope}
                onChange={(event) => {
                  const next = event.target.value;
                  setScope(next);
                  if (
                    active &&
                    statusOptions.some(([status]) => status === next) &&
                    active.status !== next
                  ) {
                    setActiveId(null);
                  }
                  goToPage(1);
                }}
              >
                <option value="all">全部</option>
                <option value="selected">已选</option>
                <optgroup label="按状态筛选">
                  {statusOptions.map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </optgroup>
              </select>
              <span>{filtered.length}</span>
              <Icon name="down" />
            </label>
            <label className="case-search">
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  goToPage(1);
                }}
                placeholder={showBugs ? "搜索标题 / 缺陷 ID / 来源用例" : "搜索标题 / ID"}
                aria-label="搜索标题或 ID"
              />
              <kbd>/</kbd>
            </label>
            <div className="tools">
              {showCases && (
                <button
                  type="button"
                  className="add-case"
                  onClick={startNewCase}
                  title="新增用例"
                  aria-label="新增用例"
                >
                  <Icon name="add" />
                  <span>新增用例</span>
                </button>
              )}
              <IconButton
                icon="undo"
                label="撤销删除"
                disabled={!(showBugs ? removedBugs.length : removedCases.length)}
                onClick={undoRemove}
              />
              <IconButton
                icon="trash"
                label={`删除所选${itemName}`}
                disabled={!selectedIds.length}
                onClick={() => removeRecords(selectedIds)}
              />
              <button
                type="button"
                className="export-records"
                aria-label={`导出 CSV（${itemName}）`}
                title={
                  selectedIds.length
                    ? `导出已选的 ${selectedIds.length} 条${itemName}`
                    : `导出当前筛选的 ${filtered.length} 条${itemName}`
                }
                disabled={!selectedIds.length && !filtered.length}
                onClick={exportRecords}
              >
                <Icon name="upload" />
                <span>导出 CSV</span>
              </button>
            </div>
          </div>

          <div className={`panels ${active || (showCases && editing) ? "has-details" : ""}`}>
            <section className="cases" aria-label={`${itemName}列表`}>
              <div className="case-header case-grid">
                <input
                  type="checkbox"
                  aria-label={`选择当前页全部${itemName}`}
                  checked={allPageSelected}
                  onChange={(event) =>
                    setSelectedIds(toggleIds(selectedIds, pageIds, event.target.checked))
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
                    onClick={() => {
                      setEditing(null);
                      setActiveId(testCase.id);
                    }}
                  >
                    <input
                      type="checkbox"
                      aria-label={`选择${itemName} ${testCase.id}`}
                      checked={selectedIds.includes(testCase.id)}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) =>
                        setSelectedIds(toggleIds(selectedIds, [testCase.id], event.target.checked))
                      }
                    />
                    <span className="case-id" title={testCase.id}>
                      {testCase.id}
                    </span>
                    <button
                      className="case-title"
                      type="button"
                      title={testCase.title}
                      onClick={() => setActiveId(testCase.id)}
                    >
                      {testCase.title}
                    </button>
                    <span className={`case-status ${testCase.status}`}>
                      {recordStatuses[testCase.status]}
                    </span>
                  </div>
                ))}
                {!visible.length && (
                  <p className="empty">
                    {showBugs && !visibleBugs.length
                      ? "暂无缺陷，可在失败用例的详情中转为缺陷。"
                      : `没有符合条件的${itemName}`}
                  </p>
                )}
              </div>
              <footer className="pagination">
                <div className="selection-summary">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(toggleIds(selectedIds, pageIds, !allPageSelected))
                    }
                  >
                    {allPageSelected ? "取消全选" : "全选"}
                  </button>
                  <span>
                    {selectedIds.length ? `已选 ${selectedIds.length} 条` : `${filtered.length} 条`}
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

            {showCases && editing ? (
              <CaseEditor
                key={editing.initial.sequence}
                initial={editing.initial}
                isNew={editing.isNew}
                focusModule={editing.focusModule}
                moduleGroups={catalogGroups(visibleCases)}
                onCancel={() => setEditing(null)}
                onSave={saveCase}
              />
            ) : (
              active && (
                <section className="details" aria-label={`${itemName}详情`}>
                  <div className="detail-title">
                    <IconButton
                      icon="copy"
                      label={`复制${itemName}信息`}
                      onClick={() => void copyRecord(active)}
                    />
                    <span>{active.id}</span>
                    <h2>{active.title}</h2>
                    {!("sourceId" in active) && (
                      <button
                        type="button"
                        className="edit-case-header"
                        onClick={() => setEditing({ initial: active, isNew: false })}
                      >
                        <Icon name="edit" />
                        编辑用例
                      </button>
                    )}
                    <IconButton icon="close" label="关闭详情" onClick={() => setActiveId(null)} />
                  </div>
                  <div className="detail-meta">
                    <div className={`status-control ${active.status}`}>
                      <select
                        aria-label={`${itemName}状态`}
                        disabled={showCases} title={showCases?"状态由自动化执行结果更新":undefined}
                        value={active.status}
                        onChange={(event) => {
                          if ("sourceId" in active)
                            changeBugStatus(active.id, event.target.value as BugStatus);
                        }}
                      >
                        {statusOptions.map(([value, label]) => (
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
                    {showCases&&<ExecutionMenu generated={compiled?.id===active.id?compiled:undefined} key={active.id} id={active.id} busy={!!script?.busy}
                      onRun={mode=>void executeCase(active.id,mode)}/>}
                  </div>
                  <div className="detail-content" key={active.id}>
                    {showCases&&script?.id===active.id&&
                      <div className={'replay-status '+(script.error?'warn':script.passed?'ok':'')} role={script.error?'alert':'status'}>{script.stage}</div>}
                    <FlowPanel accounts={settings.accounts["测试环境"]} onVerified={(result:any)=>{syncExecuted(result.snapshot);setLastRun(result.run)}} key={active.id} enabled={showCases} updateScripts={(data:any)=>persistScripts(active.id,active.automationScripts,data)} afterSave={()=>pending.current} entry={active} onBinding={setCompiled} lastRun={lastRun?.id===active.id?lastRun:null} chains={showCases&&<>
                      <CasePrototypePath entry={active.prototypePath} onOpenPage={openPrototype} />
                      <CaseApiChain stages={active.apiChain} onOpenOperation={openApiDocs} />
                    </>}>
                    {"sourceId" in active && (
                      <section className="case-field">
                        <h3>来源用例</h3>
                        <div className="case-field-value bug-source">
                          {sources.has(active.sourceId) ? (
                            <button
                              type="button"
                              onClick={() => {
                                const source = sources.get(active.sourceId);
                                if (source) revealRecord(source);
                              }}
                            >
                              {active.sourceId}
                            </button>
                          ) : (
                            <span>{active.sourceId}</span>
                          )}
                          <span className="case-status failed">失败时转入</span>
                        </div>
                      </section>
                    )}
                    <EditableCaseField
                      label="所属模块"
                      value={`${active.category} / ${active.module}`}
                      onEdit={
                        "sourceId" in active
                          ? undefined
                          : () => setEditing({ initial: active, isNew: false, focusModule: true })
                      }
                    />
                    {caseTextFields
                      .filter(([field]) => field !== "notes" || showCases || active.notes)
                      .map(([field, label]) => (
                        <EditableCaseField
                          key={field}
                          label={label}
                          value={active[field]}
                          onSave={
                            "sourceId" in active
                              ? undefined
                              : (value) => {
                                  setCases((previous) =>
                                    previous.map((testCase) =>
                                      testCase.sequence === active.sequence
                                        ? { ...testCase, [field]: value }
                                        : testCase,
                                    ),
                                  );
                                  setNotice(`已保存${label}`);
                                }
                          }
                        />
                      ))}
                  </FlowPanel></div>
                  <footer className="detail-footer">
                    <IconButton
                      icon="copy"
                      label={`复制${itemName}信息`}
                      onClick={() => void copyRecord(active)}
                    />
                    <IconButton
                      icon="trash"
                      className="danger"
                      label={`删除当前${itemName}`}
                      onClick={() => removeRecords([active.id])}
                    />
                    {linkedBug ? (
                      <button
                        type="button"
                        className="convert-bug"
                        onClick={() => revealRecord(linkedBug)}
                      >
                        <Icon name="bug" />
                        查看缺陷
                      </button>
                    ) : (
                      active.status === "failed" && (
                        <button
                          type="button"
                          className="convert-bug"
                          onClick={() => convertToBug(active)}
                        >
                          <Icon name="bug" />
                          转为缺陷
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      className="close-detail"
                      onClick={() => setActiveId(null)}
                    >
                      <Icon name="close" />
                      关闭
                    </button>
                  </footer>
                </section>
              )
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
