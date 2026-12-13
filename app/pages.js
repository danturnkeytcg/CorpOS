import { useState, useEffect } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Plus,
  Trash2,
  LayoutDashboard,
  ChartNoAxesCombined,
  Boxes,
} from "lucide-react";
import { summarize } from "./metrics.mjs";

const types = [
  "Number",
  "Line chart",
  "Bar chart",
  "Table",
  "Pivot table",
  "Ranked list",
  "Filter bar",
  "Text note",
];
const gallery = [
  [
    "Executive overview",
    "A snapshot of your key measures across reports.",
    LayoutDashboard,
    [6, 0, 0, 1, 5],
  ],
  [
    "Sales analysis",
    "Daily totals and a breakdown by channel or region.",
    ChartNoAxesCombined,
    [6, 0, 1, 2, 4],
  ],
  [
    "Latest inventory",
    "Latest recorded date by location. Stock is never summed across days.",
    Boxes,
    [6, 0, 5, 3],
  ],
];
function makeBlock(type, source) {
  return {
    kind: types[type],
    source,
    wide: type === 6 || type === 4,
    latest: type === 0,
    note: "",
  };
}
function Block({ block, r, filters, fmt, Chart, DataTable }) {
  if (block.kind === "Text note")
    return (
      <p style={{ whiteSpace: "pre-wrap" }}>
        {block.note || "Add a note in edit mode."}
      </p>
    );
  if (!r) return <p>Choose an available report in edit mode.</p>;
  const { from, to, group } = filters;
  let rows = r.series.filter(
    (x) =>
      (!from || x.day >= from) &&
      (!to || x.day <= to) &&
      (!group || x.category === group),
  );
  if (!rows.length) return <p>No matching records.</p>;
  if (block.latest) rows = rows.filter((x) => x.day === rows.at(-1).day);
  const { points, total, date } = summarize(rows);
  const sums = new Map();
  for (const x of rows)
    sums.set(x.category, (sums.get(x.category) || 0) + x.value);
  const amounts = [...sums].sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...amounts.map((x) => Math.abs(x[1])));
  const money = (n) => fmt(n, r.unit);
  function contents() {
    switch (block.kind) {
      case "Number":
        return <strong className="metric">{money(total)}</strong>;
      case "Line chart":
        return <Chart points={points} unit={r.unit} />;
      case "Table":
        return <DataTable rows={rows} unit={r.unit} />;
      case "Pivot table": {
        const groups = amounts.map((x) => x[0]).slice(0, 20);
        const cells = new Map(rows.map((x) => [x.day + x.category, x.value]));
        return (
          <div className="tableScroll">
            {amounts.length > 20 && (
              <small>Showing the 20 largest groups</small>
            )}
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  {groups.map((g) => (
                    <th key={g}>{g}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {points.map(([d]) => (
                  <tr key={d}>
                    <td>{d}</td>
                    {groups.map((g) => (
                      <td key={g}>
                        {cells.has(d + g) ? money(cells.get(d + g)) : "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      case "Ranked list":
      case "Bar chart":
        return (
          <div className="ranking">
            {amounts.slice(0, 10).map(([label, n], i) => (
              <div key={label}>
                <div className="item">
                  <span>
                    {i + 1}. {label}
                  </span>
                  {money(n)}
                </div>
                {block.kind === "Bar chart" && (
                  <div
                    className="bar"
                    style={{
                      background: n < 0 ? "#b86148" : "#29816b",
                      width: (100 * Math.abs(n)) / max + "%",
                    }}
                  />
                )}
              </div>
            ))}
            {amounts.length > 10 && <small>Top ten groups</small>}
          </div>
        );
      default:
        return null;
    }
  }
  return (
    <>
      <h2>{r.title}</h2>
      <small>
        {block.latest ? "Latest · " : points[0][0] + " – "}
        {date} · {block.kind}
      </small>
      {contents()}
    </>
  );
}

const clear = { from: "", to: "", group: "" };
export default function Pages({
  reports,
  org,
  api,
  busy,
  run,
  go,
  ...widgets
}) {
  const [pages, setPages] = useState([]),
    [selected, setSelected] = useState(null),
    [draft, setDraft] = useState(),
    [filters, setFilters] = useState(clear),
    [error, setError] = useState("");
  const fetchPages = () => api("my_dashboards", { company: org });
  useEffect(() => {
    let current = true;
    fetchPages()
      .then((items) => {
        if (current) {
          setPages(items);
          setSelected(items[0]?.page_id);
        }
      })
      .catch((e) => setError(e.message));
    return () => {
      current = false;
    };
  }, [org]);
  const page = draft || pages.find((p) => p.page_id === selected);
  const blocks = page?.blocks || [];
  const byId = new Map(reports.map((r) => [r.report_id, r]));
  const groups = [
    ...new Set(
      blocks.flatMap(
        (b) => byId.get(b.source)?.series.map((x) => x.category) || [],
      ),
    ),
  ].sort();
  function select(id) {
    setSelected(id);
    setDraft(null);
    setFilters(clear);
  }
  function start([title, , , kinds]) {
    setFilters(clear);
    const blocks = kinds.map((k, i) => {
      const source = (
        title === "Executive overview" && i === 2 && reports[1]
          ? reports[1]
          : reports[0]
      ).report_id;
      const b = makeBlock(k, source);
      if (title === "Latest inventory") b.latest = true;
      return b;
    });
    setDraft({ title, blocks });
  }
  function update(next) {
    setDraft({ ...draft, blocks: next });
    setFilters(clear);
  }
  function patch(i, change) {
    update(blocks.map((b, j) => (i === j ? { ...b, ...change } : b)));
  }
  function move(from, to) {
    if (
      from === to ||
      from < 0 ||
      to < 0 ||
      from >= blocks.length ||
      to >= blocks.length
    )
      return;
    const next = blocks.slice();
    next.splice(to, 0, next.splice(from, 1)[0]);
    update(next);
  }
  const save = () =>
    run(async () => {
      const id = await api("save_dashboard", {
        company: org,
        target: draft.page_id || null,
        page_title: draft.title,
        layout: blocks,
        version: draft.updated_at || null,
      });
      setPages(await fetchPages());
      select(id);
    });
  if (error) return <p role="alert">{error}</p>;
  return (
    <div className="pages">
      <div className="heading">
        <h2>My dashboards</h2>
        {!draft && page && (
          <button onClick={() => select(null)}>
            <Plus />
            New dashboard
          </button>
        )}
      </div>
      {!draft && pages.length > 0 && (
        <div className="tabs">
          {pages.map((p) => (
            <button
              key={p.page_id}
              className={selected === p.page_id ? "selected" : "plain"}
              onClick={() => select(p.page_id)}
            >
              {p.title}
            </button>
          ))}
        </div>
      )}
      {!page ? (
        <>
          <p>
            Start with a personal template. Each block can use a different
            report you have access to.
          </p>
          {!reports.length && (
            <section>
              <h2>Connect your first report</h2>
              <p>
                Choose a sample dataset or import a CSV to populate your
                dashboard.
              </p>
              <button onClick={() => go("Reports")}>Open reports</button>
            </section>
          )}
          <div className="cards">
            {gallery.map((template) => {
              const [title, desc, Icon] = template;
              return (
                <section key={title}>
                  <Icon />
                  <h2>{title}</h2>
                  <p>{desc}</p>
                  <button
                    disabled={!reports.length}
                    onClick={() => start(template)}
                  >
                    Use {title.toLowerCase()}
                  </button>
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <>
          {draft ? (
            <section>
              <label>
                Dashboard name
                <input
                  maxLength={90}
                  value={draft.title}
                  onChange={(e) =>
                    setDraft({ ...draft, title: e.target.value })
                  }
                />
              </label>
              <div className="row">
                <button
                  disabled={busy || !draft.title.trim() || !blocks.length}
                  onClick={save}
                >
                  Save dashboard
                </button>
                <button
                  className="secondary"
                  disabled={busy || blocks.length >= 24}
                  onClick={() =>
                    update([...blocks, makeBlock(0, reports[0]?.report_id)])
                  }
                >
                  <Plus />
                  Add block
                </button>
                <button className="plain" onClick={() => select(selected)}>
                  Cancel
                </button>
              </div>
              <small>
                Drag cards or use the arrows to move them. Changes stay private
                to you. Save before leaving this page.
              </small>
            </section>
          ) : (
            <div className="row">
              <button className="secondary" onClick={() => setDraft(page)}>
                Edit dashboard
              </button>
              <button
                className="plain"
                onClick={() =>
                  setDraft({
                    title: (page.title + " copy").slice(0, 90),
                    blocks,
                  })
                }
              >
                <Copy />
                Duplicate
              </button>
            </div>
          )}
          <div className="blockGrid">
            {blocks.map((b, i) => (
              <section
                key={i}
                className={b.wide ? "wide" : ""}
                draggable={!!draft}
                onDragStart={(e) =>
                  e.dataTransfer.setData("application/x-block", String(i))
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("application/x-block");
                  if (draft && id !== "") move(Number(id), i);
                }}
              >
                {draft && (
                  <div className="editBlock">
                    <div className="sort">
                      <GripVertical />
                      <button
                        aria-label="Move block up"
                        disabled={!i}
                        onClick={() => move(i, i - 1)}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        aria-label="Move block down"
                        disabled={i === blocks.length - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        <ArrowDown />
                      </button>
                      <button
                        aria-label="Duplicate block"
                        disabled={blocks.length >= 24}
                        onClick={() => update([...blocks, b])}
                      >
                        <Copy />
                      </button>
                      <button
                        aria-label="Remove block"
                        onClick={() => update(blocks.filter((_, j) => j !== i))}
                      >
                        <Trash2 />
                      </button>
                    </div>
                    <div className="inputs">
                      <select
                        aria-label="Block type"
                        value={b.kind}
                        onChange={(e) =>
                          patch(i, {
                            kind: e.target.value,
                            latest: e.target.value === "Number",
                            wide: e.target.value === "Filter bar" || b.wide,
                          })
                        }
                      >
                        {types.map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                      {b.kind === "Text note" ? (
                        <textarea
                          aria-label="Note"
                          maxLength={1000}
                          value={b.note}
                          onChange={(e) => patch(i, { note: e.target.value })}
                        />
                      ) : (
                        b.kind !== "Filter bar" && (
                          <select
                            aria-label="Report source"
                            value={b.source}
                            onChange={(e) =>
                              patch(i, { source: e.target.value })
                            }
                          >
                            {reports.map((r) => (
                              <option key={r.report_id} value={r.report_id}>
                                {r.title}
                              </option>
                            ))}
                          </select>
                        )
                      )}
                    </div>
                    <label>
                      <input
                        type="checkbox"
                        checked={b.wide}
                        onChange={(e) => patch(i, { wide: e.target.checked })}
                      />
                      Full width
                    </label>
                    {!["Text note", "Filter bar"].includes(b.kind) && (
                      <label>
                        <input
                          type="checkbox"
                          checked={b.latest}
                          onChange={(e) =>
                            patch(i, { latest: e.target.checked })
                          }
                        />
                        Latest date only
                      </label>
                    )}
                  </div>
                )}
                {b.kind === "Filter bar" ? (
                  <div className="inputs">
                    <label>
                      From
                      <input
                        type="date"
                        value={filters.from}
                        onChange={(e) =>
                          setFilters({ ...filters, from: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      To
                      <input
                        type="date"
                        value={filters.to}
                        onChange={(e) =>
                          setFilters({ ...filters, to: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Group
                      <select
                        value={filters.group}
                        onChange={(e) =>
                          setFilters({ ...filters, group: e.target.value })
                        }
                      >
                        <option value="">All groups</option>
                        {groups.map((g) => (
                          <option key={g}>{g}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : (
                  <Block
                    block={b}
                    r={byId.get(b.source)}
                    filters={filters}
                    {...widgets}
                  />
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
