/* 每日页视图：知识点查验 → 客观题 → 主观题
 * 用法：每日页 dataviewjs 中 await dv.view("循环/题库/视图/每日页")
 */
(async () => {
  const wrap = dv.container;
  const page = dv.current();
  const pagePath = page.file.path;
  const pageName = page.file.name;
  const file = app.vault.getAbstractFileByPath(pagePath);
  const baseDate = dateOf(page.日期) || moment().format("YYYY-MM-DD");
  const today = moment().format("YYYY-MM-DD");
  const isQuiz = String(page["模式"] || "") === "周测";

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function listOf(v) {
    if (v === null || v === undefined) return [];
    if (Array.isArray(v)) return v.slice();
    if (typeof v.array === "function") return v.array();
    if (typeof v === "string") return [v];
    return [v];
  }

  function dateOf(v) {
    if (v && typeof v.toISODate === "function") return v.toISODate();
    const s = String(v || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
  }

  function linkPath(v) {
    const s = String(v || "");
    const m = s.match(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/);
    return (m ? m[1] : s).trim();
  }

  function chapterOf(v) {
    const p = linkPath(v);
    const parts = p.split("/");
    return parts.length >= 2 ? parts[parts.length - 2] : "";
  }

  function normalizeText(v) {
    return String(v || "").trim();
  }

  function sortNumKey(a, b) {
    const na = Number((a.match(/\d+/) || [0])[0]);
    const nb = Number((b.match(/\d+/) || [0])[0]);
    return na - nb;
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

  async function readText(path) {
    const f = app.vault.getAbstractFileByPath(path);
    if (!f) return null;
    return await app.vault.read(f);
  }

  const subjects = listOf(page.科目).map(String);
  const links = listOf(page.关联章节);
  const subjectChapters = [];
  for (const subject of subjects) {
    const matches = links.map(linkPath).filter((p) => p.includes(subject));
    if (matches.length) {
      for (const p of matches) subjectChapters.push({ subject, chapter: chapterOf(p), link: p });
    } else {
      const p = linkPath(links[subjects.indexOf(subject)] || links[0] || "");
      if (p) subjectChapters.push({ subject, chapter: chapterOf(p), link: p });
    }
  }

  const knowledgeBySubject = {};
  const objectiveBySubject = {};
  const subjectiveBySubject = {};
  const bankWarnings = [];

  for (const subject of Array.from(new Set(subjectChapters.map((x) => x.subject)))) {
    const kText = await readText(`循环/题库/知识点查验/${subject}.md`);
    knowledgeBySubject[subject] = kText
      ? parseBlocks(kText)
          .filter((x) => x["章节"] && x["考点"] && x["问题"])
          .map((x) => ({ ...x, subject, link: x["链接"] || "" }))
      : [];

    const oText = await readText(`循环/题库/客观题/${subject}.md`);
    const oBlocks = oText ? parseBlocks(oText) : [];
    objectiveBySubject[subject] = oBlocks
      .filter((q) => q["章节"] && q["题干"] && q["答案"])
      .map((q) => {
        const options = ["A", "B", "C", "D"]
          .filter((k) => q[k] !== undefined && q[k] !== "")
          .map((k) => ({ key: k, text: q[k] }));
        return {
          ...q,
          subject,
          options,
          answer: String(q["答案"] || "").replace(/[^A-D]/gi, "").toUpperCase()
        };
      });
    for (const q of oBlocks) {
      if (!q["题干"] || !q["答案"] || !q["章节"]) {
        bankWarnings.push(`${subject}: ${q.id || "未命名题目"} 缺题干/答案/章节`);
      }
    }

    const sText = await readText(`循环/题库/主观题/${subject}.md`);
    const sBlocks = sText ? parseBlocks(sText) : [];
    subjectiveBySubject[subject] = sBlocks
      .filter((q) => q["章节"] && q["题干"])
      .map((q) => {
        const qKeys = Object.keys(q).filter((k) => /^问题\d+$/.test(k)).sort(sortNumKey);
        const rKeys = Object.keys(q).filter((k) => /^评分点\d+$/.test(k)).sort(sortNumKey);
        return {
          ...q,
          subject,
          questions: qKeys.map((k) => q[k]),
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
      });
  }

  const allKnowledge = subjectChapters.flatMap((sc) =>
    knowledgeBySubject[sc.subject]
      .filter((k) => k["章节"] === sc.chapter)
      .map((k) => ({ ...k, subject: sc.subject, chapter: sc.chapter }))
  );

  const allSubjective = subjectChapters.flatMap((sc) =>
    subjectiveBySubject[sc.subject]
      .filter((q) => q["章节"] === sc.chapter)
      .map((q) => ({ ...q, subject: sc.subject, chapter: sc.chapter }))
  );

  const state = {
    knowledge: Object.assign({}, page["知识自评"] || {}),
    objIds: listOf(page["客观题IDs"]).map(String),
    objAnswers: Object.assign({}, page["客观作答"] || {}),
    objSubmitted: !!page["客观交卷"],
    objDone: !!page["客观完成"],
    subjIds: listOf(page["主观题IDs"]).map(String),
    subjAnswers: Object.assign({}, page["主观作答"] || {}),
    subjScores: Object.assign({}, page["主观得分"] || {}),
    subjLost: Object.assign({}, page["主观失分"] || {}),
    subjDone: !!page["主观完成"],
    open: null,
    objIndex: 0,
    openSubjective: {},
    noteEditing: false,
    note: String(page["补充"] || ""),
    noteDraft: String(page["补充"] || ""),
    message: ""
  };

  if (!state.open) {
    if (isQuiz) state.open = state.objSubmitted ? (subjectiveDone() ? null : "subjective") : "objective";
    else if (!knowledgeDone()) state.open = "knowledge";
    else if (!state.objSubmitted) state.open = "objective";
    else if (!subjectiveDone()) state.open = "subjective";
    else state.open = "knowledge";
  }

  function knowledgeDone() {
    if (isQuiz) return true;
    return allKnowledge.length > 0 && allKnowledge.every((k) => state.knowledge[k.id]);
  }

  function subjectiveDone() {
    return state.subjIds.length > 0 && state.subjIds.every((id) => state.subjScores[id] !== undefined);
  }

  function doneNow() {
    return knowledgeDone() && state.objSubmitted && subjectiveDone();
  }

  function totalScore() {
    return allSubjective.reduce((sum, q) => sum + q.rubrics.reduce((s, r) => s + r.score, 0), 0);
  }

  async function save(patch) {
    await app.fileManager.processFrontMatter(file, (fm) => {
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete fm[k];
        else fm[k] = v;
      }
    });
  }

  function nextReview(mastery, base) {
    const days = [1, 2, 4, 7];
    const i = Math.max(0, Math.min(3, Number(mastery) || 0));
    return moment(base).add(days[i], "days").format("YYYY-MM-DD");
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

  function normalizeAnswer(v) {
    return String(v || "").replace(/[^A-D]/gi, "").toUpperCase().split("").sort().join("");
  }

  function isCorrect(q, ans) {
    const a = normalizeAnswer(ans);
    const b = normalizeAnswer(q.answer);
    return !!a && a === b;
  }

  async function syncActiveWrongPoints() {
    const set = {};
    const files = app.vault.getMarkdownFiles().filter((f) => f.path.startsWith("循环/题库/") && f.name.endsWith("-错题本.md"));
    for (const f of files) {
      const text = await app.vault.read(f);
      for (const line of text.split(/\r?\n/)) {
        if (!/^- \[ \]/.test(line)) continue;
        const m = line.match(/\[考点::\s*([^\]]+)\]/);
        if (m) set[m[1].trim()] = 4;
      }
    }
    return set;
  }

  async function recentObjectiveIds() {
    const set = new Set();
    const cutoff = moment(baseDate).subtract(7, "days");
    for (const p of dv.pages('"循环/每日复习"')) {
      const d = dateOf(p["日期"]);
      if (!d || moment(d).isBefore(cutoff)) continue;
      for (const id of listOf(p["客观题IDs"])) set.add(String(id));
    }
    return set;
  }

  async function selectObjectives() {
    if (state.objIds.length) return;
    const recent = await recentObjectiveIds();
    const weak = await syncActiveWrongPoints();
    for (const k of allKnowledge) {
      if (state.knowledge[k.id] === "生疏") weak[k["考点"]] = Math.max(weak[k["考点"]] || 0, 3);
      if (state.knowledge[k.id] === "半熟") weak[k["考点"]] = Math.max(weak[k["考点"]] || 0, 2);
    }
    const requested = Number(page["客观题数量"] || 8) || 8;
    const per = Math.max(3, Math.round(requested / Math.max(1, subjectChapters.length)));
    const ids = [];
    for (const sc of subjectChapters) {
      let pool = objectiveBySubject[sc.subject].filter((q) => q["章节"] === sc.chapter);
      const fresh = pool.filter((q) => !recent.has(q.id));
      if (fresh.length) pool = fresh;
      const diffOrder = { "基础": 0, "进阶": 1, "高难": 2 };
      pool.sort((a, b) => {
        const wa = weak[a["考点"]] || 0;
        const wb = weak[b["考点"]] || 0;
        if (wb !== wa) return wb - wa;
        const da = diffOrder[a["难度"]] ?? 1;
        const db = diffOrder[b["难度"]] ?? 1;
        return da - db;
      });
      const target = per >= 8 ? { "基础": 2, "进阶": 4, "高难": 2 } : per >= 6 ? { "基础": 2, "进阶": 3, "高难": 1 } : { "基础": 1, "进阶": 1, "高难": 1 };
      const picked = [];
      for (const diff of ["基础", "进阶", "高难"]) {
        for (const q of pool) {
          if (picked.length >= per) break;
          if (q["难度"] !== diff) continue;
          if (picked.some((x) => x.id === q.id)) continue;
          if (picked.filter((x) => x["难度"] === diff).length >= (target[diff] || 0)) continue;
          picked.push(q);
        }
      }
      for (const q of pool) {
        if (picked.length >= per) break;
        if (!picked.some((x) => x.id === q.id)) picked.push(q);
      }
      ids.push(...picked.map((q) => q.id));
    }
    state.objIds = Array.from(new Set(ids));
    await save({ "客观题IDs": state.objIds });
  }

  async function selectSubjectives() {
    if (state.subjIds.length) return;
    const ids = [];
    for (const sc of subjectChapters) {
      const q = subjectiveBySubject[sc.subject].find((x) => x["章节"] === sc.chapter);
      if (q) ids.push(q.id);
    }
    state.subjIds = Array.from(new Set(ids));
    await save({ "主观题IDs": state.subjIds });
  }

  function findObjective(id) {
    for (const subject of Object.keys(objectiveBySubject)) {
      const q = objectiveBySubject[subject].find((x) => x.id === id);
      if (q) return q;
    }
    return null;
  }

  function findSubjective(id) {
    for (const subject of Object.keys(subjectiveBySubject)) {
      const q = subjectiveBySubject[subject].find((x) => x.id === id);
      if (q) return q;
    }
    return null;
  }

  async function updateWrongLine(q, result, answer) {
    if (!q) return;
    const path = `循环/题库/${q.subject}-错题本.md`;
    const f = app.vault.getAbstractFileByPath(path);
    if (!f) return;
    await app.vault.process(f, (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(eol);
      let at = lines.findIndex((l) => l.includes(`❌ ${q.id}`));
      const existing = at >= 0 ? lines[at] : "";
      const mastery = Number((existing.match(/\[掌握度::\s*(\d+)\]/) || [0, 0])[1]) || 0;
      if (result === "对") {
        if (at < 0) return data;
        const nm = Math.min(3, mastery + 1);
        let line = setField(lines[at], "掌握度", nm);
        line = setField(line, "下次复习", nextReview(nm, today));
        lines[at] = line;
        return lines.join(eol);
      }
      const nm = 0;
      const next = nextReview(nm, today);
      const ans = normalizeAnswer(answer) || "空白";
      if (at >= 0) {
        let line = lines[at];
        if (/^- \[x\]/.test(line)) {
          line = line.replace("- [x]", "- [ ]").replace(/\s*\[归档:: [^\]]*\]/, "");
        }
        line = setField(line, "我的答案", ans);
        line = setField(line, "掌握度", nm);
        line = setField(line, "下次复习", next);
        lines[at] = line;
        return lines.join(eol);
      }
      const newLine = `- [ ] ❌ ${q.id} ${F("科目", q.subject)} ${F("章节", q["章节"])} ${F("考点", q["考点"])} ${F("我的答案", ans)} ${F("错因", "待定")} ${F("掌握度", nm)} ${F("下次复习", next)} ${F("来源", pageName)}`;
      let insertAt = lines.findIndex((l) => l.trim() === "%% 自测登记位置 %%");
      if (insertAt < 0) insertAt = lines.findIndex((l) => l.trim() === "## ✅ 已归档");
      if (insertAt < 0) insertAt = lines.length;
      const prefix = insertAt > 0 && lines[insertAt - 1].trim() !== "" ? [""] : [];
      lines.splice(insertAt, 0, ...prefix, newLine);
      return lines.join(eol);
    });
  }

  async function syncWrongQuestions() {
    for (const id of state.objIds) {
      const q = findObjective(id);
      if (!q) continue;
      const ans = state.objAnswers[id];
      const ok = isCorrect(q, ans);
      await updateWrongLine(q, ok ? "对" : "错", ans);
    }
  }

  function subjectiveLostOf(id) {
    const v = state.subjLost[id];
    return Array.isArray(v) ? v.slice() : [];
  }

  function subjectiveScoreOf(q) {
    const lost = subjectiveLostOf(q.id);
    const total = q.rubrics.reduce((s, r) => s + r.score, 0);
    const minus = q.rubrics.filter((r) => lost.includes(r.key)).reduce((s, r) => s + r.score, 0);
    return Math.max(0, total - minus);
  }

  async function syncSubjectiveLost(q) {
    const path = `循环/题库/${q.subject}-主观题失分.md`;
    const f = app.vault.getAbstractFileByPath(path);
    if (!f) return;
    const lost = subjectiveLostOf(q.id);
    await app.vault.process(f, (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(eol);
      for (const r of q.rubrics) {
        const key = `${q.id} · ${r.key}`;
        const at = lines.findIndex((l) => l.includes(`❌ ${key}`));
        const should = lost.includes(r.key);
        if (should && at < 0) {
          const line = `- [ ] ❌ ${key} ${F("科目", q.subject)} ${F("章节", q["章节"])} ${F("考点", q["考点"])} ${F("失分", r.text)} ${F("掌握度", 0)} ${F("下次复习", nextReview(0, today))} ${F("来源", pageName)}`;
          let insertAt = lines.findIndex((l) => l.trim() === "%% 登记位置 %%");
          if (insertAt < 0) insertAt = lines.findIndex((l) => l.trim() === "## ✅ 已补");
          if (insertAt < 0) insertAt = lines.length;
          const prefix = insertAt > 0 && lines[insertAt - 1].trim() !== "" ? [""] : [];
          lines.splice(insertAt, 0, ...prefix, line);
        } else if (!should && at >= 0) {
          const [line] = lines.splice(at, 1);
          const fixed = line.replace("- [ ]", "- [x]").trimEnd() + ` ${F("补于", today)}`;
          let at2 = lines.findIndex((l) => l.trim() === "## ✅ 已补");
          if (at2 < 0) {
            lines.push("", "## ✅ 已补", "");
            at2 = lines.length - 2;
          }
          lines.splice(at2 + 1, 0, fixed);
        }
      }
      return lines.join(eol);
    });
  }

  async function syncSummary() {
    const totalObj = state.objIds.length;
    const correct = state.objIds.filter((id) => {
      const q = findObjective(id);
      return q && isCorrect(q, state.objAnswers[id]);
    }).length;
    const wrong = state.objSubmitted ? totalObj - correct : 0;
    const lostCount = Object.values(state.subjLost).reduce((n, arr) => n + (Array.isArray(arr) ? arr.length : 0), 0);
    const missPoints = [];
    for (const id of state.objIds) {
      const q = findObjective(id);
      if (q && state.objSubmitted && !isCorrect(q, state.objAnswers[id])) missPoints.push(q["考点"]);
    }
    for (const id of state.subjIds) {
      const q = findSubjective(id);
      if (!q) continue;
      for (const r of q.rubrics) if (subjectiveLostOf(id).includes(r.key)) missPoints.push(q["考点"]);
    }
    await save({
      "知识完成": knowledgeDone(),
      "客观完成": state.objSubmitted,
      "主观完成": subjectiveDone(),
      "完成": doneNow(),
      "正确率": state.objSubmitted && totalObj ? Math.round((correct / totalObj) * 100) : null,
      "错题数": wrong,
      "失分点数": lostCount,
      "漏洞": Array.from(new Set(missPoints.filter(Boolean))).join("、")
    });
  }

  async function setKnowledge(id, status) {
    state.knowledge[id] = status;
    await save({ "知识自评": Object.assign({}, state.knowledge), "知识完成": knowledgeDone() });
    if (knowledgeDone() && !state.objSubmitted) state.open = "objective";
    else if (!knowledgeDone()) state.open = "knowledge";
    render();
  }

  async function chooseOption(q, key, card) {
    const cur = state.objAnswers[q.id] || "";
    if (q["题型"] === "多选" || q["题型"] === "不定项") {
      const set = new Set(cur.split(""));
      if (set.has(key)) set.delete(key); else set.add(key);
      state.objAnswers[q.id] = Array.from(set).sort().join("");
    } else {
      state.objAnswers[q.id] = key;
    }
    await save({ "客观作答": Object.assign({}, state.objAnswers) });
    if (card) {
      const selected = state.objAnswers[q.id] || "";
      for (const b of card.querySelectorAll(".quiz-option")) {
        b.classList.toggle("selected", selected.includes(b.dataset.key || ""));
      }
    }
    const summary = wrap.querySelector('[data-section="objective"] .review-summary');
    if (summary) summary.textContent = `${Object.keys(state.objAnswers).length}/${state.objIds.length} 已选`;
  }

  async function submitObjective() {
    state.objSubmitted = true;
    state.objDone = true;
    await save({ "客观交卷": true, "客观完成": true });
    await syncWrongQuestions();
    await syncSummary();
    state.open = "subjective";
    state.message = "已交卷；错题已登记，正确答案与解析已展开。";
    render();
  }

  async function resetObjective() {
    state.objAnswers = {};
    state.objSubmitted = false;
    state.objDone = false;
    state.objIndex = 0;
    state.message = "";
    await save({ "客观作答": {}, "客观交卷": false, "客观完成": false });
    await syncSummary();
    render();
  }

  async function saveSubjectiveAnswer(id) {
    await save({ "主观作答": Object.assign({}, state.subjAnswers) });
  }

  async function submitSubjective(q) {
    const lost = subjectiveLostOf(q.id);
    state.subjScores[q.id] = subjectiveScoreOf(q);
    await save({
      "主观作答": Object.assign({}, state.subjAnswers),
      "主观得分": Object.assign({}, state.subjScores),
      "主观失分": Object.assign({}, state.subjLost),
      "主观完成": subjectiveDone()
    });
    await syncSubjectiveLost(q);
    await syncSummary();
    state.message = `${q.id} 自评完成：${state.subjScores[q.id]} 分，失分 ${lost.length} 点。`;
    render();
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

  function openLink(link, label) {
    const a = el("a", "review-link", label || "看笔记");
    a.href = "#";
    a.onclick = (e) => {
      e.preventDefault();
      const p = String(link || "");
      if (p) app.workspace.openLinkText(p, "", true);
    };
    return a;
  }

  function section(title, key, summary, body) {
    const box = el("div", "review-section");
    box.dataset.section = key;
    const head = el("div", "review-section-head");
    const left = el("div", "review-section-title");
    left.appendChild(el("span", "review-num", title));
    left.appendChild(el("span", "review-summary", summary));
    head.appendChild(left);
    head.appendChild(el("span", "review-toggle", state.open === key ? "▾" : "▸"));
    head.onclick = () => {
      state.open = state.open === key ? null : key;
      render();
    };
    box.appendChild(head);
    if (state.open === key) box.appendChild(body);
    return box;
  }

  function renderHeader() {
    const box = el("div", "review-page-head");
    const title = el("div", "review-page-title", `${baseDate} · ${subjects.join(" / ") || "未设置科目"}`);
    box.appendChild(title);
    const kTotal = allKnowledge.length;
    const kDone = allKnowledge.filter((k) => state.knowledge[k.id]).length;
    const oTotal = state.objIds.length;
    const correct = state.objIds.filter((id) => {
      const q = findObjective(id);
      return q && isCorrect(q, state.objAnswers[id]);
    }).length;
    const sTotal = state.subjIds.length;
    const sDone = state.subjIds.filter((id) => state.subjScores[id] !== undefined).length;
    const objPer = Number(page["客观每题分值"] || 5);
    const objScore = correct * objPer;
    const objMax = oTotal * objPer;
    const subjScore = state.subjIds.reduce((sum, id) => sum + (Number(state.subjScores[id]) || 0), 0);
    const subjMax = state.subjIds.reduce((sum, id) => {
      const q = findSubjective(id);
      return sum + (q ? q.rubrics.reduce((s, r) => s + r.score, 0) : 0);
    }, 0);
    const lineText = isQuiz
      ? `周测 · 客观 ${state.objSubmitted ? `${objScore}/${objMax}` : `0/${objMax}`} · 主观 ${subjScore}/${subjMax} · 总分 ${objScore + subjScore}/${objMax + subjMax}`
      : `知识点 ${kDone}/${kTotal} · 客观 ${state.objSubmitted ? `${correct}/${oTotal}` : `0/${oTotal}`} · 主观 ${sDone}/${sTotal}`;
    box.appendChild(el("div", "review-page-sub", lineText));
    const pct = isQuiz
      ? Math.round(((state.objSubmitted ? 1 : 0) + (sDone === sTotal && sTotal ? 1 : 0)) / 2 * 100)
      : Math.round(((kDone === kTotal && kTotal ? 1 : 0) + (state.objSubmitted ? 1 : 0) + (sDone === sTotal && sTotal ? 1 : 0)) / 3 * 100);
    const bar = el("div", "review-progress");
    const fill = el("div", "review-progress-fill");
    fill.style.width = `${pct}%`;
    bar.appendChild(fill);
    box.appendChild(bar);
    if (state.message) box.appendChild(el("div", "review-message", state.message));
    for (const w of bankWarnings) box.appendChild(el("div", "review-warning", `题库提示：${w}`));
    return box;
  }

  function renderQuizPreview() {
    const details = el("details", "review-section quiz-preview");
    const sum = el("summary", "review-section-head");
    const left = el("div", "review-section-title");
    left.appendChild(el("span", "review-num", "考前速览"));
    left.appendChild(el("span", "review-summary", "不计分，只读"));
    sum.appendChild(left);
    details.appendChild(sum);
    const body = el("div", "review-body");
    const ids = listOf(page["速览IDs"]).map(String);
    const map = new Map(allKnowledge.map((k) => [k.id, k]));
    if (!ids.length) body.appendChild(el("div", "review-empty", "未配置速览；在 frontmatter 的 速览IDs 填知识点 ID。"));
    for (const id of ids) {
      const k = map.get(id);
      if (!k) {
        body.appendChild(el("div", "review-warning", `速览缺少知识点 ${id}`));
        continue;
      }
      const row = el("div", "kp-row");
      const main = el("div", "kp-main");
      main.appendChild(el("div", "kp-point", k["考点"]));
      main.appendChild(el("div", "kp-question", k["问题"]));
      row.appendChild(main);
      const actions = el("div", "kp-actions");
      if (k.link) actions.appendChild(openLink(k.link, "看笔记"));
      row.appendChild(actions);
      body.appendChild(row);
    }
    details.appendChild(body);
    return details;
  }

  function renderKnowledge() {
    const box = el("div", "review-body");
    if (!allKnowledge.length) {
      box.appendChild(el("div", "review-empty", "本章还没有配置知识点查验；请在 循环/题库/知识点查验/ 补充。"));
      return box;
    }
    for (const sc of subjectChapters) {
      const points = knowledgeBySubject[sc.subject].filter((k) => k["章节"] === sc.chapter);
      if (!points.length) continue;
      const group = el("div", "review-group");
      group.appendChild(el("div", "review-group-title", `${sc.subject} · ${sc.chapter}`));
      for (const k of points) {
        const row = el("div", "kp-row");
        const main = el("div", "kp-main");
        main.appendChild(el("div", "kp-point", k["考点"]));
        main.appendChild(el("div", "kp-question", k["问题"]));
        row.appendChild(main);
        const actions = el("div", "kp-actions");
        for (const s of ["熟", "半熟", "生疏"]) {
          const b = button(s, ["熟", "半熟", "生疏"].includes(s) ? `kp-btn ${s === "熟" ? "ok" : s === "半熟" ? "half" : "bad"}` : "kp-btn", () => setKnowledge(k.id, s));
          if (state.knowledge[k.id] === s) b.classList.add("on");
          actions.appendChild(b);
        }
        if (k.link) actions.appendChild(openLink(k.link, "看笔记"));
        row.appendChild(actions);
        group.appendChild(row);
      }
      box.appendChild(group);
    }
    return box;
  }

  function renderObjectiveResults() {
    const box = el("div", "review-body");
    const total = state.objIds.length;
    const correct = state.objIds.filter((id) => {
      const q = findObjective(id);
      return q && isCorrect(q, state.objAnswers[id]);
    }).length;
    const wrong = total - correct;
    const summary = el("div", "review-result-summary", `客观题 ${correct}/${total} · ${total ? Math.round((correct / total) * 100) : 0}% · 错题 ${wrong} 道已记录`);
    box.appendChild(summary);
    for (let i = 0; i < state.objIds.length; i++) {
      const id = state.objIds[i];
      const q = findObjective(id);
      if (!q) {
        box.appendChild(el("div", "review-warning", `题库缺少 ${id}`));
        continue;
      }
      const ans = state.objAnswers[id] || "";
      const ok = isCorrect(q, ans);
      const card = el("div", "review-result-card");
      const head = el("div", "review-result-head");
      head.appendChild(el("span", "review-result-status", `${i + 1}. ${ok ? "✓" : "✗"}`));
      head.appendChild(el("span", "review-result-point", q["考点"]));
      head.appendChild(el("span", "review-answer-mine", ans ? `你选 ${ans}` : "未答"));
      if (!ok) head.appendChild(el("span", "review-badge", "已记入错题本"));
      const body = el("div", "review-result-body");
      body.style.display = "none";
      const answerBtn = button("显示答案", "review-btn", () => {
        const show = body.style.display === "none";
        body.style.display = show ? "" : "none";
        answerBtn.textContent = show ? "收起答案" : "显示答案";
      });
      head.appendChild(answerBtn);
      card.appendChild(head);
      body.appendChild(el("div", "review-stem", q["题干"]));
      for (const o of q.options) {
        const line = el("div", "review-option-line");
        line.textContent = `${o.key}. ${o.text}`;
        if (o.key === q.answer) line.classList.add("correct");
        if (ans.includes(o.key) && !ok) line.classList.add("wrong");
        body.appendChild(line);
      }
      body.appendChild(el("div", "review-answer", `正确答案：${q.answer} · 你的答案：${ans || "空白"}`));
      if (q["解析"]) body.appendChild(el("div", "review-explanation", q["解析"]));
      if (q["法条"]) body.appendChild(el("div", "review-law", `法条：${q["法条"]}`));
      card.appendChild(body);
      box.appendChild(card);
    }
    const actions = el("div", "review-actions");
    actions.appendChild(button("重做本次", "review-btn", resetObjective));
    box.appendChild(actions);
    return box;
  }

  function renderObjectiveList() {
    const box = el("div", "review-body");
    if (!state.objIds.length) {
      box.appendChild(el("div", "review-empty", "没有可用的客观题；请检查题库或手动填写 客观题IDs。"));
      return box;
    }
    let hasMulti = false;
    state.objIds.forEach((id, idx) => {
      const q = findObjective(id);
      if (!q) {
        box.appendChild(el("div", "review-warning", `题库缺少 ${id}`));
        return;
      }
      if (q["题型"] === "多选" || q["题型"] === "不定项") hasMulti = true;
      const card = el("div", "quiz-card");
      const head = el("div", "quiz-card-head");
      head.appendChild(el("span", "review-num", `第 ${idx + 1}/${state.objIds.length} 题`));
      head.appendChild(el("span", "review-badge", q.subject));
      head.appendChild(el("span", "review-summary", `${q["考点"]} · ${q["难度"] || "未标难度"} · ${q["来源"] || ""}`));
      card.appendChild(head);
      card.appendChild(el("div", "quiz-stem", q["题干"]));
      const opts = el("div", "quiz-options");
      for (const o of q.options) {
        const b = button(`${o.key}. ${o.text}`, "quiz-option", () => chooseOption(q, o.key, card));
        b.dataset.key = o.key;
        if ((state.objAnswers[q.id] || "").includes(o.key)) b.classList.add("selected");
        opts.appendChild(b);
      }
      card.appendChild(opts);
      box.appendChild(card);
    });
    const actions = el("div", "review-actions");
    actions.appendChild(button("交卷", "review-btn primary", submitObjective));
    box.appendChild(actions);
    if (hasMulti) box.appendChild(el("div", "review-hint", "多选题：选完所有正确项再交卷。"));
    return box;
  }

  function renderObjective() {
    return state.objSubmitted ? renderObjectiveResults() : renderObjectiveList();
  }

  function renderSubjective() {
    const box = el("div", "review-body");
    if (!state.subjIds.length) {
      box.appendChild(el("div", "review-empty", "本章还没有配置主观题；请在 循环/题库/主观题/ 补充。"));
      return box;
    }
    for (const id of state.subjIds) {
      const q = findSubjective(id);
      if (!q) {
        box.appendChild(el("div", "review-warning", `题库缺少 ${id}`));
        continue;
      }
      const card = el("div", "subjective-card");
      const head = el("div", "quiz-card-head");
      head.appendChild(el("span", "review-num", `${q.id} · ${q["考点"]}`));
      head.appendChild(el("span", "review-badge", q.subject));
      head.appendChild(el("span", "review-badge", `${q["章节"]}`));
      card.appendChild(head);
      card.appendChild(el("div", "quiz-stem", q["题干"]));
      if (q.questions.length) {
        const qs = el("ol", "subjective-questions");
        for (const text of q.questions) qs.appendChild(el("li", "", text));
        card.appendChild(qs);
      }
      const ta = el("textarea", "subjective-input");
      ta.placeholder = "按“结论—依据—涵摄—程序—效力”写；写完点保存。";
      ta.value = state.subjAnswers[id] || "";
      ta.oninput = () => { state.subjAnswers[id] = ta.value; };
      card.appendChild(ta);
      const actions = el("div", "review-actions");
      actions.appendChild(button("保存答案", "review-btn", async () => { await saveSubjectiveAnswer(id); state.message = "答案已保存。"; render(); }));
      actions.appendChild(button(state.openSubjective[id] ? "收起评分点" : "对照评分点", "review-btn", () => {
        state.openSubjective[id] = !state.openSubjective[id];
        render();
      }));
      card.appendChild(actions);

      if (state.openSubjective[id]) {
        const rubric = el("div", "rubric");
        rubric.appendChild(el("div", "review-hint", "默认全部拿到；没拿到的评分点取消勾选。"));
        const lost = subjectiveLostOf(id);
        for (const r of q.rubrics) {
          const item = el("div", "rubric-item");
          const row = el("label", "rubric-row");
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = !lost.includes(r.key);
          cb.onchange = () => {
            const arr = new Set(subjectiveLostOf(id));
            if (cb.checked) arr.delete(r.key); else arr.add(r.key);
            state.subjLost[id] = Array.from(arr);
            render();
          };
          row.appendChild(cb);
          row.appendChild(el("span", "rubric-score", `${r.score} 分`));
          row.appendChild(el("span", "rubric-text", r.text));
          item.appendChild(row);
          if (r.answer) item.appendChild(el("div", "rubric-answer", `参考：${r.answer}`));
          rubric.appendChild(item);
        }
        const scoreLine = el("div", "review-result-summary", `当前得分 ${subjectiveScoreOf(q)} / ${q.rubrics.reduce((s, r) => s + r.score, 0)}`);
        rubric.appendChild(scoreLine);
        rubric.appendChild(button("提交自评", "review-btn primary", () => submitSubjective(q)));
        card.appendChild(rubric);
      }
      if (state.subjScores[id] !== undefined) {
        card.appendChild(el("div", "review-message", `已提交：${state.subjScores[id]} 分；失分点 ${subjectiveLostOf(id).length} 个。`));
      }
      box.appendChild(card);
    }
    return box;
  }

  function renderNote() {
    const box = el("div", "daily-note");
    if (state.noteEditing) {
      const ta = el("textarea", "daily-note-input");
      ta.placeholder = "今天最想记住的 / 最卡的 / 明天的提醒…";
      ta.value = state.noteDraft;
      ta.oninput = () => { state.noteDraft = ta.value; };
      box.appendChild(ta);
      const actions = el("div", "daily-note-actions");
      actions.appendChild(button("保存", "review-btn", async () => {
        const value = state.noteDraft.trim();
        await save({ "补充": value || null });
        state.note = value;
        state.noteEditing = false;
        render();
      }));
      actions.appendChild(button("取消", "review-btn", () => { state.noteEditing = false; state.noteDraft = state.note; render(); }));
      box.appendChild(actions);
    } else if (state.note) {
      box.appendChild(el("div", "daily-note-text", `补充：${state.note}`));
      const actions = el("div", "daily-note-actions");
      actions.appendChild(button("编辑", "review-btn", () => { state.noteEditing = true; state.noteDraft = state.note; render(); }));
      actions.appendChild(button("清除", "review-btn", async () => { await save({ "补充": null }); state.note = ""; render(); }));
      box.appendChild(actions);
    } else {
      box.appendChild(button("＋ 写一句补充", "daily-note-add", () => { state.noteEditing = true; state.noteDraft = ""; render(); }));
    }
    return box;
  }

  function render() {
    clear(wrap);
    wrap.appendChild(renderHeader());
    const kTotal = allKnowledge.length;
    const kDone = allKnowledge.filter((k) => state.knowledge[k.id]).length;
    const oTotal = state.objIds.length;
    const correct = state.objIds.filter((id) => {
      const q = findObjective(id);
      return q && isCorrect(q, state.objAnswers[id]);
    }).length;
    const sTotal = state.subjIds.length;
    const sDone = state.subjIds.filter((id) => state.subjScores[id] !== undefined).length;
    if (isQuiz) wrap.appendChild(renderQuizPreview());
    else wrap.appendChild(section("① 知识点查验", "knowledge", `${kDone}/${kTotal}`, renderKnowledge()));
    wrap.appendChild(section(isQuiz ? "① 客观题" : "② 客观题", "objective", state.objSubmitted ? `${correct}/${oTotal}` : `${Object.keys(state.objAnswers).length}/${oTotal} 已选`, renderObjective()));
    wrap.appendChild(section(isQuiz ? "② 主观题" : "③ 主观题", "subjective", `${sDone}/${sTotal}`, renderSubjective()));
    wrap.appendChild(renderNote());
    const foot = el("div", "review-footer");
    foot.appendChild(el("span", "", doneNow() ? "✓ 今日完成" : "完成后自动记录"));
    if (doneNow()) {
      const review = el("a", "review-link", "去回顾 →");
      review.href = "#";
      review.onclick = (e) => { e.preventDefault(); app.workspace.openLinkText("循环/回顾", "", true); };
      foot.appendChild(review);
    }
    wrap.appendChild(foot);
  }

  if (!subjectChapters.length) {
    clear(wrap);
    wrap.appendChild(el("div", "review-warning", "每日页缺少 科目 或 关联章节；无法加载题库。"));
    return;
  }

  if (!isQuiz && Number(page["知识点总数"] || 0) !== allKnowledge.length) {
    await save({ "知识点总数": allKnowledge.length });
  }

  await selectObjectives();
  await selectSubjectives();
  render();
})();
