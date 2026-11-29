#!/usr/bin/env node
if (typeof process === 'undefined' || !process.versions || !process.versions.node) {
  throw new Error('fatal: this code needs Node.js 18+.');
}

const major = parseInt(process.versions.node, 10);
if (major < 18) {
  throw new Error(`fatal: Node.js 18+ is required (current: ${process.versions.node}).`);
}

const fs = require('fs');
const path = require('path');

const BASE = 'en_us.json';
const IGNORED = new Set([BASE, 'example.json']);
const DIR = process.cwd();

// "PT-BR" | "pt_br.json" | "pt-br" -> "pt_br.json"
function parseLang(input) {
  const code = input.trim().toLowerCase().replace(/\.json$/, '').replace(/-/g, '_');
  if (!/^[a-z]{2,3}(_[a-z0-9]{2,4})?$/.test(code)) {
    throw new Error(`Invalid language: "${input}"`);
  }
  return `${code}.json`;
}

// True only if the file name is already a valid, canonical language file name
function isLangFile(name) {
  try {
    return parseLang(name) === name;
  } catch {
    return false;
  }
}

function readJson(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); // strip BOM
  try {
    const data = JSON.parse(text);
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('root must be a JSON object');
    }
    return data;
  } catch (e) {
    throw new Error(`${path.basename(file)}: ${e.message}`);
  }
}

const writeJson = (f, o) => fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n');

// Fails if en_us.json is not in the current directory
function requireBase() {
  const file = path.join(DIR, BASE);
  if (!fs.existsSync(file)) {
    throw new Error(`fatal: "${BASE}" not found in ${DIR}. Run this command inside the lang folder.`);
  }
  return file;
}

// Splits .json files into valid language files and skipped ones
function scanFiles() {
  const langs = [];
  const skipped = [];
  for (const entry of fs.readdirSync(DIR, { withFileTypes: true })) {
    const name = entry.name;
    if (!entry.isFile() || !name.endsWith('.json') || IGNORED.has(name)) continue;
    (isLangFile(name) ? langs : skipped).push(name);
  }
  return { langs, skipped };
}

function cmdAdd(langArg) {
  if (!langArg) throw new Error('Usage: mlu add <lang>');
  const baseFile = requireBase();
  const file = parseLang(langArg);
  if (file === BASE) throw new Error('That is the base language.');

  const target = path.join(DIR, file);
  if (fs.existsSync(target)) {
    console.log(`${file} already exists. Use "sync" to update its keys.`);
    return;
  }
  fs.copyFileSync(baseFile, target);
  console.log(`Created: ${file}`);
}

function cmdSync() {
  const base = readJson(requireBase());
  const { langs, skipped } = scanFiles();

	if (Object.keys(base).length === 0) {
		throw new Error("sync skipped because en_us.json is empty.");
	}

	if (langs.length === 0) {
    console.log('No language files to sync. Use "mlu add <lang>" to create one.');
  }
	
  let failed = false;

  for (const file of langs) {
    try {
      const current = readJson(path.join(DIR, file));
      const out = {};
      let added = 0;
      for (const [k, v] of Object.entries(base)) {
        if (k in current) out[k] = current[k];
        else { out[k] = v; added++; }
      }
      const removed = Object.keys(current).filter((k) => !(k in base)).length;
      writeJson(path.join(DIR, file), out); // keys removed from the base are dropped
      console.log(`${file}: +${added} added, -${removed} removed`);
    } catch (e) {
      failed = true;
      console.error(`error: ${e.message}`);
    }
  }

  if (skipped.length) {
    console.log(`\nSkipped (not a valid language file name):`);
    for (const f of skipped) console.log(`  - ${f}`);
  }
  if (failed) process.exit(1);
}

function help() {
  console.log(`Usage:
  mlu add <lang>   Create a language by copying en_us.json
                   (pt_br | pt-br.json | PT_BR)
  mlu sync         Propagate new keys from en_us.json to the others
  mlu help         Show this list`);
}

try {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'add') cmdAdd(arg);
  else if (cmd === 'sync') cmdSync();
  else help();
} catch (e) {
  console.error(e.message);
  process.exit(1);
}