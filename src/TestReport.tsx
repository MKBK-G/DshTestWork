import { useState } from "react";

type ReportCase = { module: string; status: "passed" | "failed" | "running" };
type ModuleGroup = { name: string; modules: readonly string[] };

function progress(cases: ReportCase[]) {
  const totals = { passed: 0, failed: 0, running: 0 };
  for (const testCase of cases) totals[testCase.status]++;
  return totals;
}

function StatusCells({ cases }: { cases: ReportCase[] }) {
  const { passed, failed, running } = progress(cases);
  return (
    <>
      <td>{cases.length}</td>
      <td className="case-status passed">{passed}</td>
      <td className="case-status failed">{failed}</td>
      <td className="case-status running">{running}</td>
    </>
  );
}

export default function TestReport({
  cases,
  moduleGroups,
  bugCount,
  environment,
}: {
  cases: ReportCase[];
  moduleGroups: readonly ModuleGroup[];
  bugCount: number;
  environment: string;
}) {
  const [expandedGroups, setExpandedGroups] = useState(["冒烟场景"]);
  const totals = progress(cases);
  const summary = [
    { label: "用例总数", value: cases.length, style: "" },
    { label: "通过", value: totals.passed, style: "passed" },
    { label: "失败", value: totals.failed, style: "failed" },
    { label: "运行中", value: totals.running, style: "running" },
    { label: "缺陷单", value: bugCount, style: "open" },
  ];

  return (
    <main className="report-page" aria-labelledby="report-title">
      <header className="report-heading">
        <div>
          <h2 id="report-title">测试报告</h2>
          <p>根据工作台中的当前用例状态和缺陷单汇总。</p>
        </div>
        <span className="settings-account-environment">{environment}</span>
      </header>
      <div className="report-content">
        <dl className="report-summary">
          {summary.map(({ label, value, style }) => (
            <div className="report-metric" key={label}>
              <dt>{label}</dt>
              <dd className={style ? `case-status ${style}` : undefined}>{value}</dd>
            </div>
          ))}
        </dl>
        <section className="report-breakdown" aria-labelledby="report-modules">
          <h3 id="report-modules">模块统计</h3>
          <div className="report-table-wrap">
            <table className="report-table">
              <thead>
                <tr>
                  <th scope="col">模块</th>
                  <th scope="col">总数</th>
                  <th scope="col">通过</th>
                  <th scope="col">失败</th>
                  <th scope="col">运行中</th>
                </tr>
              </thead>
              {moduleGroups.map(({ name, modules }) => {
                const expanded = expandedGroups.includes(name);
                const groupCases = cases.filter(({ module }) => modules.includes(module));
                return (
                  <tbody key={name}>
                    <tr className="report-group">
                      <th scope="row">
                        {modules.length ? (
                          <button
                            type="button"
                            className="report-group-toggle"
                            aria-expanded={expanded}
                            onClick={() =>
                              setExpandedGroups((groups) =>
                                expanded
                                  ? groups.filter((group) => group !== name)
                                  : [...groups, name],
                              )
                            }
                          >
                            <svg viewBox="0 0 12 12" aria-hidden="true">
                              <path d="m4 2 4 4-4 4" />
                            </svg>
                            {name}
                          </button>
                        ) : (
                          <span className="report-group-label">{name}</span>
                        )}
                      </th>
                      <StatusCells cases={groupCases} />
                    </tr>
                    {expanded &&
                      modules.map((module) => (
                        <tr className="report-submodule" key={module}>
                          <th scope="row">{module}</th>
                          <StatusCells
                            cases={groupCases.filter((testCase) => testCase.module === module)}
                          />
                        </tr>
                      ))}
                  </tbody>
                );
              })}
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
