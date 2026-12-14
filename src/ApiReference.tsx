import { useState } from "react";
import reference from "./api-reference.json";
import "./api-reference.css";

type Schema = {
  $ref?: string;
  type?: string;
  format?: string;
  description?: string;
  required?: string[];
  items?: Schema;
  additionalProperties?: Schema;
  properties?: Record<string, Schema>;
  allOf?: Schema[];
  enum?: (string | number | boolean | null)[];
};
type Operation = {
  path: string;
  method: string;
  title: string;
  description: string;
  tags: string[];
  deprecated: boolean;
  parameters: {
    name: string;
    location: string;
    required: boolean;
    description: string;
    schema: Schema;
  }[];
  responses: { code: string; description: string; schema: Schema }[];
};

const operations: Operation[] = reference.operations;
const schemas: Record<string, Schema> = reference.schemas;
export const apiOperationCount = operations.length;

const groupLabels: Record<string, string> = {
  ops: "运营端",
  enterprise: "企业端",
  government: "政府端",
  portal: "门户",
  potral: "门户",
  system: "系统管理",
  v1: "开放接口",
};
const groupOf = (operation: Operation) => groupLabels[operation.path.split("/")[1]] ?? "公共与其他";
const groups = [...new Set(operations.map(groupOf))];
const methods = [...new Set(operations.map(({ method }) => method))].sort();
const operationId = ({ method, path }: Operation) => `${method} ${path}`;
const refName = (ref: string) => ref.replace(/^#\/definitions\//, "");
const hasSchema = (schema: Schema) => Object.keys(schema).length > 0;

function MethodBadge({ method }: { method: string }) {
  return <span className={`api-method method-${method.toLowerCase()}`}>{method}</span>;
}

function schemaType(schema: Schema): string {
  if (schema.$ref) return refName(schema.$ref);
  if (schema.items) return `array<${schemaType(schema.items)}>`;
  return (
    [schema.type ?? (schema.properties || schema.allOf ? "object" : ""), schema.format]
      .filter(Boolean)
      .join(" · ") || "—"
  );
}

function SchemaView({ schema, ancestry = [] }: { schema: Schema; ancestry?: string[] }) {
  const [expanded, setExpanded] = useState(false);
  const name = schema.$ref ? refName(schema.$ref) : "";
  const resolved = (name && schemas[name]) || schema;
  const recursive = Boolean(name && ancestry.includes(name));
  const trail = name ? [...ancestry, name] : ancestry;
  const fields = Object.entries(resolved.properties ?? {});
  const expandable =
    !recursive &&
    Boolean(
      fields.length || resolved.items || resolved.additionalProperties || resolved.allOf?.length,
    );
  return (
    <div className="api-schema">
      {expandable ? (
        <button
          type="button"
          aria-expanded={expanded}
          className="api-schema-toggle"
          onClick={() => setExpanded(!expanded)}
        >
          <span aria-hidden="true">{expanded ? "▾" : "▸"}</span> 结构{" "}
          <code>{schemaType(schema)}</code>
        </button>
      ) : (
        <span className="api-schema-type">
          <code>{schemaType(schema)}</code>
          {recursive && "（循环引用）"}
        </span>
      )}
      {resolved.enum?.length ? (
        <p className="api-schema-enum">可选值：{resolved.enum.map(String).join("、")}</p>
      ) : null}
      {expanded && expandable && (
        <div className="api-schema-fields">
          {fields.map(([field, value]) => (
            <div key={field} className="api-schema-field">
              <div>
                <code>{field}</code>
                {resolved.required?.includes(field) && <small>必填</small>}
              </div>
              {value.description && <p>{value.description}</p>}
              <SchemaView schema={value} ancestry={trail} />
            </div>
          ))}
          {resolved.items && <SchemaView schema={resolved.items} ancestry={trail} />}
          {resolved.additionalProperties && (
            <SchemaView schema={resolved.additionalProperties} ancestry={trail} />
          )}
          {resolved.allOf?.map((entry, index) => (
            <SchemaView key={index} schema={entry} ancestry={trail} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function ApiReference({
  docsUrl,
  mockData,
  initialOperation,
}: {
  docsUrl: string;
  mockData: Record<string, unknown>;
  initialOperation?: string;
}) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [method, setMethod] = useState("");
  const [selection, setSelection] = useState(initialOperation ?? operationId(operations[0]));
  const keywords = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = operations.filter(
    (operation) =>
      (!method || operation.method === method) &&
      (!group || groupOf(operation) === group) &&
      keywords.every((keyword) =>
        `${operation.method} ${operation.path} ${operation.title} ${groupOf(operation)} ${operation.tags.join(" ")}`
          .toLowerCase()
          .includes(keyword),
      ),
  );
  const active = filtered.find((operation) => operationId(operation) === selection) ?? filtered[0];
  const params = active?.parameters.filter(({ location }) => location !== "body");
  const bodies = active?.parameters.filter(({ location }) => location === "body");

  return (
    <main className="api-reference" aria-labelledby="api-title">
      <header className="api-heading">
        <div>
          <h2 id="api-title">接口文档</h2>
          <p>
            {reference.info.title} <span>·</span> Swagger {reference.info.swagger} <span>·</span>{" "}
            {apiOperationCount} 个接口操作
          </p>
        </div>
        {docsUrl && (
          <a className="api-external-link" href={docsUrl} target="_blank" rel="noopener noreferrer">
            在新标签页打开外部文档 <span aria-hidden="true">↗</span>
          </a>
        )}
      </header>

      <div className="api-layout">
        <section className="api-catalog" aria-label="接口列表">
          <div className="api-filters">
            <input
              type="search"
              aria-label="搜索接口"
              placeholder="搜索接口名称或路径"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="api-filter-row">
              <select
                aria-label="接口模块"
                value={group}
                onChange={(event) => setGroup(event.target.value)}
              >
                <option value="">全部模块</option>
                {groups.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
              <select
                aria-label="请求方法"
                value={method}
                onChange={(event) => setMethod(event.target.value)}
              >
                <option value="">全部方法</option>
                {methods.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="api-catalog-heading">
            <h3>接口列表</h3>
            <span>{filtered.length} 项</span>
          </div>
          <div className="api-list">
            {filtered.map((operation) => {
              const id = operationId(operation);
              return (
                <button
                  type="button"
                  key={id}
                  className="api-list-item"
                  aria-current={active === operation ? "true" : undefined}
                  onClick={() => setSelection(id)}
                >
                  <MethodBadge method={operation.method} />
                  <span>
                    <strong>{operation.title}</strong>
                    <code title={operation.path}>{operation.path}</code>
                  </span>
                </button>
              );
            })}
            {!filtered.length && <p className="api-empty">没有符合条件的接口</p>}
          </div>
        </section>

        <section
          className="api-details"
          aria-label="接口详情"
          key={active ? operationId(active) : "empty"}
        >
          {active ? (
            <>
              <header className="api-detail-heading">
                <p>{[groupOf(active), ...active.tags].join(" / ")}</p>
                <h3>
                  {active.title} {active.deprecated && <small>已弃用</small>}
                </h3>
                <div className="api-route">
                  <MethodBadge method={active.method} />
                  <code>{active.path}</code>
                </div>
              </header>
              {active.description && (
                <section className="api-section">
                  <h4>接口说明</h4>
                  <p>{active.description}</p>
                </section>
              )}
              <section className="api-section">
                <h4>请求参数</h4>
                {params?.length ? (
                  <div className="api-table-wrap">
                    <table className="api-table">
                      <thead>
                        <tr>
                          <th>名称</th>
                          <th>位置</th>
                          <th>类型</th>
                          <th>必填</th>
                          <th>说明</th>
                        </tr>
                      </thead>
                      <tbody>
                        {params.map((param, index) => (
                          <tr key={`${param.location}-${param.name}-${index}`}>
                            <td>
                              <code>{param.name}</code>
                            </td>
                            <td>{param.location}</td>
                            <td>
                              <code>{schemaType(param.schema)}</code>
                            </td>
                            <td>{param.required ? "是" : "否"}</td>
                            <td>{param.description || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="api-secondary">无路径、查询或请求头等参数。</p>
                )}
              </section>
              {bodies?.length ? (
                <section className="api-section">
                  <h4>请求体</h4>
                  {bodies.map((body, index) => (
                    <div className="api-response" key={index}>
                      <p>
                        {body.description || body.schema.description || body.name}
                        {body.required && " · 必填"}
                      </p>
                      <SchemaView schema={body.schema} />
                    </div>
                  ))}
                </section>
              ) : null}
              <section className="api-section">
                <h4>响应</h4>
                {active.responses.map(({ code, description, schema }) => (
                  <div className="api-response" key={code}>
                    <p>
                      <code className={`api-code${code.startsWith("2") ? " success" : ""}`}>
                        {code}
                      </code>{" "}
                      {description}
                    </p>
                    {hasSchema(schema) && <SchemaView schema={schema} />}
                  </div>
                ))}
              </section>
              {Object.hasOwn(mockData, operationId(active)) && (
                <section className="api-section">
                  <h4>Mock 响应</h4>
                  <pre className="api-mock-preview">
                    {JSON.stringify(mockData[operationId(active)], null, 2)}
                  </pre>
                </section>
              )}
            </>
          ) : (
            <p className="api-empty">调整搜索条件后，选择接口查看详情。</p>
          )}
        </section>
      </div>
    </main>
  );
}
