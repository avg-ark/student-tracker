import { useState, useEffect, useRef } from "react";

const SUBJECTS = ["Math", "Physics", "CS", "AIML", "English", "Chemistry", "Other"];
const PRIORITIES = ["High", "Medium", "Low"];

const initialTasks = [
  { id: 1, title: "Implement neural network from scratch", subject: "AIML", priority: "High", due: "2026-06-12", done: false, subtasks: [] },
  { id: 2, title: "Solve differential equations problem set", subject: "Math", priority: "Medium", due: "2026-06-14", done: false, subtasks: [] },
  { id: 3, title: "Read chapter 5 of Operating Systems", subject: "CS", priority: "Low", due: "2026-06-15", done: true, subtasks: [] },
];

const priorityColors = { High: "#F87171", Medium: "#FBBF24", Low: "#34D399" };
const subjectColors = {
  Math: "#818CF8", Physics: "#38BDF8", CS: "#A78BFA",
  AIML: "#6EE7B7", English: "#F9A8D4", Chemistry: "#FCD34D", Other: "#94A3B8"
};

function formatDate(d) {
  if (!d) return "";
  const date = new Date(d + "T00:00:00");
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function daysUntil(d) {
  if (!d) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = new Date(d + "T00:00:00");
  return Math.ceil((due - today) / 86400000);
}

async function callClaude(messages, systemPrompt) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      system: systemPrompt,
      messages,
    }),
  });
  const data = await res.json();
  return data.content?.map(b => b.text || "").join("") || "";
}

export default function App() {
  const [tasks, setTasks] = useState(initialTasks);
  const [filter, setFilter] = useState("All");
  const [showAdd, setShowAdd] = useState(false);
  const [newTask, setNewTask] = useState({ title: "", subject: "AIML", priority: "Medium", due: "" });
  const [aiPanel, setAiPanel] = useState(null); // { taskId, mode, loading, result }
  const [toast, setToast] = useState(null);
  const [nextId, setNextId] = useState(4);
  const [smartInput, setSmartInput] = useState("");
  const [smartLoading, setSmartLoading] = useState(false);
  const addRef = useRef(null);

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const filtered = tasks.filter(t => {
    if (filter === "Today") return !t.done && daysUntil(t.due) === 0;
    if (filter === "Upcoming") return !t.done && daysUntil(t.due) > 0;
    if (filter === "Done") return t.done;
    return true;
  });

  const stats = {
    total: tasks.filter(t => !t.done).length,
    today: tasks.filter(t => !t.done && daysUntil(t.due) === 0).length,
    high: tasks.filter(t => !t.done && t.priority === "High").length,
  };

  function addTask() {
    if (!newTask.title.trim()) return;
    setTasks(prev => [...prev, { ...newTask, id: nextId, done: false, subtasks: [] }]);
    setNextId(n => n + 1);
    setNewTask({ title: "", subject: "AIML", priority: "Medium", due: "" });
    setShowAdd(false);
    showToast("Task added");
  }

  function toggleDone(id) {
    setTasks(prev => prev.map(t => t.id === id ? { ...t, done: !t.done } : t));
  }

  function deleteTask(id) {
    setTasks(prev => prev.filter(t => t.id !== id));
    if (aiPanel?.taskId === id) setAiPanel(null);
    showToast("Task removed", "info");
  }

  async function runAI(task, mode) {
    setAiPanel({ taskId: task.id, mode, loading: true, result: "" });

    const prompts = {
      breakdown: {
        system: "You are a helpful study assistant. Return ONLY a JSON array of 4-6 subtask strings, no explanation, no markdown.",
        user: `Break down this student task into concrete subtasks: "${task.title}" (Subject: ${task.subject}, Due: ${task.due || "soon"})`
      },
      tips: {
        system: "You are a concise study coach. Give exactly 3 practical tips, each on its own line starting with a bullet •. No intro or outro.",
        user: `Give 3 study tips for: "${task.title}" (Subject: ${task.subject})`
      },
      prioritize: {
        system: "You are a student productivity advisor. Write 2-3 sentences explaining urgency and how to approach this task. Be direct and practical.",
        user: `Should I prioritize this task? Context: "${task.title}", Priority: ${task.priority}, Due: ${task.due || "no date"}, Subject: ${task.subject}`
      },
    };

    try {
      const p = prompts[mode];
      const raw = await callClaude([{ role: "user", content: p.user }], p.system);
      if (mode === "breakdown") {
        const clean = raw.replace(/```json|```/g, "").trim();
        const subtasks = JSON.parse(clean);
        setTasks(prev => prev.map(t => t.id === task.id ? { ...t, subtasks } : t));
        setAiPanel({ taskId: task.id, mode, loading: false, result: subtasks });
      } else {
        setAiPanel({ taskId: task.id, mode, loading: false, result: raw });
      }
    } catch {
      setAiPanel({ taskId: task.id, mode, loading: false, result: "Couldn't reach AI right now. Try again." });
    }
  }

  async function smartAdd() {
    if (!smartInput.trim()) return;
    setSmartLoading(true);
    try {
      const raw = await callClaude(
        [{ role: "user", content: `Parse this student task into JSON: "${smartInput}". Today is 2026-06-11.` }],
        `You are a task parser. Return ONLY a JSON object with keys: title (string), subject (one of: ${SUBJECTS.join(", ")}), priority (High/Medium/Low), due (YYYY-MM-DD or ""). No markdown, no explanation.`
      );
      const clean = raw.replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(clean);
      setTasks(prev => [...prev, { ...parsed, id: nextId, done: false, subtasks: [] }]);
      setNextId(n => n + 1);
      setSmartInput("");
      showToast("Task added with AI ✦");
    } catch {
      showToast("Couldn't parse task — try the manual form", "error");
    }
    setSmartLoading(false);
  }

  const activePanel = aiPanel && tasks.find(t => t.id === aiPanel.taskId);

  return (
    <div style={s.root}>
      <style>{css}</style>

      {/* Header */}
      <header style={s.header}>
        <div style={s.headerLeft}>
          <span style={s.logo}>✦ StudyOS</span>
          <span style={s.tagline}>your AI study companion</span>
        </div>
        <div style={s.statsRow}>
          <Stat label="pending" value={stats.total} />
          <Stat label="due today" value={stats.today} accent="#F87171" />
          <Stat label="high priority" value={stats.high} accent="#FBBF24" />
        </div>
      </header>

      {/* Smart Add Bar */}
      <div style={s.smartBar}>
        <input
          style={s.smartInput}
          placeholder='Describe a task — e.g. "finish AIML assignment by Thursday"'
          value={smartInput}
          onChange={e => setSmartInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && smartAdd()}
        />
        <button style={s.smartBtn} onClick={smartAdd} disabled={smartLoading} className="ai-btn">
          {smartLoading ? <Spinner /> : "✦ Add with AI"}
        </button>
        <button style={s.manualBtn} onClick={() => { setShowAdd(v => !v); }} className="ghost-btn">
          {showAdd ? "Cancel" : "+ Manual"}
        </button>
      </div>

      {/* Manual Add Form */}
      {showAdd && (
        <div style={s.addForm} ref={addRef}>
          <input style={s.formInput} placeholder="Task title" value={newTask.title}
            onChange={e => setNewTask(p => ({ ...p, title: e.target.value }))}
            onKeyDown={e => e.key === "Enter" && addTask()} autoFocus />
          <div style={s.formRow}>
            <select style={s.formSelect} value={newTask.subject}
              onChange={e => setNewTask(p => ({ ...p, subject: e.target.value }))}>
              {SUBJECTS.map(s => <option key={s}>{s}</option>)}
            </select>
            <select style={s.formSelect} value={newTask.priority}
              onChange={e => setNewTask(p => ({ ...p, priority: e.target.value }))}>
              {PRIORITIES.map(p => <option key={p}>{p}</option>)}
            </select>
            <input type="date" style={s.formSelect} value={newTask.due}
              onChange={e => setNewTask(p => ({ ...p, due: e.target.value }))} />
            <button style={s.addBtn} onClick={addTask} className="ai-btn">Add task</button>
          </div>
        </div>
      )}

      {/* Filter tabs */}
      <div style={s.filters}>
        {["All", "Today", "Upcoming", "Done"].map(f => (
          <button key={f} style={{ ...s.filterBtn, ...(filter === f ? s.filterActive : {}) }}
            onClick={() => setFilter(f)} className="filter-btn">
            {f}
          </button>
        ))}
        <span style={s.filterCount}>{filtered.length} task{filtered.length !== 1 ? "s" : ""}</span>
      </div>

      {/* Main layout */}
      <div style={s.main}>
        {/* Task list */}
        <div style={s.taskList}>
          {filtered.length === 0 && (
            <div style={s.empty}>
              <span style={s.emptyIcon}>◎</span>
              <p style={s.emptyText}>No tasks here. Add one above.</p>
            </div>
          )}
          {filtered.map(task => {
            const days = daysUntil(task.due);
            const isOverdue = days !== null && days < 0;
            const isToday = days === 0;
            const isActive = aiPanel?.taskId === task.id;
            return (
              <div key={task.id} style={{ ...s.taskCard, ...(isActive ? s.taskCardActive : {}), ...(task.done ? s.taskCardDone : {}) }}
                className="task-card">
                {/* Priority stripe */}
                <div style={{ ...s.stripe, background: priorityColors[task.priority] }} />

                <div style={s.taskMain}>
                  <div style={s.taskTop}>
                    <button style={{ ...s.check, ...(task.done ? s.checkDone : {}) }}
                      onClick={() => toggleDone(task.id)} className="check-btn"
                      aria-label={task.done ? "Mark undone" : "Mark done"}>
                      {task.done ? "✓" : ""}
                    </button>
                    <span style={{ ...s.taskTitle, ...(task.done ? s.taskTitleDone : {}) }}>{task.title}</span>
                  </div>

                  <div style={s.taskMeta}>
                    <span style={{ ...s.tag, background: subjectColors[task.subject] + "22", color: subjectColors[task.subject] }}>
                      {task.subject}
                    </span>
                    <span style={{ ...s.tag, background: priorityColors[task.priority] + "22", color: priorityColors[task.priority] }}>
                      {task.priority}
                    </span>
                    {task.due && (
                      <span style={{ ...s.dueTag, color: isOverdue ? "#F87171" : isToday ? "#FBBF24" : "#94A3B8" }}>
                        {isOverdue ? `${Math.abs(days)}d overdue` : isToday ? "Due today" : `${days}d left`}
                        {" · "}{formatDate(task.due)}
                      </span>
                    )}
                  </div>

                  {/* Subtasks */}
                  {task.subtasks?.length > 0 && (
                    <div style={s.subtasks}>
                      {task.subtasks.map((st, i) => (
                        <div key={i} style={s.subtask}>
                          <span style={s.subtaskDot}>◦</span>
                          <span style={s.subtaskText}>{st}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* AI action buttons */}
                  {!task.done && (
                    <div style={s.aiActions}>
                      <button style={s.aiAction} onClick={() => runAI(task, "breakdown")} className="ai-mini-btn">
                        ✦ Break down
                      </button>
                      <button style={s.aiAction} onClick={() => runAI(task, "tips")} className="ai-mini-btn">
                        ✦ Study tips
                      </button>
                      <button style={s.aiAction} onClick={() => runAI(task, "prioritize")} className="ai-mini-btn">
                        ✦ Prioritize
                      </button>
                      <button style={s.deleteBtn} onClick={() => deleteTask(task.id)} className="del-btn" aria-label="Delete task">
                        ✕
                      </button>
                    </div>
                  )}
                  {task.done && (
                    <div style={s.aiActions}>
                      <button style={s.deleteBtn} onClick={() => deleteTask(task.id)} className="del-btn">Remove</button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* AI Result panel */}
        {aiPanel && activePanel && (
          <div style={s.aiPanel}>
            <div style={s.aiPanelHeader}>
              <span style={s.aiPanelTitle}>
                ✦ {aiPanel.mode === "breakdown" ? "Task breakdown" : aiPanel.mode === "tips" ? "Study tips" : "Priority advice"}
              </span>
              <button style={s.aiPanelClose} onClick={() => setAiPanel(null)}>✕</button>
            </div>
            <p style={s.aiPanelTask}>{activePanel.title}</p>
            <div style={s.aiPanelBody}>
              {aiPanel.loading ? (
                <div style={s.aiLoading}><Spinner /><span>Thinking…</span></div>
              ) : aiPanel.mode === "breakdown" && Array.isArray(aiPanel.result) ? (
                <div>
                  {aiPanel.result.map((st, i) => (
                    <div key={i} style={s.aiSubtask}>
                      <span style={s.aiSubtaskNum}>{i + 1}</span>
                      <span style={s.aiSubtaskText}>{st}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={s.aiText}>{aiPanel.result}</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div style={{ ...s.toast, ...(toast.type === "error" ? s.toastError : toast.type === "info" ? s.toastInfo : {}) }}>
          {toast.msg}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, accent = "#A78BFA" }) {
  return (
    <div style={s.stat}>
      <span style={{ ...s.statVal, color: accent }}>{value}</span>
      <span style={s.statLabel}>{label}</span>
    </div>
  );
}

function Spinner() {
  return <span style={s.spinner} className="spin">◌</span>;
}


const s = {
  root: { minHeight: "100vh", background: "#080C14", color: "#E2E8F0", fontFamily: "'Inter', sans-serif", paddingBottom: 80 },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px 28px 16px", borderBottom: "1px solid #1E2A3A", flexWrap: "wrap", gap: 12 },
  headerLeft: { display: "flex", flexDirection: "column", gap: 2 },
  logo: { fontFamily: "'Space Grotesk', sans-serif", fontSize: 22, fontWeight: 700, color: "#C4B5FD", letterSpacing: "-0.5px" },
  tagline: { fontSize: 11, color: "#475569", letterSpacing: "0.08em", textTransform: "uppercase" },
  statsRow: { display: "flex", gap: 24 },
  stat: { display: "flex", flexDirection: "column", alignItems: "center", gap: 1 },
  statVal: { fontFamily: "'Space Grotesk', sans-serif", fontSize: 22, fontWeight: 700, lineHeight: 1 },
  statLabel: { fontSize: 10, color: "#475569", textTransform: "uppercase", letterSpacing: "0.06em" },

  smartBar: { display: "flex", gap: 8, padding: "16px 28px 0", alignItems: "center", flexWrap: "wrap" },
  smartInput: { flex: 1, minWidth: 220, background: "#0F1724", border: "1px solid #1E2A3A", borderRadius: 8, padding: "10px 14px", color: "#E2E8F0", fontSize: 14, outline: "none", fontFamily: "inherit" },
  smartBtn: { background: "linear-gradient(135deg, #6D28D9, #4F46E5)", border: "none", borderRadius: 8, padding: "10px 18px", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" },
  manualBtn: { background: "transparent", border: "1px solid #1E2A3A", borderRadius: 8, padding: "10px 16px", color: "#94A3B8", fontSize: 13, cursor: "pointer", whiteSpace: "nowrap" },

  addForm: { margin: "12px 28px 0", background: "#0F1724", border: "1px solid #1E2A3A", borderRadius: 10, padding: 16 },
  formInput: { width: "100%", background: "#080C14", border: "1px solid #1E2A3A", borderRadius: 6, padding: "8px 12px", color: "#E2E8F0", fontSize: 14, outline: "none", fontFamily: "inherit", boxSizing: "border-box", marginBottom: 10 },
  formRow: { display: "flex", gap: 8, flexWrap: "wrap" },
  formSelect: { background: "#080C14", border: "1px solid #1E2A3A", borderRadius: 6, padding: "8px 10px", color: "#E2E8F0", fontSize: 13, outline: "none", cursor: "pointer", fontFamily: "inherit" },
  addBtn: { background: "linear-gradient(135deg, #6D28D9, #4F46E5)", border: "none", borderRadius: 6, padding: "8px 16px", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" },

  filters: { display: "flex", alignItems: "center", gap: 4, padding: "14px 28px 0", flexWrap: "wrap" },
  filterBtn: { background: "transparent", border: "1px solid #1E2A3A", borderRadius: 6, padding: "6px 14px", color: "#64748B", fontSize: 13, cursor: "pointer" },
  filterActive: { background: "#1E1B4B", borderColor: "#6D28D9", color: "#A78BFA" },
  filterCount: { marginLeft: "auto", fontSize: 12, color: "#334155" },

  main: { display: "flex", gap: 16, padding: "16px 28px 0", alignItems: "flex-start", flexWrap: "wrap" },
  taskList: { flex: 1, minWidth: 280, display: "flex", flexDirection: "column", gap: 10 },

  empty: { display: "flex", flexDirection: "column", alignItems: "center", gap: 8, padding: "60px 0" },
  emptyIcon: { fontSize: 32, color: "#1E2A3A" },
  emptyText: { color: "#334155", fontSize: 14 },

  taskCard: { background: "#0D1521", border: "1px solid #1E2A3A", borderRadius: 10, display: "flex", overflow: "hidden", transition: "border-color 0.2s" },
  taskCardActive: { borderColor: "#6D28D9" },
  taskCardDone: { opacity: 0.5 },
  stripe: { width: 3, flexShrink: 0 },
  taskMain: { flex: 1, padding: "12px 14px" },
  taskTop: { display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 8 },
  check: { width: 18, height: 18, borderRadius: 4, border: "1.5px solid #334155", background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "#10B981", flexShrink: 0, marginTop: 1 },
  checkDone: { background: "#064E3B", borderColor: "#10B981" },
  taskTitle: { fontSize: 14, fontWeight: 500, color: "#E2E8F0", lineHeight: 1.4 },
  taskTitleDone: { textDecoration: "line-through", color: "#475569" },
  taskMeta: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 },
  tag: { fontSize: 11, padding: "2px 8px", borderRadius: 4, fontWeight: 500 },
  dueTag: { fontSize: 11 },

  subtasks: { marginTop: 8, display: "flex", flexDirection: "column", gap: 4, paddingLeft: 8, borderLeft: "2px solid #1E2A3A" },
  subtask: { display: "flex", gap: 6, alignItems: "flex-start" },
  subtaskDot: { color: "#6D28D9", fontSize: 14, lineHeight: 1.3, flexShrink: 0 },
  subtaskText: { fontSize: 12, color: "#94A3B8", lineHeight: 1.4 },

  aiActions: { display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap", alignItems: "center" },
  aiAction: { background: "#0F172A", border: "1px solid #1E2A3A", borderRadius: 5, padding: "4px 10px", color: "#818CF8", fontSize: 11, cursor: "pointer", fontFamily: "inherit" },
  deleteBtn: { marginLeft: "auto", background: "transparent", border: "none", color: "#334155", fontSize: 12, cursor: "pointer", padding: "4px 6px" },

  aiPanel: { width: 300, flexShrink: 0, background: "#0D1521", border: "1px solid #6D28D9", borderRadius: 12, overflow: "hidden", position: "sticky", top: 16 },
  aiPanelHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px", background: "#13103A", borderBottom: "1px solid #1E2A3A" },
  aiPanelTitle: { fontSize: 13, fontWeight: 600, color: "#A78BFA" },
  aiPanelClose: { background: "none", border: "none", color: "#475569", cursor: "pointer", fontSize: 14, padding: 0 },
  aiPanelTask: { fontSize: 12, color: "#64748B", padding: "10px 16px 0", margin: 0, fontStyle: "italic" },
  aiPanelBody: { padding: 16 },
  aiLoading: { display: "flex", alignItems: "center", gap: 10, color: "#818CF8", fontSize: 13 },
  aiText: { fontSize: 13, color: "#94A3B8", lineHeight: 1.6, margin: 0, whiteSpace: "pre-line" },
  aiSubtask: { display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 10 },
  aiSubtaskNum: { background: "#1E1B4B", color: "#818CF8", borderRadius: 4, width: 20, height: 20, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, flexShrink: 0, fontFamily: "'Space Grotesk', sans-serif" },
  aiSubtaskText: { fontSize: 13, color: "#94A3B8", lineHeight: 1.5 },

  toast: { position: "fixed", bottom: 28, left: "50%", transform: "translateX(-50%)", background: "#064E3B", color: "#6EE7B7", borderRadius: 8, padding: "10px 20px", fontSize: 13, fontWeight: 500, border: "1px solid #065F46", zIndex: 100, whiteSpace: "nowrap" },
  toastError: { background: "#450A0A", color: "#FCA5A5", borderColor: "#7F1D1D" },
  toastInfo: { background: "#0C1A2E", color: "#93C5FD", borderColor: "#1D3A5F" },

  spinner: { display: "inline-block", fontSize: 16 },
};

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;600;700&family=Inter:wght@400;500;600&display=swap');
  * { box-sizing: border-box; }
  body { margin: 0; }
  input::placeholder { color: #334155; }
  input[type="date"]::-webkit-calendar-picker-indicator { filter: invert(0.3); }
  .ai-btn:hover:not(:disabled) { filter: brightness(1.15); }
  .ai-btn:disabled { opacity: 0.6; cursor: not-allowed; }
  .ghost-btn:hover { border-color: #334155; color: #CBD5E1; }
  .filter-btn:hover { border-color: #334155; color: #CBD5E1; }
  .task-card:hover { border-color: #2D3A4A; }
  .ai-mini-btn:hover { border-color: #6D28D9; color: #C4B5FD; background: #13103A; }
  .del-btn:hover { color: #F87171; }
  .check-btn:hover { border-color: #10B981; }
  @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  .spin { animation: spin 1.2s linear infinite; display: inline-block; }
  @media (max-width: 600px) {
    .ai-panel { width: 100% !important; }
  }
`;
