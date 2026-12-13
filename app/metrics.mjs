import Papa from "papaparse";

export const templates = {
  "Sales overview": {
    title: "Net sales",
    unit: "USD",
    csv: "Date,Channel,Net sales\n2026-11-02,Retail,12000\n2026-11-02,Direct,7200\n2026-11-09,Retail,13400\n2026-11-09,Direct,7400\n2026-11-16,Retail,13000\n2026-11-16,Direct,9500\n2026-11-23,Retail,15900\n2026-11-23,Direct,8400\n2026-11-30,Retail,14800\n2026-11-30,Direct,10600\n2026-12-07,Retail,11900\n2026-12-07,Direct,9400",
  },
  "Support volume": {
    title: "New support tickets",
    unit: "number",
    csv: "Date,Team,Tickets\n2026-12-01,Billing,10\n2026-12-01,Product,15\n2026-12-02,Product,8\n2026-12-03,Billing,13\n2026-12-04,Product,16\n2026-12-05,Billing,7\n2026-12-06,Product,12\n2026-12-07,Billing,21",
  },
  "Order fulfillment": {
    title: "Orders shipped",
    unit: "number",
    csv: "Date,Location,Orders\n2026-12-01,East,120\n2026-12-02,West,154\n2026-12-03,East,184\n2026-12-04,West,173\n2026-12-05,East,132\n2026-12-06,West,135\n2026-12-07,East,192",
  },
};
export function parseCSV(text, prior = {}) {
  const { data, errors } = Papa.parse(text, {
    skipEmptyLines: "greedy",
    delimiter: ",",
    header: false,
  });
  if (errors.length) throw Error(errors[0].message);
  if (data.length < 2 || data.length > 5001)
    throw Error("Choose a CSV with a header and 1–5,000 data rows.");
  const headers = data.shift().map((x) => x.trim());
  if (
    headers.length < 2 ||
    headers.some((h) => !h || h.length > 100) ||
    new Set(headers).size !== headers.length
  )
    throw Error("Use unique, nonempty column names up to 100 characters.");
  const find = (key, re) =>
    headers.includes(prior[key])
      ? prior[key]
      : headers.find((h) => re.test(h)) || "";
  return {
    headers,
    rows: data,
    map: {
      day: find("day", /date|^day$/i),
      value: find(
        "value",
        /net sales|amount|value|revenue|tickets|orders|units/i,
      ),
      category: find("category", /category|channel|team|location|region/i),
    },
  };
}
export function validate({ headers, rows }, map) {
  const cols = Object.values(map).filter(Boolean);
  if (!map.day || !map.value || new Set(cols).size !== cols.length)
    return {
      issues: ["Select distinct columns for date, value and optional group."],
      observations: [],
    };
  const idx = Object.fromEntries(
    Object.entries(map).map(([k, v]) => [k, headers.indexOf(v)]),
  );
  const issues = [],
    observations = [];
  rows.forEach((row, n) => {
    const day = row[idx.day]?.trim(),
      category = map.category ? row[idx.category]?.trim() : "All";
    const raw = row[idx.value]?.trim() || "";
    const value = Number(raw.replaceAll(",", ""));
    let issue;
    if (row.length !== headers.length)
      issue = "Column count differs from header";
    else if (
      !/^\d{4}-\d\d-\d\d$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day
    )
      issue = "Use a valid YYYY-MM-DD date";
    else if (
      !/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw) ||
      Math.abs(value) > 1e12
    )
      issue = "Use a number up to one trillion";
    else if (!category || category.length > 100)
      issue = "Group must be 1–100 characters";
    if (issue) issues.push("Record " + (n + 1) + ": " + issue);
    else observations.push({ day, category, value });
  });
  return { issues, observations };
}
export function summarize(series) {
  const daily = new Map();
  for (const { day, value } of series)
    daily.set(day, (daily.get(day) || 0) + value);
  const points = [...daily].sort(([a], [b]) => a.localeCompare(b));
  const [date, latest] = points.at(-1) || [];
  const prior = points.slice(-5, -1);
  const total = points.reduce((sum, [, n]) => sum + n, 0);
  const baseline = prior.length
    ? prior.reduce((s, [, n]) => s + n, 0) / prior.length
    : null;
  const delta = baseline
    ? ((latest - baseline) / Math.abs(baseline)) * 100
    : null;
  return {
    points,
    latest,
    date,
    total,
    baseline,
    periods: prior.length,
    delta,
  };
}
