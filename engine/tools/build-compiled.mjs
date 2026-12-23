#!/usr/bin/env node
// Compiles compiled/passes.c to WebAssembly and writes it, as text, into src/compiled-code.js (npm run build:compiled).
// Needs clang with its WebAssembly linker (on Ubuntu: apt install clang lld). Only for whoever changes passes.c.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

const engine = path.resolve(import.meta.dirname, '..'), source = path.join(engine, 'compiled/passes.c');
const folder = mkdtempSync(path.join(tmpdir(), 'passes-')), built = path.join(folder, 'passes.wasm');
execFileSync('clang', ['--target=wasm32', '-O3', '-msimd128', '-mbulk-memory', '-nostdlib', '-ffp-contract=off', '-Wall', '-Wextra', '-Werror',
  '-Wl,--no-entry', '-Wl,--strip-all', '-Wl,-z,stack-size=16384', '-o', built, source], { stdio: 'inherit' });
const text = readFileSync(built).toString('base64');
rmSync(folder, { recursive: true });
writeFileSync(path.join(engine, 'src/compiled-code.js'), `/* compiled/passes.c as WebAssembly, written by tools/build-compiled.mjs. Not to be edited by hand. */
export const SOURCE_FINGERPRINT = '${createHash('sha256').update(readFileSync(source)).digest('hex')}';
export const CODE = '${text}';
`);
console.log(`src/compiled-code.js: ${Math.round(text.length / 1024)} KB`);
