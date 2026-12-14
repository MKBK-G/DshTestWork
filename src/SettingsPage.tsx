import { useState, type FormEvent } from "react";

const environments = ["开发环境", "测试环境", "预发布环境", "生产环境"] as const;
const accountRoles = [
  { id: "operations", name: "运营端" },
  { id: "enterprise", name: "企业端" },
  { id: "government", name: "政府端" },
] as const;
type Environment = (typeof environments)[number];
type AccountRole = (typeof accountRoles)[number]["id"];
type TestAccount = { username: string; password: string };
const emptyAccount: TestAccount = { username: "", password: "" };
const addressFields = {
  baseUrl: "接口基础地址",
  prototypeUrl: "原型图地址",
  docsUrl: "接口文档地址",
} as const;

export type WorkbenchSettings = {
  environment: Environment;
  baseUrl: string;
  prototypeUrl: string;
  docsUrl: string;
  mockJson: string;
  accounts: Partial<Record<Environment, Partial<Record<AccountRole, TestAccount>>>>;
};

export const defaultSettings: WorkbenchSettings = {
  environment: "测试环境",
  baseUrl: "",
  prototypeUrl: "https://modelhub.sergyyang.xyz/",
  docsUrl: "",
  mockJson: "{}",
  accounts: {},
};

export function parseMockData(json: string): Record<string, unknown> {
  const value: unknown = JSON.parse(json);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Mock 数据必须是一个 JSON 对象。");
  }
  if (
    Object.keys(value).some(
      (key) => !/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|TRACE) \/\S*$/.test(key),
    )
  ) {
    throw new Error(
      "请使用「请求方法 + 空格 + 路径」作为键，例如 GET /portal/home/company/progress。",
    );
  }
  return value as Record<string, unknown>;
}

function isWebAddress(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return /^https?:\/\//i.test(value) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export default function SettingsPage({
  settings,
  onSave,
}: {
  settings: WorkbenchSettings;
  onSave: (settings: WorkbenchSettings) => void;
}) {
  const [draft, setDraft] = useState(settings);
  const [error, setError] = useState("");
  const dirty =
    draft.environment !== settings.environment ||
    draft.baseUrl !== settings.baseUrl ||
    draft.docsUrl !== settings.docsUrl ||
    draft.prototypeUrl !== settings.prototypeUrl ||
    draft.mockJson !== settings.mockJson ||
    environments.some((environment) =>
      accountRoles.some(({ id }) => {
        const previous = settings.accounts[environment]?.[id] ?? emptyAccount;
        const current = draft.accounts[environment]?.[id] ?? emptyAccount;
        return previous.username !== current.username || previous.password !== current.password;
      }),
    );

  function update<K extends Exclude<keyof WorkbenchSettings, "accounts">>(
    field: K,
    value: WorkbenchSettings[K],
  ) {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setError("");
  }

  function updateAccount(role: AccountRole, field: keyof TestAccount, value: string) {
    setDraft((previous) => {
      const group = previous.accounts[previous.environment];
      return {
        ...previous,
        accounts: {
          ...previous.accounts,
          [previous.environment]: {
            ...group,
            [role]: { ...(group?.[role] ?? emptyAccount), [field]: value },
          },
        },
      };
    });
    setError("");
  }

  function normalizedMock() {
    return JSON.stringify(parseMockData(draft.mockJson), null, 2);
  }

  function showMockError(error: unknown) {
    setError(
      error instanceof Error && !(error instanceof SyntaxError)
        ? error.message
        : "Mock 数据不是有效的 JSON，请检查引号、逗号和括号。",
    );
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = { ...draft };
    for (const field of Object.keys(addressFields) as (keyof typeof addressFields)[]) {
      next[field] = draft[field].trim();
      if (!isWebAddress(next[field])) {
        setError(
          `${addressFields[field]}必须是以 http:// 或 https:// 开头的完整地址，且不能包含账号或密码。`,
        );
        document.getElementById(`settings-${field}`)?.focus();
        return;
      }
    }
    try {
      next.mockJson = normalizedMock();
    } catch (error) {
      showMockError(error);
      document.getElementById("settings-mockJson")?.focus();
      return;
    }
    setDraft(next);
    setError("");
    onSave(next);
  }

  function address(field: keyof typeof addressFields, placeholder: string, hint: string) {
    return (
      <label>
        <span>{addressFields[field]}</span>
        <input
          id={`settings-${field}`}
          name={field}
          type="url"
          inputMode="url"
          value={draft[field]}
          onChange={(event) => update(field, event.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
        />
        <small>{hint}</small>
      </label>
    );
  }

  return (
    <main className="settings-page" aria-labelledby="settings-title">
      <header className="settings-heading">
        <div>
          <h2 id="settings-title">工作台设置</h2>
          <p>管理测试环境、三端测试账号、外部资源和接口 Mock 响应。</p>
        </div>
        <button
          className="settings-save"
          type="submit"
          form="workbench-settings-form"
          disabled={!dirty}
        >
          保存设置
        </button>
      </header>

      <form id="workbench-settings-form" className="settings-form" noValidate onSubmit={save}>
        <div className="settings-scroller">
          <div className="settings-content">
            <section className="settings-section" aria-labelledby="settings-environment">
              <h3 id="settings-environment">测试环境</h3>
              <div className="settings-fields">
                <label>
                  <span>当前环境</span>
                  <select
                    value={draft.environment}
                    onChange={(event) => update("environment", event.target.value as Environment)}
                  >
                    {environments.map((environment) => (
                      <option key={environment}>{environment}</option>
                    ))}
                  </select>
                  <small>所选环境会显示在工作台顶部。</small>
                </label>
                {address("baseUrl", "https://api.example.com", "用于左侧「网页」入口的嵌入预览。")}
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-accounts">
              <div className="settings-section-heading">
                <h3 id="settings-accounts">测试账号</h3>
                <span className="settings-account-environment">{draft.environment}</span>
              </div>
              <p>
                为当前环境分别配置三端账号。密码仅在当前页面会话中保留，不会发送或用于自动登录。
              </p>
              <div className="settings-fields">
                {accountRoles.map(({ id, name }) => {
                  const account = draft.accounts[draft.environment]?.[id] ?? emptyAccount;
                  return (
                    <fieldset className="settings-account" key={`${draft.environment}-${id}`}>
                      <legend>{name}</legend>
                      <label>
                        <span>账号</span>
                        <input
                          aria-label={`${name}账号`}
                          value={account.username}
                          onChange={(event) => updateAccount(id, "username", event.target.value)}
                          placeholder="登录名、手机号或邮箱"
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </label>
                      <label>
                        <span>密码</span>
                        <input
                          aria-label={`${name}密码`}
                          type="password"
                          value={account.password}
                          onChange={(event) => updateAccount(id, "password", event.target.value)}
                          placeholder="输入测试账号密码"
                          autoComplete="new-password"
                        />
                      </label>
                    </fieldset>
                  );
                })}
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-links">
              <h3 id="settings-links">外部资源</h3>
              <div className="settings-fields">
                {address(
                  "prototypeUrl",
                  "https://modelhub.sergyyang.xyz/",
                  "用于左侧「原型图」的嵌入预览。",
                )}
                {address(
                  "docsUrl",
                  "https://api.example.com/docs",
                  "配置后，接口文档页可以打开此外部地址。",
                )}
              </div>
            </section>

            <section className="settings-section" aria-labelledby="settings-mock">
              <div className="settings-section-heading">
                <h3 id="settings-mock">Mock 数据</h3>
                <button
                  type="button"
                  className="settings-secondary"
                  onClick={() => {
                    try {
                      update("mockJson", normalizedMock());
                    } catch (error) {
                      showMockError(error);
                    }
                  }}
                >
                  格式化 JSON
                </button>
              </div>
              <p id="settings-mock-hint">
                以「请求方法 + 路径」为键填写 JSON，例如{" "}
                <code>GET /portal/home/company/progress</code>
                。保存后可在对应接口详情中预览，不会替换真实响应。
              </p>
              <textarea
                id="settings-mockJson"
                aria-label="Mock 数据 JSON"
                aria-describedby="settings-mock-hint"
                value={draft.mockJson}
                onChange={(event) => update("mockJson", event.target.value)}
                placeholder={'{\n  "GET /portal/home/company/progress": { "status": "pending" }\n}'}
                spellCheck={false}
                rows={7}
              />
            </section>
          </div>
        </div>

        <footer className="settings-actions">
          <div aria-live="polite">
            {error ? (
              <p className="settings-error" role="alert">
                {error}
              </p>
            ) : (
              <p>环境、地址和 Mock 数据保存在本地，账号与密码仅在本次会话中保留。</p>
            )}
          </div>
          <div className="settings-buttons">
            <button
              type="button"
              className="settings-secondary"
              disabled={!dirty}
              onClick={() => {
                setDraft(settings);
                setError("");
              }}
            >
              撤销修改
            </button>
            <button className="settings-save" type="submit" disabled={!dirty}>
              保存设置
            </button>
          </div>
        </footer>
      </form>
    </main>
  );
}
