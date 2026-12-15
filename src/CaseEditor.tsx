import { FixturePicker } from "./FixturePage";
import { useState, type FormEvent } from "react";
import { isDocumentedOperation } from "./CaseApiChain";
import { categories, statuses, type ModuleGroup, type TestCase } from "./test-case-model";

type LongField = "precondition" | "steps" | "expected" | "result" | "notes";
const longFields: [LongField, string, number][] = [
  ["precondition", "前置条件", 2],
  ["steps", "操作步骤", 4],
  ["expected", "预期结果", 3],
  ["result", "原始测试结果", 2],
  ["notes", "备注", 2],
];

function validPrototypeLink(path: string) {
  if (!path) return true;
  try {
    const url = new URL(path, "https://prototype.invalid/");
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export default function CaseEditor({
  initial,
  isNew,
  focusModule,
  moduleGroups,
  onCancel,
  onSave,
}: {
  initial: TestCase;
  isNew: boolean;
  focusModule?: boolean;
  moduleGroups: ModuleGroup[];
  onCancel: () => void;
  onSave: (testCase: TestCase) => string | undefined;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState("");

  function update<K extends keyof TestCase>(key: K, value: TestCase[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setError("");
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = {
      ...draft,
      id: draft.id.trim(),
      title: draft.title.trim(),
      module: draft.module.trim(),
      prototypePath: {
        ...draft.prototypePath,
        steps: draft.prototypePath.steps.map((step) => ({
          ...step,
          title: step.title.trim(),
          path: step.path.trim(),
          action: step.action.trim(),
        })),
      },
      apiChain: draft.apiChain.map((stage) => ({
        ...stage,
        label: stage.label.trim(),
        // Repeated calls include post-write verification.
        operations: stage.operations.map(op => op.trim().replace(/\s+/g, " ")).filter(Boolean),
      })),
    };
    if (!next.id || !next.title || !next.module) {
      setError("请填写用例编号、标题和所属模块。");
      return;
    }
    if (
      next.prototypePath.steps.some(
        (step) => !step.title || !step.action || !validPrototypeLink(step.path),
      )
    ) {
      setError("请为每个原型环节填写页面名称和操作说明；链接仅支持相对路径或 HTTP(S) 地址。");
      return;
    }
    const missingOperation = next.apiChain
      .flatMap(({ operations }) => operations)
      .find((key) => !isDocumentedOperation(key));
    if (missingOperation) {
      setError(`接口文档中未找到「${missingOperation}」，请检查请求方法和路径。`);
      return;
    }
    if (next.apiChain.some((stage) => !stage.label || !stage.operations.length)) {
      setError("每个接口阶段都需要名称和至少一个 Swagger 接口。");
      return;
    }
    setError(onSave(next) ?? "");
  }

  return (
    <form
      className="details case-editor"
      aria-label={isNew ? "新增用例" : "编辑用例"}
      onSubmit={save}
    >
      <header className="case-editor-heading">
        <h2>{isNew ? "新增用例" : "编辑用例"}</h2>
        {!isNew && <span>{initial.id}</span>}
      </header>
      <div className="case-editor-body">
        <div className="case-editor-grid">
          <label>
            用例编号
            <input
              required
              value={draft.id}
              onChange={(event) => update("id", event.target.value)}
            />
          </label>
          <label>
            优先级
            <input
              value={draft.priority}
              placeholder="例如 P1"
              onChange={(event) => update("priority", event.target.value)}
            />
          </label>
          <label className="case-editor-wide">
            用例标题
            <input
              required
              value={draft.title}
              onChange={(event) => update("title", event.target.value)}
            />
          </label>
          <label>
            分类
            <select
              value={draft.category}
              onChange={(event) => update("category", event.target.value as TestCase["category"])}
            >
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </label>
          <label>
            所属模块
            <input
              autoFocus={focusModule}
              required
              list="case-editor-modules"
              value={draft.module}
              onChange={(event) => update("module", event.target.value)}
              placeholder="选择已有模块或输入新模块"
            />
          </label>
          <datalist id="case-editor-modules">
            {moduleGroups
              .find(({ name }) => name === draft.category)
              ?.modules.map((module) => (
                <option key={module} value={module} />
              ))}
          </datalist>
          <label>
            用例状态
            <select
              value={draft.status}
              onChange={(event) => update("status", event.target.value as TestCase["status"])}
            >
              {Object.entries(statuses).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            测试日期
            <input
              type="date"
              value={draft.date}
              onChange={(event) => update("date", event.target.value)}
            />
          </label>
          <label className="case-editor-wide">
            版本号
            <input
              value={draft.version}
              onChange={(event) => update("version", event.target.value)}
            />
          </label>
        </div>

        <details className="case-editor-section">
          <summary>原型操作路径 · {draft.prototypePath.steps.length} 个环节</summary>
          {draft.prototypePath.steps.map((step, index) => (
            <fieldset key={index}>
              <legend>环节 {index + 1}</legend>
              {(
                [
                  ["title", "页面名称"],
                  ["path", "页面链接（可选）"],
                  ["action", "操作说明"],
                ] as const
              ).map(([key, title]) => (
                <label key={key}>
                  {title}
                  <input
                    value={step[key]}
                    onChange={(event) =>
                      update("prototypePath", {
                        ...draft.prototypePath,
                        steps: draft.prototypePath.steps.map((item, i) =>
                          i === index ? { ...item, [key]: event.target.value } : item,
                        ),
                      })
                    }
                  />
                </label>
              ))}
              <button
                type="button"
                className="case-editor-remove"
                onClick={() =>
                  update("prototypePath", {
                    ...draft.prototypePath,
                    steps: draft.prototypePath.steps.filter((_, i) => i !== index),
                  })
                }
              >
                移除环节
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            className="settings-secondary"
            onClick={() =>
              update("prototypePath", {
                ...draft.prototypePath,
                steps: [...draft.prototypePath.steps, { title: "", path: "", action: "" }],
              })
            }
          >
            添加原型环节
          </button>
          <label>
            路径说明
            <textarea
              rows={2}
              value={draft.prototypePath.note ?? ""}
              onChange={(event) =>
                update("prototypePath", { ...draft.prototypePath, note: event.target.value })
              }
            />
          </label>
        </details>

        <details className="case-editor-section">
          <summary>接口链路 · {draft.apiChain.length} 个阶段</summary>
          {draft.apiChain.map((stage, index) => (
            <fieldset key={index}>
              <legend>阶段 {index + 1}</legend>
              <label>
                阶段名称
                <input
                  value={stage.label}
                  onChange={(event) =>
                    update(
                      "apiChain",
                      draft.apiChain.map((item, i) =>
                        i === index ? { ...item, label: event.target.value } : item,
                      ),
                    )
                  }
                />
              </label>
              <label>
                Swagger 接口（每行一个）
                <textarea
                  rows={3}
                  value={stage.operations.join("\n")}
                  placeholder="GET /portal/home/company/progress"
                  onChange={(event) =>
                    update(
                      "apiChain",
                      draft.apiChain.map((item, i) =>
                        i === index
                          ? { ...item, operations: event.target.value.split("\n") }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <label>
                阶段说明
                <textarea
                  rows={2}
                  value={stage.note ?? ""}
                  onChange={(event) =>
                    update(
                      "apiChain",
                      draft.apiChain.map((item, i) =>
                        i === index ? { ...item, note: event.target.value } : item,
                      ),
                    )
                  }
                />
              </label>
              <button
                type="button"
                className="case-editor-remove"
                onClick={() =>
                  update(
                    "apiChain",
                    draft.apiChain.filter((_, i) => i !== index),
                  )
                }
              >
                移除阶段
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            className="settings-secondary"
            onClick={() => update("apiChain", [...draft.apiChain, { label: "", operations: [] }])}
          >
            添加接口阶段
          </button>
        </details>

        <FixturePicker onInsert={(key,token) => {
          const text=draft[key]||"";
          // Imported cases keep the historical spreadsheet result below the preconditions.
          const mark=key==="precondition"?text.search(/(?:^|\n)\s*原表记录/):-1;
          const before=mark<0?text:text.slice(0,mark);
          const after=mark<0?"":"\n"+text.slice(mark).trimStart();
          update(key,before+(before?" ":"")+token+after);
        }} />
        {longFields.map(([key, label, rows]) => (
          <label key={key}>
            {label}
            <textarea
              rows={rows}
              value={draft[key]}
              onChange={(event) => update(key, event.target.value)}
            />
          </label>
        ))}
      </div>
      <footer className="case-editor-footer">
        {error && <p role="alert">{error}</p>}
        <div>
          <button className="settings-secondary" type="button" onClick={onCancel}>
            取消
          </button>
          <button className="settings-save" type="submit">
            保存用例
          </button>
        </div>
      </footer>
    </form>
  );
}
