import { caseApiChains, type Stage } from "./case-api-chains";
import { casePrototypePaths, type PrototypePath } from "./case-prototype-paths";
import initialCases from "./test-cases.json";

export const statuses = {
  passed: "通过",
  failed: "失败",
  running: "未执行",
  blocked: "阻塞",
} as const;
export type Status = keyof typeof statuses;
export const categories = ["运营端", "企业端", "政府端", "冒烟场景", "回归场景","待评审"] as const;
export type CaseCategory = (typeof categories)[number];
export type ModuleGroup = { name: CaseCategory; modules: string[] };
export type TestCase = (typeof initialCases)[number] & {
  sequence: number;
  automationScripts?: unknown;
  category: CaseCategory;
  status: Status;
  apiChain: Stage[];
  prototypePath: PrototypePath;
};

export const workbenchCases: TestCase[] = initialCases.map((testCase, sequence) => ({
  ...testCase,
  sequence,
  category: "冒烟场景",
  status: testCase.result === "失败" ? "failed" : testCase.result === "通过" ? "passed" : "running",
  apiChain: caseApiChains[testCase.id] ?? [],
  prototypePath: casePrototypePaths[testCase.id] ?? { steps: [] },
}));

export const initialModuleGroups: ModuleGroup[] = categories.map((name) => ({
  name,
  modules: [
    ...new Set(
      workbenchCases.filter(({ category }) => category === name).map(({ module }) => module),
    ),
  ],
}));

export function moduleKey(category: CaseCategory | "示例", module: string) {
  return `${category}:${module}`;
}

export function emptyTestCase(sequence: number, id: string): TestCase {
  return {
    sequence,
    id,
    title: "",
    category: "冒烟场景",
    module: "",
    priority: "P1",
    date: "",
    version: "",
    status: "running",
    precondition: "",
    steps: "",
    expected: "",
    result: "",
    notes: "",
    apiChain: [],
    prototypePath: { steps: [] },
  };
}

export function catalogGroups(rows: Pick<TestCase, "category" | "module">[]): ModuleGroup[] {
  return categories.map(name => ({
    name,
    modules: [...new Set(rows.filter(c => c.category === name).map(c => c.module))],
  }));
}
