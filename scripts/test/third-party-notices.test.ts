// The helpers of scripts/third-party-notices.mjs that decide what the release app's
// THIRD-PARTY-NOTICES.txt lists: the Rust crates compiled into the app and the JavaScript packages
// bundled into its window, each with its license texts.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  jsPackages,
  licenseFiles,
  RUST_TARGETS,
  renderNotices,
  rustPackages,
} from '../third-party-notices.mjs';

const MIT = 'MIT License\n\nPermission is hereby granted, free of charge...\n';
const APACHE = 'Apache License\nVersion 2.0, January 2004\n';

let scratch: string;

beforeEach(() => {
  scratch = mkdtempSync(join(tmpdir(), 'third-party-notices-'));
});

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true });
});

const write = (path: string, text: string) => {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, text);
};

/** A crate folder with these files, as `cargo metadata` points at it. */
const crate = (name: string, files: Record<string, string>) => {
  const dir = join(scratch, 'registry', name);
  for (const [file, text] of Object.entries(files)) write(join(dir, file), text);
  return join(dir, 'Cargo.toml');
};

const pkg = (
  name: string,
  manifest_path: string,
  source: string | null = 'registry+https://github.com/rust-lang/crates.io-index',
) => ({
  id: `${name}-id`,
  name,
  version: '1.0.0',
  license: 'MIT OR Apache-2.0',
  repository: `https://example.org/${name}`,
  manifest_path,
  source,
});

const dep = (name: string, ...kinds: (string | null)[]) => ({
  pkg: `${name}-id`,
  dep_kinds: kinds.map((kind) => ({ kind, target: null })),
});

describe('rustPackages', () => {
  it('lists the crates the app links, not dev or build-only ones, nor workspace members', () => {
    const metadata = {
      packages: [
        pkg('anomander-desktop', crate('anomander-desktop', {}), null),
        pkg('tauri', crate('tauri', { 'LICENSE-MIT': MIT })),
        pkg('serde', crate('serde', { 'LICENSE-MIT': MIT })),
        pkg('tauri-build', crate('tauri-build', {})),
        pkg('tempfile', crate('tempfile', {})),
        pkg('local-helper', crate('local-helper', {}), null),
        pkg('glob', crate('glob', {})),
      ],
      resolve: {
        root: 'anomander-desktop-id',
        nodes: [
          {
            id: 'anomander-desktop-id',
            deps: [
              dep('tauri', null),
              dep('tauri-build', 'build'),
              dep('tempfile', 'dev'),
              dep('local-helper', null),
            ],
          },
          { id: 'tauri-id', deps: [dep('serde', null)] },
          { id: 'local-helper-id', deps: [dep('serde', null, 'build')] },
          { id: 'tauri-build-id', deps: [dep('glob', null)] },
          { id: 'serde-id', deps: [] },
          { id: 'tempfile-id', deps: [] },
          { id: 'glob-id', deps: [] },
        ],
      },
    };

    expect(rustPackages(metadata).map(({ name }) => name)).toEqual(['serde', 'tauri']);
  });

  it('maps each release target to its Rust target triple', () => {
    expect(RUST_TARGETS).toEqual({
      'darwin-arm64': 'aarch64-apple-darwin',
      'win32-x64': 'x86_64-pc-windows-msvc',
    });
  });
});

describe('licenseFiles', () => {
  it('reads the license, copying and notice files beside a manifest, by name', () => {
    const dir = join(scratch, 'some-crate');
    write(join(dir, 'LICENSE-MIT'), MIT);
    write(join(dir, 'LICENSE-APACHE'), APACHE);
    write(join(dir, 'NOTICE'), 'Copyright the authors\n');
    write(join(dir, 'LICENSES', 'BSD-3-Clause.txt'), 'BSD\n');
    write(join(dir, 'README.md'), 'not a license\n');
    write(join(dir, 'license.rs'), 'not a license either\n');

    expect(licenseFiles(dir).map(({ name }) => name)).toEqual([
      'LICENSE-APACHE',
      'LICENSE-MIT',
      'LICENSES/BSD-3-Clause.txt',
      'NOTICE',
    ]);
  });
});

describe('jsPackages', () => {
  it("follows the window's production dependencies as pnpm lays them out", () => {
    const app = join(scratch, 'apps/desktop');
    write(
      join(app, 'package.json'),
      JSON.stringify({
        dependencies: { react: '1', '@anomander/protocol': 'workspace:*' },
        devDependencies: { vitest: '1' },
      }),
    );
    const store = join(scratch, 'node_modules/.pnpm');
    const react = join(store, 'react@1/node_modules/react');
    write(
      join(react, 'package.json'),
      JSON.stringify({ name: 'react', version: '1.0.0', license: 'MIT' }),
    );
    write(join(react, 'LICENSE'), MIT);
    const reactDom = join(store, 'react-dom@1/node_modules/react-dom');
    write(
      join(reactDom, 'package.json'),
      JSON.stringify({
        name: 'react-dom',
        version: '1.0.0',
        license: 'MIT',
        dependencies: { scheduler: '1' },
      }),
    );
    const scheduler = join(store, 'react-dom@1/node_modules/scheduler');
    write(
      join(scheduler, 'package.json'),
      JSON.stringify({ name: 'scheduler', version: '0.1.0', license: 'MIT' }),
    );
    const protocol = join(scratch, 'packages/protocol');
    write(
      join(protocol, 'package.json'),
      JSON.stringify({
        name: '@anomander/protocol',
        private: true,
        dependencies: { 'react-dom': '1' },
      }),
    );
    const vitest = join(store, 'vitest@1/node_modules/vitest');
    write(join(vitest, 'package.json'), JSON.stringify({ name: 'vitest', version: '1.0.0' }));
    mkdirSync(join(app, 'node_modules/@anomander'), { recursive: true });
    symlinkSync(react, join(app, 'node_modules/react'), 'junction');
    symlinkSync(vitest, join(app, 'node_modules/vitest'), 'junction');
    symlinkSync(protocol, join(app, 'node_modules/@anomander/protocol'), 'junction');
    mkdirSync(join(protocol, 'node_modules'), { recursive: true });
    symlinkSync(reactDom, join(protocol, 'node_modules/react-dom'), 'junction');

    expect(jsPackages(app).map(({ name, version }) => `${name}@${version}`)).toEqual([
      'react@1.0.0',
      'react-dom@1.0.0',
      'scheduler@0.1.0',
    ]);
  });
});

describe('renderNotices', () => {
  const entry = (name: string, files: { name: string; text: string }[], license = 'MIT') => ({
    name,
    version: '1.0.0',
    license,
    repository: `https://example.org/${name}`,
    files,
  });

  it('prints each distinct license text once and points every package at it', () => {
    const notices = renderNotices({
      triple: 'aarch64-apple-darwin',
      rust: [
        entry('serde', [
          { name: 'LICENSE-APACHE', text: APACHE },
          { name: 'LICENSE-MIT', text: MIT },
        ]),
        entry('tauri', [{ name: 'LICENSE_MIT', text: MIT }]),
      ],
      js: [entry('react', [{ name: 'LICENSE', text: MIT }])],
    });

    expect(notices.split(MIT)).toHaveLength(2);
    expect(notices.split(APACHE)).toHaveLength(2);
    expect(notices).toContain('aarch64-apple-darwin');
    expect(notices).toMatch(/serde 1\.0\.0 +MIT +texts \[1\], \[2\]/);
    expect(notices).toMatch(/tauri 1\.0\.0 +MIT +text \[2\]/);
    expect(notices).toMatch(/react 1\.0\.0 +MIT +text \[2\]/);
    expect(notices).toContain('daemon/node_modules');
  });

  it('says which packages ship no license file, with the license they declare', () => {
    const notices = renderNotices({
      triple: 'x86_64-pc-windows-msvc',
      rust: [entry('windows-sys', [], 'MIT OR Apache-2.0')],
      js: [],
    });

    expect(notices).toMatch(
      /windows-sys 1\.0\.0 +MIT OR Apache-2\.0 +no license file in the package/,
    );
  });
});
