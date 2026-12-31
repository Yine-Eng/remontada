(async function () {
  const NOTES = "remontada.notes.v1";
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const plan = await (await fetch("plan.json")).json();
  // Progress is stored per plan version (its start date), so restarting the plan
  // never carries old checkmarks onto new tasks. Older keys are left untouched.
  const PLAN_ID = plan.meta.start;
  const KEY = `remontada.progress.${PLAN_ID}`;
  let done = load(KEY), notes = load(NOTES);
  const days = plan.days;
  const todayISO = new Date().toLocaleDateString("en-CA");
  const indexOfDate = (iso) => days.findIndex((d) => d.date === iso);
  let cur = indexOfDate(todayISO);
  if (cur < 0) cur = todayISO < days[0].date ? 0 : days.length - 1;

  const CATS = {
    warmup: ["Warm-up", "var(--live)"], lc: ["LeetCode", "var(--lc)"], sd: ["System design", "var(--sd)"],
    lld: ["OOP / Low-level design", "var(--lld)"], ai: ["AI coding round", "var(--ai)"], live: ["Live coding", "var(--live)"],
    behavioral: ["Behavioral", "var(--beh)"], mock: ["Full mock", "var(--mock)"], review: ["Weekly review", "var(--muted)"],
  };
  const ORDER = ["warmup", "lc", "sd", "lld", "live", "ai", "behavioral", "mock", "review"];
  const id = (date, i) => `${date}|${i}`;
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function dayState(d) {
    const n = d.tasks.length, k = d.tasks.filter((_, i) => done[id(d.date, i)]).length;
    return k === 0 ? 0 : k === n ? 2 : 1;
  }

  function renderDay() {
    const d = days[cur];
    const date = new Date(d.date + "T12:00:00");
    document.getElementById("dayLabel").textContent =
      `Day ${d.day} · ${date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}`;
    document.getElementById("phase").textContent = d.phase + (d.date === todayISO ? " · today" : "");
    const groups = {};
    d.tasks.forEach((t, i) => (groups[t.cat] = groups[t.cat] || []).push([t, i]));
    const host = document.getElementById("tasks");
    host.innerHTML = ORDER.filter((c) => groups[c]).map((c) => {
      const [label, color] = CATS[c];
      const rows = groups[c].map(([t, i]) => {
        const key = id(d.date, i), checked = !!done[key];
        const text = t.url ? `<a href="${t.url}" target="_blank" rel="noopener">${esc(t.text)}</a>` : esc(t.text);
        const meta = t.cat === "lc"
          ? `<div class="meta"><span class="chip ${t.kind === "new" ? "new" : ""}">${t.kind === "new" ? "new" : "review"}</span><span class="chip ${t.diff}">${{ E: "Easy", M: "Medium", H: "Hard" }[t.diff]}</span></div>`
          : "";
        return `<label class="task ${checked ? "done" : ""}"><input type="checkbox" data-key="${key}" ${checked ? "checked" : ""}><div class="body"><span class="text">${text}</span>${meta}</div></label>`;
      }).join("");
      return `<div class="group" style="--c:${color}"><h3>${label}</h3>${rows}</div>`;
    }).join("");
    document.getElementById("note").value = notes[d.date] || "";
    renderCalendar(); renderStats();
  }

  function renderCalendar() {
    const host = document.getElementById("calendar");
    const first = new Date(days[0].date + "T12:00:00");
    const pad = (first.getDay() + 6) % 7; // Monday-first
    let html = ["M", "T", "W", "T", "F", "S", "S"].map((w) => `<div class="wd">${w}</div>`).join("");
    html += "<div></div>".repeat(pad);
    days.forEach((d, i) => {
      const dt = new Date(d.date + "T12:00:00");
      const cls = [`s${dayState(d)}`, i === cur ? "cur" : "", d.date === todayISO ? "is-today" : ""].join(" ");
      html += `<button class="${cls}" data-i="${i}" title="${d.date}">${dt.getMonth() + 1}/${dt.getDate()}</button>`;
    });
    host.innerHTML = html;
  }

  function renderStats() {
    let total = 0, k = 0;
    days.forEach((d) => d.tasks.forEach((_, i) => { total++; if (done[id(d.date, i)]) k++; }));
    document.getElementById("overallBar").style.width = (100 * k / total).toFixed(1) + "%";
    document.getElementById("overallText").textContent = `${k}/${total} tasks`;
    const solved = new Set();
    days.forEach((d) => d.tasks.forEach((t, i) => { if (t.cat === "lc" && done[id(d.date, i)]) solved.add(t.pid); }));
    const topics = {};
    plan.problems.forEach((p) => { (topics[p.topic] = topics[p.topic] || [0, 0])[1]++; if (solved.has(p.slug)) topics[p.topic][0]++; });
    document.getElementById("topics").innerHTML = Object.entries(topics).map(([t, [a, b]]) =>
      `<div class="trow"><span>${esc(t)}</span><div class="bar"><div style="width:${100 * a / b}%"></div></div><span class="n">${a}/${b}</span></div>`).join("");
    // Solved log: planned date, reviews passed / scheduled (no topics, so reviews stay blind)
    const log = {};
    days.forEach((d) => d.tasks.forEach((t, i) => {
      if (t.cat !== "lc") return;
      const e = (log[t.pid] = log[t.pid] || { first: null, rev: 0, revTotal: 0 });
      if (t.kind !== "new") e.revTotal++;
      if (!done[id(d.date, i)]) return;
      if (t.kind === "new") e.first = d.date; else e.rev++;
    }));
    const bySlug = Object.fromEntries(plan.problems.map((p) => [p.slug, p]));
    const rows = Object.entries(log).filter(([, e]) => e.first).sort((a, b) => b[1].first.localeCompare(a[1].first));
    const revDone = Object.values(log).reduce((n, e) => n + e.rev, 0);
    document.getElementById("solvedSummary").textContent =
      `${rows.length}/150 solved · ${revDone} reviews done`;
    const fmt = (s) => new Date(s + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
    document.getElementById("solved").innerHTML = rows.length ? rows.map(([pid, e]) => {
      const p = bySlug[pid] || { title: pid, url: "#", topic: "", diff: "" };
      return `<li><a href="${p.url}" target="_blank" rel="noopener">${esc(p.title)}</a>
        <span class="chip ${p.diff}">${{ E: "Easy", M: "Medium", H: "Hard" }[p.diff] || ""}</span>
        <span class="slog">${fmt(e.first)} · reviews ${e.rev}/${e.revTotal}</span></li>`;
    }).join("") : `<li class="empty">Nothing yet. Check off a problem and it shows up here.</li>`;
    const end = new Date(days[days.length - 1].date + "T23:59:59");
    const left = Math.max(0, Math.ceil((end - new Date()) / 864e5));
    document.getElementById("countdown").textContent = `${left} days left`;
  }

  document.getElementById("tasks").addEventListener("change", (e) => {
    const k = e.target.dataset.key; if (!k) return;
    if (e.target.checked) done[k] = 1; else delete done[k];
    save(KEY, done);
    e.target.closest(".task").classList.toggle("done", e.target.checked);
    renderCalendar(); renderStats();
  });
  document.getElementById("note").addEventListener("input", (e) => { notes[days[cur].date] = e.target.value; save(NOTES, notes); });
  document.getElementById("calendar").addEventListener("click", (e) => { const i = e.target.dataset.i; if (i !== undefined) { cur = +i; renderDay(); } });
  document.getElementById("prev").onclick = () => { if (cur > 0) { cur--; renderDay(); } };
  document.getElementById("next").onclick = () => { if (cur < days.length - 1) { cur++; renderDay(); } };
  document.getElementById("today").onclick = () => { const t = indexOfDate(todayISO); cur = t >= 0 ? t : 0; renderDay(); };
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "TEXTAREA") return;
    if (e.key === "ArrowLeft") document.getElementById("prev").click();
    if (e.key === "ArrowRight") document.getElementById("next").click();
  });
  document.getElementById("export").onclick = () => {
    const blob = new Blob([JSON.stringify({ plan: PLAN_ID, done, notes }, null, 1)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `remontada-progress-${todayISO}.json` });
    a.click(); URL.revokeObjectURL(a.href);
  };
  document.getElementById("import").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    let j;
    try { j = JSON.parse(await f.text()); } catch { alert("That file isn't a Remontada progress export."); return; }
    if (j.plan !== PLAN_ID) {
      alert(`That export is from a different plan (${j.plan || "an older version"}), so its checkmarks won't line up with this plan. Not imported.`);
      e.target.value = ""; return;
    }
    done = j.done || {}; notes = j.notes || {}; save(KEY, done); save(NOTES, notes); renderDay(); e.target.value = "";
  };
  renderDay();
})();
