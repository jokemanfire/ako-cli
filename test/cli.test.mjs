import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.mjs');
const run = (args, cwd) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });

test('--version prints the version and exits 0', () => {
  const result = run(['--version']);
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), '0.1.0');
});

test('an unknown command exits 2 and prints usage', () => {
  const result = run(['nope']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /unknown command/);
  assert.match(result.stderr, /Usage:/);
});

test('init creates a manifest that inspect can read', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ako-cli-'));
  const init = run(['init', '--dir', dir]);
  assert.equal(init.status, 0, init.stderr);
  const manifestPath = join(dir, 'ako.manifest.json');
  assert.ok(existsSync(manifestPath));
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.tool, 'ako-cli');
  assert.deepEqual(manifest.iterations, []);

  const inspect = run(['inspect', '--dir', dir]);
  assert.equal(inspect.status, 0, inspect.stderr);
  assert.equal(JSON.parse(inspect.stdout).version, manifest.version);
});

test('init twice refuses to overwrite the run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ako-cli-'));
  assert.equal(run(['init', '--dir', dir]).status, 0);
  const second = run(['init', '--dir', dir]);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /already exists/);
});

test('bench --dry-run names the next iteration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ako-cli-'));
  run(['init', '--dir', dir]);
  const bench = run(['bench', '--dir', dir, '--dry-run']);
  assert.equal(bench.status, 0, bench.stderr);
  assert.equal(bench.stdout.trim(), 'bash scripts/bench.sh iter-1');
});

test('bench without a run fails with a hint', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ako-cli-'));
  const bench = run(['bench', '--dir', dir]);
  assert.equal(bench.status, 1);
  assert.match(bench.stderr, /ako init/);
});

test('an installed `ako` symlink runs the command instead of exiting silently', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ako-cli-'));
  const link = join(dir, 'ako');
  symlinkSync(cli, link);
  const result = spawnSync(process.execPath, [link, '--version'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), '0.1.0');
});

test('a checkout path containing spaces still runs the command', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'ako-cli-')), 'with space');
  mkdirSync(dir);
  const copy = join(dir, 'index.mjs');
  copyFileSync(cli, copy);
  const result = spawnSync(process.execPath, [copy, '--version'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), '0.1.0');
});

test('--dir without a value is rejected before touching the filesystem', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ako-cli-'));
  const init = run(['init', '--dir'], dir);
  assert.equal(init.status, 2);
  assert.match(init.stderr, /--dir requires a value/);
  assert.equal(existsSync(join(dir, 'ako.manifest.json')), false);

  const bench = run(['bench', '--dir', '--dry-run'], dir);
  assert.equal(bench.status, 2);
  assert.match(bench.stderr, /--dir requires a value/);
  assert.equal(existsSync(join(dir, 'ako.manifest.json')), false);
});

test('concurrent init runs leave exactly one winner and never overwrite', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ako-cli-'));
  const { main } = await import('../src/index.mjs');
  const codes = await Promise.all(Array.from({ length: 8 }, () => main(['init', '--dir', dir])));
  assert.equal(codes.filter((code) => code === 0).length, 1, `codes=${codes.join(',')}`);
  assert.equal(codes.filter((code) => code === 1).length, 7, `codes=${codes.join(',')}`);
  assert.equal(JSON.parse(readFileSync(join(dir, 'ako.manifest.json'), 'utf8')).tool, 'ako-cli');
});
