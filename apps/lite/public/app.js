const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const state = {
  mode: "build",
  toolMode: "build",
  providers: [],
  active: null,
  system: null,
};

const modeHints = {
  build: "Build mode allows file edits, verification, and deployment preparation.",
  plan: "Plan mode is read-only: inspection and documentation only.",
  review: "Review mode is read-only: inspect and verify without editing.",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function toast(message, error = false) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.toggle("error", error);
  element.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    element.hidden = true;
  }, 4200);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

function setView(view) {
  $$(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  $$(".view").forEach((section) => {
    section.classList.toggle("active", section.id === `view-${view}`);
  });
}

function syncModeButtons() {
  $$(".mode-button").forEach((button) => {
    const isTool = Boolean(button.dataset.toolMode);
    const active = isTool ? state.toolMode : state.mode;
    button.classList.toggle("active", button.dataset.mode === active || button.dataset.toolMode === active);
  });
  $("#permission-hint").textContent = modeHints[state.mode];
}

async function checkHealth() {
  const health = $("#health");
  try {
    await api("/api/health");
    health.className = "health online";
    health.lastChild.textContent = " Connected";
  } catch {
    health.className = "health offline";
    health.lastChild.textContent = " Offline";
  }
}

async function loadSystem() {
  const data = await api("/api/system");
  state.system = data;
  const recommendation = data.recommendation;
  $("#system-headline").textContent = recommendation.headline;
  $("#system-summary").textContent =
    recommendation.mode === "max"
      ? `${recommendation.summary} Use the Apex launcher to start Max when you want the full workbench.`
      : recommendation.summary;
  $("#system-reasons").innerHTML = recommendation.reasons
    .map((reason) => `<li>${escapeHtml(reason)}</li>`)
    .join("");
  $("#system-details").hidden = false;
  $("#system-meta").textContent = `${data.cpuCores} cores · ${data.totalMemoryGb} GB RAM · ${data.storage} storage`;
}

async function loadHybrid() {
  const data = await api("/api/hybrid");
  state.mode = data.mode;
  syncModeButtons();
  $("#tool-list").textContent = `Allowed in ${state.toolMode} mode: ${data.tools.map((tool) => tool.name).join(", ")}`;
}

async function setMode(mode, scope) {
  try {
    const data = await api("/api/hybrid", {
      method: "POST",
      body: JSON.stringify({ action: "mode", mode }),
    });
    state.mode = data.mode;
    state.toolMode = data.mode;
    syncModeButtons();
    await loadHybrid();
    if (scope === "build") $("#permission-hint").textContent = modeHints[state.mode];
  } catch (error) {
    toast(error.message, true);
  }
}

async function preparePrompt() {
  const prompt = $("#prompt").value.trim();
  if (!prompt) return toast("Enter a prompt first.", true);
  try {
    const data = await api("/api/hybrid", {
      method: "POST",
      body: JSON.stringify({ action: "prepare", prompt, mode: state.mode }),
    });
    $("#prepared-output").textContent = [
      `Mode: ${data.mode}`,
      data.command ? `Command: ${data.command.name}` : null,
      data.skills.length ? `Skills: ${data.skills.map((skill) => skill.id).join(", ")}` : null,
      "",
      "PROMPT",
      data.prompt,
      "",
      "SYSTEM CONTEXT",
      data.systemPrompt,
    ]
      .filter((line) => line !== null)
      .join("\n");
    $("#prepared-panel").hidden = false;
  } catch (error) {
    toast(error.message, true);
  }
}

function renderTrace(trace = []) {
  const target = $("#trace");
  if (!trace.length) {
    target.innerHTML = '<div class="empty-state">No trace events.</div>';
    return;
  }
  target.innerHTML = trace
    .map(
      (event) => `
        <div class="trace-row">
          <span class="trace-stage">${escapeHtml(event.stage)}</span>
          <span class="trace-message">${escapeHtml(event.message)}</span>
          <span class="trace-status ${escapeHtml(event.status)}">${escapeHtml(event.status)}</span>
        </div>`,
    )
    .join("");
}

function renderFiles(files = []) {
  $("#file-count").textContent = String(files.length);
  const target = $("#files");
  if (!files.length) {
    target.innerHTML = '<div class="empty-state">No files yet.</div>';
    return;
  }
  target.innerHTML = files
    .map(
      (file) => `
        <div class="file-row">
          <span>${escapeHtml(file.path)}</span>
          <span>${file.content.length} chars</span>
        </div>`,
    )
    .join("");
}

function renderNotes(result) {
  const lines = [];
  if (Array.isArray(result.notes)) lines.push(...result.notes.map((note) => `• ${note}`));
  if (result.verification) {
    lines.push(
      `Verification: ${result.verification.ok ? "passed" : "needs attention"}`,
      ...(result.verification.checks ?? []).map(
        (check) => `${check.ok ? "✓" : "✗"} ${check.name}: ${check.output}`,
      ),
    );
  }
  if (Array.isArray(result.commands)) {
    lines.push("", "Commands", ...result.commands.map((command) => `${command.label}: ${command.command}`));
  }
  $("#notes").textContent = lines.join("\n") || "Nothing to report.";
}

async function runBuild() {
  const prompt = $("#prompt").value.trim();
  if (!prompt) return toast("Enter a prompt first.", true);
  const button = $("#run-build");
  button.disabled = true;
  $("#build-status").textContent = "Running";
  try {
    const data = await api("/api/build", {
      method: "POST",
      body: JSON.stringify({ prompt }),
    });
    renderTrace(data.trace);
    renderFiles(data.files);
    renderNotes(data);
    $("#build-status").textContent = data.verification?.ok ? "Verified" : "Complete";
    await loadHybrid();
    toast(`Generated ${data.files.length} files.`);
  } catch (error) {
    $("#build-status").textContent = "Failed";
    toast(error.message, true);
  } finally {
    button.disabled = false;
  }
}

async function runTool() {
  const toolCall = $("#tool-call").value.trim();
  if (!toolCall) return toast("Enter a tool call first.", true);
  const button = $("#run-tool");
  button.disabled = true;
  try {
    const data = await api("/api/hybrid", {
      method: "POST",
      body: JSON.stringify({ toolCall, mode: state.toolMode }),
    });
    $("#tool-output").textContent = `${data.name}\n\n${data.output}`;
    if (Array.isArray(data.files)) renderFiles(data.files);
  } catch (error) {
    $("#tool-output").textContent = error.message;
    toast(error.message, true);
  } finally {
    button.disabled = false;
  }
}

function providerCard(provider) {
  const source = provider.source === "apex" ? "Apex shared" : provider.source === "user" ? "Your key" : "Not configured";
  return `
    <article class="provider-card" data-provider="${escapeHtml(provider.id)}">
      <header>
        <h2>${escapeHtml(provider.label)}</h2>
        <span class="source-pill ${provider.configured ? "ready" : ""}">${escapeHtml(source)}</span>
      </header>
      <p>${provider.maskedApiKey ? `Saved key: ${escapeHtml(provider.maskedApiKey)}` : "No key saved on this PC yet."}</p>
      <form class="provider-form">
        <input type="password" placeholder="Paste API key" autocomplete="off" aria-label="${escapeHtml(provider.label)} API key" />
        <button class="secondary-button" type="submit">Save key</button>
      </form>
    </article>`;
}

async function loadProviders() {
  const data = await api("/api/providers");
  state.providers = data.providers;
  state.active = data.active;
  $("#provider-cards").innerHTML = data.providers.map(providerCard).join("");

  const providerSelect = $("#provider-select");
  const selectedProvider = state.active?.provider ?? data.providers[0]?.id ?? "nvidia";
  providerSelect.innerHTML = data.providers
    .map(
      (provider) =>
        `<option value="${escapeHtml(provider.id)}" ${provider.id === selectedProvider ? "selected" : ""}>${escapeHtml(provider.shortLabel)}</option>`,
    )
    .join("");
  await loadModels(selectedProvider);
}

async function loadModels(provider) {
  const select = $("#model-select");
  const note = $("#active-model-note");
  select.innerHTML = '<option value="">Loading models…</option>';
  try {
    const data = await api(`/api/models?provider=${encodeURIComponent(provider)}`);
    const activeId = state.active?.provider === provider ? state.active.model : null;
    select.innerHTML = data.models.length
      ? data.models
          .map(
            (model) =>
              `<option value="${escapeHtml(model.id)}" ${model.id === activeId ? "selected" : ""}>${escapeHtml(model.name)}</option>`,
          )
          .join("")
      : '<option value="">No models available</option>';
    note.textContent = activeId
      ? `Active: ${state.active.provider} · ${activeId}`
      : "Choose a model, then activate it.";
  } catch (error) {
    select.innerHTML = '<option value="">No models available</option>';
    note.textContent = error.message;
  }
}

async function saveProviderKey(event) {
  event.preventDefault();
  const card = event.currentTarget.closest(".provider-card");
  const provider = card.dataset.provider;
  const input = card.querySelector("input");
  const apiKey = input.value.trim();
  if (!apiKey) return toast("Paste an API key first.", true);
  try {
    await api("/api/providers/keys", {
      method: "POST",
      body: JSON.stringify({ provider, apiKey }),
    });
    input.value = "";
    toast(`${provider} key saved on this PC.`);
    await loadProviders();
  } catch (error) {
    toast(error.message, true);
  }
}

async function activateModel() {
  const provider = $("#provider-select").value;
  const model = $("#model-select").value;
  if (!provider || !model) return toast("Choose a provider and model first.", true);
  try {
    await api("/api/providers/active", {
      method: "POST",
      body: JSON.stringify({ provider, model }),
    });
    toast(`${provider} · ${model} is active.`);
    await loadProviders();
  } catch (error) {
    toast(error.message, true);
  }
}

function bindEvents() {
  $$(".nav-item").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
  $("#open-settings").addEventListener("click", () => setView("settings"));
  $("#prepare-prompt").addEventListener("click", preparePrompt);
  $("#close-prepared").addEventListener("click", () => {
    $("#prepared-panel").hidden = true;
  });
  $("#run-build").addEventListener("click", runBuild);
  $("#run-tool").addEventListener("click", runTool);
  $("#refresh-providers").addEventListener("click", () => loadProviders().catch((e) => toast(e.message, true)));
  $("#provider-select").addEventListener("change", (event) => loadModels(event.target.value));
  $("#activate-model").addEventListener("click", activateModel);
  $("#provider-cards").addEventListener("submit", saveProviderKey);

  $$(".mode-button").forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.mode ?? button.dataset.toolMode));
  });
}

async function init() {
  bindEvents();
  syncModeButtons();
  await Promise.allSettled([checkHealth(), loadSystem(), loadHybrid(), loadProviders()]);
}

init();
