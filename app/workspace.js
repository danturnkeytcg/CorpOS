"use client";
import { useEffect, useState } from "react";
import {
  PanelsTopLeft,
  ChartColumn,
  Layers,
  LayoutDashboard,
  Users,
  LogOut,
  Plus,
  ArrowRight,
  Lock,
  Check,
  CircleCheck,
  CalendarDays,
  Mail,
  Copy,
  ChevronDown,
  Sun,
  ClipboardList,
  Send,
} from "lucide-react";
import { call } from "./client";
import { EmailFields, draft } from "./email";
import Reports from "./reports";
import Landscape from "./landscape";

function Logo() {
  return (
    <strong className="logo">
      <Layers size={26} />
      CorpOS
    </strong>
  );
}
const day = (d) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const format = (date, opts = { month: "short", day: "numeric" }) =>
  date.toLocaleDateString("en-US", opts);
const inviteURL = (id) => location.origin + "/?invite=" + id;
export default function Workspace({ preview }) {
  const [user, setUser] = useState(),
    [data, setData] = useState(),
    [org, setOrg] = useState(),
    [invite, setInvite] = useState(),
    [incoming, setIncoming] = useState([]),
    [view, setView] = useState("Home"),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [sent, setSent] = useState(""),
    [copied, setCopied] = useState(""),
    [filter, setFilter] = useState("Open");
  const api = (action, args) => call(preview, action, args);
  async function run(fn) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message || "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function load(id) {
    let next = await api("workspace", { company: id || null });
    if (!next.companies.some((c) => c.org_id === id)) {
      id = next.companies[0]?.org_id;
      if (id) next = await api("workspace", { company: id });
    }
    setOrg(id);
    setData(next);
    if (id) localStorage.setItem("company", id);
  }
  async function start() {
    const params = new URL(location.href).searchParams;
    const link = params.get("invite");
    const authError =
      params.has("error") ||
      new URLSearchParams(location.hash.slice(1)).has("error");
    if (!preview && authError) {
      history.replaceState(
        null,
        "",
        link ? "/?invite=" + encodeURIComponent(link) : "/",
      );
      setError(
        "This sign-in link is invalid or expired. Request a fresh link and open it on this device.",
      );
    }
    setInvite(link);
    const u = await api("session");
    setUser(u);
    if (u) {
      const invites = await api("my_invites");
      setIncoming(invites);
      setInvite(link || invites[0]?.link);
      await load(localStorage.getItem("company"));
    }
  }
  useEffect(() => {
    run(start);
    const sync = (e) => {
      if (e.key?.startsWith("sb-") && e.key.endsWith("-auth-token")) {
        const who = (value) => JSON.parse(value || "null")?.user?.id;
        if (who(e.oldValue) !== who(e.newValue)) location.reload();
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function logout() {
    run(async () => {
      await api("logout");
      location.reload();
    });
  }
  function dismiss() {
    history.replaceState(null, "", "/");
    setInvite(null);
    setError("");
  }
  const offer = incoming.find((i) => i.link === invite);
  const company = data?.companies.find((c) => c.org_id === org);
  const admin = ["owner", "admin"].includes(company?.role);
  function submit(fn) {
    return (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fields = Object.fromEntries(new FormData(form));
      run(async () => {
        await fn(fields);
        form.reset();
      });
    };
  }
  const notice = error && <p role="alert">{error}</p>;
  const badge = preview && (
    <small className="preview">Local preview · Temporary data</small>
  );
  const signout = (
    <button className="plain" onClick={logout}>
      <LogOut />
      Sign out
    </button>
  );
  if (!user || !company || invite || view === "Create")
    return (
      <main className="gate">
        <section className="welcome">
          <div className="art">
            <Landscape />
            <Logo />
          </div>
          <div className="inside">
            {badge}
            {busy && !data ? (
              <h2>Opening workspace…</h2>
            ) : !user ? (
              <>
                <h1>{invite ? "Join your team" : "Welcome to CorpOS"}</h1>
                {sent ? (
                  <>
                    <p>
                      Check {sent} for a secure sign-in link. Open it on this
                      device. Pending invitations will appear after sign-in.
                    </p>
                    <button className="plain" onClick={() => setSent("")}>
                      Use another email
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      {preview
                        ? "Use a fictional email to explore the workspace. Anyone on this device can use that address."
                        : "Enter your work email to sign in or create an account by email link."}
                    </p>
                    <form
                      onSubmit={submit(async (fields) => {
                        await api("login", fields);
                        if (preview) await start();
                        else setSent(fields.email);
                      })}
                    >
                      <label>
                        Work email
                        <input
                          name="email"
                          type="email"
                          placeholder="you@company.com"
                          required
                        />
                      </label>
                      <button disabled={busy}>
                        {preview ? "Continue" : "Send sign-in link"}
                        <ArrowRight />
                      </button>
                    </form>
                  </>
                )}
              </>
            ) : (
              <>
                <small>{user.email}</small>
                {invite ? (
                  <>
                    <h1>{offer ? "Join " + offer.name : "Join your team"}</h1>
                    {incoming.length > 1 && (
                      <select
                        aria-label="Pending invitations"
                        value={invite}
                        onChange={(e) => {
                          setInvite(e.target.value);
                          setError("");
                        }}
                      >
                        {!offer && (
                          <option disabled value={invite}>
                            Choose a company
                          </option>
                        )}
                        {incoming.map((i) => (
                          <option key={i.link} value={i.link}>
                            {i.name} · {i.role}
                          </option>
                        ))}
                      </select>
                    )}
                    <p>
                      {offer
                        ? "You’ve been invited as " + offer.role + "."
                        : "Accept this invitation with the email your teammate invited."}
                    </p>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const id = await api("accept_invite", {
                            link: invite,
                          });
                          dismiss();
                          await load(id);
                        })
                      }
                    >
                      Accept invitation
                      <ArrowRight />
                    </button>
                    <button className="plain" onClick={dismiss}>
                      Skip invitation
                    </button>
                  </>
                ) : !data ? (
                  <button onClick={() => run(start)}>Retry</button>
                ) : (
                  <>
                    <h1>Create your company</h1>
                    <p>
                      You’ll be the owner of this workspace. Invite your team
                      once you’re in.
                    </p>
                    <form
                      onSubmit={submit(async (fields) => {
                        await load(await api("setup_company", fields));
                        setView("Home");
                      })}
                    >
                      <label>
                        Company name
                        <input
                          name="company_name"
                          required
                          maxLength="100"
                          pattern=".*\S.*"
                          placeholder="Company name"
                        />
                      </label>
                      <EmailFields email={user.email} />
                      <button disabled={busy}>
                        Create company
                        <ArrowRight />
                      </button>
                    </form>
                    {company && (
                      <button className="plain" onClick={() => setView("Home")}>
                        Cancel
                      </button>
                    )}
                  </>
                )}
                {signout}
              </>
            )}
            {notice}
          </div>
        </section>
      </main>
    );

  const now = new Date(),
    today = day(now),
    name = user.email.split("@")[0].split(/[._+-]/)[0] || "there";
  const mine = data.tasks.filter((t) => t.creator_id === user.id);
  const active = mine.filter((t) => !t.completed),
    due = active.filter((t) => t.due_on === today).length,
    late = active.filter((t) => t.due_on && t.due_on < today).length;
  const done = mine.length - active.length;
  const shown = data.tasks.filter((t) =>
    filter === "Shared"
      ? t.visibility === "company"
      : t.creator_id === user.id && t.completed === (filter === "Done"),
  );
  const summary = late
    ? `${late} overdue · ${due} due today`
    : due
      ? `You have ${due} due today.`
      : active.length
        ? `Nothing due today. You have ${active.length} open.`
        : done
          ? "All your tasks are complete."
          : "Start by adding your first task.";
  function go(tab) {
    setError("");
    setView(tab);
    setFilter("Open");
  }
  return (
    <div className="shell">
      <aside>
        <Logo />
        <div className="switch">
          <b>{company.name[0]}</b>
          <span>{company.name}</span>
          <ChevronDown />
          <select
            disabled={busy}
            aria-label="Company"
            value={org}
            onChange={(e) => {
              const id = e.target.value;
              if (id === "new") go("Create");
              else
                run(async () => {
                  await load(id);
                  go("Home");
                });
            }}
          >
            {data.companies.map((c) => (
              <option key={c.org_id} value={c.org_id}>
                {c.name}
              </option>
            ))}
            <option value="new">+ Create company</option>
          </select>
        </div>
        <nav>
          {["Home", "Reports", "Pages", ...(admin ? ["Team"] : [])].map(
            (tab) => (
              <button
                key={tab}
                className={tab === view ? "selected" : "plain"}
                onClick={() => go(tab)}
              >
                {tab === "Home" ? (
                  <LayoutDashboard />
                ) : tab === "Pages" ? (
                  <PanelsTopLeft />
                ) : tab === "Reports" ? (
                  <ChartColumn />
                ) : (
                  <Users />
                )}
                {tab}
              </button>
            ),
          )}
        </nav>
        <footer>
          {badge}
          <div className="identity">
            <b>{name[0]}</b>
            <span>
              {user.email}
              <small>{company.role}</small>
            </span>
          </div>
          {signout}
        </footer>
      </aside>
      <main className="content">
        <header>
          <strong>{view}</strong>
          <span>
            <CalendarDays />
            {format(now, { weekday: "long", month: "long", day: "numeric" })}
          </span>
        </header>
        {notice}
        {view === "Team" && admin ? (
          <>
            <h1>Team</h1>
            <section>
              <h2>Invite an employee</h2>
              <p>
                {company.employee_domain
                  ? "Only @" + company.employee_domain + " employees can join."
                  : "Invitations are open to any email domain."}
              </p>
              <p>
                Create a single-use link, then copy it or open an email draft.
                Links expire in seven days.
                {!preview &&
                  ["localhost", "127.0.0.1"].includes(location.hostname) &&
                  " Local links only work on this computer. Use a hosted address for teammates on other devices."}
              </p>
              <form
                className="row"
                onSubmit={submit(async (fields) => {
                  await api("invite_employee", { company: org, ...fields });
                  setCopied("");
                  await load(org);
                })}
              >
                <input
                  type="email"
                  aria-label="Employee email"
                  name="recipient"
                  placeholder={
                    "employee@" + (company.employee_domain || "company.com")
                  }
                  required
                />
                <select aria-label="Role" name="permission">
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                  {company.role === "owner" && (
                    <option value="admin">Admin</option>
                  )}
                </select>
                <button disabled={busy}>
                  <Plus />
                  Create invite
                </button>
              </form>
              <small>
                Viewers can create private tasks. Editors can also share tasks.
                Admins can invite employees.
              </small>
              {data.invites.map((i) => (
                <div className="item" key={i.invitation_id}>
                  <span>
                    {i.email}
                    <small>
                      {i.role} · Expires {format(new Date(i.expires_at))}
                    </small>
                  </span>
                  <button
                    className="plain"
                    onClick={() =>
                      run(async () => {
                        await navigator.clipboard.writeText(
                          inviteURL(i.invitation_id),
                        );
                        setCopied(i.invitation_id);
                      })
                    }
                  >
                    <Copy />
                    {copied === i.invitation_id ? "Copied" : "Copy link"}
                  </button>
                  <a
                    href={draft(company, i.email, inviteURL(i.invitation_id))}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Mail />
                    Email
                  </a>
                  <button
                    className="plain"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await api("cancel_invite", { link: i.invitation_id });
                        await load(org);
                      })
                    }
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </section>
            {company.role === "owner" && (
              <section>
                <h2>Company email settings</h2>
                <form
                  key={org}
                  onSubmit={submit(async (fields) => {
                    await api("set_email_policy", { company: org, ...fields });
                    await load(org);
                    setCopied("settings");
                  })}
                >
                  <EmailFields
                    key={JSON.stringify(company)}
                    company={company}
                    invites={data.invites}
                  />
                  <button disabled={busy}>Save email settings</button>
                  {copied === "settings" && <p role="status">Settings saved</p>}
                </form>
              </section>
            )}
            <section>
              <h2>Members · {data.members.length}</h2>
              {data.members.map((m) => (
                <div key={m.email} className="item">
                  <b>{m.email[0]}</b>
                  <span>{m.email}</span>
                  <small>{m.role}</small>
                </div>
              ))}
            </section>
          </>
        ) : (
          <>
            {view === "Home" && (
              <div className="hero">
                <Landscape />
                <div>
                  <strong>
                    <Sun />
                    Daily briefing
                  </strong>
                  <h1>
                    Good{" "}
                    {now.getHours() < 12
                      ? "morning"
                      : now.getHours() < 18
                        ? "afternoon"
                        : "evening"}
                    , {name[0].toUpperCase() + name.slice(1)}.
                  </h1>
                  <p>{summary}</p>
                </div>
              </div>
            )}
            <Reports
              key={org}
              company={company}
              user={user}
              view={view}
              api={api}
              run={run}
              busy={busy}
              go={go}
              today={today}
              addTask={(title) =>
                run(async () => {
                  if (!active.some((t) => t.title === title)) {
                    await api("add", {
                      org_id: org,
                      title,
                      due_on: today,
                      visibility: "private",
                    });
                    await load(org);
                  }
                  setFilter("Open");
                  document
                    .getElementById("mytasks")
                    ?.scrollIntoView({ behavior: "smooth" });
                })
              }
            />
            {view === "Home" && (
              <div className="grid">
                <section>
                  <div className="heading">
                    <h2 id="mytasks">My tasks</h2>
                    <ClipboardList />
                  </div>
                  <form
                    key={org}
                    onSubmit={submit(async (fields) => {
                      await api("add", {
                        ...fields,
                        org_id: org,
                        title: fields.title.trim(),
                        due_on: fields.due_on || null,
                      });
                      setFilter("Open");
                      await load(org);
                    })}
                  >
                    <input
                      aria-label="Task name"
                      name="title"
                      placeholder="What needs doing?"
                      required
                      maxLength="500"
                    />
                    <div className="row">
                      <input aria-label="Due date" type="date" name="due_on" />
                      {company.role !== "viewer" ? (
                        <select name="visibility" aria-label="Visibility">
                          <option value="private">Private</option>
                          <option value="company">Company</option>
                        </select>
                      ) : (
                        <small>
                          <Lock />
                          Private
                        </small>
                      )}
                      <button disabled={busy}>
                        <Plus />
                        Add task
                      </button>
                    </div>
                  </form>
                  <div className="tabs">
                    {["Open", "Done", "Shared"].map((x) => (
                      <button
                        className={x === filter ? "selected" : "plain"}
                        key={x}
                        onClick={() => setFilter(x)}
                      >
                        {x}
                      </button>
                    ))}
                  </div>
                  {!shown.length && (
                    <p className="empty">
                      {filter === "Shared"
                        ? "Company tasks will appear here."
                        : filter === "Done"
                          ? "Completed tasks will appear here."
                          : "No open tasks."}
                    </p>
                  )}
                  {shown.map((t) => (
                    <div className="item" key={t.task_id}>
                      <button
                        className="box"
                        aria-label={t.completed ? "Reopen" : "Complete"}
                        disabled={
                          busy ||
                          user.id !== t.creator_id ||
                          (company.role === "viewer" &&
                            t.visibility === "company")
                        }
                        onClick={() =>
                          run(async () => {
                            await api("toggle", {
                              task_id: t.task_id,
                              org_id: org,
                              completed: !t.completed,
                            });
                            await load(org);
                          })
                        }
                      >
                        {t.completed && <Check />}
                      </button>
                      <span>{t.title}</span>
                      {t.visibility === "company" ? <Users /> : <Lock />}
                      {t.due_on && (
                        <small
                          className={
                            !t.completed && t.due_on < today ? "late" : ""
                          }
                        >
                          {t.due_on === today
                            ? "Today"
                            : format(new Date(t.due_on + "T12:00"))}
                        </small>
                      )}
                    </div>
                  ))}
                </section>
                <div>
                  <section>
                    <h2>My progress</h2>
                    <div className="progress">
                      <CircleCheck />
                      <strong>
                        {done} of {mine.length}
                      </strong>{" "}
                      completed
                    </div>
                    <progress max={mine.length || 1} value={done} />
                    <div className="item">
                      <span>Due today</span>
                      {due}
                    </div>
                    <div className="item">
                      <span>Overdue</span>
                      {late}
                    </div>
                  </section>
                  {admin && (
                    <section>
                      <h2>Team</h2>
                      <p>
                        {data.members.length} member
                        {data.members.length === 1 ? "" : "s"} ·{" "}
                        {data.invites.length} pending
                      </p>
                      <button className="secondary" onClick={() => go("Team")}>
                        <Send />
                        Invite employees
                      </button>
                    </section>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
