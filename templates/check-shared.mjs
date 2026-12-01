#!/usr/bin/env node
// Keeps the templates copy-friendly.
//
//   node templates/check-shared.mjs                       check (what CI runs)
//   node templates/check-shared.mjs --sync                rewrite the copies a template already has
//   node templates/check-shared.mjs --add <template> <file>...
//                                                         copy shared files into a template's src/lib
//
// 1. Every file in templates/_shared that a template carries in src/lib must be
//    byte-identical to the _shared one, so the copies cannot drift.
// 2. No file under a template's src may import from outside the template's
//    folder, so a `degit` of one folder runs on its own.
// 3. Every template has the MIT LICENSE file next to its package.json.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const templatesDir = dirname(fileURLToPath(import.meta.url));
const sharedDir = join(templatesDir, "_shared");
const args = process.argv.slice(2);
const sync = args.includes("--sync");
const addAt = args.indexOf("--add");

const sharedFiles = readdirSync(sharedDir).filter((name) => statSync(join(sharedDir, name)).isFile());

const templates = readdirSync(templatesDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_") && !entry.name.startsWith(".") && entry.name !== "node_modules")
  .map((entry) => join(templatesDir, entry.name))
  .filter((dir) => existsSync(join(dir, "package.json")));

if (addAt !== -1) {
  const [name, ...files] = args.slice(addAt + 1);
  const target = templates.find((dir) => dir.endsWith(`/${name}`));
  if (!target || files.length === 0) {
    console.error("usage: check-shared.mjs --add <template-folder> <shared-file>...");
    process.exit(2);
  }
  mkdirSync(join(target, "src", "lib"), { recursive: true });
  for (const file of files) {
    if (!sharedFiles.includes(file)) {
      console.error(`not a shared file: ${file}`);
      process.exit(2);
    }
    copyFileSync(join(sharedDir, file), join(target, "src", "lib", file));
    console.log(`added ${relative(templatesDir, join(target, "src", "lib", file))}`);
  }
  process.exit(0);
}

const problems = [];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

const IMPORT_PATTERNS = [/\bfrom\s+["']([^"']+)["']/g, /\bimport\s+["']([^"']+)["']/g, /\bimport\(\s*["']([^"']+)["']\s*\)/g, /@import\s+["']([^"']+)["']/g, /@source\s+["']([^"']+)["']/g];

for (const template of templates) {
  const label = relative(templatesDir, template);

  for (const file of sharedFiles) {
    const copy = join(template, "src", "lib", file);
    if (!existsSync(copy)) continue;
    if (readFileSync(copy, "utf8") === readFileSync(join(sharedDir, file), "utf8")) continue;
    if (sync) {
      copyFileSync(join(sharedDir, file), copy);
      console.log(`synced ${label}/src/lib/${file}`);
    } else {
      problems.push(`${label}/src/lib/${file} differs from _shared/${file} (run: node templates/check-shared.mjs --sync)`);
    }
  }

  if (!existsSync(join(template, "LICENSE"))) problems.push(`${label}/LICENSE is missing (copy templates/LICENSE)`);
  else if (readFileSync(join(template, "LICENSE"), "utf8") !== readFileSync(join(templatesDir, "LICENSE"), "utf8")) problems.push(`${label}/LICENSE differs from templates/LICENSE`);

  const srcDir = join(template, "src");
  if (!existsSync(srcDir)) continue;
  for (const file of walk(srcDir).filter((path) => /\.(ts|tsx|css|js|jsx|mjs)$/.test(path))) {
    const text = readFileSync(file, "utf8");
    for (const pattern of IMPORT_PATTERNS) {
      for (const match of text.matchAll(pattern)) {
        const specifier = match[1];
        if (!specifier.startsWith(".")) continue;
        const resolved = resolve(dirname(file), specifier);
        if (relative(template, resolved).startsWith("..")) problems.push(`${relative(templatesDir, file)} imports "${specifier}", outside its template folder`);
      }
    }
  }
}

if (problems.length > 0) {
  console.error(problems.map((problem) => `check-shared: ${problem}`).join("\n"));
  process.exit(1);
}
console.log(`check-shared: ${templates.length} template(s) ok`);
