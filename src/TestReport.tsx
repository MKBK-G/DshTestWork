import { useState } from "react";
import { downloadCsv } from "./download-csv";
import type { ModuleGroup, TestCase } from "./test-case-model";

type ReportCase = Pick<TestCase, "category" | "module" | "status">;

function progress(cases: ReportCase[]) {
  const totals = { passed: 0, failed: 0, running: 0, blocked: 0 };
  for (const testCase of cases) totals[testCase.status]++;
  return totals;
}

function StatusCells({ cases }: { cases: ReportCase[] }) {
  const { passed, failed, running, blocked } = progress(cases);
  return (
    <>
      <td>{cases.length}</td>
      <td className="case-status passed">{passed}</td>
      <td className="case-status failed">{failed}</td>
      <td className="case-status running">{running}</td>
      <td className="case-status blocked">{blocked}</td>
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
  const groups = moduleGroups.map(({ name, modules }) => {
    const groupCases = cases.filter(({ category }) => category === name);
    return {
      name,
      cases: groupCases,
      modules: modules.map((module) => ({
        name: module,
        cases: groupCases.filter((testCase) => testCase.module === module),
      })),
    };
  });
  const summary = [
    { label: "用例总数", value: cases.length, style: "" },
    { label: "通过", value: totals.passed, style: "passed" },
    { label: "失败", value: totals.failed, style: "failed" },
    { label: "未执行", value: totals.running, style: "running" },
    { label: "阻塞", value: totals.blocked, style: "blocked" },
    { label: "缺陷单", value: bugCount, style: "open" },
  ];

  function exportReport() {
    const counts = (rows: ReportCase[]) => {
      const { passed, failed, running, blocked } = progress(rows);
      return [rows.length, passed, failed, running, blocked];
    };
    const date = new Date().toLocaleDateString("sv-SE", {timeZone:"Asia/Shanghai"});
    downloadCsv(`测试报告-${date}.csv`, [
      ["测试报告", "当前环境", environment],
      ["层级", "分类", "模块", "总数", "通过", "失败", "未执行", "阻塞", "缺陷单"],
      ["总览", "", "", ...counts(cases), bugCount],
      ...groups.flatMap((group) => [
        ["分类", group.name, "", ...counts(group.cases), ""],
        ...group.modules.map((module) => [
          "子模块",
          group.name,
          module.name,
          ...counts(module.cases),
          "",
        ]),
      ]),
    ]);
  }

  return (
    <main className="report-page" aria-labelledby="report-title">
      <header className="report-heading">
        <div>
          <h2 id="report-title">测试报告</h2>
          <p>根据工作台中的当前用例状态和缺陷单汇总。</p>
        </div>
        <div className="report-actions">
          <span className="settings-account-environment">{environment}</span>
          <button type="button" className="report-export" onClick={exportReport}>
            导出报告
          </button>
        </div>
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
              <colgroup>
                <col className="report-module-column" />
                <col span={5} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">模块</th>
                  <th scope="col">总数</th>
                  <th scope="col">通过</th>
                  <th scope="col">失败</th>
                  <th scope="col">未执行</th>
                    <th scope="col">阻塞</th>
                </tr>
              </thead>
              {groups.map(({ name, modules, cases: groupCases }) => {
                const expanded = expandedGroups.includes(name);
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
                        <tr className="report-submodule" key={module.name}>
                          <th scope="row">{module.name}</th>
                          <StatusCells cases={module.cases} />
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
