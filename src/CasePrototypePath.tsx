import { casePrototypePaths } from "./case-prototype-paths";

export default function CasePrototypePath({
  caseId,
  onOpenPage,
}: {
  caseId: string;
  onOpenPage: (path: string) => void;
}) {
  const entry = casePrototypePaths[caseId];

  return (
    <details className="case-api-chain">
      <summary>
        <strong>原型操作路径</strong>
        <span>{entry ? `${entry.steps.length} 个操作环节` : "待整理"}</span>
      </summary>
      <div className="case-api-body">
        {!entry ? (
          <p className="case-api-caption">尚未找到该用例的原型页面。</p>
        ) : (
          <>
            <p className="case-api-caption">点击页面名称，在工作台内打开对应原型。</p>
            <ol className="case-api-stages">
              {entry.steps.map(({ title, path, action }, index) => (
                <li key={`${path}-${action}`}>
                  <span className="case-api-index" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <button
                      className="case-prototype-page-link"
                      type="button"
                      onClick={() => onOpenPage(path)}
                    >
                      {title} <span aria-hidden="true">↗</span>
                    </button>
                    <p className="case-prototype-action">{action}</p>
                  </div>
                </li>
              ))}
            </ol>
            {entry.note && <p className="case-api-caption case-prototype-note">{entry.note}</p>}
          </>
        )}
      </div>
    </details>
  );
}
