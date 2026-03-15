import { useEffect, useRef, useState } from "react";
import {
  createTask,
  deleteTask,
  fetchCalendarBusy,
  fetchTasks,
  generateSchedule,
  getGoogleLoginUrl,
} from "./api/tasks";
import "./App.css";

const initialForm = {
  title: "",
  durationMinutes: 60,
  priority: "medium",
  dueDate: "",
  status: "pending",
};

const priorityClassName = {
  low: "tag tag-low",
  medium: "tag tag-medium",
  high: "tag tag-high",
};

function formatDateTime(value) {
  if (!value) {
    return "No due date";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatRange(start, end) {
  return `${formatDateTime(start)} to ${new Intl.DateTimeFormat(undefined, {
    timeStyle: "short",
  }).format(new Date(end))}`;
}

function getErrorMessage(error, fallback) {
  return error?.response?.data?.detail || fallback;
}

function StatCard({ label, value, hint }) {
  return (
    <div className="stat-card">
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
      <p className="stat-hint">{hint}</p>
    </div>
  );
}

export default function App() {
  const [tasks, setTasks] = useState([]);
  const [schedule, setSchedule] = useState([]);
  const [unscheduled, setUnscheduled] = useState([]);
  const [busySlots, setBusySlots] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [days, setDays] = useState(3);
  const [loading, setLoading] = useState(true);
  const [busyLoading, setBusyLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [authWindowOpen, setAuthWindowOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const authWindowRef = useRef(null);
  const refreshCalendarStateRef = useRef(null);

  async function loadTasks() {
    setLoading(true);
    try {
      const data = await fetchTasks();
      setTasks(data);
    } catch (error) {
      setError(getErrorMessage(error, "Failed to load tasks."));
    } finally {
      setLoading(false);
    }
  }

  async function refreshCalendarState(targetDays = days) {
    setBusyLoading(true);

    try {
      const data = await fetchCalendarBusy(targetDays);
      setCalendarConnected(true);
      setBusySlots(data.busy);
      return true;
    } catch (error) {
      if (error?.response?.status === 401) {
        setCalendarConnected(false);
        setBusySlots([]);
        return false;
      }

      setError(getErrorMessage(error, "Failed to load Google Calendar data."));
      return false;
    } finally {
      setBusyLoading(false);
    }
  }

  refreshCalendarStateRef.current = refreshCalendarState;

  useEffect(() => {
    loadTasks();
    refreshCalendarStateRef.current(3);
  }, []);

  useEffect(() => {
    if (!calendarConnected) {
      return;
    }

    refreshCalendarStateRef.current(days);
  }, [calendarConnected, days]);

  useEffect(() => {
    if (!authWindowOpen) {
      return undefined;
    }

    const poll = window.setInterval(async () => {
      const connected = await refreshCalendarStateRef.current(days);

      if (connected) {
        window.clearInterval(poll);
        setAuthWindowOpen(false);
        setNotice("Google Calendar connected. You can generate a schedule now.");

        if (authWindowRef.current && !authWindowRef.current.closed) {
          authWindowRef.current.close();
        }
      } else if (authWindowRef.current?.closed) {
        window.clearInterval(poll);
        setAuthWindowOpen(false);
      }
    }, 1500);

    return () => window.clearInterval(poll);
  }, [authWindowOpen, days]);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      [name]: name === "durationMinutes" ? Number(value) : value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      await createTask({
        ...form,
        dueDate: form.dueDate ? new Date(form.dueDate).toISOString() : null,
      });

      setForm(initialForm);
      setNotice("Task created.");
      await loadTasks();
    } catch (error) {
      setError(getErrorMessage(error, "Failed to create task."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(taskId) {
    setError("");
    setNotice("");

    try {
      await deleteTask(taskId);
      setTasks((current) => current.filter((task) => task.id !== taskId));
      setSchedule((current) => current.filter((block) => block.taskId !== taskId));
      setUnscheduled((current) => current.filter((id) => id !== taskId));
      setNotice("Task removed.");
    } catch (error) {
      setError(getErrorMessage(error, "Failed to delete task."));
    }
  }

  async function handleGenerateSchedule() {
    setScheduleLoading(true);
    setError("");
    setNotice("");

    try {
      const data = await generateSchedule(days);
      setSchedule(data.blocks);
      setUnscheduled(data.unscheduledTaskIds);
      setNotice("Schedule generated from your current pending tasks.");
    } catch (error) {
      if (error?.response?.status === 401) {
        setCalendarConnected(false);
      }

      setError(
        getErrorMessage(
          error,
          "Failed to generate a schedule. Check Google Calendar access.",
        ),
      );
    } finally {
      setScheduleLoading(false);
    }
  }

  function handleConnectGoogle() {
    setError("");
    setNotice("Complete Google sign-in in the new window.");

    const popup = window.open(
      getGoogleLoginUrl(),
      "google-auth",
      "popup=yes,width=560,height=720",
    );

    authWindowRef.current = popup;
    setAuthWindowOpen(Boolean(popup));
  }

  return (
    <div className="app-shell">
      <div className="app-layout">
        <section className="panel hero-panel">
          <div className="hero-grid">
            <div>
              <p className="eyebrow">AI Todo Planner</p>
              <h1 className="hero-title">
                Plan your tasks around real calendar conflicts, not guesses.
              </h1>
              <p className="hero-copy">
                This frontend follows the backend contract: task CRUD,
                Google-authenticated busy-time lookup, and schedule generation for
                1 to 7 days.
              </p>

              <div className="hero-actions">
                <button type="button" onClick={handleConnectGoogle} className="btn btn-primary">
                  {calendarConnected ? "Reconnect Google Calendar" : "Connect Google Calendar"}
                </button>
                <button
                  type="button"
                  onClick={handleGenerateSchedule}
                  disabled={scheduleLoading || tasks.length === 0}
                  className="btn btn-secondary"
                >
                  {scheduleLoading ? "Generating..." : "Generate Schedule"}
                </button>
              </div>
            </div>

            <div className="stats-grid">
              <StatCard
                label="Pending Tasks"
                value={tasks.filter((task) => task.status === "pending").length}
                hint="Only pending items are considered for scheduling."
              />
              <StatCard
                label="Busy Blocks"
                value={calendarConnected ? busySlots.length : "0"}
                hint={calendarConnected ? `Loaded for ${days} day window.` : "Connect Google to load conflicts."}
              />
              <StatCard
                label="Calendar"
                value={calendarConnected ? "Connected" : "Offline"}
                hint="Scheduling requires an authenticated Google session."
              />
            </div>
          </div>
        </section>

        {(error || notice) && (
          <div className="alerts">
            {error && <div className="alert alert-error">{error}</div>}
            {notice && <div className="alert alert-notice">{notice}</div>}
          </div>
        )}

        <div className="content-grid">
          <section className="panel section-panel">
            <div className="section-header">
              <div>
                <p className="section-kicker">Add Task</p>
                <h2 className="section-title">Capture the work</h2>
              </div>
              <div className="pill">Backend fields matched</div>
            </div>

            <form onSubmit={handleSubmit} className="task-form">
              <label className="field">
                <span className="field-label">Title</span>
                <input
                  name="title"
                  value={form.title}
                  onChange={handleChange}
                  placeholder="Write project proposal"
                  className="field-input"
                  required
                />
              </label>

              <div className="field-grid">
                <label className="field">
                  <span className="field-label">Duration</span>
                  <input
                    type="number"
                    name="durationMinutes"
                    value={form.durationMinutes}
                    onChange={handleChange}
                    min="1"
                    max="1440"
                    className="field-input"
                  />
                </label>

                <label className="field">
                  <span className="field-label">Priority</span>
                  <select
                    name="priority"
                    value={form.priority}
                    onChange={handleChange}
                    className="field-input"
                  >
                    <option value="low">low</option>
                    <option value="medium">medium</option>
                    <option value="high">high</option>
                  </select>
                </label>
              </div>

              <div className="field-grid">
                <label className="field">
                  <span className="field-label">Due date</span>
                  <input
                    type="datetime-local"
                    name="dueDate"
                    value={form.dueDate}
                    onChange={handleChange}
                    className="field-input"
                  />
                </label>

                <label className="field">
                  <span className="field-label">Status</span>
                  <select
                    name="status"
                    value={form.status}
                    onChange={handleChange}
                    className="field-input"
                  >
                    <option value="pending">pending</option>
                    <option value="done">done</option>
                  </select>
                </label>
              </div>

              <button type="submit" disabled={submitting} className="btn btn-submit">
                {submitting ? "Saving..." : "Save Task"}
              </button>
            </form>
          </section>

          <section className="stack-panel">
            <div className="panel section-panel">
              <div className="section-header section-header-wrap">
                <div>
                  <p className="section-kicker">Scheduler</p>
                  <h2 className="section-title">Calendar-aware planning</h2>
                </div>

                <label className="pill pill-select">
                  <span>Days</span>
                  <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
                    {[1, 2, 3, 4, 5, 6, 7].map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="scheduler-grid">
                <div className="info-card">
                  <div className="card-header">
                    <h3>Calendar busy times</h3>
                    <span>{busyLoading ? "Refreshing" : calendarConnected ? "Live" : "Auth needed"}</span>
                  </div>

                  {!calendarConnected ? (
                    <p className="muted-copy">
                      Connect Google Calendar first. The backend returns `401`
                      until the session cookie is present.
                    </p>
                  ) : busySlots.length === 0 ? (
                    <p className="muted-copy">
                      No busy windows were returned for the selected range.
                    </p>
                  ) : (
                    <div className="card-list">
                      {busySlots.map((slot, index) => (
                        <div key={`${slot.start}-${index}`} className="list-card">
                          <p className="list-title">Conflict {index + 1}</p>
                          <p className="list-copy">{formatRange(slot.start, slot.end)}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="info-card">
                  <div className="card-header">
                    <h3>Generated blocks</h3>
                    <span>{schedule.length} items</span>
                  </div>

                  {schedule.length === 0 ? (
                    <p className="muted-copy">
                      Generate a schedule after connecting Google Calendar.
                    </p>
                  ) : (
                    <div className="card-list">
                      {schedule.map((block, index) => (
                        <div key={`${block.taskId}-${index}`} className="list-card list-card-accent">
                          <div className="list-row">
                            <p className="list-title">{block.title}</p>
                            <span className="mini-pill">#{index + 1}</span>
                          </div>
                          <p className="list-copy">{formatRange(block.start, block.end)}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {unscheduled.length > 0 && (
                    <p className="warning-copy">
                      {unscheduled.length} task(s) could not be placed in the
                      selected window.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="panel section-panel">
              <div className="section-header">
                <div>
                  <p className="section-kicker">Tasks</p>
                  <h2 className="section-title">Current backlog</h2>
                </div>
                <div className="pill">Sorted by backend createdAt</div>
              </div>

              {loading ? (
                <p className="muted-copy top-gap">Loading tasks...</p>
              ) : tasks.length === 0 ? (
                <p className="muted-copy top-gap">
                  No tasks yet. Add one to start scheduling.
                </p>
              ) : (
                <div className="task-list">
                  {tasks.map((task) => (
                    <article key={task.id} className="task-card">
                      <div className="task-card-top">
                        <div>
                          <div className="task-title-row">
                            <h3 className="task-title">{task.title}</h3>
                            <span className={priorityClassName[task.priority]}>
                              {task.priority}
                            </span>
                            <span className="tag tag-neutral">{task.status}</span>
                          </div>
                          <p className="task-meta">{task.durationMinutes} minutes</p>
                          <p className="task-meta">Due: {formatDateTime(task.dueDate)}</p>
                          <p className="task-subtle">
                            Created: {formatDateTime(task.createdAt)}
                          </p>
                        </div>

                        <button type="button" onClick={() => handleDelete(task.id)} className="btn btn-danger">
                          Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
