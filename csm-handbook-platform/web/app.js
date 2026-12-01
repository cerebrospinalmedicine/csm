const STORAGE_KEY = "csm_handbook_progress_v1";

const state = {
  activeView: "orientation",
  activePhaseId: null,
  tenetFilter: "all",
  paceTrack: "all",
  refQuery: "",
  refType: "all",
  data: {
    manifest: null,
    references: [],
    curriculum: { phases: [], units: [] },
    audit: { items: [] },
    codeMapping: { fields: [], crossFieldInteractions: [], threeDisciplineRules: [] },
    orientation: null,
    figures: { figures: [] }
  },
  progress: {
    completedAssignments: {},
    completedTasks: {},
    auditNotes: {},
    auditCanCompress: {}
  }
};

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      state.progress = {
        completedAssignments: parsed.completedAssignments || {},
        completedTasks: parsed.completedTasks || {},
        auditNotes: parsed.auditNotes || {},
        auditCanCompress: parsed.auditCanCompress || {}
      };
    }
  } catch {}
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
  } catch {}
  updateProgressRibbon();
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}`);
  return res.json();
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getRefById(refId) {
  return state.data.references.find((r) => r.id === refId) || null;
}

function getUnitById(unitId) {
  return state.data.curriculum.units.find((u) => u.id === unitId) || null;
}

function getVisibleAssignmentsForUnit(unit) {
  return (unit.assignments || []).filter((a) => {
    if (state.paceTrack === "one_hour_core" && a.track === "two_hour_optional") return false;
    return true;
  });
}

function isGroupOrAssignmentComplete(assignments) {
  const groups = new Map();
  let completedUnits = 0;
  let totalUnits = 0;
  for (const a of assignments) {
    if (a.alternativeGroupId) {
      if (!groups.has(a.alternativeGroupId)) groups.set(a.alternativeGroupId, []);
      groups.get(a.alternativeGroupId).push(a);
    } else {
      totalUnits += 1;
      if (state.progress.completedAssignments[a.id]) completedUnits += 1;
    }
  }
  for (const groupItems of groups.values()) {
    totalUnits += 1;
    if (groupItems.some((item) => state.progress.completedAssignments[item.id])) completedUnits += 1;
  }
  return { completedUnits, totalUnits };
}

function updateProgressRibbon() {
  let doneAssignments = 0, totalAssignments = 0, doneTasks = 0, totalTasks = 0;
  for (const unit of state.data.curriculum.units || []) {
    const counts = isGroupOrAssignmentComplete(getVisibleAssignmentsForUnit(unit));
    doneAssignments += counts.completedUnits;
    totalAssignments += counts.totalUnits;
    for (const task of unit.practiceTasks || []) {
      totalTasks += 1;
      if (state.progress.completedTasks[task.id]) doneTasks += 1;
    }
  }
  const assignEl = document.getElementById("progress-readout");
  const taskEl = document.getElementById("task-readout");
  if (assignEl) assignEl.textContent = `${doneAssignments} / ${totalAssignments}`;
  if (taskEl) taskEl.textContent = `${doneTasks} / ${totalTasks}`;
}

function renderHeaderAndManifest() {
  const m = state.data.manifest;
  if (!m) return;
  document.getElementById("handbook-title").textContent = m.handbookTitle;
  document.getElementById("handbook-subtitle").textContent = m.handbookSubtitle;
  document.getElementById("version-badges").innerHTML = `
    <span class="badge">Handbook v${escapeHtml(m.handbookVersion)}</span>
    <span class="badge badge-ok">Codebook ${escapeHtml(m.codebookVersion)}</span>
    <span class="badge">${escapeHtml(m.paceDefaults.totalPlanWeeks)} Weeks (${escapeHtml(m.paceDefaults.dailyHoursMin)}–${escapeHtml(m.paceDefaults.dailyHoursMax)}h/day)</span>
  `;
}

function renderOrientation() {
  const o = state.data.orientation;
  if (!o) return;
  const filteredTenets = (o.tenets || []).filter((t) => {
    if (state.tenetFilter === "all") return true;
    if (state.tenetFilter === "carried_contradiction") return Boolean(t.carriedContradiction);
    return t.epistemicTag === state.tenetFilter;
  });
  document.getElementById("tenets-grid").innerHTML = filteredTenets.map((t) => {
    const tagBadge = t.epistemicTag === "SPECULATIVE" || t.epistemicTag === "HEURISTIC-CONSTRUCT"
      ? `<span class="badge badge-warn">[${escapeHtml(t.epistemicTag)}]</span>`
      : `<span class="badge">${escapeHtml(t.epistemicTag)}</span>`;
    const contradictionHtml = t.carriedContradiction
      ? `<p class="muted-note"><strong>Carried contradiction:</strong> ${escapeHtml(t.carriedContradiction)}</p>`
      : "";
    return `
      <article class="panel-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
          <h3 style="margin:0;">Tenet ${escapeHtml(t.order)}. ${escapeHtml(t.title)}</h3>
          ${tagBadge}
        </div>
        <p><strong>Plain meaning:</strong> ${escapeHtml(t.plainStatement)}</p>
        <p class="muted-note"><strong>Confidence:</strong> ${escapeHtml(t.confidenceLabel)} — ${escapeHtml(t.confidenceReason)}</p>
        ${contradictionHtml}
      </article>
    `;
  }).join("");

  document.getElementById("domains-list").innerHTML = (o.domains || [])
    .map((d) => `<li><strong>${escapeHtml(d.name)}:</strong> ${escapeHtml(d.description)}</li>`).join("");
  document.getElementById("gates-list").innerHTML = (o.pathologyGates || [])
    .map((g) => `<li><strong>${escapeHtml(g.name)}:</strong> ${escapeHtml(g.description)}</li>`).join("");
  document.getElementById("thirty-days-list").innerHTML = (o.firstThirtyDays || [])
    .map((step) => `<li><strong>${escapeHtml(step.window)}:</strong> ${escapeHtml(step.action)}</li>`).join("");

  const wc = o.workedCase;
  if (wc) {
    document.getElementById("worked-case-card").innerHTML = `
      <h3>Worked Case Comparison (${escapeHtml(wc.sourceChapter)})</h3>
      <p><strong>Case:</strong> ${escapeHtml(wc.patientSummary)}</p>
      <p><strong>Year 1 stance:</strong> ${escapeHtml(wc.year1Narrative)}</p>
      <p><strong>Year 4 multiaxial code:</strong></p>
      <div class="code-chip-string">${escapeHtml(wc.year4CodeString)}</div>
      <ul class="structured-list mt-med">
        ${(wc.tokenBreakdown || []).map((tok) => `<li><code>${escapeHtml(tok.token)}</code> — ${escapeHtml(tok.meaning)}</li>`).join("")}
      </ul>
    `;
  }
}

function renderCurriculum() {
  const phases = state.data.curriculum.phases || [];
  if (!state.activePhaseId && phases.length > 0) state.activePhaseId = phases[0].id;
  document.getElementById("phase-tabs").innerHTML = phases.map((p) =>
    `<button type="button" class="phase-tab ${p.id === state.activePhaseId ? "is-active" : ""}" data-phase-id="${escapeHtml(p.id)}">${escapeHtml(p.label)}: ${escapeHtml(p.title)}</button>`
  ).join("");

  const currentPhase = phases.find((p) => p.id === state.activePhaseId) || phases[0];
  if (currentPhase) {
    const bufferText = currentPhase.bufferBlock
      ? `Includes ${currentPhase.bufferBlock.weeks}-week self-test &amp; review block (weeks ${currentPhase.bufferBlock.weekRange.start}–${currentPhase.bufferBlock.weekRange.end}).`
      : "No separate buffer block; capstone runs inside Quarter 4 (weeks 197–204).";
    document.getElementById("phase-overview").innerHTML = `
      <div class="panel-card">
        <h3 style="margin:0 0 6px;">${escapeHtml(currentPhase.label)} — ${escapeHtml(currentPhase.title)}</h3>
        <p style="margin:0 0 6px;"><strong>Theme:</strong> ${escapeHtml(currentPhase.theme)}</p>
        <p style="margin:0 0 6px;"><strong>End-of-year target:</strong> ${escapeHtml(currentPhase.endOfYearOutcome)}</p>
        <p class="muted-note" style="margin:0;">${bufferText}</p>
      </div>
    `;
  }

  const units = (state.data.curriculum.units || []).filter((u) => u.phaseId === state.activePhaseId);
  document.getElementById("units-container").innerHTML = units.map((unit) => {
    const visibleAssigns = getVisibleAssignmentsForUnit(unit);
    const nonSkipBadge = unit.nonSkippable ? `<span class="badge badge-warn">Non-skippable block</span>` : "";
    const assignHtml = visibleAssigns.map((a) => {
      const ref = getRefById(a.refId);
      const refCitation = ref ? `${ref.authors} (${ref.year ?? "n.d."}). <em>${escapeHtml(ref.title)}</em>.` : escapeHtml(a.refId);
      const checked = Boolean(state.progress.completedAssignments[a.id]);
      const trackTag = a.track === "alternative" ? `<span class="badge">Choose-one option (${escapeHtml(a.alternativeGroupId)})</span>`
        : a.track === "two_hour_optional" ? `<span class="badge badge-warn">2h/day optional</span>`
        : a.track === "reconnaissance" ? `<span class="badge">Companion reconnaissance</span>` : "";
      return `
        <div class="assignment-row">
          <label class="checkbox-label">
            <input type="checkbox" class="assign-checkbox" data-assign-id="${escapeHtml(a.id)}" ${checked ? "checked" : ""} />
            <div>
              <div>${refCitation} ${trackTag}</div>
              <div class="muted-note">Weeks ${escapeHtml(a.weekRange.start)}–${escapeHtml(a.weekRange.end)} — ${escapeHtml(a.scope)}</div>
            </div>
          </label>
        </div>
      `;
    }).join("");

    const tasksHtml = (unit.practiceTasks || []).map((t) => {
      const checked = Boolean(state.progress.completedTasks[t.id]);
      return `
        <div class="assignment-row">
          <label class="checkbox-label">
            <input type="checkbox" class="task-checkbox" data-task-id="${escapeHtml(t.id)}" ${checked ? "checked" : ""} />
            <div>
              <div><strong>Practice task:</strong> ${escapeHtml(t.title)}</div>
              <div class="muted-note">${escapeHtml(t.description)}</div>
            </div>
          </label>
        </div>
      `;
    }).join("");

    return `
      <article class="unit-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <h3 style="margin:0;">${escapeHtml(unit.label)}: ${escapeHtml(unit.title)}</h3>
          <div style="display:flex;gap:8px;align-items:center;">
            <span class="badge">Weeks ${escapeHtml(unit.weekRange.start)}–${escapeHtml(unit.weekRange.end)}</span>
            ${nonSkipBadge}
          </div>
        </div>
        <div class="mt-med">${assignHtml}</div>
        ${tasksHtml ? `<div class="mt-med">${tasksHtml}</div>` : ""}
      </article>
    `;
  }).join("");
}

function renderCodeExplorer() {
  const cm = state.data.codeMapping;
  if (!cm) return;
  document.getElementById("discipline-rules-box").innerHTML = `
    <h3 style="margin:0 0 8px;">Three Non-Negotiable Rules of Coding Discipline</h3>
    <ol class="ordered-list">${(cm.threeDisciplineRules || []).map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ol>
  `;
  document.getElementById("code-fields-grid").innerHTML = (cm.fields || []).map((f) => {
    const unitNames = (f.equippingUnitIds || []).map((uId) => getUnitById(uId)?.title || uId).join("; ");
    const errorsList = (f.characteristicErrors || []).map((e) => `<li>${escapeHtml(e)}</li>`).join("");
    return `
      <article class="panel-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <h3 style="margin:0;"><code>${escapeHtml(f.code)}</code> — ${escapeHtml(f.name)}</h3>
          <span class="badge">${escapeHtml(f.role)}</span>
        </div>
        <p>${escapeHtml(f.plainDefinition)}</p>
        <p class="muted-note"><strong>Equipping blocks:</strong> ${escapeHtml(unitNames || f.equippingSummary)}</p>
        <p class="muted-note"><strong>Interactions:</strong> ${escapeHtml(f.dependencyNote)}</p>
        ${errorsList ? `<div class="muted-note"><strong>Common coding errors:</strong><ul class="structured-list">${errorsList}</ul></div>` : ""}
      </article>
    `;
  }).join("");
  document.getElementById("interactions-box").innerHTML = `
    <h3 style="margin:0 0 8px;">Cross-Field Interactions</h3>
    <ul class="structured-list">${(cm.crossFieldInteractions || []).map((ix) => `<li><strong>${escapeHtml(ix.title)}:</strong> ${escapeHtml(ix.explanation)}</li>`).join("")}</ul>
  `;
}

function renderAudit() {
  const audit = state.data.audit;
  if (!audit) return;
  document.getElementById("audit-instructions").innerHTML = `<p style="margin:0;"><strong>How to take this audit:</strong> ${escapeHtml(audit.instructions)}</p>`;
  document.getElementById("audit-items-list").innerHTML = (audit.items || []).map((item) => {
    const noteVal = state.progress.auditNotes[item.id] || "";
    const compressChecked = Boolean(state.progress.auditCanCompress[item.id]);
    const compressControl = item.canCompressYear1Unit
      ? `<label class="checkbox-label mt-med"><input type="checkbox" class="audit-compress-cb" data-audit-id="${escapeHtml(item.id)}" ${compressChecked ? "checked" : ""} /><span>Mark Year 1 block eligible for 1-week compression after passing</span></label>`
      : `<p class="muted-note mt-med">${escapeHtml(item.nonSkippableNote || "Full study required.")}</p>`;
    return `
      <article class="audit-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <h3 style="margin:0;">Q${escapeHtml(item.order)}. ${escapeHtml(item.domain)}</h3>
          <span class="badge">${item.canCompressYear1Unit ? "Compressible Y1 block" : "Full study / non-skippable"}</span>
        </div>
        <p>${escapeHtml(item.question)}</p>
        <p class="muted-note"><strong>Remediation pointer:</strong> ${escapeHtml(item.remediationText)}</p>
        <textarea rows="3" class="search-input audit-textarea" style="width:100%;" data-audit-id="${escapeHtml(item.id)}" placeholder="Write your one-paragraph answer from memory here…">${escapeHtml(noteVal)}</textarea>
        ${compressControl}
      </article>
    `;
  }).join("");
}

function renderReferences() {
  const q = state.refQuery.trim().toLowerCase();
  const filtered = (state.data.references || []).filter((r) => {
    if (state.refType !== "all" && r.type !== state.refType) return false;
    if (!q) return true;
    return `${r.authors} ${r.year ?? ""} ${r.title} ${r.venue ?? ""} ${r.doi ?? ""}`.toLowerCase().includes(q);
  });
  document.getElementById("ref-count-readout").textContent = `Showing ${filtered.length} of ${state.data.references.length}`;
  document.getElementById("references-list").innerHTML = filtered.map((r) => {
    const doiLink = r.doi ? `<div><a href="https://doi.org/${escapeHtml(r.doi)}" target="_blank" rel="noopener noreferrer">doi:${escapeHtml(r.doi)}</a></div>` : "";
    const venuePart = r.venue ? ` <em>${escapeHtml(r.venue)}</em>.` : "";
    const volPart = r.volume ? ` ${escapeHtml(r.volume)}${r.issue ? `(${escapeHtml(r.issue)})` : ""}${r.pagesOrArticle ? `, ${escapeHtml(r.pagesOrArticle)}` : ""}.` : "";
    return `
      <article class="ref-card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
          <div><strong>${escapeHtml(r.authors)}</strong> (${escapeHtml(r.year ?? "n.d.")}). ${escapeHtml(r.title)}.${venuePart}${volPart}</div>
          <span class="badge">${escapeHtml(r.type)}</span>
        </div>
        ${doiLink}
      </article>
    `;
  }).join("");
}

function renderFigures() {
  document.getElementById("figures-grid").innerHTML = (state.data.figures.figures || []).map((fig) => `
    <article class="panel-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <h3 style="margin:0;">${escapeHtml(fig.code)}: ${escapeHtml(fig.title)}</h3>
        <span class="badge badge-warn">${escapeHtml(fig.status)}</span>
      </div>
      <p class="muted-note"><strong>Source:</strong> ${escapeHtml(fig.chapterRef)} (${escapeHtml(fig.type)})</p>
      <p>${escapeHtml(fig.specification)}</p>
      <p class="muted-note"><strong>Caption:</strong> ${escapeHtml(fig.caption)}</p>
    </article>
  `).join("");
}

function bindEvents() {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.view;
      state.activeView = view;
      document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      document.querySelectorAll(".view-section").forEach((sec) => sec.classList.toggle("is-visible", sec.id === `view-${view}`));
    });
  });
  document.querySelectorAll("[data-tenet-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tenetFilter = btn.dataset.tenetFilter;
      document.querySelectorAll("[data-tenet-filter]").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderOrientation();
    });
  });
  document.getElementById("phase-tabs").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-phase-id]");
    if (!tab) return;
    state.activePhaseId = tab.dataset.phaseId;
    renderCurriculum();
  });
  document.getElementById("units-container").addEventListener("change", (e) => {
    const assignCb = e.target.closest(".assign-checkbox");
    if (assignCb) { state.progress.completedAssignments[assignCb.dataset.assignId] = assignCb.checked; saveProgress(); return; }
    const taskCb = e.target.closest(".task-checkbox");
    if (taskCb) { state.progress.completedTasks[taskCb.dataset.taskId] = taskCb.checked; saveProgress(); }
  });
  document.getElementById("pace-select").addEventListener("change", (e) => {
    state.paceTrack = e.target.value; renderCurriculum(); updateProgressRibbon();
  });
  document.getElementById("audit-items-list").addEventListener("input", (e) => {
    const ta = e.target.closest(".audit-textarea");
    if (ta) { state.progress.auditNotes[ta.dataset.auditId] = ta.value; saveProgress(); }
  });
  document.getElementById("audit-items-list").addEventListener("change", (e) => {
    const cb = e.target.closest(".audit-compress-cb");
    if (cb) { state.progress.auditCanCompress[cb.dataset.auditId] = cb.checked; saveProgress(); }
  });
  document.getElementById("ref-search-input").addEventListener("input", (e) => { state.refQuery = e.target.value; renderReferences(); });
  document.getElementById("ref-type-select").addEventListener("change", (e) => { state.refType = e.target.value; renderReferences(); });
  document.getElementById("export-progress-btn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state.progress, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "csm-handbook-progress.json"; a.click(); URL.revokeObjectURL(url);
  });
  document.getElementById("import-progress-trigger").addEventListener("click", () => document.getElementById("import-progress-file").click());
  document.getElementById("import-progress-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = JSON.parse(await file.text());
      if (imported && typeof imported === "object") {
        state.progress = {
          completedAssignments: imported.completedAssignments || {},
          completedTasks: imported.completedTasks || {},
          auditNotes: imported.auditNotes || {},
          auditCanCompress: imported.auditCanCompress || {}
        };
        saveProgress(); renderCurriculum(); renderAudit();
      }
    } catch {
      const banner = document.getElementById("status-banner");
      banner.textContent = "Could not import that file—please select a valid csm-handbook-progress.json backup.";
      banner.hidden = false;
    }
  });
}

async function init() {
  loadProgress();
  bindEvents();
  try {
    const [manifest, references, curriculum, audit, codeMapping, orientation, figures] = await Promise.all([
      fetchJson("../content/manifest.json"),
      fetchJson("../content/references.json"),
      fetchJson("../content/curriculum.json"),
      fetchJson("../content/prerequisite-audit.json"),
      fetchJson("../content/code-mapping.json"),
      fetchJson("../content/orientation.json"),
      fetchJson("../content/figures.json")
    ]);
    state.data = { manifest, references, curriculum, audit, codeMapping, orientation, figures };
    renderHeaderAndManifest(); renderOrientation(); renderCurriculum(); renderCodeExplorer(); renderAudit(); renderReferences(); renderFigures(); updateProgressRibbon();
  } catch {
    const banner = document.getElementById("status-banner");
    banner.textContent = "Note: Opening HTML files directly from disk may restrict local JSON loading in some browsers; once uploaded to GitHub Pages (or served via a local web server), all JSON data loads automatically.";
    banner.hidden = false;
  }
}

init();
