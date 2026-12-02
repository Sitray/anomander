// Writes the third-party notices a release app carries: the Rust crates compiled into its binary
// and the JavaScript packages bundled into its window, each with its license texts.
//
//   node scripts/third-party-notices.mjs [darwin-arm64 | win32-x64] [file]
//
// The default target is this machine's; the default file is
// `apps/desktop/src-tauri/resources/THIRD-PARTY-NOTICES.txt`, which `tauri.release.conf.json` ships
// beside the `daemon/` resource folder. `scripts/stage-daemon.mjs` writes it too. The daemon the app
// carries needs no entry here: its `node_modules` keep each dependency's own license files, and
// Node's is `daemon/bin/LICENSE`.
//
// Imported instead of run (scripts/test/third-party-notices.test.ts), it writes nothing: it only
// exports the helpers below.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const APP = join(ROOT, 'apps/desktop');
export const NOTICES = join(APP, 'src-tauri/resources/THIRD-PARTY-NOTICES.txt');

/** The Rust target triple of each release target. */
export const RUST_TARGETS = {
  'darwin-arm64': 'aarch64-apple-darwin',
  'win32-x64': 'x86_64-pc-windows-msvc',
};

/** A license, copying or notice file, or a file of a `LICENSES` folder. */
const LICENSE_FILE = /^(licen[cs]es?|copying|copyright|notice|unlicense)([-_.].*)?$/i;
/** Code that happens to be named so (`license.rs`, `license.js`). */
const CODE_FILE = /\.(rs|[cm]?[jt]sx?|json|map|toml)$/i;

const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
/** By name, then by version as text (1.10.0 before 1.9.0): a stable order, not semver's. */
const byNameThenVersion = (a, b) =>
  byName(a, b) || (a.version < b.version ? -1 : a.version > b.version ? 1 : 0);

/** The license files of the package in `dir`, sorted by name, with their texts. */
export const licenseFiles = (dir) => {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!LICENSE_FILE.test(entry.name) || CODE_FILE.test(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isFile()) files.push({ name: entry.name, text: readFileSync(path, 'utf8') });
    else if (entry.isDirectory()) {
      for (const inner of readdirSync(path, { withFileTypes: true })) {
        if (!inner.isFile()) continue;
        files.push({
          name: `${entry.name}/${inner.name}`,
          text: readFileSync(join(path, inner.name), 'utf8'),
        });
      }
    }
  }
  return files.sort(byName);
};

/**
 * The crates of `cargo metadata`'s resolve that the root package builds on: its normal
 * dependencies and theirs, never a dev or build-only one. Proc-macro crates (and theirs, such as
 * `syn`) are normal dependencies that run at compile time: they are listed too, on purpose, since
 * more is the safe side of a notice. Workspace and path crates (no `source`) are followed but not
 * listed: they are ANOMANDER's own. Sorted by name, then version as text.
 */
export const rustPackages = (metadata) => {
  const packages = new Map(metadata.packages.map((p) => [p.id, p]));
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  const seen = new Set();
  const queue = [metadata.resolve.root];
  while (queue.length > 0) {
    const id = queue.shift();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const dep of nodes.get(id)?.deps ?? []) {
      if (dep.dep_kinds.some(({ kind }) => kind === null)) queue.push(dep.pkg);
    }
  }
  return [...seen]
    .map((id) => packages.get(id))
    .filter((p) => p !== undefined && p.source !== null)
    .map((p) => ({
      name: p.name,
      version: p.version,
      license: p.license ?? 'unknown',
      repository: p.repository ?? '',
      dir: dirname(p.manifest_path),
    }))
    .sort(byNameThenVersion);
};

/** The folder of the package `name` as Node finds it from `from`, through each `node_modules`. */
const findPackage = (from, name) => {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate);
    if (dirname(dir) === dir) return null;
  }
};

/**
 * The packages the window at `app` bundles: its production dependencies and theirs, as pnpm lays
 * them out. A workspace package (outside any `node_modules`) is followed but not listed. Sorted by
 * name, then version as text.
 */
export const jsPackages = (app) => {
  const found = new Map();
  const visit = (dir) => {
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    for (const name of Object.keys(manifest.dependencies ?? {})) {
      const at = findPackage(dir, name);
      if (at === null) throw new Error(`${name}, a dependency of ${dir}, is not installed`);
      if (found.has(at)) continue;
      const own = JSON.parse(readFileSync(join(at, 'package.json'), 'utf8'));
      found.set(at, at.includes(`${sep}node_modules${sep}`) ? own : null);
      visit(at);
    }
  };
  visit(realpathSync(app));
  return [...found]
    .filter(([, own]) => own !== null)
    .map(([dir, own]) => ({
      name: own.name,
      version: own.version,
      license: typeof own.license === 'string' ? own.license : 'unknown',
      repository: typeof own.repository === 'string' ? own.repository : (own.repository?.url ?? ''),
      dir,
    }))
    .sort(byNameThenVersion);
};

/**
 * The notices file: every crate and package with its license and the numbers of its license
 * texts, then each distinct text once, by number.
 */
export const renderNotices = ({ triple, rust, js }) => {
  const texts = new Map();
  const numberOf = (text) => {
    const key = createHash('sha256').update(text.replace(/\r\n/g, '\n').trim()).digest('hex');
    if (!texts.has(key)) texts.set(key, { number: texts.size + 1, text });
    return texts.get(key).number;
  };
  const line = ({ name, version, license, repository, files }) => {
    const numbers = [...new Set(files.map(({ text }) => numberOf(text)))].sort((a, b) => a - b);
    const where =
      numbers.length === 0
        ? 'no license file in the package'
        : `${numbers.length === 1 ? 'text' : 'texts'} ${numbers.map((n) => `[${n}]`).join(', ')}`;
    return `  ${name} ${version}  ${license}  ${where}${repository ? `  ${repository}` : ''}`;
  };
  const rustLines = rust.map(line);
  const jsLines = js.map(line);
  return [
    'ANOMANDER: third-party notices',
    '',
    "ANOMANDER's app is built from the Rust crates and the JavaScript packages below, each used",
    'under the license it names. "License texts" holds each distinct text once; every package',
    'points at its own by number. A package with no license file is under the license it names.',
    '',
    'The daemon the app carries keeps the license files of its dependencies in daemon/node_modules,',
    "and Node's in daemon/bin/LICENSE.",
    '',
    `Rust crates the app is built from, proc macros included (${triple})`,
    '',
    ...rustLines,
    '',
    "JavaScript packages bundled into the app's window",
    '',
    ...jsLines,
    '',
    'License texts',
    ...[...texts.values()].flatMap(({ number, text }) => [
      '',
      `[${number}]`,
      '',
      text.replace(/\r\n/g, '\n').trimEnd(),
    ]),
    '',
  ].join('\n');
};

/** `cargo metadata` of the app's crate for `triple`. */
const cargoMetadata = (triple) => {
  const ran = spawnSync(
    'cargo',
    [
      'metadata',
      '--format-version',
      '1',
      '--locked',
      '--filter-platform',
      triple,
      '--manifest-path',
      join(APP, 'src-tauri/Cargo.toml'),
    ],
    { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] },
  );
  if (ran.error !== undefined)
    throw new Error(`cargo metadata could not run: ${ran.error.message}`);
  if (ran.status !== 0) throw new Error(`cargo metadata ended with ${ran.status ?? ran.signal}`);
  return JSON.parse(ran.stdout);
};

/** Writes the notices of the app built for `target` to `file`. */
export const writeNotices = (target, file = NOTICES) => {
  const triple = RUST_TARGETS[target];
  if (triple === undefined) {
    throw new Error(`no release for ${target}; one of: ${Object.keys(RUST_TARGETS).join(', ')}`);
  }
  const withFiles = (p) => ({ ...p, files: licenseFiles(p.dir) });
  const rust = rustPackages(cargoMetadata(triple)).map(withFiles);
  const js = jsPackages(APP).map(withFiles);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, renderNotices({ triple, rust, js }));
  return { rust: rust.length, js: js.length };
};

if (import.meta.main) {
  const target = process.argv[2] ?? `${process.platform}-${process.arch}`;
  const file = process.argv[3] ?? NOTICES;
  try {
    const { rust, js } = writeNotices(target, file);
    console.info(`third-party-notices: ${rust} crates and ${js} packages in ${file}`);
  } catch (error) {
    console.error(`third-party-notices: ${error.message}`);
    process.exit(1);
  }
}
