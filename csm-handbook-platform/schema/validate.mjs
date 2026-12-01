import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function readJson(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const raw = fs.readFileSync(fullPath, "utf8");
  return JSON.parse(raw);
}

function fail(errors) {
  console.error("\nValidation FAILED with the following issues:\n");
  for (const err of errors) {
    console.error(` - ${err}`);
  }
  process.exit(1);
}

const errors = [];

const manifest = readJson("content/manifest.json");
const references = readJson("content/references.json");
const curriculum = readJson("content/curriculum.json");
const audit = readJson("content/prerequisite-audit.json");
const codeMapping = readJson("content/code-mapping.json");
const figuresData = readJson("content/figures.json");
const termRulesData = readJson("content/terminology-rules.json");

const allIds = new Map();
function registerId(id, sourceLabel) {
  if (!id || typeof id !== "string") {
    errors.push(`Missing or invalid ID in ${sourceLabel}`);
    return;
  }
  if (!/^[a-z0-9_]+$/.test(id)) {
    errors.push(`ID "${id}" in ${sourceLabel} must use lowercase snake_case only.`);
  }
  if (allIds.has(id)) {
    errors.push(`Duplicate ID "${id}" found in ${sourceLabel} (already used in ${allIds.get(id)}).`);
  } else {
    allIds.set(id, sourceLabel);
  }
}

const refIds = new Set();
for (const ref of references) {
  registerId(ref.id, "references.json");
  refIds.add(ref.id);
  if (ref.doi && !/^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/.test(ref.doi)) {
    errors.push(`Malformed DOI "${ref.doi}" in reference "${ref.id}".`);
  }
}

const phaseIds = new Set();
for (const phase of curriculum.phases || []) {
  registerId(phase.id, "curriculum.json (phase)");
  phaseIds.add(phase.id);
}

const unitIds = new Set();
const altGroupsByUnit = new Map();

for (const unit of curriculum.units || []) {
  registerId(unit.id, "curriculum.json (unit)");
  unitIds.add(unit.id);

  if (!phaseIds.has(unit.phaseId)) {
    errors.push(`Unit "${unit.id}" references unknown phaseId "${unit.phaseId}".`);
  }
  if (unit.weekRange && unit.weekRange.start > unit.weekRange.end) {
    errors.push(`Unit "${unit.id}" has weekRange start (${unit.weekRange.start}) > end (${unit.weekRange.end}).`);
  }

  for (const assign of unit.assignments || []) {
    registerId(assign.id, `curriculum.json (assignment in ${unit.id})`);
    if (!refIds.has(assign.refId)) {
      errors.push(`Assignment "${assign.id}" references unknown refId "${assign.refId}".`);
    }
    if (assign.track === "alternative") {
      if (!assign.alternativeGroupId) {
        errors.push(`Alternative assignment "${assign.id}" is missing alternativeGroupId.`);
      } else {
        const key = `${unit.id}::${assign.alternativeGroupId}`;
        altGroupsByUnit.set(key, (altGroupsByUnit.get(key) || 0) + 1);
      }
    }
  }

  for (const task of unit.practiceTasks || []) {
    registerId(task.id, `curriculum.json (practiceTask in ${unit.id})`);
  }
}

for (const [key, count] of altGroupsByUnit.entries()) {
  if (count < 2) {
    errors.push(`Alternative group "${key}" has only ${count} option; expected at least 2 paired options.`);
  }
}

for (const item of audit.items || []) {
  registerId(item.id, "prerequisite-audit.json");
  if (item.remediationUnitId && !unitIds.has(item.remediationUnitId)) {
    errors.push(`Audit item "${item.id}" points to unknown remediationUnitId "${item.remediationUnitId}".`);
  }
  for (const rId of item.remediationRefIds || []) {
    if (!refIds.has(rId)) {
      errors.push(`Audit item "${item.id}" points to unknown remediationRefId "${rId}".`);
    }
  }
}

const fieldIds = new Set();
for (const block of codeMapping.auxiliaryBlocks || []) {
  registerId(block.id, "code-mapping.json (auxiliaryBlock)");
  fieldIds.add(block.id);
}
for (const field of codeMapping.fields || []) {
  registerId(field.id, "code-mapping.json (field)");
  fieldIds.add(field.id);
  for (const uId of field.equippingUnitIds || []) {
    if (!unitIds.has(uId)) {
      errors.push(`Code field "${field.id}" points to unknown equippingUnitId "${uId}".`);
    }
  }
}
for (const field of codeMapping.fields || []) {
  for (const depId of field.dependsOnFieldIds || []) {
    if (!fieldIds.has(depId)) {
      errors.push(`Code field "${field.id}" has dependency on unknown fieldId "${depId}".`);
    }
  }
}

for (const fig of figuresData.figures || []) {
  registerId(fig.id, "figures.json");
}

const rules = termRulesData.rules || [];
function scanStrings(value, pathLabel) {
  if (typeof value === "string") {
    const lower = value.toLowerCase();
    for (const rule of rules) {
      for (const pat of rule.prohibitedPatterns || []) {
        const patLower = pat.toLowerCase();
        if (lower.includes(patLower)) {
          const isTeachingContext =
            pathLabel.startsWith("code-mapping.json") ||
            pathLabel.startsWith("terminology-rules.json") ||
            pathLabel.includes("characteristicErrors") ||
            pathLabel.includes("endOfYearOutcome") ||
            pathLabel.includes("practiceTasks") ||
            pathLabel.includes(".scope") ||
            pathLabel.includes("prerequisite-audit.json");
          if (!isTeachingContext) {
            errors.push(
              `Prohibited term "${pat}" (${rule.id}) found at ${pathLabel}: "${value.slice(0, 90)}"`
            );
          }
        }
      }
    }
  } else if (Array.isArray(value)) {
    value.forEach((v, idx) => scanStrings(v, `${pathLabel}[${idx}]`));
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      scanStrings(v, `${pathLabel}.${k}`);
    }
  }
}

scanStrings(curriculum, "curriculum.json");
scanStrings(audit, "prerequisite-audit.json");
scanStrings(codeMapping, "code-mapping.json");

if (errors.length > 0) {
  fail(errors);
}

const totalAssignments = (curriculum.units || []).reduce(
  (sum, u) => sum + (u.assignments || []).length,
  0
);
const totalTasks = (curriculum.units || []).reduce(
  (sum, u) => sum + (u.practiceTasks || []).length,
  0
);
const refs2023Plus = references.filter((r) => typeof r.year === "number" && r.year >= 2023).length;

console.log("CSM Content Validation PASSED.");
console.log(`- Handbook: ${manifest.handbookTitle} v${manifest.handbookVersion} (Codebook: ${manifest.codebookVersion})`);
console.log(`- References: ${references.length} total records (${refs2023Plus} dated 2023 or later)`);
console.log(`- Curriculum: ${(curriculum.phases || []).length} phases, ${(curriculum.units || []).length} units, ${totalAssignments} assignments, ${totalTasks} practice tasks`);
console.log(`- Prerequisite Audit: ${(audit.items || []).length} items`);
console.log(`- Code Mapping: ${(codeMapping.fields || []).length} fields, ${(codeMapping.crossFieldInteractions || []).length} cross-field interactions`);
console.log(`- Figures: ${(figuresData.figures || []).length} entries`);
