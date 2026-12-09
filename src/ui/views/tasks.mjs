import { button, disclosure, empty, esc, icon, lineCounts, search } from "../components/common.mjs";
import { inlineMarkdown, markdown } from "../components/markdown.mjs";
import { inspector } from "../components/inspector.mjs";

const statuses = ["queued", "running", "reviewing", "need_human", "failed", "done", "cancelled"];
const tabs = [["activity", "log"], ["changes", "diff"], ["conversation", "chat"]];
const activeStatuses = new Set(["queued", "running", "need_human"]);
const summarizedStatuses = new Set(["reviewing", "done", "failed"]);

/** 规范状态样式类，未知状态仍以文本显示。 */
function badge(t, status) {
  return `<span class="badge state-${statuses.includes(status) ? status : "neutral"}"><i></i>${esc(t(status || "empty"))}</span>`;
}

/** 工单台唯一渲染工单侧栏。窄屏和折叠状态使用顶部选择器。 */
export function tasksView(ctx) {
  const { t, snapshot, ui, busy, narrow } = ctx;
  const task = snapshot.selectedTask;
  const hasSidebar = !narrow && !ui.collapsed;
  const picker = hasSidebar ? "" : `<div class="task-picker">
    ${narrow ? "" : button("sidebar", t("expand"), { symbol: "sidebar", iconOnly: true })}
    <select data-task-select data-focus-key="task-select" aria-label="${esc(t("selectTask"))}" ${snapshot.tasks?.length || task ? "" : "disabled"}>
      ${options(snapshot, t)}
    </select></div>`;
  const content = task ? `${taskHeader(ctx, picker)}
    ${tabBar(ctx)}
    ${ui.tab === "changes" ? changesView(ctx) : ui.tab === "conversation" ? timelineView(ctx) : activityView(ctx)}`
    : `<div class="view-header"><h1>${esc(t("tasks"))}</h1>${picker}${button("refresh", t("refresh"), { symbol: "refresh", iconOnly: true, disabled: busy("refresh") })}</div>
      <div class="view-scroll"><div class="card">${empty(t("emptyTasks"), t("noTaskDetail"))}</div></div>`;
  return `<div class="tasks-layout ${hasSidebar ? "has-sidebar" : ""}">
    ${hasSidebar ? sidebar(ctx) : ""}<section class="task-detail">${content}</section>
  </div>`;
}

/** 保留当前工单选项，包括服务端列表裁剪后仍可见的选中详情。 */
function options(snapshot, t) {
  const tasks = tasksWithSelection(snapshot);
  const all = [`<option value="">${esc(t("selectTask"))}</option>`];
  return all.concat(tasks.map((task) => `<option value="${esc(task.id)}" ${task.id === snapshot.selectedTaskId ? "selected" : ""}>${esc(task.title)}</option>`)).join("");
}

/** 历史账本可跳转到列表裁剪之外的工单，选择器与侧栏仍显示该详情。 */
function tasksWithSelection({ tasks = [], selectedTask }) {
  return selectedTask && !tasks.some(({ id }) => id === selectedTask.id) ? [selectedTask, ...tasks] : tasks;
}

/**
 * 侧栏筛选为空时的空态：说明「当前筛选下暂无工单（全部共 N 条）」并提供一键切回全部。
 * 只在存在工单但被筛选/搜索词过滤光时展示，避免用户停在某个标签时误以为工单台没有工单。
 *
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-09
 */
function filteredEmpty(t, total) {
  return `<div class="empty"><strong>${esc(t("emptyFilterTasks", total))}</strong><p>${button("reset-task-filter", t("showAllTasks"), { kind: "pill" })}</p></div>`;
}

/** 工单列表按标题、模型或仓库检索，每行只使用两行高度。 */
function sidebar({ t, snapshot, ui, fmt }) {
  const query = ui.search.tasks.toLowerCase().trim();
  const tasks = tasksWithSelection(snapshot);
  const filtered = tasks.filter((task) => {
    const matches = !query || [task.title, task.model, task.repoPath].some((value) => String(value ?? "").toLowerCase().includes(query));
    return matches && (ui.taskFilter === "all" || (ui.taskFilter === "active" ? activeStatuses.has(task.status) : task.status === "reviewing"));
  });
  return `<aside class="task-sidebar">
    <div class="sidebar-head"><div><h2>${esc(t("tasks"))}</h2><span class="count">${tasks.length}</span></div>
      ${button("sidebar", t("collapse"), { symbol: "sidebar", iconOnly: true, kind: "ghost" })}</div>
    <div class="sidebar-tools">${search("tasks", ui.search.tasks, t("searchTasks"))}
      <div class="pills">${["all", "active", "reviewing"].map((value) => button("task-filter", t(value), { id: value, kind: "pill", pressed: ui.taskFilter === value })).join("")}</div>
    </div>
    <div class="task-list" data-scroll-key="task-list">
      ${filtered.length ? filtered.map((task) => {
        const model = task.model?.split("/").at(-1) || "—";
        return `<button type="button" class="task-row state-${statuses.includes(task.status) ? task.status : "neutral"}" data-action="task" data-id="${esc(task.id)}" data-scroll-anchor="${esc(task.id)}" aria-current="${task.id === (ui.requestedTask ?? snapshot.selectedTaskId)}">
          <span class="task-row-title"><i title="${esc(t(task.status))}"></i><span>${esc(task.title)}</span></span>
          <span class="task-row-meta"><span title="${esc(task.model)}">${esc(model)}</span><time title="${esc(fmt.date(task.updatedAt))}">${esc(fmt.relative(task.updatedAt))}</time></span>
        </button>`;
      }).join("") : tasks.length ? filteredEmpty(t, tasks.length) : empty(t("emptyTasks"))}
    </div>
    <div class="resizer" data-resizer="sidebar" role="separator" tabindex="0" aria-orientation="vertical" aria-label="${esc(t("resize"))}" aria-valuemin="200" aria-valuemax="420" aria-valuenow="${ui.width}"></div>
  </aside>`;
}

/** 顶栏根据工单状态给出最多两个主操作。 */
function taskHeader({ snapshot, t, ui, busy }, picker) {
  const task = snapshot.selectedTask;
  const id = task.id;
  const stopped = ui.cancelling.has(id);
  const actions = [];
  if (["running", "queued"].includes(task.status)) actions.push(button("stop", t(stopped ? "stopping" : "stop"), { id, kind: "danger", disabled: stopped || busy("task-write") }));
  if (task.status === "reviewing") {
    actions.push(button("tab", t("changesAction"), { id: "changes", symbol: "diff" }));
    actions.push(button("notify", t("notify"), { id, kind: "primary", disabled: busy("notify") }));
  }
  if (["failed", "need_human"].includes(task.status)) actions.push(button("resume", t("resume"), { id, kind: "primary", disabled: busy("task-write") }));
  if (task.status === "done" && task.lastSummary) actions.push(button("copy-summary", t("copySummary"), { id }));
  return `<header class="view-header task-header">
    ${picker}<div class="header-heading"><div class="task-kicker"><span>${esc(t("tasks"))}</span>${badge(t, task.status)}</div><h1 title="${esc(task.title)}">${esc(task.title)}</h1></div>
    <div class="header-actions">${actions.join("")}${button("refresh", t("refresh"), { symbol: "refresh", iconOnly: true, disabled: busy("refresh") })}</div>
  </header>`;
}

/** 二级导航仅展示当前工单的数据和计数。 */
function tabBar({ t, snapshot, ui }) {
  const flagged = snapshot.fileChanges?.some(isFlagged);
  return `<nav class="task-tabs" aria-label="${esc(t("tasks"))}">
    ${tabs.map(([key, glyph]) => {
      const count = key === "changes" ? snapshot.fileChanges?.length ?? 0 : key === "conversation" ? snapshot.messages?.length ?? 0 : null;
      return `<button type="button" data-action="tab" data-id="${key}" aria-current="${ui.tab === key}">${icon(glyph, 16)}${esc(t(key))}
        ${count == null ? "" : `<span class="count">${count}</span>`}${key === "changes" && flagged ? `<i class="warning-dot" aria-label="${esc(t("flagged"))}"></i>` : ""}</button>`;
    }).join("")}
  </nav>`;
}

/** 用服务端状态映射四步进度；失败、取消和待确认保留当前阶段。 */
function progress(t, status) {
  const stage = status === "queued" ? 0 : status === "reviewing" ? 2 : status === "done" ? 3 : 1;
  return `<ol class="progress" aria-label="${esc(t("progress"))}">${["dispatch", "execution", "review", "close"].map((step, index) =>
    `<li class="${index < stage || status === "done" ? "passed" : ""}" ${index === stage ? 'aria-current="step"' : ""}><i>${index < stage || status === "done" ? icon("check", 11) : ""}</i><span>${esc(t(step))}</span></li>`).join("")}</ol>`;
}

/** 只按公开事件文本识别读或检索；无正文的 Codex 命令另作普通命令组。 */
function commandKind(event) {
  if (event.eventType === "web_search") return "read";
  if (!["command", "command_execution"].includes(event.eventType)) return null;
  const summary = String(event.summary ?? "");
  if (/(?:^|[\s;|&"'\\/])(?:rg(?:\.exe)?|grep|findstr|find(?:-item)?|read_file|search_files|get-content|get-childitem|select-string|cat|sed|head|tail|ls|type)(?=\s|$|["'])|检索|读取|搜索/i.test(summary)) return "read";
  return /^(?:执行工作区命令|命令结束)/.test(summary) ? "command" : null;
}

/** 删除紧邻同轮完成事件的开始记录，保留仍在执行或无法配对的事件。 */
function compactEvents(events, showReasoning) {
  const sorted = [...events].sort((a, b) => b.id - a.id);
  const rows = sorted.filter((event, index) => {
    if (event.eventType === "reasoning" && !showReasoning) return false;
    const newer = sorted[index - 1];
    const adjacentEnd = newer?.eventType === event.eventType && newer?.round === event.round;
    return !(adjacentEnd && (
      (event.summary === "执行工作区命令" && newer.summary?.startsWith("命令结束")) ||
      (event.eventType === "web_search" && event.summary === "工具调用开始" && newer.summary === "工具调用结束")
    ));
  });
  const groups = [];
  for (const event of rows) {
    const key = commandKind(event);
    const current = groups.at(-1);
    if (key && key === current?.key && event.round === current.round) current.events.push(event);
    else groups.push({ key, round: event.round, events: [event] });
  }
  return groups;
}

/** 按明确的退出码计算命令结果，未报告的状态保留为未知。 */
function eventOutcome(summary = "") {
  const exit = /(?:退出码|exit(?:ed with)?(?: code)?)\s*[:：]?\s*(-?\d+)/i.exec(summary);
  if (exit) return Number(exit[1]) === 0 ? "success" : "failures";
  if (/失败|\bfailed\b/i.test(summary)) return "failures";
  if (/成功|完成|\bsucceeded\b/i.test(summary)) return "success";
  return "unknownResults";
}

/** 动态行由最新到最旧排列，聚合行保留可展开的原始事件。 */
function eventRows(ctx) {
  const { t, ui, snapshot, fmt } = ctx;
  const rows = compactEvents(snapshot.events ?? [], ui.reasoning);
  const eventRow = (event) => {
    const type = event.eventType;
    const label = ["command", "command_execution"].includes(type) ? "command"
      : type.startsWith("thread.") ? "session" : type.startsWith("turn.") ? "execution" : type.endsWith("_tool_call") ? "tool" : type;
    return `<div class="event-row" data-scroll-anchor="event:${esc(event.id)}"><span class="event-glyph">${icon(label === "command" ? "terminal" : label === "file_change" ? "diff" : "log", 15)}</span>
      <div><span class="event-label">${esc(t(label))}</span><div class="event-text">${inlineMarkdown(event.summary)}</div></div>
      <time title="${esc(fmt.date(event.createdAt))}">${esc(fmt.relative(event.createdAt))}</time>
    </div>`;
  };
  return rows.map(({ key, events }) => {
    if (events.length === 1) return eventRow(events[0]);
    const outcomes = { success: 0, failures: 0, unknownResults: 0 };
    for (const event of events) outcomes[eventOutcome(event.summary)]++;
    const anchor = `group:${events.at(-1).id}`;
    const summary = `<div class="event-group-label" data-scroll-anchor="${esc(anchor)}"><strong>${esc(t(key === "read" ? "groupedReads" : "groupedCommands", events.length))}</strong>
      <span>${Object.entries(outcomes).filter(([, count]) => count).map(([kind, count]) => esc(t(kind, count))).join(" · ")}</span></div>`;
    return disclosure(`${snapshot.selectedTaskId}:${anchor}`, summary, `<div class="event-group-items">${events.map(eventRow).join("")}</div>`, "event-group");
  }).join("");
}

/** 动态页在宽屏提供独立检查器，中窄屏使用可折叠摘要。 */
function activityView(ctx) {
  const { t, snapshot, ui } = ctx;
  const task = snapshot.selectedTask;
  const summary = String(task.lastError || task.lastSummary || "").trim();
  const summaryLine = summary.split(/\r?\n/).find((line) => line.trim() && !/^\s*```/.test(line))?.replace(/^\s*(?:#{1,6}\s+|[-*]\s+)/, "");
  const feed = eventRows(ctx);
  return `<div class="view-scroll activity-scroll" data-scroll-key="activity:${esc(task.id)}">
    ${inspector(ctx, true)}
    <div class="activity-grid">
      <div class="activity-main">
        <section class="card outcome" data-scroll-anchor="outcome"><div class="outcome-label"><h2>${esc(t("conclusion"))}</h2><span>${esc(t("rounds", task.currentRound, task.maxRounds))}</span></div>
          <p>${inlineMarkdown(summaryLine || t("noSummary"))}</p>${progress(t, task.status)}
        </section>
        <section class="card events"><div class="section-heading"><h2>${esc(t("activity"))}</h2>
          <label class="switch-label" data-tip="${esc(t("showReasoningHelp"))}"><input class="toggle-switch" type="checkbox" role="switch" aria-label="${esc(t("showReasoning"))}" data-toggle="reasoning" ${ui.reasoning ? "checked" : ""}>${esc(t("showReasoning"))}</label></div>
          ${feed || empty(t("empty"))}
        </section>
      </div>
      ${inspector(ctx)}
    </div>
  </div>`;
}

/** 判断文件筛选是否包含范围、策略或回滚告警。 */
function isFlagged(change) {
  return Boolean(change.outOfScope || change.warnings?.length);
}

/** 文件列表只渲染有计数的筛选项，并按工单保存滚动锚点。 */
function changesView(ctx) {
  const { t, snapshot, ui } = ctx;
  const all = snapshot.fileChanges ?? [];
  const filters = [["all", () => true], ["added", (c) => c.changeType === "added"], ["modified", (c) => c.changeType === "modified"],
    ["deleted", (c) => c.changeType === "deleted"], ["flagged", isFlagged]];
  const counts = filters.map(([key, test]) => [key, all.filter(test).length]);
  const active = counts.some(([key, count]) => key === ui.fileFilter && count > 0) ? ui.fileFilter : "all";
  const query = ui.search.files.trim().toLowerCase();
  const matches = all.filter(filters.find(([key]) => key === active)[1]).filter((change) => change.filePath.toLowerCase().includes(query));
  return `<div class="view-scroll" data-scroll-key="changes:${esc(snapshot.selectedTaskId)}">
    <section class="card files">
      <div class="section-heading">${search("files", ui.search.files, t("searchFiles"))}
        <div class="pills">${counts.filter(([, count]) => count > 0).map(([key, count]) => button("file-filter", `${t(key)} ${count}`, { id: key, kind: "pill", pressed: active === key })).join("")}</div>
      </div>
      ${matches.length ? matches.map((change) => fileRow(ctx, change)).join("") : empty(t(all.length ? "emptyFilter" : "empty"))}
    </section>
  </div>`;
}

/** 文件 Diff 在首次展开时读取；回滚按钮受工单状态和可用快照约束。 */
function fileRow({ t, snapshot, ui, busy }, change) {
  const { id } = change;
  const entry = ui.diffs.get(id);
  const warnings = [...(change.warnings ?? [])];
  if (change.outOfScope) warnings.unshift(t("outOfScope"));
  if (change.localOnlyArtifact) warnings.push(t("localOnly"));
  const status = snapshot.selectedTask.status;
  const allowRevert = change.hasSnapshot && !change.reverted && !["running", "queued", "done"].includes(status);
  const summary = `${icon("diff", 16)}<span class="file-name" title="${esc(change.filePath)}"><strong>${esc(change.filePath)}</strong>
    <small>${esc(t(change.changeType))} · ${esc(t("round", change.round))}${change.reverted ? ` · ${esc(t("reverted"))}` : ""}</small></span>
    ${warnings.length ? `<i class="warning-dot" aria-label="${esc(t("flagged"))}"></i>` : ""}${lineCounts(change.addedLines, change.removedLines)}`;
  const diff = entry?.data?.diffText;
  const result = entry?.error ? `<div class="file-error">${esc(entry.error)} ${button("load-diff", t("refresh"), { id, symbol: "refresh" })}</div>`
    : entry?.data ? diff ? renderDiff(id, diff) : empty(t("noDiff")) : empty(t("loading"));
  return `<div><details class="file-row" data-disclosure="file:${esc(id)}" data-change="${esc(id)}"><summary data-scroll-anchor="file:${esc(id)}">${summary}</summary>
    <div class="file-detail">
      ${warnings.length ? `<ul class="file-warnings">${warnings.map((warning) => `<li>${esc(warning)}</li>`).join("")}</ul>` : ""}
      <div class="file-actions">${change.changeType === "deleted" || change.reverted && !change.preExists ? "" : button("open-file", t("openFile"), { id, symbol: "external" })}
        ${allowRevert ? button("revert", t("revert"), { id, kind: "danger", disabled: busy("task-write") }) : ""}</div>
      ${result}
    </div>
  </details></div>`;
}

/** 仅按统一 diff 行前缀着色，所有内容保持纯文本并可换行。 */
function renderDiff(id, diff) {
  return `<pre class="diff" data-scroll-key="diff:${esc(id)}">${diff.split(/\r?\n/).map((line) => {
    const kind = /^[+-]{3}|^diff |^index /.test(line) ? "meta" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : line.startsWith("@@") ? "hunk" : "";
    return `<span class="diff-line ${kind}">${esc(line) || " "}</span>`;
  }).join("")}</pre>`;
}

/** 根据双语进展正文识别阶段。无关键词时用同轮序号给出起步或普通进展。 */
function workerPhase(content, step) {
  if (/测试|验证|语法|自检|\b(?:tests?|testing|verif\w*|syntax|lint\w*)\b/i.test(content)) return "timelineCheck";
  if (/修改|实现|新增|重构|\b(?:implement\w*|edit\w*|refactor\w*|modif\w*|added)\b/i.test(content)) return "timelineImplement";
  if (/方案|计划|分析|\b(?:plans?|planning|analy[sz]\w*|approach)\b/i.test(content)) return "timelinePlan";
  return step === 1 ? "timelineSurvey" : "timelineProgress";
}

/** 沿服务端的同轮消息顺序标记交卷。反馈、下一轮或任务终态可确认该轮已结束。 */
function timelineEntries(task, messages) {
  const lastWorker = new Map();
  const lastFeedback = new Map();
  const steps = new Map();
  let latestRound = task.currentRound || 1;
  // 1. 索引各轮的末条汇报和反馈，运行中的末条进展仍保留原阶段。
  messages.forEach(({ sender, kind, round }, index) => {
    latestRound = Math.max(latestRound, round);
    if (sender === "worker") lastWorker.set(round, index);
    if (kind === "feedback") lastFeedback.set(round, index);
  });
  // 2. 为每条消息确定里程碑或阶段。用历史消息作为完整正文和复制来源。
  const entries = messages.map((message, index) => {
    const { sender, kind, round, content } = message;
    if (sender === "orchestrator" && kind === "brief") return { ...message, stage: "brief" };
    if (kind === "feedback") return { ...message, stage: "feedback" };
    if (sender === "human") return { ...message, stage: "human" };
    if (sender !== "worker") return { ...message, stage: "other" };
    const step = (steps.get(round) ?? 0) + 1;
    steps.set(round, step);
    const completed = round < latestRound || (lastFeedback.get(round) ?? -1) > index || summarizedStatuses.has(task.status);
    if (completed && lastWorker.get(round) === index) return { ...message, stage: "final" };
    return { ...message, stage: "worker", step, phase: workerPhase(content, step) };
  });
  // 3. 验收摘要有新内容时追加收尾节点，避免同一份交卷正文重复出现。
  if (task.status === "done" && task.lastSummary?.trim() &&
      task.lastSummary.trim() !== messages.findLast(({ sender }) => sender === "worker")?.content?.trim()) {
    entries.push({ id: task.id, round: latestRound, stage: "accepted", content: task.lastSummary, createdAt: task.finishedAt || task.updatedAt });
  }
  return entries;
}

/** 同日只显示时分，跨日补上月日。无有效时间的历史节点显示占位符。 */
function timelineClock(value, taskDate) {
  const date = new Date(value || "");
  if (!Number.isFinite(date.getTime())) return "—";
  const pad = (number) => String(number).padStart(2, "0");
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return date.toDateString() === taskDate.toDateString() ? time : `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${time}`;
}

/** 相邻节点的耗时以分钟为主，快速进展用秒表示。筛选后仍保留原始间隔。 */
function timelineIncrement(current, previous) {
  const seconds = Math.floor((Date.parse(current) - Date.parse(previous)) / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `+${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`;
  return minutes ? `+${minutes}m` : `+${seconds}s`;
}

/** 渲染单条节点。仅派单默认收起，交卷和验收保留完整 Markdown。 */
function timelineCard({ t, taskDate }, entry, increment) {
  const { id, round, stage, phase, step, content, createdAt } = entry;
  const labels = {
    brief: "timelineBrief", final: "timelineFinal", feedback: "timelineFeedback",
    human: "timelineHuman", accepted: "timelineAccepted", other: "timelineOther",
  };
  const label = stage === "worker" ? t("timelineStage", step, t(phase)) : t(labels[stage], round);
  const full = `<div class="markdown">${markdown(content)}</div>`;
  let body = full;
  if (stage === "brief") {
    const line = String(content ?? "").split(/\r?\n/).find((value) => value.trim() && !/^\s*```/.test(value)) ?? "";
    const preview = inlineMarkdown(line.replace(/^\s*(?:#{1,6}\s+|[-*]\s+|>\s*)/, ""));
    const summary = `<span class="timeline-preview">${preview}</span><span class="timeline-brief-expand">${esc(t("timelineExpand"))}</span><span class="timeline-brief-collapse">${esc(t("timelineCollapse"))}</span>`;
    body = disclosure(`timeline:brief:${id}`, summary, full, "timeline-brief");
  }
  const copy = button(stage === "accepted" ? "copy-summary" : "copy-message", t("copyMessage"), {
    id, symbol: "copy", iconOnly: true, kind: "ghost timeline-copy",
  });
  return `<li class="timeline-node is-${stage}${phase ? ` phase-${phase}` : ""}${stage === "final" ? " is-milestone-final" : ""}">
    <article class="timeline-card" data-scroll-anchor="message:${esc(id)}">
      <header class="timeline-card-head"><span class="badge timeline-stage">${esc(label)}</span>
        ${["brief", "worker"].includes(stage) ? `<span class="timeline-round">${esc(t("round", round))}</span>` : ""}
        <div class="timeline-meta"><time datetime="${esc(createdAt)}">${esc(timelineClock(createdAt, taskDate))}</time>
          ${increment ? `<span class="timeline-increment">${esc(increment)}</span>` : ""}${copy}</div>
      </header>${body}
    </article></li>`;
}

/** 顶部统计总进展与首末耗时，胶囊按交卷或轮次筛选时间轴。 */
function timelineView({ t, snapshot, ui, fmt }) {
  const task = snapshot.selectedTask;
  const messages = snapshot.messages ?? [];
  const entries = timelineEntries(task, messages);
  const rounds = [...new Set(entries.map(({ round }) => round))].sort((a, b) => a - b);
  const filters = [["all", t("all")], ["final", t("timelineOnlyFinal")]];
  if (rounds.length > 1) filters.push(...rounds.map((round) => [String(round), t("round", round)]));
  const filter = filters.some(([id]) => id === ui.timelineFilter) ? ui.timelineFilter : "all";
  const minutes = Math.floor((Date.parse(messages.at(-1)?.createdAt) - Date.parse(messages[0]?.createdAt)) / 60_000);
  const duration = !Number.isFinite(minutes) || minutes < 1 ? t("timelineUnderMinute") : t("timelineMinutes", fmt.number(minutes));
  const taskDate = new Date(task.createdAt || entries[0]?.createdAt || "");
  const rows = entries.flatMap((entry, index) => {
    const matches = filter === "all" || (filter === "final" ? entry.stage === "final" : String(entry.round) === filter);
    return matches ? [timelineCard({ t, taskDate }, entry, timelineIncrement(entry.createdAt, entries[index - 1]?.createdAt))] : [];
  }).join("");
  return `<div class="view-scroll timeline-scroll" data-scroll-key="timeline:${esc(task.id)}">
    <div class="timeline-toolbar">
      <div class="pills" role="group" aria-label="${esc(t("timelineFilters"))}">${filters.map(([id, label]) =>
        button("timeline-filter", label, { id, kind: "pill", pressed: id === filter })).join("")}</div>
      <span class="timeline-stats">${esc(entries.length ? t("timelineStats", fmt.number(entries.length), duration) : t("timelineCount", 0))}</span>
    </div>
    ${rows ? `<ol class="timeline-stream">${rows}</ol>` : `<div class="card">${empty(t(entries.length ? "emptyFilter" : "empty"))}</div>`}
  </div>`;
}
