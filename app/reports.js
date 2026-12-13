import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  FileUp,
  ArrowRight,
  Lock,
  Users,
  Plus,
  Download,
  ChartColumn,
  EyeOff,
} from "lucide-react";
import Papa from "papaparse";
import { parseCSV, templates, validate, summarize } from "./metrics.mjs";
import Pages from "./pages";
import "./reports.css";

const fmt = (value, unit) =>
  new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
    ...(unit !== "number" ? { style: "currency", currency: unit } : {}),
  }).format(value);
const dateLabel = (d) =>
  new Date(d + "T12:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
function comparison({ delta, periods }) {
  if (delta == null)
    return periods
      ? "Prior average was zero"
      : "Add another date for comparison";
  return (
    (delta > 0 ? "+" : "") +
    delta.toFixed(1) +
    "% vs. previous " +
    (periods === 1 ? "date" : periods + " dates")
  );
}
function Chart({ points, unit }) {
  const values = points.map(([, v]) => v);
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values);
  const y = (v) => 96 - ((v - low) / (high - low || 1)) * 87;
  const x = (i) =>
    points.length === 1 ? 200 : 3 + (i * 394) / (points.length - 1);
  const line = points.map(([, v], i) => x(i) + "," + y(v)).join(" ");
  return (
    <svg
      className="trend"
      role="img"
      aria-label={
        "Trend from " + fmt(values[0], unit) + " to " + fmt(values.at(-1), unit)
      }
      viewBox="0 0 400 100"
      preserveAspectRatio="none"
    >
      <path d={"M0 " + y(0) + " H400"} stroke="#d4ded7" strokeDasharray="5 4" />
      <polygon
        fill="#ddefdf"
        points={
          x(0) +
          "," +
          y(0) +
          " " +
          line +
          " " +
          x(points.length - 1) +
          "," +
          y(0)
        }
      />
      <polyline
        fill="none"
        points={line}
        stroke="#217660"
        strokeWidth="2.5"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
      {points.length < 60 &&
        points.map(([day, v], i) => (
          <circle key={day} cx={x(i)} cy={y(v)} r="3.3" fill="#17644e">
            <title>
              {day} · {fmt(v, unit)}
            </title>
          </circle>
        ))}
    </svg>
  );
}
function Importer({ target, save, busy, close, today }) {
  const [file, setFile] = useState(),
    [map, setMap] = useState({}),
    [title, setTitle] = useState(target?.title || ""),
    [unit, setUnit] = useState(target?.unit || "number"),
    [error, setError] = useState("");
  function parse(text, name, sample) {
    setError("");
    setFile(null);
    try {
      const parsed = parseCSV(text, target?.mapping);
      setMap(parsed.map);
      setFile({ ...parsed, name });
      if (!target) {
        setTitle(
          sample
            ? "Sample · " + sample.title
            : name.replace(/\.csv$/i, "").slice(0, 90),
        );
        setUnit(sample?.unit || "number");
      }
    } catch (e) {
      setError(e.message);
    }
  }
  const { issues, observations } = file
    ? validate(file, map)
    : { issues: [], observations: [] };
  return (
    <section className="importer">
      <div className="heading">
        <h2>{target ? "Replace data · " + target.title : "Import a report"}</h2>
        <button className="plain" onClick={close}>
          Cancel
        </button>
      </div>
      <p>
        {target
          ? "The new snapshot replaces the full report. Previous import details stay in history."
          : "Start with a sample or choose a CSV. Only the mapped columns will be saved."}
      </p>
      {!target && (
        <div className="samples">
          {Object.entries(templates).map(([name, t]) => (
            <button
              key={name}
              className="secondary"
              onClick={() => parse(t.csv, "sample-" + name + ".csv", t)}
            >
              <ChartColumn />
              {name}
            </button>
          ))}
        </div>
      )}
      <label className="file">
        Choose CSV · up to 2 MB and 5,000 rows
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.target.files[0];
            if (!f) return;
            if (f.size > 2000000) {
              setFile(null);
              setError("Choose a file under 2 MB.");
              return;
            }
            try {
              parse(await f.text(), f.name);
            } catch {
              setFile(null);
              setError("Cannot read this file.");
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {file && (
        <form
          key={file.name}
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            if (issues.length || !observations.length) return;
            save({
              target: target?.report_id || null,
              settings: {
                title,
                unit,
                visibility: fields.get("visibility") || target?.visibility,
              },
              source_file: file.name,
              as_of: fields.get("as_of"),
              columns_map: map,
              observations,
            });
          }}
        >
          <h3>{file.name}</h3>
          <div className="inputs">
            {!target && (
              <>
                <label>
                  Report title
                  <input
                    value={title}
                    maxLength={90}
                    required
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label>
                  Display unit
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                  >
                    {["number", "USD", "GBP", "EUR", "CAD"].map((v) => (
                      <option key={v} value={v}>
                        {v === "number" ? "Number" : v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Who can see this?
                  <select name="visibility">
                    <option value="private">Only me</option>
                    <option value="company">Everyone in this company</option>
                  </select>
                </label>
              </>
            )}
            {Object.entries({
              day: "Date · YYYY-MM-DD",
              value: "Value to sum",
              category: "Group by",
            }).map(([key, label]) => (
              <label key={key}>
                {label}
                <select
                  value={map[key]}
                  onChange={(e) => setMap({ ...map, [key]: e.target.value })}
                >
                  <option value="">
                    {key === "category" ? "No grouping" : "Choose column"}
                  </option>
                  {file.headers.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Snapshot date
              <input
                type="date"
                required
                name="as_of"
                defaultValue={today}
                max={today}
              />
            </label>
          </div>
          <p>
            Use additive measures such as units shipped. Values for the same
            date and group are summed.
          </p>
          <strong>
            {observations.length} accepted ·{" "}
            {file.rows.length - observations.length} rejected
          </strong>
          {issues.length > 0 && (
            <p role="alert">
              {issues.slice(0, 4).join(" · ")}. Resolve all errors before
              saving.
            </p>
          )}
          {observations.length > 0 && (
            <DataTable rows={observations.slice(0, 5)} unit={unit} />
          )}
          <button disabled={busy || issues.length > 0 || !title.trim()}>
            {target ? "Replace snapshot" : "Save report"}
            <ArrowRight />
          </button>
        </form>
      )}
    </section>
  );
}
function DataTable({ rows, unit }) {
  return (
    <div className="tableScroll">
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Group</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>{r.day}</td>
              <td>{r.category}</td>
              <td>{fmt(r.value, unit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Detail({ report, history, replace, back }) {
  const [category, setCategory] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const rows = report.series.filter(
    (r) =>
      (!category || r.category === category) &&
      (!from || r.day >= from) &&
      (!to || r.day <= to),
  );
  const s = summarize(rows);
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([Papa.unparse(rows, { escapeFormulae: true })], {
        type: "text/csv",
      }),
    );
    a.download = "report.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <>
      <div className="heading">
        <button className="plain" onClick={back}>
          ← All reports
        </button>
        {replace && (
          <button onClick={replace}>
            <FileUp />
            Replace data
          </button>
        )}
      </div>
      <section>
        <h2>{report.title}</h2>
        <p>
          {report.filename} · {report.count} records ·{" "}
          {report.visibility === "private" ? "Only me" : "Company"}
        </p>
        <div className="inputs">
          <label>
            Group
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All groups</option>
              {[...new Set(report.series.map((r) => r.category))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            From
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label>
            To
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
        </div>
        {rows.length ? (
          <>
            <div className="stats">
              {[
                ["Filtered total", s.total],
                ["Latest date", s.latest],
                ["Dates reported", s.points.length],
              ].map(([label, val], i) => (
                <div key={label}>
                  <small>{label}</small>
                  <strong>{fmt(val, i === 2 ? "number" : report.unit)}</strong>
                </div>
              ))}
            </div>
            <Chart points={s.points} unit={report.unit} />
            <p>
              {dateLabel(s.points[0][0])} – {dateLabel(s.date)} ·{" "}
              {comparison(s)}
            </p>
            <div className="heading">
              <h2>Daily totals by group</h2>
              <button className="secondary" onClick={download}>
                <Download />
                CSV
              </button>
            </div>
            <DataTable rows={rows} unit={report.unit} />
          </>
        ) : (
          <p>No data matches these filters.</p>
        )}
      </section>
      <section>
        <h2>Import history</h2>
        <p>Only the most recent snapshot contributes to this report.</p>
        {history.map((h) => (
          <div className="item" key={h.imported}>
            <span>
              {h.filename}
              <small>
                Snapshot {h.sourceDate} · {h.count} rows
              </small>
            </span>
            <small>{new Date(h.imported).toLocaleString()}</small>
          </div>
        ))}
      </section>
    </>
  );
}

export default function Reports({
  company,
  user,
  view,
  api,
  run,
  busy,
  go,
  today,
  addTask,
}) {
  const org = company.org_id,
    canEdit = company.role !== "viewer";
  const [reports, setReports] = useState(null),
    [upload, setUpload] = useState(false),
    [detail, setDetail] = useState(),
    [history, setHistory] = useState([]),
    [problem, setProblem] = useState("");
  const fetchReports = () => api("report_library", { company: org });
  useEffect(() => {
    let live = true;
    fetchReports()
      .then((rows) => {
        if (live) setReports(rows);
      })
      .catch((e) => {
        if (live) setProblem(e.message);
      });
    return () => {
      live = false;
    };
  }, [org]);
  useEffect(() => {
    if (view !== "Reports") {
      setUpload(false);
      setDetail(null);
    }
  }, [view]);
  if (problem) return <p role="alert">{problem}</p>;
  if (!reports) return <p>Loading reports…</p>;
  if (view === "Pages")
    return (
      <Pages
        reports={reports}
        org={org}
        api={api}
        busy={busy}
        run={run}
        go={go}
        fmt={fmt}
        Chart={Chart}
        DataTable={DataTable}
      />
    );
  const home = view === "Home";
  const open = (r) =>
    run(async () => {
      const h = await api("report_history", {
        company: org,
        target: r.report_id,
      });
      setHistory(h);
      setDetail(r);
      go("Reports");
    });
  const arrange = (from, to, dismiss = null) =>
    run(async () => {
      const ids = reports.map((r) => r.report_id);
      if (from >= 0 && to >= 0 && to < ids.length)
        ids.splice(to, 0, ids.splice(from, 1)[0]);
      await api("arrange_reports", { company: org, ordered: ids, dismiss });
      setReports(await fetchReports());
    });
  if (!home && upload)
    return (
      <Importer
        today={today}
        target={detail}
        busy={busy}
        close={() => setUpload(false)}
        save={(args) =>
          run(async () => {
            const id = await api("import_metric", { company: org, ...args });
            const rows = await fetchReports();
            setReports(rows);
            setHistory(
              await api("report_history", { company: org, target: id }),
            );
            setDetail(rows.find((r) => r.report_id === id));
            setUpload(false);
          })
        }
      />
    );
  if (!home && detail)
    return (
      <Detail
        report={detail}
        history={history}
        back={() => setDetail(null)}
        replace={
          canEdit && detail.creator_id === user.id
            ? () => setUpload(true)
            : null
        }
      />
    );
  const cards = reports.map((r) => ({ ...r, summary: summarize(r.series) }));
  const top = cards
    .filter((r) => !r.dismissed && r.summary.delta !== null)
    .sort((a, b) => Math.abs(b.summary.delta) - Math.abs(a.summary.delta))[0];
  if (home && !reports.length && !canEdit) return null;
  return (
    <div className="reports">
      <div className="heading">
        <h2>{home ? "My reports" : "Report library"}</h2>
        {home ? (
          <button className="plain" onClick={() => go("Reports")}>
            All reports <ArrowRight />
          </button>
        ) : (
          canEdit && (
            <button onClick={() => setUpload(true)}>
              <Plus />
              New report
            </button>
          )
        )}
      </div>
      {!reports.length ? (
        <section className="emptyReports">
          <ChartColumn />
          <div>
            <h2>
              {canEdit ? "Build your first report" : "No shared reports yet"}
            </h2>
            <p>
              {canEdit
                ? "Try sample sales, shipping or support data, or map columns from a CSV."
                : "Reports shared by teammates will appear here."}
            </p>
          </div>
          {canEdit && (
            <button
              onClick={() => {
                go("Reports");
                setUpload(true);
              }}
            >
              <FileUp />
              Import data
            </button>
          )}
        </section>
      ) : (
        <>
          {home && top && (
            <section className="signal">
              <div>
                <small>Largest change · {dateLabel(top.summary.date)}</small>
                <h2>
                  {top.title} · {fmt(top.summary.latest, top.unit)}
                </h2>
                <p>
                  {comparison(top.summary)}. Prior average{" "}
                  {fmt(top.summary.baseline, top.unit)}.
                </p>
              </div>
              <div className="row">
                <button className="secondary" onClick={() => open(top)}>
                  View data
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    addTask(
                      "Review " +
                        top.title +
                        " for " +
                        top.summary.date +
                        " (" +
                        comparison(top.summary) +
                        ")",
                    )
                  }
                >
                  <Plus />
                  Follow up
                </button>
                <button
                  disabled={busy}
                  className="plain"
                  title="Dismiss until next import"
                  aria-label="Dismiss until next import"
                  onClick={() => arrange(-1, -1, top.report_id)}
                >
                  <EyeOff />
                </button>
              </div>
            </section>
          )}
          {!home && (
            <p>
              Drag reports or use the arrows to change the order on your
              dashboard. The first three appear on Home.
            </p>
          )}
          <div className="cards">
            {cards.slice(0, home ? 3 : undefined).map((r, i) => (
              <section
                key={r.report_id}
                draggable={!home && !busy}
                onDragStart={(e) =>
                  e.dataTransfer.setData("application/x-corpos", r.report_id)
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const index = cards.findIndex(
                    (c) =>
                      c.report_id ===
                      e.dataTransfer.getData("application/x-corpos"),
                  );
                  if (!home && index >= 0) arrange(index, i);
                }}
              >
                {!home && (
                  <div className="sort">
                    <GripVertical />
                    <button
                      aria-label="Move earlier"
                      className="plain"
                      disabled={busy || !i}
                      onClick={() => arrange(i, i - 1)}
                    >
                      <ArrowUp />
                    </button>
                    <button
                      aria-label="Move later"
                      className="plain"
                      disabled={busy || i === cards.length - 1}
                      onClick={() => arrange(i, i + 1)}
                    >
                      <ArrowDown />
                    </button>
                  </div>
                )}
                <button className="reportTitle" onClick={() => open(r)}>
                  {r.visibility === "private" ? <Lock /> : <Users />}
                  {r.title}
                  <ArrowRight />
                </button>
                <strong>{fmt(r.summary.latest, r.unit)}</strong>
                <small>
                  {dateLabel(r.summary.date)} · {comparison(r.summary)}
                </small>
                <Chart points={r.summary.points} unit={r.unit} />
                <small>
                  Imported {new Date(r.updated).toLocaleDateString()} ·{" "}
                  {r.count} rows
                </small>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
