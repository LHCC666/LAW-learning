/* 回顾视图：生疏知识点 / 客观错题 / 主观题失分
 * 用法：回顾页 dataviewjs 中 await dv.view("循环/题库/视图/回顾")
 */
(async () => {
  const wrap = dv.container;
  const today = moment().format("YYYY-MM-DD");
  const pagePath = (dv.current() && dv.current().file && dv.current().file.path) || "循环/回顾.md";
  const STORAGE_KEY = "review-state:" + pagePath;

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function button(label, cls, onClick, disabled) {
    const b = el("button", cls || "", label);
    b.type = "button";
    if (disabled) b.disabled = true;
    b.onclick = onClick;
    return b;
  }

  function dateOf(v) {
    if (v && typeof v.toISODate === "function") return v.toISODate();
    const s = String(v || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
  }

  function listOf(v) {
    if (v === null || v === undefined) return [];
    if (Array.isArray(v)) return v.slice();
    if (typeof v.array === "function") return v.array();
    if (typeof v === "string") return [v];
    return [v];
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

  function parseTaskLine(line) {
    const m = line.match(/^- \[( |x)\]\s*(.*)$/);
    if (!m) return null;
    const checked = m[1] === "x";
    let rest = m[2];
    const fields = {};
    rest = rest.replace(/\[([^\[\]]+?)::\s*([^\[\]]*)\]/g, (_, k, v) => {
      fields[k.trim()] = v.trim();
      return "";
    });
    const links = [];
    const re = /\[\[([^\]]+)\]\]/g;
    let lm;
    while ((lm = re.exec(rest))) {
      const inner = lm[1];
      const parts = inner.split("|");
      links.push({ path: parts[0].trim(), alias: (parts[1] || "").trim() });
    }
    const idm = rest.match(/❌\s+\*\*(.+?)\*\*/) || rest.match(/❌\s+(\S+)/);
    const id = idm ? idm[1].replace(/\*\*/g, "").trim() : "";
    const text = rest.replace(/\[\[[^\]]+\]\]/g, "").replace(/\s+/g, " ").trim();
    return { line, checked, fields, links, id, text };
  }

  function F(k, v) {
    return `[${k}:: ${v}]`;
  }

  function fieldRe(k) {
    return new RegExp(`\\[${k}:: [^\\]]*\\]`);
  }

  function setField(line, k, v) {
    const re = fieldRe(k);
    if (re.test(line)) return line.replace(re, F(k, v));
    return line.trimEnd() + ` ${F(k, v)}`;
  }

  function nextReview(mastery, base) {
    const days = [1, 2, 4, 7];
    const i = Math.max(0, Math.min(3, Number(mastery) || 0));
    return moment(base).add(days[i], "days").format("YYYY-MM-DD");
  }

  function normalizeAnswer(v) {
    return String(v || "").replace(/[^A-D]/gi, "").toUpperCase().split("").sort().join("");
  }

  function isCorrect(q, ans) {
    const a = normalizeAnswer(ans);
    const b = normalizeAnswer(q.answer);
    return !!a && a === b;
  }

  function dots(n) {
    const v = Math.max(0, Math.min(3, Number(n) || 0));
    return "●".repeat(v) + "○".repeat(3 - v);
  }

  function subjectOfFile(f, suffix) {
    return f.name.replace(new RegExp(`${suffix}\\.md$`), "");
  }

  async function readText(path) {
    const f = app.vault.getAbstractFileByPath(path);
    if (!f) return null;
    return await app.vault.read(f);
  }

  function mdFiles(folder) {
    return app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(folder));
  }

  const objectiveBank = {};
  const knowledgeBank = {};
  const subjectiveBank = {};
  const bankWarnings = [];

  for (const f of mdFiles("循环/题库/客观题/")) {
    const subject = subjectOfFile(f, "");
    const blocks = parseBlocks(await app.vault.read(f));
    for (const q of blocks) {
      if (!q["题干"] || !q["答案"] || !q["章节"]) {
        bankWarnings.push(`${subject}: ${q.id || "未命名题目"} 缺题干/答案/章节`);
        continue;
      }
      const options = ["A", "B", "C", "D"]
        .filter((k) => q[k] !== undefined && q[k] !== "")
        .map((k) => ({ key: k, text: q[k] }));
      objectiveBank[q.id] = {
        ...q,
        subject: subject || "未标科目",
        options,
        answer: String(q["答案"] || "").replace(/[^A-D]/gi, "").toUpperCase()
      };
    }
  }

  for (const f of mdFiles("循环/题库/知识点查验/")) {
    const subject = f.name.replace(/\.md$/, "");
    for (const k of parseBlocks(await app.vault.read(f))) {
      if (k["章节"] && k["考点"]) knowledgeBank[k.id] = { ...k, subject, link: k["链接"] || "" };
    }
  }

  for (const f of mdFiles("循环/题库/主观题/")) {
    const subject = f.name.replace(/\.md$/, "");
    for (const q of parseBlocks(await app.vault.read(f))) {
      if (!q["章节"] || !q["题干"]) continue;
      const rKeys = Object.keys(q).filter((k) => /^评分点\d+$/.test(k)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
      subjectiveBank[q.id] = {
        ...q,
        subject,
        rubrics: rKeys.map((k) => {
          const parts = String(q[k] || "").split("|").map((s) => s.trim());
          return {
            key: k,
            score: Number(parts[0]) || 0,
            text: parts[1] || "",
            answer: parts.slice(2).join(" | ").trim().replace(/^参考[:：]\s*/, "")
          };
        })
      };
    }
  }

  async function loadTasks(folderSuffix) {
    const out = [];
    for (const f of mdFiles("循环/题库/")) {
      if (!f.name.endsWith(folderSuffix)) continue;
      const subject = f.name.slice(0, -folderSuffix.length);
      const text = await app.vault.read(f);
      for (const line of text.split(/\r?\n/)) {
        const t = parseTaskLine(line);
        if (!t) continue;
        t.subject = subject;
        t.path = f.path;
        t.file = f;
        t.rubricKey = (t.text.match(/·\s*(评分点\d+)/) || [])[1] || "";
        out.push(t);
      }
    }
    return out;
  }

  async function updateTaskLine(task, patch) {
    await app.vault.process(task.file, (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(eol);
      const at = lines.findIndex((l) => l === task.line);
      if (at < 0) return data;
      let line = lines[at];
      for (const [k, v] of Object.entries(patch)) line = setField(line, k, v);
      lines[at] = line;
      return lines.join(eol);
    });
  }

  async function moveTask(task, heading, transform) {
    await app.vault.process(task.file, (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(eol);
      const at = lines.findIndex((l) => l === task.line);
      if (at < 0) return data;
      const [line] = lines.splice(at, 1);
      let h = lines.findIndex((l) => l.trim() === heading);
      if (h < 0) {
        lines.push("", heading, "");
        h = lines.length - 2;
      }
      lines.splice(h + 1, 0, transform(line));
      return lines.join(eol);
    });
  }

  const objectiveTasks = await loadTasks("-错题本.md");
  const subjectiveTasks = await loadTasks("-主观题失分.md");

  const pageList = dv.pages('"循环/每日复习"').array();
  const knowledgeAgg = new Map();
  for (const p of pageList) {
    const date = dateOf(p["日期"]);
    const ratings = p["知识自评"];
    if (!date || !ratings || typeof ratings !== "object") continue;
    for (const [id, status] of Object.entries(ratings)) {
      if (!knowledgeBank[id]) continue;
      if (!knowledgeAgg.has(id)) knowledgeAgg.set(id, []);
      knowledgeAgg.get(id).push({ date, status, page: p.file.name });
    }
  }
  const knowledgeRows = [];
  for (const [id, entries] of knowledgeAgg.entries()) {
    entries.sort((a, b) => a.date.localeCompare(b.date));
    const latest = entries[entries.length - 1];
    let streak = 0;
    for (let i = entries.length - 1; i >= 0; i--) {
      if (entries[i].status === "熟") streak++; else break;
    }
    const active = latest.status !== "熟" || streak < 2;
    const k = knowledgeBank[id];
    knowledgeRows.push({
      id,
      subject: k.subject,
      chapter: k["章节"],
      point: k["考点"],
      link: k.link,
      entries,
      latest,
      streak,
      active,
      score: latest.status === "生疏" ? 3 : latest.status === "半熟" ? 2 : 0
    });
  }

  const state = {
    tab: "knowledge",
    openRedoId: null,
    redoAnswers: {},
    redoResult: {},
    bulkRedo: false,
    bulkSubmitted: false,
    showAllAnswers: false,
    openKnowledgeId: null,
    courseOpen: {},
    chapterOpen: {},
    objCourseOpen: {},
    objChapterOpen: {},
    subjCourseOpen: {},
    subjChapterOpen: {},
    openSubjectiveId: null,
    message: ""
  };

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!raw || raw.date !== today) return;
      for (const k of ["tab", "bulkRedo", "bulkSubmitted", "showAllAnswers", "message"]) {
        if (raw[k] !== undefined) state[k] = raw[k];
      }
      if (raw.redoAnswers && typeof raw.redoAnswers === "object") state.redoAnswers = raw.redoAnswers;
      if (raw.redoResult && typeof raw.redoResult === "object") state.redoResult = raw.redoResult;
      if (raw.courseOpen && typeof raw.courseOpen === "object") state.courseOpen = raw.courseOpen;
      if (raw.chapterOpen && typeof raw.chapterOpen === "object") state.chapterOpen = raw.chapterOpen;
      if (raw.objCourseOpen && typeof raw.objCourseOpen === "object") state.objCourseOpen = raw.objCourseOpen;
      if (raw.objChapterOpen && typeof raw.objChapterOpen === "object") state.objChapterOpen = raw.objChapterOpen;
      if (raw.subjCourseOpen && typeof raw.subjCourseOpen === "object") state.subjCourseOpen = raw.subjCourseOpen;
      if (raw.subjChapterOpen && typeof raw.subjChapterOpen === "object") state.subjChapterOpen = raw.subjChapterOpen;
    } catch (e) { /* ignore */ }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        date: today,
        tab: state.tab,
        bulkRedo: state.bulkRedo,
        bulkSubmitted: state.bulkSubmitted,
        showAllAnswers: state.showAllAnswers,
        message: state.message,
        redoAnswers: state.redoAnswers,
        redoResult: state.redoResult,
        courseOpen: state.courseOpen,
        chapterOpen: state.chapterOpen,
        objCourseOpen: state.objCourseOpen,
        objChapterOpen: state.objChapterOpen,
        subjCourseOpen: state.subjCourseOpen,
        subjChapterOpen: state.subjChapterOpen
      }));
    } catch (e) { /* ignore */ }
  }

  function objectiveStatus(t) {
    const due = t.fields["下次复习"] || "";
    if (!due) return "以后";
    if (moment(due).isBefore(today, "day")) return "逾期";
    if (due === today) return "今天";
    if (moment(due).isAfter(today, "day") && moment(due).isSameOrBefore(moment(today).add(7, "days"), "day")) return "7 天内";
    return "以后";
  }

  function dueLabel(t) {
    const due = t.fields["下次复习"] || "";
    if (!due) return "未排期";
    if (moment(due).isBefore(today, "day")) return `逾期 ${moment(today).diff(moment(due), "days")} 天`;
    if (due === today) return "今天";
    return `下次 ${due.slice(5)}`;
  }

  function stats() {
    const activeObj = objectiveTasks.filter((t) => !t.checked);
    const overdue = activeObj.filter((t) => t.fields["下次复习"] && moment(t.fields["下次复习"]).isBefore(today, "day")).length;
    const dueToday = activeObj.filter((t) => t.fields["下次复习"] === today).length;
    const activeK = knowledgeRows.filter((r) => r.active).length;
    const activeS = subjectiveTasks.filter((t) => !t.checked).length;
    return { activeObj: activeObj.length, overdue, dueToday, activeK, activeS };
  }

  function openLink(link, label) {
    const a = el("a", "review-link", label || "打开");
    a.href = "#";
    a.onclick = (e) => {
      e.preventDefault();
      if (link) app.workspace.openLinkText(link, "", true);
    };
    return a;
  }

  function renderHeader() {
    const st = stats();
    const box = el("div", "review-page-head");
    box.appendChild(el("div", "review-page-title", "回顾"));
    const line = el("div", "review-stats");
    const k = el("span", "review-stat", `待巩固 ${st.activeK}`);
    k.title = "生疏知识点里还没掌握的考点";
    const o = el("span", "review-stat", `客观 ${st.activeObj}`);
    o.title = "未归档的客观错题";
    const s = el("span", "review-stat", `主观 ${st.activeS}`);
    s.title = "还没补的主观题评分点";
    line.appendChild(k);
    line.appendChild(o);
    line.appendChild(s);
    box.appendChild(line);
    if (st.overdue || st.dueToday) {
      const sub = el("div", "review-stats-sub");
      if (st.overdue) sub.appendChild(el("span", "review-stat danger", `逾期 ${st.overdue}`));
      if (st.dueToday) sub.appendChild(el("span", "review-stat warn", `今天 ${st.dueToday}`));
      box.appendChild(sub);
    }
    if (state.message) box.appendChild(el("div", "review-message", state.message));
    for (const w of bankWarnings) box.appendChild(el("div", "review-warning", `题库提示：${w}`));
    return box;
  }

  function renderTabs() {
    const tabs = el("div", "review-tabs");
    const defs = [
      ["knowledge", "生疏知识点"],
      ["objective", "客观错题"],
      ["subjective", "主观失分"]
    ];
    for (const [key, label] of defs) {
      const b = button(label, "review-tab", () => { state.tab = key; render(); });
      if (state.tab === key) b.classList.add("active");
      tabs.appendChild(b);
    }
    return tabs;
  }

  async function openLegacySource(t) {
    const src = String(t.fields["来源"] || "");
    const m = src.match(/期中160题#(\d+)/);
    if (m) {
      const path = "日志/合同法/合同法期中自测卷（试题卷）.md";
      const f = app.vault.getAbstractFileByPath(path);
      if (f) {
        const text = await app.vault.read(f);
        const heading = text.split(/\r?\n/).find((l) => l.startsWith(`### ${m[1]}.`));
        if (heading) {
          app.workspace.openLinkText(`${path}#${heading.replace(/^###\s*/, "")}`, "", true);
          return;
        }
      }
    }
    const link = t.links[0] && t.links[0].path;
    if (link) app.workspace.openLinkText(link, "", true);
  }

  function objectiveCard(t, archived) {
    const q = objectiveBank[t.id];
    const card = el("div", "review-card");
    const head = el("div", "review-card-head");
    if (q) {
      head.appendChild(el("span", "review-card-title", `${t.id} · ${q["考点"]}`));
    } else {
      const legacyTitle = t.text
        .replace(/^❌\s*/, "")
        .replace(/\*\*/g, "")
        .split("—")[0]
        .replace(/\s+/g, " ")
        .trim();
      head.appendChild(el("span", "review-card-title", legacyTitle.slice(0, 90)));
      head.appendChild(el("span", "review-badge", "旧版"));
    }
    card.appendChild(head);

    const meta = el("div", "review-card-meta");
    meta.appendChild(el("span", "mastery-dots", dots(t.fields["掌握度"])));
    meta.appendChild(el("span", "", dueLabel(t)));
    if (t.fields["错因"] && t.fields["错因"] !== "待定") meta.appendChild(el("span", "", `错因 ${t.fields["错因"]}`));
    if (t.fields["我的答案"]) meta.appendChild(el("span", "", `上次 ${t.fields["我的答案"]}`));
    card.appendChild(meta);

    const actions = el("div", "review-actions");
    if (archived) {
      actions.appendChild(button("撤回", "review-btn", async () => {
        await moveTask(t, "## 错题清单", (line) => line.replace("- [x]", "- [ ]").replace(/\s*\[归档:: [^\]]*\]/, ""));
        state.message = `${t.id}：已撤回`;
        render();
      }));
      if (q) actions.appendChild(button("重做", "review-btn", () => {
        state.openRedoId = state.openRedoId === t.id ? null : t.id;
        state.redoAnswers[t.id] = t.fields["我的答案"] || "";
        render();
      }));
      card.appendChild(actions);
      return card;
    }
    if (q) {
      if (!state.bulkRedo) {
        actions.appendChild(button(state.openRedoId === t.id ? "收起" : "重做", "review-btn primary", () => {
          state.bulkSubmitted = false;
          state.showAllAnswers = false;
          state.openRedoId = state.openRedoId === t.id ? null : t.id;
          state.redoAnswers[t.id] = t.fields["我的答案"] || "";
          delete state.redoResult[t.id];
          render();
        }));
        const yesBtn = button("是", "review-btn ok", async () => {
          const m = Number(t.fields["掌握度"] || 0);
          const nm = Math.min(3, m + 1);
          await updateTaskLine(t, { "掌握度": nm, "下次复习": nextReview(nm, today) });
          t.fields["掌握度"] = String(nm);
          t.fields["下次复习"] = nextReview(nm, today);
          state.message = `${t.id}：掌握度 ${m} → ${nm}`;
          render();
        });
        yesBtn.title = "会了 / 做对：掌握度 +1";
        actions.appendChild(yesBtn);
        const noBtn = button("否", "review-btn bad", async () => {
          await updateTaskLine(t, { "掌握度": 0, "下次复习": nextReview(0, today) });
          t.fields["掌握度"] = "0";
          t.fields["下次复习"] = nextReview(0, today);
          state.message = `${t.id}：掌握度归 0，明天再复习`;
          render();
        });
        noBtn.title = "不会 / 做错：掌握度归 0，明天再来";
        actions.appendChild(noBtn);
        if (Number(t.fields["掌握度"] || 0) >= 2) {
          actions.appendChild(button("归档", "review-btn", async () => {
            await moveTask(t, "## ✅ 已归档", (line) => line.replace("- [ ]", "- [x]").trimEnd() + ` ${F("归档", today)}`);
            state.message = `${t.id}：已归档`;
            render();
          }));
        }
      }
    } else {
      actions.appendChild(button("打开原题", "review-btn", () => openLegacySource(t)));
    }
    card.appendChild(actions);

    const inline = !archived && q && (state.bulkRedo || state.openRedoId === t.id);
    if (inline) {
      const redo = el("div", "inline-question");
      redo.appendChild(el("div", "quiz-stem", q["题干"]));
      const opts = el("div", "quiz-options");
      for (const o of q.options) {
        const b = button(`${o.key}. ${o.text}`, "quiz-option", () => {
          const cur = state.redoAnswers[t.id] || "";
          if (q["题型"] === "多选" || q["题型"] === "不定项") {
            const set = new Set(cur.split(""));
            if (set.has(o.key)) set.delete(o.key); else set.add(o.key);
            state.redoAnswers[t.id] = Array.from(set).sort().join("");
          } else {
            state.redoAnswers[t.id] = o.key;
          }
          render();
        });
        if ((state.redoAnswers[t.id] || "").includes(o.key)) b.classList.add("selected");
        opts.appendChild(b);
      }
      redo.appendChild(opts);
      if (!state.bulkRedo) {
        redo.appendChild(button("提交重做", "review-btn primary", async () => {
          const ans = state.redoAnswers[t.id] || "";
          const ok = isCorrect(q, ans);
          const m = Number(t.fields["掌握度"] || 0);
          const next = ok ? nextReview(Math.min(3, m + 1), today) : nextReview(0, today);
          if (ok) {
            t.fields["掌握度"] = String(Math.min(3, m + 1));
            t.fields["下次复习"] = next;
          } else {
            t.fields["我的答案"] = ans || "空白";
            t.fields["掌握度"] = "0";
            t.fields["下次复习"] = next;
          }
          state.redoResult[t.id] = { ok, ans, answer: q.answer, explanation: q["解析"] || "", bulk: false };
          state.openRedoId = null;
          state.message = ok ? `${t.id}：答对，掌握度 +1` : `${t.id}：答错，掌握度归 0`;
          saveState();
          render();
          if (ok) {
            await updateTaskLine(t, { "掌握度": Math.min(3, m + 1), "下次复习": next });
          } else {
            await updateTaskLine(t, { "我的答案": ans || "空白", "掌握度": 0, "下次复习": next });
          }
          saveState();
        }));
      }
      card.appendChild(redo);
    }

    const result = state.redoResult[t.id];
    if (result) {
      const box = el("div", result.ok ? "review-result ok" : "review-result bad");
      const reveal = !result.bulk || state.showAllAnswers;
      if (reveal) {
        box.appendChild(el("div", "", result.ok ? `✓ 正确（${result.answer}）` : `✗ 你的答案 ${result.ans || "空白"} · 正确答案 ${result.answer}`));
        if (result.explanation) box.appendChild(el("div", "review-explanation", result.explanation));
      } else {
        box.appendChild(el("div", "", result.ok ? "✓ 答对" : "✗ 答错"));
        box.appendChild(el("div", "review-explanation", "答案已隐藏，点底部「显示答案」查看。"));
      }
      card.appendChild(box);
    }
    return card;
  }

  async function submitAll(targets) {
    let okCount = 0;
    const work = [];
    for (const t of targets) {
      const q = objectiveBank[t.id];
      if (!q) continue;
      const ans = state.redoAnswers[t.id] || "";
      const ok = isCorrect(q, ans);
      const m = Number(t.fields["掌握度"] || 0);
      state.redoResult[t.id] = { ok, ans, answer: q.answer, explanation: q["解析"] || "", bulk: true };
      work.push({ t, q, ok, ans, m });
      if (ok) okCount++;
    }
    state.bulkRedo = false;
    state.bulkSubmitted = true;
    state.showAllAnswers = false;
    state.message = `已提交 ${work.length} 道：对 ${okCount} · 错 ${work.length - okCount}`;
    saveState();
    render();
    for (const { t, ok, ans, m } of work) {
      if (ok) {
        const nm = Math.min(3, m + 1);
        await updateTaskLine(t, { "掌握度": nm, "下次复习": nextReview(nm, today) });
        t.fields["掌握度"] = String(nm);
        t.fields["下次复习"] = nextReview(nm, today);
      } else {
        await updateTaskLine(t, { "我的答案": ans || "空白", "掌握度": 0, "下次复习": nextReview(0, today) });
        t.fields["我的答案"] = ans || "空白";
        t.fields["掌握度"] = "0";
        t.fields["下次复习"] = nextReview(0, today);
      }
    }
    saveState();
  }

  function renderObjectiveTab() {
    const box = el("div", "review-tab-body");
    const active = objectiveTasks.filter((t) => !t.checked);
    const archived = objectiveTasks.filter((t) => t.checked);
    const redoable = active.filter((t) => objectiveBank[t.id]);
    const legacyCount = active.length - redoable.length;
    const statusRank = { "逾期": 0, "今天": 1, "7 天内": 2, "以后": 3 };
    const sortTasks = (list) => list.sort((a, b) =>
      (statusRank[objectiveStatus(a)] ?? 9) - (statusRank[objectiveStatus(b)] ?? 9) ||
      String(a.fields["下次复习"] || "").localeCompare(String(b.fields["下次复习"] || "")) ||
      a.id.localeCompare(b.id)
    );
    const bySubject = new Map();
    for (const t of active) {
      if (!bySubject.has(t.subject)) bySubject.set(t.subject, []);
      bySubject.get(t.subject).push(t);
    }
    const courses = Array.from(bySubject.entries()).map(([subject, list]) => {
      sortTasks(list);
      const byChapter = new Map();
      for (const t of list) {
        const chapter = t.fields["章节"] || "未标章节";
        if (!byChapter.has(chapter)) byChapter.set(chapter, []);
        byChapter.get(chapter).push(t);
      }
      const chapters = Array.from(byChapter.entries()).map(([chapter, items]) => {
        sortTasks(items);
        const first = items[0];
        return {
          chapter,
          rows: items,
          rank: statusRank[objectiveStatus(first)] ?? 9,
          due: first.fields["下次复习"] || ""
        };
      }).sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due) || a.chapter.localeCompare(b.chapter));
      const first = chapters[0];
      return {
        subject,
        rows: list,
        chapters,
        rank: first ? first.rank : 9,
        due: first ? first.due : ""
      };
    }).sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due) || a.subject.localeCompare(b.subject));

    if (!active.length) box.appendChild(el("div", "review-empty", "没有待重做的客观错题。"));
    if (redoable.length) {
      const bar = el("div", "review-actions bulk-bar");
      bar.appendChild(button(state.bulkRedo ? "收起全部" : "都重做", "review-btn primary", () => {
        state.bulkRedo = !state.bulkRedo;
        state.bulkSubmitted = false;
        state.showAllAnswers = false;
        state.openRedoId = null;
        if (state.bulkRedo) {
          for (const t of redoable) {
            state.redoAnswers[t.id] = t.fields["我的答案"] || "";
            delete state.redoResult[t.id];
          }
          state.message = `已展开 ${redoable.length} 道，作答后点底部「提交」`;
        } else {
          state.message = "";
        }
        render();
      }));
      bar.appendChild(el("span", "review-hint", `可重做 ${redoable.length} 道${legacyCount ? ` · 旧版 ${legacyCount} 道打开原题` : ""}`));
      box.appendChild(bar);
    }
    if (!Object.keys(state.objCourseOpen).length && courses.length) {
      state.objCourseOpen[courses[0].subject] = true;
    }
    if (!Object.keys(state.objChapterOpen).length && courses.length && courses[0].chapters.length) {
      state.objChapterOpen[`${courses[0].subject}||${courses[0].chapters[0].chapter}`] = true;
    }
    for (const course of courses) {
      const g = el("details", "review-group knowledge-course");
      g.open = !!state.objCourseOpen[course.subject];
      g.addEventListener("toggle", () => { state.objCourseOpen[course.subject] = g.open; saveState(); });
      const sum = el("summary", "review-group-title");
      sum.appendChild(el("span", "", course.subject));
      const counts = el("span", "review-counts");
      counts.appendChild(el("span", "review-count", `${course.rows.length} 道`));
      counts.appendChild(el("span", "review-count", `${course.chapters.length} 章`));
      sum.appendChild(counts);
      g.appendChild(sum);
      for (const chap of course.chapters) {
        const chapterKey = `${course.subject}||${chap.chapter}`;
        const cg = el("details", "review-group knowledge-chapter");
        cg.open = !!state.objChapterOpen[chapterKey];
        cg.addEventListener("toggle", () => { state.objChapterOpen[chapterKey] = cg.open; saveState(); });
        const csum = el("summary", "review-group-title");
        csum.appendChild(el("span", "", chap.chapter));
        csum.appendChild(el("span", "review-count", `${chap.rows.length} 道`));
        cg.appendChild(csum);
        for (const t of chap.rows) cg.appendChild(objectiveCard(t));
        g.appendChild(cg);
      }
      box.appendChild(g);
    }
    if (archived.length) {
      const g = el("details", "review-group");
      const sum = el("summary", "review-group-title", `✅ 已归档（${archived.length}）`);
      g.appendChild(sum);
      for (const t of archived) g.appendChild(objectiveCard(t, true));
      box.appendChild(g);
    }
    if (state.bulkRedo) {
      const answered = redoable.filter((t) => String(state.redoAnswers[t.id] || "").trim()).length;
      const bottom = el("div", "review-actions bulk-bottom");
      bottom.appendChild(button("提交", "review-btn primary", () => submitAll(redoable)));
      bottom.appendChild(el("span", "review-hint", `已答 ${answered}/${redoable.length}，空白按错`));
      box.appendChild(bottom);
    } else if (state.bulkSubmitted) {
      const bottom = el("div", "review-actions bulk-bottom");
      bottom.appendChild(button(state.showAllAnswers ? "收起答案" : "显示答案", "review-btn", () => {
        state.showAllAnswers = !state.showAllAnswers;
        render();
      }));
      const n = redoable.filter((t) => state.redoResult[t.id] && state.redoResult[t.id].bulk).length;
      bottom.appendChild(el("span", "review-hint", `已批改 ${n} 道`));
      box.appendChild(bottom);
    }
    return box;
  }

  async function rateKnowledge(id, status) {
    const path = `循环/每日复习/${today}.md`;
    const file = app.vault.getAbstractFileByPath(path);
    if (!file) {
      state.message = `今天的复习页不存在：${path}`;
      render();
      return;
    }
    try {
      await app.fileManager.processFrontMatter(file, (fm) => {
        const ratings = fm["知识自评"] && typeof fm["知识自评"] === "object" ? fm["知识自评"] : {};
        ratings[id] = status;
        fm["知识自评"] = ratings;
      });
    } catch (e) {
      state.message = `写入失败：${e.message || e}`;
      render();
      return;
    }
    const r = knowledgeRows.find((x) => x.id === id);
    if (r) {
      r.entries = r.entries.filter((e) => e.date !== today);
      r.entries.push({ date: today, status, page: `${today}.md` });
      r.entries.sort((a, b) => a.date.localeCompare(b.date));
      const latest = r.entries[r.entries.length - 1];
      let streak = 0;
      for (let i = r.entries.length - 1; i >= 0; i--) {
        if (r.entries[i].status === "熟") streak++; else break;
      }
      r.latest = latest;
      r.streak = streak;
      r.active = latest.status !== "熟" || streak < 2;
      r.score = latest.status === "生疏" ? 3 : latest.status === "半熟" ? 2 : 0;
      state.message = `${r.point}：今日评为「${status}」· 连续熟 ${streak}（同一天只算一次）`;
    }
    saveState();
    render();
  }

  function renderKnowledgeTab() {
    const box = el("div", "review-tab-body");
    const active = knowledgeRows.filter((r) => r.active);
    if (!active.length) {
      box.appendChild(el("div", "review-empty", "暂无生疏知识点；先在每日页做「知识点查验」。"));
      return box;
    }
    const bySubject = new Map();
    for (const r of active) {
      if (!bySubject.has(r.subject)) bySubject.set(r.subject, []);
      bySubject.get(r.subject).push(r);
    }
    const statusRank = { "生疏": 3, "半熟": 2, "熟": 1 };
    const sortRows = (rows) => rows.sort((a, b) =>
      b.latest.date.localeCompare(a.latest.date) ||
      (statusRank[b.latest.status] || 0) - (statusRank[a.latest.status] || 0) ||
      b.entries.length - a.entries.length ||
      a.point.localeCompare(b.point)
    );
    const courses = Array.from(bySubject.entries()).map(([subject, rows]) => {
      sortRows(rows);
      const byChapter = new Map();
      for (const r of rows) {
        const chapter = r.chapter || "未标章节";
        if (!byChapter.has(chapter)) byChapter.set(chapter, []);
        byChapter.get(chapter).push(r);
      }
      const chapters = Array.from(byChapter.entries()).map(([chapter, list]) => {
        sortRows(list);
        return { chapter, rows: list, newest: list[0].latest.date };
      }).sort((a, b) => b.newest.localeCompare(a.newest) || a.chapter.localeCompare(b.chapter));
      return { subject, rows, chapters, newest: rows[0].latest.date };
    }).sort((a, b) => b.newest.localeCompare(a.newest) || a.subject.localeCompare(b.subject));

    if (!Object.keys(state.courseOpen).length && courses.length) {
      state.courseOpen[courses[0].subject] = true;
    }
    if (!Object.keys(state.chapterOpen).length && courses.length && courses[0].chapters.length) {
      state.chapterOpen[`${courses[0].subject}||${courses[0].chapters[0].chapter}`] = true;
    }
    for (const course of courses) {
      const g = el("details", "review-group knowledge-course");
      g.open = !!state.courseOpen[course.subject];
      g.addEventListener("toggle", () => { state.courseOpen[course.subject] = g.open; saveState(); });
      const sum = el("summary", "review-group-title");
      sum.appendChild(el("span", "", course.subject));
      const counts = el("span", "review-counts");
      counts.appendChild(el("span", "review-count", `${course.rows.length} 个待巩固`));
      counts.appendChild(el("span", "review-count", `${course.chapters.length} 章`));
      sum.appendChild(counts);
      g.appendChild(sum);
      for (const chap of course.chapters) {
        const chapterKey = `${course.subject}||${chap.chapter}`;
        const cg = el("details", "review-group knowledge-chapter");
        cg.open = !!state.chapterOpen[chapterKey];
        cg.addEventListener("toggle", () => { state.chapterOpen[chapterKey] = cg.open; saveState(); });
        const csum = el("summary", "review-group-title");
        csum.appendChild(el("span", "", chap.chapter));
        csum.appendChild(el("span", "review-count", `${chap.rows.length} 个`));
        cg.appendChild(csum);
        for (const r of chap.rows) {
          const card = el("div", "review-card knowledge-card");
          const head = el("div", "review-card-head");
          head.appendChild(el("span", "review-card-title", r.point));
          const dotText = r.latest.status === "熟" ? (r.streak >= 2 ? "●●●" : "●●○") : r.latest.status === "半熟" ? "●●○" : "●○○";
          head.appendChild(el("span", "mastery-dots", dotText));
          if (r.latest.status === "生疏" || r.latest.status === "半熟") {
            head.appendChild(el("span", "review-badge", r.latest.status));
          } else if (r.streak < 2) {
            head.appendChild(el("span", "review-badge", "待巩固"));
          }
          card.appendChild(head);
          const meta = el("div", "review-card-meta");
          meta.appendChild(el("span", "", `最近 ${r.latest.date} · 出现 ${r.entries.length} 次`));
          if (r.streak > 0) meta.appendChild(el("span", "", `连续熟 ${r.streak}`));
          card.appendChild(meta);
          const actions = el("div", "review-actions");
          for (const s of ["熟", "半熟", "生疏"]) {
            const b = button(s, `kp-btn ${s === "熟" ? "ok" : s === "半熟" ? "half" : "bad"}`, () => rateKnowledge(r.id, s));
            if (r.latest.status === s) b.classList.add("on");
            actions.appendChild(b);
          }
          if (r.link) actions.appendChild(openLink(r.link, "回看"));
          actions.appendChild(button(state.openKnowledgeId === r.id ? "收起历史" : "历史", "review-btn", () => {
            state.openKnowledgeId = state.openKnowledgeId === r.id ? null : r.id;
            render();
          }));
          card.appendChild(actions);
          if (state.openKnowledgeId === r.id) {
            const hist = el("div", "review-history");
            for (const e of r.entries.slice().reverse()) {
              hist.appendChild(el("div", "", `${e.date} · ${e.status} · ${e.page}`));
            }
            card.appendChild(hist);
          }
          cg.appendChild(card);
        }
        g.appendChild(cg);
      }
      box.appendChild(g);
    }
    const mastered = knowledgeRows.filter((r) => !r.active);
    if (mastered.length) {
      const g = el("details", "review-group");
      g.appendChild(el("summary", "review-group-title", `✅ 已掌握（${mastered.length}）`));
      for (const r of mastered) {
        const card = el("div", "review-card knowledge-card");
        const head = el("div", "review-card-head");
        head.appendChild(el("span", "review-card-title", r.point));
        head.appendChild(el("span", "review-badge", r.subject));
        head.appendChild(el("span", "mastery-dots", "●●●"));
        card.appendChild(head);
        card.appendChild(el("div", "review-card-meta", `最近 ${r.latest.date} · 连续熟 ${r.streak}`));
        const actions = el("div", "review-actions");
        if (r.link) actions.appendChild(openLink(r.link, "回看"));
        card.appendChild(actions);
        g.appendChild(card);
      }
      box.appendChild(g);
    }
    return box;
  }

  function renderSubjectiveTab() {
    const box = el("div", "review-tab-body");
    const active = subjectiveTasks.filter((t) => !t.checked);
    const done = subjectiveTasks.filter((t) => t.checked);
    if (!active.length) box.appendChild(el("div", "review-empty", "暂无待补的主观题失分。"));
    const bySubject = new Map();
    for (const t of active) {
      if (!bySubject.has(t.subject)) bySubject.set(t.subject, []);
      bySubject.get(t.subject).push(t);
    }
    const courses = Array.from(bySubject.entries()).map(([subject, list]) => {
      const byChapter = new Map();
      for (const t of list) {
        const chapter = t.fields["章节"] || "未标章节";
        if (!byChapter.has(chapter)) byChapter.set(chapter, []);
        byChapter.get(chapter).push(t);
      }
      const chapters = Array.from(byChapter.entries()).map(([chapter, items]) => {
        const byQ = new Map();
        for (const t of items) {
          if (!byQ.has(t.id)) byQ.set(t.id, []);
          byQ.get(t.id).push(t);
        }
        const questions = Array.from(byQ.entries()).map(([id, rubrics]) => {
          rubrics.sort((a, b) =>
            String(a.rubricKey || "").localeCompare(String(b.rubricKey || ""), undefined, { numeric: true }) ||
            String(a.line).localeCompare(String(b.line))
          );
          let newest = "";
          for (const t of rubrics) {
            const d = dateOf(t.fields["来源"]) || dateOf(t.fields["下次复习"]) || "";
            if (d > newest) newest = d;
          }
          return { id, rows: rubrics, newest };
        }).sort((a, b) => b.newest.localeCompare(a.newest) || a.id.localeCompare(b.id));
        const newest = questions.reduce((d, q) => q.newest > d ? q.newest : d, "");
        return { chapter, questions, newest };
      }).sort((a, b) => b.newest.localeCompare(a.newest) || a.chapter.localeCompare(b.chapter));
      const newest = chapters.reduce((d, c) => c.newest > d ? c.newest : d, "");
      return { subject, rows: list, chapters, newest };
    }).sort((a, b) => b.newest.localeCompare(a.newest) || a.subject.localeCompare(b.subject));

    if (!Object.keys(state.subjCourseOpen).length && courses.length) {
      state.subjCourseOpen[courses[0].subject] = true;
    }
    if (!Object.keys(state.subjChapterOpen).length && courses.length && courses[0].chapters.length) {
      state.subjChapterOpen[`${courses[0].subject}||${courses[0].chapters[0].chapter}`] = true;
    }
    for (const course of courses) {
      const g = el("details", "review-group knowledge-course");
      g.open = !!state.subjCourseOpen[course.subject];
      g.addEventListener("toggle", () => { state.subjCourseOpen[course.subject] = g.open; saveState(); });
      const sum = el("summary", "review-group-title");
      sum.appendChild(el("span", "", course.subject));
      const counts = el("span", "review-counts");
      counts.appendChild(el("span", "review-count", `${course.rows.length} 个失分`));
      counts.appendChild(el("span", "review-count", `${course.chapters.length} 章`));
      sum.appendChild(counts);
      g.appendChild(sum);
      for (const chap of course.chapters) {
        const chapterKey = `${course.subject}||${chap.chapter}`;
        const cg = el("details", "review-group knowledge-chapter");
        cg.open = !!state.subjChapterOpen[chapterKey];
        cg.addEventListener("toggle", () => { state.subjChapterOpen[chapterKey] = cg.open; saveState(); });
        const csum = el("summary", "review-group-title");
        csum.appendChild(el("span", "", chap.chapter));
        const lostCount = chap.questions.reduce((n, q) => n + q.rows.length, 0);
        csum.appendChild(el("span", "review-count", `${lostCount} 个失分`));
        cg.appendChild(csum);
        for (const qgroup of chap.questions) {
          const id = qgroup.id;
          const q = subjectiveBank[id];
          const qg = el("div", "review-group");
          const qtitle = el("div", "review-group-title", `${id}${q ? ` · ${q["考点"]}` : ""}`);
          qtitle.appendChild(el("span", "review-count", `${qgroup.rows.length} 个评分点`));
          qg.appendChild(qtitle);
          for (const t of qgroup.rows) {
            const card = el("div", "review-card");
            const head = el("div", "review-card-head");
            head.appendChild(el("span", "review-card-title", `${t.rubricKey || "评分点"}：${t.fields["失分"] || "未标注"}`));
            head.appendChild(el("span", "review-badge", dueLabel(t)));
            card.appendChild(head);
            const meta = el("div", "review-card-meta");
            meta.appendChild(el("span", "", `最近 ${t.fields["来源"] || "未知"}`));
            card.appendChild(meta);
            const actions = el("div", "review-actions");
            actions.appendChild(button(state.openSubjectiveId === t.line ? "收起题目" : "回看题目", "review-btn", () => {
              state.openSubjectiveId = state.openSubjectiveId === t.line ? null : t.line;
              render();
            }));
            actions.appendChild(button("已补", "review-btn ok", async () => {
              await moveTask(t, "## ✅ 已补", (line) => line.replace("- [ ]", "- [x]").trimEnd() + ` ${F("补于", today)}`);
              state.message = `${t.id} ${t.rubricKey}：已补`;
              render();
            }));
            card.appendChild(actions);
            if (state.openSubjectiveId === t.line && q) {
              const detail = el("div", "inline-question");
              detail.appendChild(el("div", "quiz-stem", q["题干"]));
              const r = q.rubrics.find((x) => x.key === t.rubricKey);
              if (r) {
                detail.appendChild(el("div", "review-explanation", `${r.key}（${r.score} 分）：${r.text}`));
                if (r.answer) detail.appendChild(el("div", "rubric-answer", `参考：${r.answer}`));
              }
              if (q["参考答案"] && !q.rubrics.some((x) => x.answer)) {
                detail.appendChild(el("div", "review-answer", `参考：${q["参考答案"]}`));
              }
              card.appendChild(detail);
            }
            qg.appendChild(card);
          }
          cg.appendChild(qg);
        }
        g.appendChild(cg);
      }
      box.appendChild(g);
    }
    if (done.length) {
      const g = el("details", "review-group");
      g.appendChild(el("summary", "review-group-title", `✅ 已补（${done.length}）`));
      for (const t of done) g.appendChild(el("div", "review-card-meta", `${t.id} ${t.rubricKey || ""} · ${t.fields["补于"] || "已补"}`));
      box.appendChild(g);
    }
    return box;
  }

  function render() {
    saveState();
    clear(wrap);
    wrap.appendChild(renderHeader());
    wrap.appendChild(renderTabs());
    if (state.tab === "objective") wrap.appendChild(renderObjectiveTab());
    else if (state.tab === "knowledge") wrap.appendChild(renderKnowledgeTab());
    else wrap.appendChild(renderSubjectiveTab());
  }

  loadState();
  render();
})();
