#!/usr/bin/env node
// ako-cli - scaffold and drive an AKO kernel optimization run from the terminal.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const VERSION = '0.1.0';

class UsageError extends Error {}

export function usage() {
  return [
    `ako-cli ${VERSION} - drive an AKO4ALL kernel optimization loop`,
    '',
    'Usage: ako <command> [options]',
    '',
    'Commands:',
    '  init [--dir <path>]     create a run directory with manifest.json',
    '  inspect [--dir <path>]  print the manifest of the current run',
    '  bench [--dry-run]       print the benchmark command for the current run',
    '  help                    show this message',
    '',
    'Run `init` first in an empty directory; bench needs a GPU host with PyTorch.'
  ].join('\n');
}

function option(args, name, fallback) {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const value = args[index + 1];
  if (value === undefined || value.startsWith('--')) {
    throw new UsageError(`${name} requires a value`);
  }
  return value;
}

async function initRun(args) {
  const dir = resolve(option(args, '--dir', process.cwd()));
  await mkdir(dir, { recursive: true });
  const manifestPath = join(dir, 'ako.manifest.json');
  const manifest = {
    tool: 'ako-cli',
    version: VERSION,
    created_at: new Date().toISOString(),
    iterations: [],
    next_step: 'bench'
  };
  try {
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', {
      encoding: 'utf8',
      flag: 'wx'
    });
  } catch (error) {
    if (error.code === 'EEXIST') {
      console.error(`ako: a run already exists in ${dir}`);
      return 1;
    }
    throw error;
  }
  console.log(`Initialized AKO run in ${dir}`);
  console.log('Next: ako bench');
  return 0;
}

async function readManifest(args) {
  const dir = resolve(option(args, '--dir', process.cwd()));
  const manifestPath = join(dir, 'ako.manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`no run in ${dir}: run \`ako init\` first`);
  }
  return JSON.parse(await readFile(manifestPath, 'utf8'));
}

async function inspectRun(args) {
  try {
    const manifest = await readManifest(args);
    console.log(JSON.stringify(manifest, null, 2));
    return 0;
  } catch (error) {
    if (error instanceof UsageError) throw error;
    console.error(`ako: ${error.message}`);
    return 1;
  }
}

async function benchRun(args) {
  try {
    const manifest = await readManifest(args);
    const iteration = manifest.iterations.length + 1;
    const command = `bash scripts/bench.sh iter-${iteration}`;
    if (args.includes('--dry-run')) {
      console.log(command);
      return 0;
    }
    console.log(`Run: ${command}  (see AKO4ALL SKILL.md for the loop)`);
    return 0;
  } catch (error) {
    if (error instanceof UsageError) throw error;
    console.error(`ako: ${error.message}`);
    return 1;
  }
}

function isEntryPoint() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href;
  } catch {
    return false;
  }
}

export async function main(argv = process.argv.slice(2)) {
  const [command = 'help', ...rest] = argv;
  try {
    switch (command) {
      case 'init':
        return await initRun(rest);
      case 'inspect':
        return await inspectRun(rest);
      case 'bench':
        return await benchRun(rest);
      case 'help':
      case '--help':
      case '-h':
        console.log(usage());
        return 0;
      case '--version':
      case '-v':
        console.log(VERSION);
        return 0;
      default:
        console.error(`ako: unknown command ${JSON.stringify(command)}\n`);
        console.error(usage());
        return 2;
    }
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`ako: ${error.message}\n`);
      console.error(usage());
      return 2;
    }
    throw error;
  }
}

if (isEntryPoint()) {
  main().then((code) => {
    process.exitCode = code;
  });
}
