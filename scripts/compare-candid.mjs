import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const localPath = join(root, "src/backend/dist/backend.did");
const livePath = join(root, "docs/live-reference/backend.did");
const outPath = join(root, "docs/live-reference/method-diff.md");

function stripComments(source) {
  return source.replace(/\/\/.*$/gm, "");
}

function typeBlocks(source) {
  const text = stripComments(source);
  const blocks = new Map();
  const pattern = /type\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*/g;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const name = match[1];
    let depth = 0;
    let index = pattern.lastIndex;
    let inString = false;
    for (; index < text.length; index += 1) {
      const char = text[index];
      if (char === '"') inString = !inString;
      if (inString) continue;
      if (char === "{") depth += 1;
      if (char === "}") depth -= 1;
      if (char === ";" && depth === 0) break;
    }
    blocks.set(name, text.slice(pattern.lastIndex, index).trim());
    pattern.lastIndex = index + 1;
  }
  return blocks;
}

function recordFields(block) {
  if (!block.startsWith("record")) return null;
  const body = block.slice(block.indexOf("{") + 1, block.lastIndexOf("}"));
  const fields = [];
  let depth = 0;
  let inString = false;
  let current = "";
  for (const char of body) {
    if (char === '"') inString = !inString;
    if (!inString) {
      if ("{[(".includes(char)) depth += 1;
      if ("}])".includes(char)) depth -= 1;
      if (char === ";" && depth === 0) {
        fields.push(current.trim());
        current = "";
        continue;
      }
    }
    current += char;
  }
  if (current.trim()) fields.push(current.trim());
  return fields
    .filter((field) => field.includes(":"))
    .map((field) => field.slice(0, field.indexOf(":")).trim())
    .sort();
}

function variantKeys(block) {
  if (!block.startsWith("variant")) return null;
  const body = block.slice(block.indexOf("{") + 1, block.lastIndexOf("}"));
  return [...new Set(body.match(/#[A-Za-z_][A-Za-z0-9_]*/g) ?? [])]
    .map((key) => key.slice(1))
    .sort();
}

function methods(path) {
  const source = readFileSync(path, "utf8");
  const found = [];
  for (const line of source.split("\n")) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\(/);
    if (match) found.push(match[1]);
  }
  return [...new Set(found)].sort();
}

function diffShape(local, live, shape) {
  const diffs = [];
  for (const [name, localKeys] of local) {
    if (localKeys === null) continue;
    const liveKeys = live.get(name);
    if (liveKeys === undefined || liveKeys === null) continue;
    const missing = liveKeys.filter((key) => !localKeys.includes(key));
    const extra = localKeys.filter((key) => !liveKeys.includes(key));
    if (missing.length > 0 || extra.length > 0) {
      diffs.push({ name, shape, missing, extra });
    }
  }
  return diffs;
}

const localSource = readFileSync(localPath, "utf8");
const liveSource = readFileSync(livePath, "utf8");
const localMethods = methods(localPath);
const liveMethods = methods(livePath);
const missing = liveMethods.filter((name) => !localMethods.includes(name));
const localOnly = localMethods.filter((name) => !liveMethods.includes(name));

const localTypes = typeBlocks(localSource);
const liveTypes = typeBlocks(liveSource);
const localRecords = new Map(
  [...localTypes].map(([name, block]) => [name, recordFields(block)]),
);
const liveRecords = new Map(
  [...liveTypes].map(([name, block]) => [name, recordFields(block)]),
);
const localVariants = new Map(
  [...localTypes].map(([name, block]) => [name, variantKeys(block)]),
);
const liveVariants = new Map(
  [...liveTypes].map(([name, block]) => [name, variantKeys(block)]),
);
const recordDiffs = diffShape(localRecords, liveRecords, "record");
const variantDiffs = diffShape(localVariants, liveVariants, "variant");

function listDiff(title, diffs) {
  if (diffs.length === 0) return [];
  return [
    `## ${title}`,
    "",
    ...diffs.flatMap(({ name, shape, missing: miss, extra }) => [
      `- \`${name}\` (${shape})`,
      ...(miss.length > 0 ? [`  - missing locally: ${miss.join(", ")}`] : []),
      ...(extra.length > 0 ? [`  - local only: ${extra.join(", ")}`] : []),
    ]),
    "",
  ];
}

const report = [
  "# Live method diff",
  "",
  "Generated from `src/backend/dist/backend.did` and `docs/live-reference/backend.did`.",
  "",
  `- Local methods: ${localMethods.length}`,
  `- Live methods: ${liveMethods.length}`,
  `- Missing locally: ${missing.length}`,
  `- Local-only: ${localOnly.length}`,
  `- Record field differences: ${recordDiffs.length}`,
  `- Variant key differences: ${variantDiffs.length}`,
  "",
  "## Missing locally",
  "",
  ...missing.map((name) => `- [ ] \`${name}\``),
  "",
  "## Local-only",
  "",
  ...localOnly.map((name) => `- [ ] \`${name}\` — decide keep, replace, or remove`),
  "",
  ...listDiff("Record field differences", recordDiffs),
  ...listDiff("Variant key differences", variantDiffs),
].join("\n");

writeFileSync(outPath, report);
console.log(
  `local=${localMethods.length} live=${liveMethods.length} missing=${missing.length} ` +
    `localOnly=${localOnly.length} records=${recordDiffs.length} variants=${variantDiffs.length} -> ${outPath}`,
);
