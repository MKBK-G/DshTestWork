type ReportCase = { module: string; status: "passed" | "failed" | "running" };

function progress(cases: ReportCase[]) {
  const totals = { passed: 0, failed: 0, running: 0 };
  for (const testCase of cases) totals[testCase.status]++;
  return totals;
}

export default function TestReport({
  cases,
  bugCount,
  environment,
}: {
  cases: ReportCase[];
  bugCount: number;
  environment: string;
}) {
  const totals = progress(cases);
  const modules = [...new Set(cases.map(({ module }) => module))];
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
              <tbody>
                {modules.map((module) => {
                  const rows = cases.filter((testCase) => testCase.module === module);
                  const { passed, failed, running } = progress(rows);
                  return (
                    <tr key={module}>
                      <th scope="row">{module}</th>
                      <td>{rows.length}</td>
                      <td className="case-status passed">{passed}</td>
                      <td className="case-status failed">{failed}</td>
                      <td className="case-status running">{running}</td>
                    </tr>
                  );
                })}
                {!modules.length && (
                  <tr>
                    <td colSpan={5} className="empty">
                      暂无测试用例
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
