/* 周复盘视图：本周概览 + 逐日回顾 + 复盘四问 + 下周计划 + 计划调整 + 生成下周
 * 用法：12-06 复盘页 dataviewjs 中 await dv.view("循环/题库/视图/周复盘")
 */
(async () => {
  const wrap = dv.container;
  const page = dv.current();
  const pagePath = page.file.path;
  const pageDate = dateOf(page["日期"]) || moment().format("YYYY-MM-DD");
  const weekKey = String(page["周次"] || moment(pageDate, "YYYY-MM-DD").format("GGGG-[W]WW"));
  const nextKey = moment(pageDate, "YYYY-MM-DD").add(1, "week").format("GGGG-[W]WW");
  const file = app.vault.getAbstractFileByPath(pagePath);

  const review = (page["周复盘"] && typeof page["周复盘"] === "object") ? page["周复盘"] : {};
  let dailyData = cloneObj(review["逐日"]);
  let qData = cloneObj(review["四问"]);
  let nextData = cloneObj(review["下周"]);
  let strategy = String(review["调整"] || "");
  let reasonValue = String(review["理由"] || "");

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function cloneObj(v) {
    const out = {};
    if (!v || typeof v !== "object") return out;
    for (const [k, val] of Object.entries(v)) {
      out[k] = (val && typeof val === "object") ? Object.assign({}, val) : val;
    }
    return out;
  }

  function dateOf(v) {
    if (v && typeof v.toISODate === "function") return v.toISODate();
    const s = String(v || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
  }

  function countKeys(v) {
    return v && typeof v === "object" ? Object.keys(v).length : 0;
  }

  function countList(v) {
    if (Array.isArray(v)) return v.length;
    if (v && typeof v.length === "number") return v.length;
    return 0;
  }

  function subjects(v) {
    if (!v) return "";
    if (Array.isArray(v)) return v.join(" / ");
    if (typeof v.join === "function") return v.join(" / ");
    return String(v);
  }

  function parseBlocks(text) {
    const lines = String(text || "").split(/\r?\n/);
    const blocks = [];
    let cur = null;
    for (const line of lines) {
      const m = line.match(/^###\s+(\S+)\s*$/);
      if (m) {
        if (cur) blocks.push(cur);
        cur = { id: m[1], raw: [] };
        continue;
      }
      if (cur) cur.raw.push(line);
    }
    if (cur) blocks.push(cur);
    return blocks.map((b) => {
      const obj = { id: b.id };
      for (const line of b.raw) {
        const mm = line.match(/^-\s*([^:：]+)\s*[:：]\s*(.*)$/);
        if (mm) obj[mm[1].trim()] = mm[2].trim();
      }
      return obj;
    });
  }

  function progressOf(p) {
    const kTotal = Number(p["知识点总数"] || 0);
    const kDone = countKeys(p["知识自评"]);
    const oTotal = countList(p["客观题IDs"]);
    const oDone = p["客观交卷"] ? oTotal : countKeys(p["客观作答"]);
    const sTotal = countList(p["主观题IDs"]);
    const sDone = countKeys(p["主观得分"]);
    const prefix = String(p["模式"] || "") === "周测" ? "周测 · " : "";
    const k = kTotal ? `${kDone}/${kTotal}` : "—";
    return `${prefix}知识 ${k} · 客观 ${oTotal ? `${oDone}/${oTotal}` : "—"} · 主观 ${sTotal ? `${sDone}/${sTotal}` : "—"}`;
  }

  function fileLink(path, text) {
    const a = el("a", "review-link", text || path);
    a.href = "#";
    a.onclick = (e) => {
      e.preventDefault();
      app.workspace.openLinkText(path, "", true);
    };
    return a;
  }

  const WD = ["日", "一", "二", "三", "四", "五", "六"];
  function labelDate(dateStr) {
    const m = moment(dateStr, "YYYY-MM-DD");
    return m.format("MM/DD") + " 周" + WD[m.day()];
  }

  function labelPage(p) {
    return labelDate(dateOf(p["日期"]));
  }

  let savedTimer = null;
  const savedEl = el("span", "weekly-saved", "修改即自动保存");
  function markSaved() {
    savedEl.textContent = "已保存 ✓";
    savedEl.classList.add("is-saved");
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      savedEl.textContent = "修改即自动保存";
      savedEl.classList.remove("is-saved");
    }, 1600);
  }

  async function saveReview(mutator) {
    if (!file) return;
    try {
      await app.fileManager.processFrontMatter(file, (fm) => {
        const r = (fm["周复盘"] && typeof fm["周复盘"] === "object") ? fm["周复盘"] : {};
        fm["周复盘"] = r;
        mutator(r);
      });
      markSaved();
    } catch (e) {
      console.error("周复盘保存失败", e);
      savedEl.textContent = "保存失败";
      savedEl.classList.remove("is-saved");
    }
  }

  function persist() {
    return saveReview((r) => {
      if (Object.keys(dailyData).length) r["逐日"] = dailyData; else delete r["逐日"];
      if (Object.keys(qData).length) r["四问"] = qData; else delete r["四问"];
      if (Object.keys(nextData).length) r["下周"] = nextData; else delete r["下周"];
      if (strategy) r["调整"] = strategy; else delete r["调整"];
      if (reasonValue) r["理由"] = reasonValue; else delete r["理由"];
    });
  }

  function autoGrow(ta) {
    ta.style.height = "auto";
    ta.style.height = Math.max(84, ta.scrollHeight) + "px";
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch (e2) {
        return false;
      }
    }
  }

  const allPages = dv.pages('"循环/每日复习"').array();
  const weekPages = allPages
    .filter((p) => String(p["周次"] || "") === weekKey && p.file.path !== pagePath)
    .sort((a, b) => dateOf(a["日期"]).localeCompare(dateOf(b["日期"])));
  const nextPages = allPages
    .filter((p) => String(p["周次"] || "") === nextKey)
    .sort((a, b) => dateOf(a["日期"]).localeCompare(dateOf(b["日期"])));

  /* 下周默认计划：按各科最新复习章节向后顺延 */
  const WEEKLY_SUBJECTS = [
    ["民事诉讼法学", "刑法分论"],
    ["刑事诉讼法学", "合同法"],
    [],
    ["刑事诉讼法学", "物权法"],
    [],
    [],
    []
  ];
  const SUBJECT_SHORT = {
    "民事诉讼法学": "民诉",
    "刑法分论": "刑分",
    "刑事诉讼法学": "刑诉",
    "合同法": "合同",
    "物权法": "物权"
  };
  const FALLBACK_NEXT_NUM = {
    "民事诉讼法学": 8,
    "刑法分论": 20
  };

  function linkPath(v) {
    const s = String(v || "");
    const m = s.match(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/);
    return m ? m[1] : s;
  }

  const chapterIndex = new Map();
  for (const f of app.vault.getMarkdownFiles()) {
    const m = f.path.match(/^课程\/([^/]+)\/知识点\/(?:([^/]+)\/)?(\d+)-([^/]+)\/00-[^/]+\.md$/);
    if (!m) continue;
    const subject = m[1];
    const root = m[2] || "";
    const num = Number(m[3]);
    const title = m[4];
    if (!chapterIndex.has(subject)) chapterIndex.set(subject, {});
    const groups = chapterIndex.get(subject);
    if (!groups[root]) groups[root] = [];
    groups[root].push({ num, title, path: f.path });
  }
  for (const groups of chapterIndex.values()) {
    for (const list of Object.values(groups)) list.sort((a, b) => a.num - b.num);
  }

  const latestBySubject = new Map();
  for (const p of allPages) {
    const date = dateOf(p["日期"]);
    const raw = p["关联章节"];
    const links = Array.isArray(raw) ? raw : (raw ? [raw] : []);
    for (const link of links) {
      const path = linkPath(link);
      const m = path.match(/^课程\/([^/]+)\/知识点\/(?:([^/]+)\/)?(\d+)-([^/]+)\//);
      if (!m) continue;
      const subject = m[1];
      const prev = latestBySubject.get(subject);
      if (!prev || date > prev.date) {
        latestBySubject.set(subject, {
          date,
          root: m[2] || "",
          num: Number(m[3]),
          title: m[4]
        });
      }
    }
  }

  const pointers = new Map();
  function chapterList(subject) {
    const latest = latestBySubject.get(subject);
    const groups = chapterIndex.get(subject) || {};
    let root = latest ? latest.root : "";
    let list = groups[root] || [];
    if (!list.length && Object.keys(groups).length) {
      root = Object.keys(groups)[0];
      list = groups[root] || [];
    }
    let start = 0;
    if (latest) {
      const idx = list.findIndex((c) => c.num === latest.num);
      if (idx >= 0) start = idx + 1;
    } else if (FALLBACK_NEXT_NUM[subject] != null) {
      const idx = list.findIndex((c) => c.num === FALLBACK_NEXT_NUM[subject]);
      if (idx >= 0) start = idx;
    }
    return { list, start };
  }
  function takeNext(subject) {
    if (!pointers.has(subject)) {
      const { list, start } = chapterList(subject);
      pointers.set(subject, { list, index: start });
    }
    const p = pointers.get(subject);
    if (!p || p.index >= p.list.length) return null;
    return p.list[p.index++];
  }
  function formatChapter(subject, c) {
    if (!c) return "";
    return `${SUBJECT_SHORT[subject] || subject} ${String(c.num).padStart(2, "0")} ${c.title}`;
  }

  const dayLabels = [];
  for (let i = 0; i < 7; i++) {
    const subs = WEEKLY_SUBJECTS[i] || [];
    dayLabels[i] = subs.map((s) => formatChapter(s, takeNext(s))).filter(Boolean);
  }
  function shortCode(label) {
    return label.split(" ").slice(0, 2).join(" ");
  }
  function defaultPlanContent(i) {
    const labels = dayLabels[i] || [];
    if (labels.length) return labels.join(" + ");
    if (i === 2) return dayLabels[1] && dayLabels[1].length ? `加量：${dayLabels[1].map(shortCode).join(" + ")} 巩固` : "加量：本周错题 + 生疏知识点";
    if (i === 4) return dayLabels[3] && dayLabels[3].length ? `加量：${dayLabels[3].map(shortCode).join(" + ")} 巩固` : "加量：本周错题 + 生疏知识点";
    if (i === 5) {
      const codes = [];
      for (let j = 0; j < 5; j++) {
        for (const label of dayLabels[j] || []) {
          const c = shortCode(label);
          if (!codes.includes(c)) codes.push(c);
        }
      }
      return codes.length ? `周测：${codes.join(" / ")}` : "周测：本周章节";
    }
    if (i === 6) return "复盘：本周 + 下周";
    return "";
  }

  const WEEKLY_LABELS = WEEKLY_SUBJECTS.map((subs, i) => {
    if (i === 5) return "周测";
    if (i === 6) return "复盘";
    if (!subs.length) return "无课（加量）";
    return subs.map((s) => SUBJECT_SHORT[s] || s).join("、");
  });

  const knowledge = new Map();
  for (const f of app.vault.getMarkdownFiles().filter((x) => x.path.startsWith("循环/题库/知识点查验/"))) {
    const subject = f.name.replace(/\.md$/, "");
    for (const k of parseBlocks(await app.vault.read(f))) {
      if (k["章节"] && k["考点"]) knowledge.set(k.id, { ...k, subject });
    }
  }

  const agg = new Map();
  for (const p of weekPages) {
    const date = dateOf(p["日期"]);
    const ratings = p["知识自评"];
    if (!date || !ratings || typeof ratings !== "object") continue;
    for (const [id, status] of Object.entries(ratings)) {
      if (!knowledge.has(id)) continue;
      if (!agg.has(id)) agg.set(id, []);
      agg.get(id).push({ date, status, page: p.file.name });
    }
  }

  const knowledgeRows = [];
  for (const [id, entries] of agg.entries()) {
    entries.sort((a, b) => a.date.localeCompare(b.date));
    const latest = entries[entries.length - 1];
    let streak = 0;
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].status === "熟") streak++; else break;
    }
    if (latest.status === "熟" && streak >= 2) continue;
    const k = knowledge.get(id);
    knowledgeRows.push({
      id,
      subject: k.subject,
      point: k["考点"],
      link: k["链接"] || "",
      entries,
      latest,
      streak,
      score: latest.status === "生疏" ? 3 : latest.status === "半熟" ? 2 : 1
    });
  }
  knowledgeRows.sort((a, b) =>
    b.score - a.score ||
    b.entries.length - a.entries.length ||
    b.latest.date.localeCompare(a.latest.date) ||
    a.point.localeCompare(b.point)
  );

  const objCount = new Map();
  for (const f of app.vault.getMarkdownFiles().filter((x) => x.path.startsWith("循环/题库/") && x.name.endsWith("-错题本.md"))) {
    const text = await app.vault.read(f);
    for (const line of text.split(/\r?\n/)) {
      if (!/^- \[ \]/.test(line)) continue;
      const m = line.match(/\[考点::\s*([^\]]+)\]/);
      if (!m) continue;
      const key = m[1].trim();
      objCount.set(key, (objCount.get(key) || 0) + 1);
    }
  }
  const objTop = Array.from(objCount.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3);

  const subjCount = new Map();
  for (const f of app.vault.getMarkdownFiles().filter((x) => x.path.startsWith("循环/题库/") && x.name.endsWith("-主观题失分.md"))) {
    const text = await app.vault.read(f);
    for (const line of text.split(/\r?\n/)) {
      if (!/^- \[ \]/.test(line)) continue;
      const m = line.match(/\[考点::\s*([^\]]+)\]/);
      const lost = line.match(/\[失分::\s*([^\]]+)\]/);
      const key = (m ? m[1].trim() : "") || (lost ? lost[1].trim() : "未标考点");
      subjCount.set(key, (subjCount.get(key) || 0) + 1);
    }
  }
  const subjTop = Array.from(subjCount.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3);

  function topCard(title, rows, renderRow) {
    const card = el("div", "top3-card");
    card.appendChild(el("div", "review-group-title", title));
    if (!rows.length) {
      card.appendChild(el("div", "review-empty", "暂无"));
      return card;
    }
    for (const row of rows) {
      const line = el("div", "top3-row");
      line.appendChild(renderRow(row));
      card.appendChild(line);
    }
    return card;
  }

  function textSpan(text) {
    return el("span", "top3-text", text);
  }

  function countSpan(n) {
    return el("span", "top3-count", `×${n}`);
  }

  clear(wrap);
  const root = el("div", "weekly-review");
  wrap.appendChild(root);

  const monday = moment(pageDate, "YYYY-MM-DD").startOf("isoWeek");
  const sunday = monday.clone().add(6, "days");
  const doneCount = weekPages.filter((p) => p["完成"]).length;

  const head = el("div", "weekly-head");
  const headText = el("div", "weekly-head-text");
  headText.appendChild(el("div", "weekly-title", weekKey + " · 周复盘"));
  headText.appendChild(el("div", "weekly-sub", `${monday.format("MM/DD")}–${sunday.format("MM/DD")} · 本周完成 ${doneCount}/${weekPages.length}`));
  head.appendChild(headText);
  head.appendChild(savedEl);
  root.appendChild(head);

  const bar = el("div", "review-progress");
  const fill = el("div", "review-progress-fill");
  fill.style.width = (weekPages.length ? Math.round(doneCount / weekPages.length * 100) : 0) + "%";
  bar.appendChild(fill);
  root.appendChild(bar);

  function section(title, progressText, hint) {
    const sec = el("div", "weekly-section review-section");
    const h = el("div", "review-section-head");
    const t = el("div", "review-section-title");
    t.appendChild(el("span", "weekly-section-title", title));
    const prog = el("span", "weekly-progress", progressText || "");
    t.appendChild(prog);
    h.appendChild(t);
    if (hint) h.appendChild(el("span", "weekly-hint", hint));
    sec.appendChild(h);
    const body = el("div", "review-body");
    sec.appendChild(body);
    root.appendChild(sec);
    return { body, prog };
  }

  /* ---------- ① 本周概览 ---------- */
  const overview = section("本周概览", "", "只读 · 自动统计");
  const table = el("table", "weekly-table");
  const thead = table.createTHead().insertRow();
  for (const h of ["日期", "科目", "进度", "完成"]) {
    const th = document.createElement("th");
    th.textContent = h;
    thead.appendChild(th);
  }
  const tbody = table.createTBody();
  for (const p of weekPages) {
    const tr = tbody.insertRow();
    const tdD = tr.insertCell();
    tdD.appendChild(fileLink(p.file.path, labelPage(p)));
    tr.insertCell().textContent = subjects(p["科目"]);
    tr.insertCell().textContent = progressOf(p);
    tr.insertCell().textContent = p["完成"] ? "✓" : "";
  }
  if (!weekPages.length) {
    const tr = tbody.insertRow();
    const td = tr.insertCell();
    td.colSpan = 4;
    td.textContent = "本周还没有每日页。";
  }
  overview.body.appendChild(table);

  const top = el("div", "top3-grid");
  top.appendChild(topCard("生疏知识点", knowledgeRows.slice(0, 3), (r) => {
    const text = el("span", "top3-text");
    text.appendChild(el("span", "", r.point));
    text.appendChild(el("span", "top3-sub", ` · ${r.subject}`));
    const wrapLine = el("div", "top3-line");
    wrapLine.appendChild(text);
    wrapLine.appendChild(countSpan(r.entries.length));
    return wrapLine;
  }));
  top.appendChild(topCard("客观错题", objTop, ([point, n]) => {
    const wrapLine = el("div", "top3-line");
    wrapLine.appendChild(textSpan(point));
    wrapLine.appendChild(countSpan(n));
    return wrapLine;
  }));
  top.appendChild(topCard("主观失分", subjTop, ([point, n]) => {
    const wrapLine = el("div", "top3-line");
    wrapLine.appendChild(textSpan(point));
    wrapLine.appendChild(countSpan(n));
    return wrapLine;
  }));
  overview.body.appendChild(top);

  const foot = el("div", "review-footer");
  foot.appendChild(el("span", "", "统计口径：未归档/未完成项"));
  foot.appendChild(fileLink("循环/回顾", "打开回顾 →"));
  overview.body.appendChild(foot);

  /* ---------- ② 逐日回顾 ---------- */
  let dailyDone = weekPages.filter((p) => String(dailyData[dateOf(p["日期"])] || "").trim()).length;
  const dailySection = section("逐日回顾", `${dailyDone}/${weekPages.length}`, "只填问题与补救");
  if (!weekPages.length) {
    dailySection.body.appendChild(el("div", "weekly-empty", "本周还没有每日页。"));
  }
  for (const p of weekPages) {
    const key = dateOf(p["日期"]);
    const row = el("div", "weekly-day-row");
    const meta = el("div", "weekly-day-meta");
    meta.appendChild(el("div", "weekly-day-date", labelPage(p)));
    meta.appendChild(el("div", "weekly-day-subject", subjects(p["科目"])));
    row.appendChild(meta);
    row.appendChild(el("div", "weekly-day-status", progressOf(p) + (p["完成"] ? " · ✓" : "")));

    const input = document.createElement("input");
    input.type = "text";
    input.className = "weekly-input weekly-day-input";
    input.placeholder = "最大问题 → 补救动作";
    input.value = dailyData[key] != null ? String(dailyData[key]) : "";
    input.addEventListener("blur", () => {
      const v = input.value.trim();
      if (v) dailyData[key] = v; else delete dailyData[key];
      dailyDone = weekPages.filter((x) => String(dailyData[dateOf(x["日期"])] || "").trim()).length;
      dailySection.prog.textContent = `${dailyDone}/${weekPages.length}`;
      persist();
    });
    row.appendChild(input);
    dailySection.body.appendChild(row);
  }
  if (!weekPages.some((p) => dateOf(p["日期"]) === pageDate)) {
    const todayRow = el("div", "weekly-day-row weekly-day-today");
    const meta = el("div", "weekly-day-meta");
    meta.appendChild(el("div", "weekly-day-date", labelDate(pageDate)));
    meta.appendChild(el("div", "weekly-day-subject", "今日复盘"));
    todayRow.appendChild(meta);
    const note = el("div", "weekly-day-status weekly-day-note", "本页，不计入逐日回顾");
    todayRow.appendChild(note);
    dailySection.body.appendChild(todayRow);
  }

  /* ---------- ③ 复盘四问 ---------- */
  const questions = [
    { key: "执行", label: "01 执行", placeholder: "计划 5 天，实际完成几天？没完成的那天，障碍是什么？" },
    { key: "效果", label: "02 效果", placeholder: "客观题正确率大约多少？最高/最低是哪科？为什么？" },
    { key: "漏洞与转化", label: "03 漏洞与转化", placeholder: "最大漏洞是哪一章/哪个考点？哪些「生疏」变「熟」了，哪些还在生疏？" },
    { key: "调整", label: "04 调整", placeholder: "下周重点放哪两章？为什么？" }
  ];
  function qDone() {
    return questions.filter((q) => String(qData[q.key] || "").trim()).length;
  }
  const qSection = section("复盘四问", `${qDone()}/4`, "写具体，不写「合同法不太好」");
  const qGrid = el("div", "weekly-q-grid");
  for (const q of questions) {
    const card = el("div", "weekly-q-card");
    card.appendChild(el("div", "weekly-q-label", q.label));
    const ta = document.createElement("textarea");
    ta.className = "weekly-textarea";
    ta.placeholder = q.placeholder;
    ta.value = qData[q.key] != null ? String(qData[q.key]) : "";
    ta.addEventListener("input", () => autoGrow(ta));
    ta.addEventListener("blur", () => {
      const v = ta.value.trim();
      if (v) qData[q.key] = v; else delete qData[q.key];
      qSection.prog.textContent = `${qDone()}/4`;
      persist();
    });
    card.appendChild(ta);
    qGrid.appendChild(card);
    setTimeout(() => autoGrow(ta), 0);
  }
  qSection.body.appendChild(qGrid);

  /* ---------- ④ 下周计划 ---------- */
  const nextMonday = moment(pageDate, "YYYY-MM-DD").add(1, "week").startOf("isoWeek");

  function planRowData(dateStr) {
    const v = nextData[dateStr];
    return (v && typeof v === "object") ? v : {};
  }
  function planRowContent(dateStr, i) {
    const item = planRowData(dateStr);
    if (item["内容"] != null) return String(item["内容"]).trim();
    return defaultPlanContent(i);
  }
  function planDone() {
    let n = 0;
    for (let i = 0; i < 7; i++) {
      const d = nextMonday.clone().add(i, "days").format("YYYY-MM-DD");
      if (planRowContent(d, i)) n++;
    }
    return n;
  }
  function badgeFor(p) {
    if (!p) return { text: "待生成", cls: "muted" };
    if (String(p["科目"] || "").includes("复盘")) return { text: "—", cls: "muted" };
    const hasObj = countList(p["客观题IDs"]) > 0;
    const hasSubj = countList(p["主观题IDs"]) > 0;
    const isTest = String(p["模式"] || "") === "周测";
    const hasKnowledge = Number(p["知识点总数"] || 0) > 0;
    if ((isTest || hasKnowledge) && hasObj && hasSubj) return { text: "已配好", cls: "ready" };
    return { text: "待补", cls: "warn" };
  }

  const planSection = section("下周计划", `${planDone()}/7`, "日期和课程自动带出");
  const planHead = el("div", "weekly-plan-head");
  for (const h of ["日期", "课程", "计划章节 / 内容", "重点", "题库"]) {
    planHead.appendChild(el("div", "", h));
  }
  planSection.body.appendChild(planHead);

  let defaultPlanDirty = false;
  for (let i = 0; i < 7; i++) {
    const d = nextMonday.clone().add(i, "days");
    const dateStr = d.format("YYYY-MM-DD");
    const nextPage = nextPages.find((p) => dateOf(p["日期"]) === dateStr);
    const course = nextPage ? (subjects(nextPage["科目"]) || String(nextPage["主题"] || "")) : WEEKLY_LABELS[i];
    const item = planRowData(dateStr);
    const fallbackContent = defaultPlanContent(i);
    if (item["内容"] == null) {
      nextData[dateStr] = { "内容": fallbackContent, "重点": item["重点"] != null ? String(item["重点"]) : "" };
      defaultPlanDirty = true;
    }
    const row = el("div", "weekly-plan-row");
    row.appendChild(el("div", "weekly-plan-date", labelDate(dateStr)));
    row.appendChild(el("div", "weekly-plan-course", course));

    const content = document.createElement("input");
    content.type = "text";
    content.className = "weekly-input weekly-plan-content";
    content.placeholder = "章节 / 内容";
    content.value = item["内容"] != null ? String(item["内容"]) : fallbackContent;

    const focus = document.createElement("input");
    focus.type = "text";
    focus.className = "weekly-input weekly-plan-focus";
    focus.placeholder = "重点（可选）";
    focus.value = item["重点"] != null ? String(item["重点"]) : "";

    const saveRow = () => {
      nextData[dateStr] = {
        "内容": content.value.trim(),
        "重点": focus.value.trim()
      };
      planSection.prog.textContent = `${planDone()}/7`;
      persist();
    };
    content.addEventListener("blur", saveRow);
    focus.addEventListener("blur", saveRow);

    row.appendChild(content);
    row.appendChild(focus);
    const badge = badgeFor(nextPage);
    row.appendChild(el("span", "weekly-badge " + badge.cls, badge.text));
    planSection.body.appendChild(row);
  }
  if (defaultPlanDirty) persist();

  /* ---------- ⑤ 计划调整 ---------- */
  const adjustSection = section("计划调整", strategy ? "已选" : "未选", "只选一个");
  const pills = el("div", "weekly-pills");
  const OPTIONS = [
    { value: "加量", label: "加量（90 min）" },
    { value: "维持", label: "维持（60 min）" },
    { value: "减量", label: "减量（30–45 min）" }
  ];
  const pillEls = {};
  for (const opt of OPTIONS) {
    const b = el("button", "weekly-pill" + (strategy === opt.value ? " active" : ""), opt.label);
    b.type = "button";
    b.onclick = () => {
      strategy = opt.value;
      for (const [k, node] of Object.entries(pillEls)) node.classList.toggle("active", k === strategy);
      adjustSection.prog.textContent = "已选";
      persist();
    };
    pillEls[opt.value] = b;
    pills.appendChild(b);
  }
  adjustSection.body.appendChild(pills);

  const reasonInput = document.createElement("input");
  reasonInput.type = "text";
  reasonInput.className = "weekly-input weekly-reason";
  reasonInput.placeholder = "理由：课程冲突 / 时间不够 / 状态好…";
  reasonInput.value = reasonValue;
  reasonInput.addEventListener("blur", () => {
    reasonValue = reasonInput.value.trim();
    persist();
  });
  adjustSection.body.appendChild(reasonInput);

  /* ---------- ⑥ 生成下周 ---------- */
  const genSection = section("生成下周", nextPages.length ? `${nextPages.length}/7` : "0/7", "生成后核对题库准备");
  const genRow = el("div", "weekly-generate");
  const copyBtn = el("button", "weekly-btn primary", "复制「生成下周」");
  copyBtn.type = "button";
  copyBtn.onclick = async () => {
    const ok = await copyText("生成下周");
    copyBtn.textContent = ok ? "已复制 ✓" : "复制失败";
    setTimeout(() => { copyBtn.textContent = "复制「生成下周」"; }, 1600);
  };
  genRow.appendChild(copyBtn);
  genRow.appendChild(el("span", "weekly-hint", nextPages.length ? `下周已生成 ${nextPages.length}/7 页` : "下周还未生成"));
  genRow.appendChild(fileLink("循环/索引", "打开索引 →"));
  genSection.body.appendChild(genRow);
})();
