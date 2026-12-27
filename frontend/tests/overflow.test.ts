import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// All feedback in this file is synthetic: invented for the tests, not from residents.

const FRONTEND = fileURLToPath(new URL("..", import.meta.url));
const REPO = path.join(FRONTEND, "..");
const OVERFLOW = path.join(FRONTEND, "lib/overflow.ts");

// Imported inside each test so a missing helper fails only the tests that need it
const helper = () => import("../lib/overflow.ts");

// --- Loading components. Node strips types but can't read JSX or the "@/" alias,
// so this compiles the project's files with the TypeScript it already has.

type Modules = Map<string, unknown>;

function load(file: string, modules: Modules): unknown {
  if (modules.has(file)) return modules.get(file);
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = { exports: {} as unknown };
  modules.set(file, loaded.exports);
  const fromPackage = createRequire(file);
  const resolve = (name: string): unknown => {
    if (!name.startsWith("@/") && !name.startsWith(".")) return fromPackage(name);
    const base = name.startsWith("@/") ? path.join(FRONTEND, name.slice(2)) : path.resolve(path.dirname(file), name);
    const found = [base, `${base}.ts`, `${base}.tsx`].find((candidate) => /\.tsx?$/.test(candidate) && existsSync(candidate));
    assert.ok(found, `${file} imports ${name}, which does not exist`);
    return load(found, modules);
  };
  compileFunction(compiled, ["require", "module", "exports"], { filename: file })(resolve, loaded, loaded.exports);
  modules.set(file, loaded.exports);
  return loaded.exports;
}

function render(file: string, name: string, props: object, modules: Modules = new Map()): string {
  const components = load(path.join(FRONTEND, file), modules) as Record<string, ComponentType<object>>;
  return renderToStaticMarkup(createElement(components[name], props));
}

// A stand-in helper that always shows one item, whatever the limit. A component
// that still does its own slicing or counting won't match what it returns.
const showsOnlyOne = (): Modules =>
  new Map([
    [OVERFLOW, { splitOverflow: (items: readonly unknown[]) => ({ shown: items.slice(0, 1), hidden: items.slice(1) }) }],
  ]);

const IMPACTS_COLUMN = 3;

function impactsCell(impacts: string[] | null, modules?: Modules): string {
  const feedback = {
    feedback_id: "synthetic-1",
    timestamp_submitted: null,
    timestamp_processed: null,
    permit_type: null,
    category: null,
    subcategory: null,
    issue_description: "Synthetic comment",
    ai_summary: null,
    sentiment_score: null,
    urgency_level: null,
    status: "New",
    feedback_source: "synthetic",
    department_predicted: null,
    impact_type: impacts,
    language: null,
    followup_opt_in: null,
    user_contact_info: null,
    config_version: null,
  };
  const row = render("components/table/FeedbackRow.tsx", "FeedbackRow", { feedback, expanded: false, onToggle: () => {} }, modules);
  return row.match(/<td.*?<\/td>/g)?.[IMPACTS_COLUMN] ?? "";
}

function categoryList(categories: string[], compact: boolean, modules?: Modules): string {
  const response = {
    message: "Synthetic message",
    text_content: "Synthetic comment",
    classified_feedback: {
      text: "Synthetic comment",
      sentiment: "neutral",
      category_map: Object.fromEntries(categories.map((category) => [category, []])),
    },
  };
  const card = render("components/upload/UploadResultCard.tsx", "UploadResultCard", { response, index: 0, compact }, modules);
  return card.match(/<ul.*<\/ul>/)?.[0] ?? "";
}

// The markup as it was before splitOverflow
const impactBadge = (text: string) =>
  `<span class="font-ui inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap px-2 py-0.5 text-xs bg-slate-100 text-slate-700 border-slate-200 whitespace-normal">${text}</span>`;
const moreImpacts = (count: number, title: string) =>
  `<span class="text-xs font-medium text-slate-600" title="${title}">+${count}<span class="sr-only"> more</span></span>`;
const impactsMarkup = (content: string) =>
  `<td class="hidden px-4 py-3 text-center lg:table-cell"><div class="flex flex-wrap justify-center gap-1">${content}</div></td>`;
const categoryItem = (text: string, size: string) =>
  `<li class="space-y-2"><span class="w-full flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 text-left font-semibold text-[#065f46] ${size}">${text}</span></li>`;
const compactItem = (text: string) => categoryItem(text, "px-3 py-1.5 text-xs");
const fullItem = (text: string) => categoryItem(text, "px-4 py-2.5 text-sm");
const moreCategories = (count: number) => `<li class="px-2 text-xs text-slate-600">+${count} more</li>`;
const categoriesMarkup = (content: string) => `<ul class="space-y-2">${content}</ul>`;

// --- Criterion 1

test("splitOverflow shows the first `limit` items and hides the rest, both in the original order", async () => {
  const { splitOverflow } = await helper();
  assert.deepEqual(splitOverflow(["d", "a", "c", "b", "e"], 2), { shown: ["d", "a"], hidden: ["c", "b", "e"] });
  assert.deepEqual(splitOverflow(["d", "a", "c", "b"], 3), { shown: ["d", "a", "c"], hidden: ["b"] });
  assert.deepEqual(splitOverflow(["d", "a"], 0), { shown: [], hidden: ["d", "a"] });
});

// --- Criterion 2

test("splitOverflow hides nothing when there are no more than `limit` items", async () => {
  const { splitOverflow } = await helper();
  assert.deepEqual(splitOverflow(["b", "a"], 2), { shown: ["b", "a"], hidden: [] });
  assert.deepEqual(splitOverflow(["b"], 2), { shown: ["b"], hidden: [] });
});

test("splitOverflow gives two empty lists for an empty list", async () => {
  const { splitOverflow } = await helper();
  assert.deepEqual(splitOverflow([], 2), { shown: [], hidden: [] });
});

// --- Criterion 3

test("splitOverflow works on a readonly array of any type and leaves its input unchanged", async () => {
  const { splitOverflow } = await helper();
  const first = { id: 1 };
  const second = { id: 2 };
  const objects: readonly { id: number }[] = Object.freeze([first, second]);
  const split: { shown: readonly { id: number }[]; hidden: readonly { id: number }[] } = splitOverflow(objects, 1);
  assert.equal(split.shown[0], first);
  assert.equal(split.hidden[0], second);
  assert.deepEqual(objects, [{ id: 1 }, { id: 2 }]);

  const pairs: readonly (readonly [string, number])[] = Object.freeze([["a", 1], ["b", 2]] as const);
  assert.deepEqual(splitOverflow(pairs, 1), { shown: [["a", 1]], hidden: [["b", 2]] });

  const unfrozen = [3, 1, 2];
  splitOverflow(unfrozen, 1);
  assert.deepEqual(unfrozen, [3, 1, 2]);
});

// --- Criterion 4

test("FeedbackRow takes its shown impacts, hidden count and hidden names from splitOverflow", () => {
  assert.equal(
    impactsCell(["Cost", "Delay", "Safety", "Access"], showsOnlyOne()),
    impactsMarkup(impactBadge("Cost") + moreImpacts(3, "Delay, Safety, Access")),
  );
});

test("UploadResultCard takes its compact categories and hidden count from splitOverflow", () => {
  assert.equal(
    categoryList(["Fees", "Forms", "Staff", "Website"], true, showsOnlyOne()),
    categoriesMarkup(compactItem("Fees") + moreCategories(3)),
  );
});

test("FeedbackRow renders the same impacts markup as before", () => {
  const none = impactsMarkup('<span class="text-xs text-slate-600">None</span>');
  assert.equal(impactsCell(null), none);
  assert.equal(impactsCell([]), none);
  assert.equal(impactsCell(["Cost"]), impactsMarkup(impactBadge("Cost")));
  assert.equal(impactsCell(["Cost", "Delay"]), impactsMarkup(impactBadge("Cost") + impactBadge("Delay")));
  assert.equal(
    impactsCell(["Cost", "Delay", "Safety", "Access"]),
    impactsMarkup(impactBadge("Cost") + impactBadge("Delay") + moreImpacts(2, "Safety, Access")),
  );
});

test("UploadResultCard renders the same categories markup as before", () => {
  assert.equal(categoryList([], true), categoriesMarkup(""));
  assert.equal(categoryList(["Fees", "Forms"], true), categoriesMarkup(compactItem("Fees") + compactItem("Forms")));
  assert.equal(
    categoryList(["Fees", "Forms", "Staff"], true),
    categoriesMarkup(compactItem("Fees") + compactItem("Forms") + moreCategories(1)),
  );
  assert.equal(
    categoryList(["Fees", "Forms", "Staff"], false),
    categoriesMarkup(fullItem("Fees") + fullItem("Forms") + fullItem("Staff")),
  );
});

// --- Criterion 5

const NPM_TEST = /\bnpm (run )?test\b/;

test("npm test runs Node's built-in runner with no test dependency", () => {
  const manifest = JSON.parse(readFileSync(path.join(FRONTEND, "package.json"), "utf8"));
  assert.match(manifest.scripts.test ?? "", /^node (.* )?--test\b/);
  const installed = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
  const runners = installed.filter((name) => /^(jest|vitest|mocha|ava|tsx|ts-node|jsdom|@testing-library\/.*|@swc-node\/.*)$/.test(name));
  assert.deepEqual(runners, []);
});

test("the frontend CI job keeps its name and runs npm test after the typecheck", () => {
  const workflow = readFileSync(path.join(REPO, ".github/workflows/ci.yml"), "utf8");
  const job = workflow.split(/^ {2}(?=[\w-]+:$)/m).find((block) => block.startsWith("frontend:")) ?? "";
  assert.match(job, /^ {4}name: Frontend typecheck and build$/m);
  const commands = [...job.matchAll(/^\s*(?:- )?run: (.+)$/gm)].map((match) => match[1]);
  const typecheck = commands.findIndex((command) => command.includes("npm run typecheck"));
  const tests = commands.findIndex((command) => NPM_TEST.test(command));
  assert.ok(typecheck >= 0, "the job no longer runs the typecheck");
  assert.ok(tests > typecheck, `npm test must come after the typecheck. The job runs: ${commands.join(" | ")}`);
});

test("CLAUDE.md and docs/README.md describe the front-end tests as they now are", () => {
  const checks = readFileSync(path.join(REPO, "CLAUDE.md"), "utf8").split("\n").find((line) => line.startsWith("cd frontend &&")) ?? "";
  assert.match(checks, NPM_TEST);
  const docs = readFileSync(path.join(REPO, "docs/README.md"), "utf8");
  assert.doesNotMatch(docs, /front.?end has no automated tests/i);
  assert.match(docs, /front.?end.*\btests?\b/i);
});
