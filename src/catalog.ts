// Original imports outside the 20-case smoke suite stay available by ID and
// in saved versions. Do not drop them when a user saves the current view.
const archived = new Set([
  "SMK-21", "SMK-22", "SMK-24", "SMK-25", "SMK-26", "SMK-27", "SMK-28",
  "WEB-01", "WEB-02", "WEB-03", "WEB-04", "HTTP-01",
  "REG-01", "REG-02", "REG-03", "REG-04", "REG-05", "REG-06", "REG-07", "REG-08",
  "DRAFT-43", "DEMO-0", "DEMO-1", "DEMO-2",
]);

export function catalogCases<T extends { id: string; category: string }>(rows: T[]): T[] {
  return rows.filter(row => !archived.has(row.id)).map(row =>
    /^SMK-(0[1-9]|1[0-9]|20)$/.test(row.id)
      ? { ...row, category: "冒烟场景" }
      : row,
  );
}
