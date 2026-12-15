import reference from "./api-reference.json";
import type { Stage } from "./case-api-chains";

const operations = new Map(
  reference.operations.map((operation) => [`${operation.method} ${operation.path}`, operation]),
);
export const isDocumentedOperation = (key: string) => operations.has(key);

export default function CaseApiChain({
  stages,
  onOpenOperation,
}: {
  stages: Stage[];
  onOpenOperation: (operation: string) => void;
}) {
  const count = stages.flatMap(({ operations }) => operations).length;

  return (
    <details className="path-review">
      <summary>
        <strong>接口链路</strong>
        <span>{stages.length ? `${count} 次调用` : "暂无匹配"}</span>
      </summary>
      <div className="case-api-body">
        <p className="case-api-caption">
          按用例步骤与 Swagger 文档整理，包含备选分支，不代表实际请求顺序。
        </p>
        {!stages.length && (
          <p className="case-api-caption">当前文档没有已关联的接口，需结合实际调用记录确认。</p>
        )}
        {stages.length > 0 && (
          <ol className="case-api-stages">
            {stages.map(({ label, operations: keys, note }, index) => (
              <li key={`${index}-${label}`}>
                <span className="case-api-index" aria-hidden="true">
                  {index + 1}
                </span>
                <div>
                  <h4>{label}</h4>
                  <ul>
                    {keys.map((key, occurrence) => {
                      const operation = operations.get(key);
                      if (!operation) return <li key={occurrence}>{key} · 文档未匹配</li>;
                      return (
                        <li key={occurrence}>
                          <button
                            className="case-api-operation"
                            type="button"
                            onClick={() => onOpenOperation(key)}
                            title={`查看接口文档：${operation.title}`}
                          >
                            <span className={`api-method method-${operation.method.toLowerCase()}`}>
                              {operation.method}
                            </span>
                            <span>
                              <code>{operation.path}</code>
                              <small>{operation.title}</small>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {note && <p className="case-api-caption">{note}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </details>
  );
}
