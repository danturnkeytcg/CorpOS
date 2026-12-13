import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCSV,
  validate,
  summarize,
  templates,
} from "../../app/metrics.mjs";
test("quoted amounts and groups; malformed dates and blank numbers stop import", () => {
  const file = parseCSV(
    'Date,Region,Amount\n2026-02-28,"North, East","1,000.25"\n2026-02-29,A,5\n2026-02-01,B,',
  );
  const result = validate(file, file.map);
  assert.equal(result.issues.length, 2);
  assert.deepEqual(result.observations, [
    { day: "2026-02-28", category: "North, East", value: 1000.25 },
  ]);
  assert.throws(() => parseCSV("Date,Date\n1,2"), /unique/);
});
test("sample reports compare distinct dates and avoid false percentages", () => {
  for (const { csv } of Object.values(templates)) {
    const f = parseCSV(csv);
    const { observations, issues } = validate(f, f.map);
    assert.deepEqual(issues, []);
    assert.equal(summarize(observations).periods, 4);
  }
  const s = summarize([
    { day: "2026-12-01", value: 0 },
    { day: "2026-12-02", value: 10 },
    { day: "2026-12-02", value: 12 },
  ]);
  assert.equal(s.latest, 22);
  assert.equal(s.delta, null);
});
