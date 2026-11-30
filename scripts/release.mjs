#!/usr/bin/env node
/**
 * Automated release script:
 *   1. Validates target version, git branch, and tag availability.
 *   2. Runs typecheck, frontend tests, and Rust tests.
 *   3. Bumps version in package.json, tauri.conf.json, and Cargo.toml.
 *   4. Commits all changes, creates annotated tag v<version>, and pushes.
 *
 * Usage:
 *   node scripts/release.mjs <x.y.z> [--no-push]
 *   node scripts/release.mjs --bump patch|minor|major [--no-push]
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function run(cmd, args) {
  execFileSync(cmd, args, { cwd: root, stdio: "inherit" });
}

function capture(cmd, args) {
  return execFileSync(cmd, args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function parseSemver(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new Error(`Invalid semver (expected x.y.z): ${version}`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function bumpVersion(version, kind) {
  const parts = parseSemver(version);
  if (kind === "major") return `${parts.major + 1}.0.0`;
  if (kind === "minor") return `${parts.major}.${parts.minor + 1}.0`;
  if (kind === "patch") return `${parts.major}.${parts.minor}.${parts.patch + 1}`;
  throw new Error(`Unknown bump kind: ${kind}`);
}

const rawArgs = process.argv.slice(2);
const flags = new Set(rawArgs.filter((a) => a.startsWith("--") && a !== "--bump"));
const noPush = flags.has("--no-push");
const skipTests = flags.has("--skip-tests");

const positional = [];
let bumpKind = null;
for (let i = 0; i < rawArgs.length; i++) {
  const a = rawArgs[i];
  if (a === "--bump") {
    bumpKind = rawArgs[++i] || "patch";
  } else if (!a.startsWith("--")) {
    positional.push(a);
  }
}

const current = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
).version;

let next;
let setVersionArgs;
if (bumpKind) {
  next = bumpVersion(current, bumpKind);
  setVersionArgs = ["--bump", bumpKind];
} else if (positional[0]) {
  next = positional[0].replace(/^v/, "");
  parseSemver(next);
  setVersionArgs = [next];
} else {
  console.error(
    "Usage: release.mjs <x.y.z> | --bump patch|minor|major [--no-push] [--skip-tests]",
  );
  process.exit(1);
}

const tag = `v${next}`;

// 1. Pre-flight git checks before touching any files.
const branch = capture("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
if (!branch || branch === "HEAD") {
  throw new Error("Cannot release from a detached HEAD. Checkout a branch first.");
}

let tagExists = false;
try {
  capture("git", ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]);
  tagExists = true;
} catch {
  tagExists = false;
}
if (tagExists) {
  throw new Error(`Git tag ${tag} already exists.`);
}

// 2. Run checks and tests before bumping files.
if (!skipTests) {
  console.log(`\n▶ Running checks before releasing ${tag}...\n`);
  run("pnpm", ["typecheck"]);
  run("pnpm", ["test"]);
  run("pnpm", ["test:rust"]);
}

// 3. Bump version across package.json, tauri.conf.json, Cargo.toml, and Cargo.lock.
console.log(`\n▶ Bumping version (${current} → ${next})...\n`);
run("node", ["scripts/set-version.mjs", ...setVersionArgs]);
run("cargo", [
  "update",
  "-p",
  "foxinal",
  "--offline",
  "--manifest-path",
  "src-tauri/Cargo.toml",
]);

// 4. Commit, tag, and push.
console.log(`\n▶ Creating git commit & tag ${tag} on ${branch}...\n`);
run("git", ["add", "-A"]);
run("git", ["commit", "-m", `chore: release ${tag}`]);
run("git", ["tag", "-a", tag, "-m", `Release ${tag}`]);

if (!noPush) {
  console.log(`\n▶ Pushing ${branch} and ${tag} to origin...\n`);
  run("git", ["push", "origin", branch]);
  run("git", ["push", "origin", tag]);
} else {
  console.log(`\nℹ Skipped push (--no-push). Push manually with:`);
  console.log(`  git push origin ${branch} && git push origin ${tag}`);
}

console.log(`\n✓ Release ${tag} complete.`);
