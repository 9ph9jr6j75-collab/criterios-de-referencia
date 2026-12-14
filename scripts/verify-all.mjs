#!/usr/bin/env node
// Requiere Node 24, Python con PyMuPDF y las utilidades de Poppler.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';

process.chdir(resolve(import.meta.dirname, '..'));
const read = path => readFileSync(path, 'utf8');
const {version} = JSON.parse(read('package.json'));
assert.equal(JSON.parse(read('data/release.json')).appVersion, version,
  'La versión del catálogo difiere de la aplicación');
const run = (...args) => execFileSync(process.execPath, args, {stdio: 'inherit'});
for (const file of readdirSync('.').filter(f => f.endsWith('.js')).sort()) run('--check', file);
run('--check', '.github/workflows/espejos.cjs');

// check.mjs incluye validaciones propias y seis auxiliares. Las pruebas
// independientes también se ejecutan por separado con su punto de entrada real.
const tests = new Set(['check-sw.mjs', 'check.mjs']);
for (const file of readdirSync('scripts').sort()) {
  if (file !== 'verify-all.mjs' && /^(?:test|check|verify)-.+\.[cm]?js$/.test(file)) tests.add(file);
}
for (const file of tests) {
  console.log('Comprobando', file);
  run('scripts/' + file);
}
console.log('Verificación completa de Criterios. Versión', version, 'Pruebas ejecutadas:', tests.size);
