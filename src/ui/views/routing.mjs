import { button, disclosure, empty, esc, icon } from "../components/common.mjs";
import { channelLabel } from "../components/inspector.mjs";

const modes = ["burst", "balanced", "free_only"];
const slots = ["plusFlagship", "plusPrimary", "plusBoost", "plusEco", "freeFast"];

/** 全局策略页显示配额、调度模式、选模槽位和历史记录。 */
export function routingView(ctx) {
  const { t, busy, snapshot } = ctx;
  const disabled = !snapshot.config;
  return `<section class="global-view">
    <header class="view-header"><h1>${esc(t("routing"))}</h1><div class="header-actions">
      ${button("sync", t("sync"), { symbol: "bolt", kind: "primary", disabled: disabled || busy("config") })}
      ${button("refresh", t("refresh"), { symbol: "refresh", iconOnly: true, disabled: busy("refresh") })}</div></header>
    <div class="view-scroll global-scroll" data-scroll-key="routing">
      <div class="global-grid">
        ${quotaCard(ctx)}
        ${modeCard(ctx)}
        ${matrixCard(ctx)}
        ${ledgerCard(ctx)}
      </div>
    </div>
  </section>`;
}

/** 判断单个配额窗口是否已超过重置时间。 */
function isWindowExpired(win) {
  if (!win) return false;
  if (win.expired === true) return true;
  if (win.resetsAt == null || win.resetsAt === "") return false;
  const numeric = Number(win.resetsAt);
  const date = Number.isFinite(numeric) ? numeric * (numeric < 1e12 ? 1000 : 1) : Date.parse(win.resetsAt);
  return Number.isFinite(date) && Date.now() >= date;
}

/** Codex 提供配额窗口（默认展示剩余额度，支持一键切换剩余/已用），Antigravity 提供本地转录用量窗口。 */
function quotaCard({ t, snapshot, ui, fmt, locale }) {
  const codex = snapshot.quotaOverview?.codex;
  const antigravity = snapshot.quotaOverview?.antigravity;
  const windows = [["quota5", "primary"], ["quota7", "secondary"]];
  const rawPlan = String(codex?.planType || "").trim();
  const codexHeading = rawPlan ? `Codex · ${rawPlan[0].toUpperCase()}${rawPlan.slice(1)}` : "Codex";
  const sampledKey = codex?.source === "live" ? "liveSampledAt" : "sampledAt";
  const sampledNote = codex?.capturedAt ? `<small class="muted">${esc(t(sampledKey, fmt.date(codex.capturedAt)))}</small>` : "";
  const showUsed = ui.quotaDisplay === "used";
  const modeToggle = `<button type="button" class="button pill quota-toggle" data-action="quota-display" data-tip="${esc(t("quotaDisplayHelp"))}" aria-pressed="${showUsed}" aria-label="${esc(t("switchQuotaDisplay"))}">${esc(t("remainingShort"))}<span aria-hidden="true">/</span>${esc(t("usedShort"))}${icon("refresh", 12)}</button>`;
  return `<section class="card panel quota-card" data-scroll-anchor="quota">
    <h2 tabindex="0" data-tip="${esc(t("quotaMonitorHelp"))}">${icon("routing", 17)}${esc(t("quotaMonitor"))}</h2>
    <div class="quota-section"><div class="quota-head"><div><h3>${esc(codexHeading)}</h3>${sampledNote}</div>${modeToggle}</div>
      <div class="quota-rings">${windows.map(([label, key]) => {
        const window = [codex?.primary, codex?.secondary].find((row) => row?.windowMinutes === (key === "primary" ? 300 : 10080))
          ?? (codex?.[key] && !codex[key].windowMinutes ? codex[key] : null);
        const hint = `tabindex="0" data-tip="${esc(t(`${label}Help`))}"`;
        if (!window) return `<div class="quota-meter quota-unavailable" ${hint}><div class="quota-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="quota-ring-track" cx="50" cy="50" r="42"/></svg><span class="quota-ring-value">—</span></div><div class="quota-caption"><span>${esc(t(label))}</span><small>${esc(t("quotaUnavailable"))}</small></div></div>`;
        const expired = isWindowExpired(window);
        const usedVal = expired ? 0 : Math.min(100, Math.max(0, Number(window.usedPercent) || 0));
        const remVal = Math.max(0, 100 - usedVal);
        const displayVal = showUsed ? usedVal : remVal;
        const valueLabel = showUsed ? t("quotaUsed", fmt.percent(usedVal)) : t("quotaRemaining", fmt.percent(remVal));
        const warn = !expired && remVal <= 15;
        return `<div class="quota-meter ${warn ? "is-low" : ""} ${expired ? "is-expired" : ""}" ${hint}><div class="quota-ring" role="meter" aria-label="${esc(codexHeading)} · ${esc(t(label))} · ${esc(t(showUsed ? "usedShort" : "remainingShort"))}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${displayVal}" aria-valuetext="${esc(expired ? t("awaitingReset") : valueLabel)}">
          <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="quota-ring-track" cx="50" cy="50" r="42"/><circle class="quota-ring-fill" data-quota-window="${key}" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="${100 - displayVal}"/></svg>
          <span class="quota-ring-value">${esc(fmt.percent(displayVal))}<small>${esc(t(showUsed ? "usedShort" : "remainingShort"))}</small></span></div>
          <div class="quota-caption"><span>${esc(t(label))}</span><strong>${esc(valueLabel)}</strong></div>
          <small data-reset-at="${esc(window.resetsAt)}">${esc(expired ? t("awaitingReset") : countdown(window.resetsAt, t, locale))}</small></div>`;
      }).join("")}</div>
    </div>
    <div class="quota-section"><h3>Antigravity</h3>
      ${windows.map(([label, key]) => {
        const window = antigravity?.[key];
        return `<div class="quota-caption"><span>${esc(t(label))}</span><span>${window ? esc(t("windowTasks", fmt.number(window.tasks))) : "—"}</span>
          <small>${window ? `${esc(t("input"))} ${fmt.number(window.inputTokens)} · ${esc(t("output"))} ${fmt.number(window.outputTokens)}` : ""}</small></div>`;
      }).join("")}
      <p class="muted">${esc(t("activityUnavailable"))}</p>
    </div></section>`;
}

/** 倒计时兼容历史 Unix 秒、毫秒和 ISO 值，同时附带精确重置时刻，由主入口单独更新文本。 */
export function countdown(resetsAt, t, locale) {
  if (resetsAt == null || resetsAt === "") return "—";
  const numeric = Number(resetsAt);
  const date = Number.isFinite(numeric) ? numeric * (numeric < 1e12 ? 1000 : 1) : Date.parse(resetsAt);
  const mins = Math.ceil((date - Date.now()) / 60_000);
  if (!Number.isFinite(mins)) return "—";
  if (mins <= 0) return t("awaitingReset");
  const format = (value, unit) => new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short" }).format(value);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const remMins = mins % 60;
  const span = days > 0
    ? [format(days, "day"), hours ? format(hours, "hour") : ""].filter(Boolean).join(" ")
    : [hours ? format(hours, "hour") : "", remMins ? format(remMins, "minute") : ""].filter(Boolean).join(" ");
  const target = new Date(date);
  const sameDay = target.toDateString() === new Date().toDateString();
  const clock = new Intl.DateTimeFormat(locale, sameDay
    ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
    : { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(target);
  return `${t("resetsIn", span)} · ${t("resetsAtClock", clock)}`;
}

/**
 * 在现有模式卡片内展示阈值和服务端预览，草稿在轮询重绘时保留。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-08
 */
function modeCard({ t, snapshot, busy, ui }) {
  const current = snapshot.config?.routing?.quotaMode;
  const thresholds = snapshot.config?.routing?.balancedThresholds;
  const eco = thresholds?.ecoRemainingPercent ?? 25;
  const free = thresholds?.freeRemainingPercent ?? 10;
  const draft = ui.forms.get("balanced-thresholds") ?? {};
  const input = (name, value) => `<input type="number" name="${name}" min="0" max="80" step="1" required
    aria-label="${esc(t(name))}" value="${esc(draft[name] ?? value)}" ${busy("config") ? "disabled" : ""}>`;
  return `<section class="card panel mode-card" data-scroll-anchor="modes"><h2>${icon("bolt", 17)}${esc(t("quotaMode"))}</h2>
    <div class="mode-options">${modes.map((mode) => `<button type="button" data-action="quota-mode" data-id="${mode}"
      aria-pressed="${mode === current}" data-tip="${esc(t(`${mode}Help`, eco, free))}" ${!current || busy("config") ? "disabled" : ""}>
      <span class="mode-indicator"></span><strong>${esc(t(mode))}</strong>
    </button>`).join("")}</div>
    ${current === "balanced" ? `<form class="balanced-thresholds" data-form="balanced-thresholds">
      <strong tabindex="0" data-tip="${esc(t("thresholdsHelp"))}">${esc(t("balancedThresholds"))}</strong>
      <span>${esc(t("eitherWindowRemaining"))}</span>
      <label>≤ ${input("ecoRemainingPercent", eco)}% ${esc(t("downgradeEconomy"))}</label>
      <label>≤ ${input("freeRemainingPercent", free)}% ${esc(t("switchFree"))}</label>
      <button type="submit" class="button" ${busy("config") ? "disabled" : ""}>${esc(t("save"))}</button>
    </form>` : ""}
    <div class="routing-preview"><h3>${esc(t("routingPreview"))}</h3>
      ${["standard", "complex", "mechanical"].map((key) => {
        const row = snapshot.routingPreview?.find((item) => item.key === key);
        const reason = row?.reason ? row.reason.split(" · ").map((part) => t(part)).join(" · ") : t("previewPending");
        return `<div class="routing-preview-row" data-routing-preview="${key}"><strong>${esc(t(`preview${key}`))}</strong>
          <span>${row && !row.unavailable ? `${esc(t(row.slot))} · ${esc([row.model, row.reasoningEffort].filter(Boolean).join(" × "))}` : esc(t("unavailable"))}</span>
          <small class="${row?.unavailable ? "negative" : "muted"}">${esc(reason)}</small></div>`;
      }).join("")}
    </div>
  </section>`;
}

/**
 * 槽位读取公开投影，生效标记只读取服务端常规任务预览；缺失指标保留空值。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-08
 */
function matrixCard({ t, fmt, snapshot, busy }) {
  const policy = snapshot.modelPolicy;
  const thresholds = snapshot.config?.routing?.balancedThresholds;
  const active = snapshot.routingPreview?.find((row) => row.key === "standard" && !row.unavailable)?.slot;
  const columns = ["slot", "modelEffort", "score", "weight", "latency", "reason"].map((key) => t(key));
  let hasMetrics = false;
  const rows = slots.map((key) => {
    const slot = policy?.slots?.[key];
    const model = slot ? [slot.model, slot.reasoningEffort].filter(Boolean).join(" × ") : t("noCandidate");
    const score = Number.isFinite(slot?.intelligence) ? (hasMetrics = true, esc(slot.intelligence.toFixed(1))) : "—";
    const cost = slot?.isFreeChannel ? `<span class="badge success-badge">${esc(t("freeChannel"))}</span>`
      : Number.isFinite(slot?.costPerTask) ? (hasMetrics = true, `$${esc(slot.costPerTask.toFixed(2))}`) : "—";
    const latency = Number.isFinite(slot?.latency) ? (hasMetrics = true, `${esc(slot.latency.toFixed(1))}s`) : "—";
    return [`<strong tabindex="0" data-routing-slot="${key}" data-tip="${esc(t(`${key}Help`, thresholds?.ecoRemainingPercent ?? 25, thresholds?.freeRemainingPercent ?? 10))}">${esc(t(key))}</strong>${active === key ? `<span class="routing-active">${esc(t("routingActive"))}</span>` : ""}`, slotSelect(key, slot, model, snapshot, t, busy("config")), score, cost, latency, esc(slot?.reason ? t(slot.reason) : "—")];
  });
  const rejected = policy?.rejectedHighlights ?? [];
  const invalid = policy?.invalidOverrides ?? [];
  return `<section class="card panel full" data-scroll-anchor="matrix"><h2 tabindex="0" data-tip="${esc(t("matrixHelp"))}">${icon("log", 17)}${esc(t("matrix"))}</h2>
    ${table(columns, rows, "matrix-table")}
    ${hasMetrics ? "" : `<p class="muted">${esc(t("policyStatsMissing"))}</p>`}
    <div class="matrix-footer">
      <p><strong>${esc(t("lastSync"))}</strong> · ${esc(policy?.syncedAt ? fmt.date(policy.syncedAt) : t("noSync"))}</p>
      ${rejected.length ? `<p><strong>${esc(t("rejected"))}</strong> · ${rejected.map((item) => `<code class="text-chip" title="${esc(item.reason)}">${esc([item.model, item.reasoningEffort].filter(Boolean).join(" × "))}</code>`).join(" ")}</p>` : ""}
      ${invalid.length ? `<p class="negative">${esc(t("invalidOverrides"))} · ${invalid.map((key) => esc(t(key))).join(" · ")}</p>` : ""}
      ${policy?.syncError ? `<p class="negative">${esc(policy.syncError)}</p>` : ""}
    </div>
  </section>`;
}

/**
 * 槽位锁定沿用后端的 provider:model effort 格式，失效项保留可读值供用户清除。
 * @author BigBlueBaby & AgentDeck Contributors
 * @since 2026-12-08
 */
function slotSelect(name, slot, model, snapshot, t, disabled) {
  // 1. 按公开可用清单展开强度，免费槽位只接受明确确认免费的候选。
  const groups = new Map();
  const values = new Set();
  const raw = snapshot.config?.routing?.slotOverrides?.[name];
  const current = typeof raw === "string" ? raw : raw?.model
    ? `${raw.provider ? `${raw.provider}:` : ""}${raw.model}${raw.reasoningEffort || raw.effort ? ` ${raw.reasoningEffort || raw.effort}` : ""}` : "";
  for (const entry of snapshot.modelPolicy?.eligibleModels ?? []) {
    if (name === "freeFast" && entry.isFreeChannel !== true) continue;
    const label = channelLabel(entry, snapshot, t);
    const options = groups.get(label) ?? [];
    for (const effort of entry.efforts?.length ? entry.efforts : [entry.provider === "codex-plus" ? "high" : ""]) {
      const value = `${entry.provider}:${entry.model}${effort ? ` ${effort}` : ""}`;
      if (values.has(value)) continue;
      values.add(value);
      options.push(`<option value="${esc(value)}" ${value === current ? "selected" : ""}>${esc(`${label} · ${entry.model}${effort ? ` × ${effort}` : ""}`)}</option>`);
    }
    groups.set(label, options);
  }
  // 2. 自动项与锁定项同时可见；旧格式或下线模型不被静默清空。
  const retained = current && !values.has(current) ? `<option value="${esc(current)}" selected>${esc(t("retainedOverride", current))}</option>` : "";
  return `<select class="slot-select" data-slot-override="${name}" aria-label="${esc(t("slotChoice", t(name)))}" ${disabled || !snapshot.config ? "disabled" : ""}>
    <option value="" ${!current ? "selected" : ""}>${esc(t("slotAutomatic", model))}</option>${retained}
    ${[...groups].map(([label, options]) => `<optgroup label="${esc(label)}">${options.join("")}</optgroup>`).join("")}</select>
    ${slot?.provider ? `<small>${esc(channelLabel(slot, snapshot, t))}</small>` : ""}`;
}

/** 消耗账本保留服务端按模型、强度和供应商的分组，以及最近 20 轮记录。 */
function ledgerCard({ t, fmt, snapshot }) {
  const usage = snapshot.usage;
  const general = usage?.byModelEffort ?? [];
  const recent = (usage?.recent ?? []).slice(0, 20);
  const labels = ["modelEffort", "runs", "input", "output", "cache", "quota5", "quota7"].map((key) => t(key));
  const rows = general.map((row) => [
    `<strong>${esc([row.model, row.reasoningEffort].filter(Boolean).join(" × "))}</strong><small>${esc(row.engine)}</small>`,
    fmt.number(row.runs), fmt.number(row.inputTokens), fmt.number(row.outputTokens),
    fmt.percent(row.inputTokens > 0 ? row.cachedInputTokens / row.inputTokens * 100 : null),
    fmt.percent(row.primaryQuotaDelta), fmt.percent(row.secondaryQuotaDelta),
  ]);
  const recentRows = recent.map((row) => {
    const title = esc(row.taskTitle || row.taskId || "—");
    const taskLink = row.taskId
      ? `<button type="button" class="ledger-task-link" data-action="open-task" data-id="${esc(row.taskId)}"><span>${title}</span><span aria-hidden="true">↗</span></button>`
      : `<strong>${title}</strong>`;
    return [
      `${taskLink}<small>${esc(t("round", row.round))} · ${esc(fmt.date(row.createdAt))}</small>`,
      esc([row.model, row.reasoningEffort].filter(Boolean).join(" × ") || "—"),
      fmt.number(row.inputTokens), fmt.number(row.outputTokens), fmt.percent(row.primaryQuotaDelta), fmt.percent(row.secondaryQuotaDelta),
    ];
  });
  return `<section class="card panel full" data-scroll-anchor="ledger"><h2>${icon("terminal", 17)}${esc(t("ledger"))}</h2>
    ${general.length ? table(labels, rows, "ledger-table") : empty(t("empty"))}
    ${recent.length ? disclosure("routing:recent", esc(t("recentRuns", recent.length)),
      table(["task", "modelEffort", "input", "output", "quota5", "quota7"].map((key) => t(key)), recentRows, "recent-table"), "recent-runs") : ""}
  </section>`;
}

/** 桌面保留表头，窄屏把每条记录变为带标签的自适应明细。 */
function table(labels, rows, className) {
  return `<table class="responsive-table ${className}"><thead><tr>${labels.map((label) => `<th scope="col">${esc(label)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${row.map((cell, index) => `<td data-label="${esc(labels[index])}">${cell}</td>`).join("")}</tr>`).join("")}</tbody>
  </table>`;
}
