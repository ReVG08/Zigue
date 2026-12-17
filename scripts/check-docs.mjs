#!/usr/bin/env node
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const decode = file => new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file));
const withoutCode = text => text.replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '');
function slug(value) {
  return value.replace(/<[^>]+>/g, '').replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_~]/g, '').toLowerCase().trim()
    .replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '').replace(/ /g, '-');
}
function anchors(text) {
  const found = new Set(), seen = new Map();
  for (const line of withoutCode(text).split('\n')) {
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (heading) {
      const base = slug(heading[1]), n = seen.get(base) || 0;
      found.add(base + (n ? '-' + n : '')); seen.set(base, n + 1);
    }
    for (const match of line.matchAll(/\bid=["']([^"']+)["']/g)) found.add(match[1]);
    const htmlHeading = line.match(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/);
    if (htmlHeading) found.add(slug(htmlHeading[1]));
  }
  return found;
}
function links(text) {
  const body = withoutCode(text), found = [];
  for (const match of body.matchAll(/!?\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g)) found.push(match[1]);
  for (const match of body.matchAll(/\b(?:src|href|srcset)=["']([^"']+)["']/g)) found.push(match[1]);
  return found;
}
function shellBlocks(text) {
  return [...text.matchAll(/^```(?:sh|bash|shell)\s*\n([\s\S]*?)^```\s*$/gm)]
    .map(match => match[1].split('\n').map(line => line.trimEnd()).join('\n').trim());
}
function markdownFiles(root) {
  const result = [];
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const target = resolve(dir, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.name.endsWith('.md')) result.push(target);
    }
  };
  walk(resolve(root, 'docs'));
  for (const name of ['README.md', 'CONTRIBUTING.md']) result.push(resolve(root, name));
  return result;
}

export function checkDocs(root = projectRoot) {
  const failures = [], all = markdownFiles(root), textByFile = new Map();
  for (const file of all) {
    try { textByFile.set(file, decode(file)); } catch { failures.push(relative(root, file) + ': invalid UTF-8'); }
  }
  for (const [file, text] of textByFile) {
    for (const target of links(text)) {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue;
      let value; try { value = decodeURIComponent(target); } catch { failures.push(relative(root, file) + ': invalid encoded link'); continue; }
      const [pathPart, fragment] = value.split('#');
      const local = pathPart.split('?')[0], destination = local ? resolve(dirname(file), local) : file;
      if (relative(root, destination).split(sep).includes('..')) { failures.push(relative(root, file) + ': link escapes project: ' + target); continue; }
      if (!existsSync(destination)) { failures.push(relative(root, file) + ': missing link: ' + target); continue; }
      if (fragment && destination.endsWith('.md')) {
        let destinationText = textByFile.get(destination);
        if (destinationText === undefined) { try { destinationText = decode(destination); } catch {} }
        if (destinationText !== undefined && !anchors(destinationText).has(fragment)) failures.push(relative(root, file) + ': missing anchor: ' + target);
      }
    }
  }
  const enDir = resolve(root, 'docs/en'), ptDir = resolve(root, 'docs/pt-BR');
  const en = readdirSync(enDir).filter(name => name.endsWith('.md')).sort();
  const pt = readdirSync(ptDir).filter(name => name.endsWith('.md')).sort();
  if (JSON.stringify(en) !== JSON.stringify(pt)) failures.push('EN/PT guide filenames differ');
  if (en.length < 18) failures.push('Expected complete paired topic guides, not only an index');
  for (const name of en) {
    const id = name.slice(0, -3), e = textByFile.get(resolve(enDir, name)), p = textByFile.get(resolve(ptDir, name));
    if (!e || !p) continue;
    for (const [locale, text] of [['en', e], ['pt-BR', p]]) {
      if (!text.startsWith('<!-- docs-pair: ' + id + ' -->\n')) failures.push(locale + '/' + name + ': pair marker missing');
      for (const link of ['../en/' + name, '../pt-BR/' + name]) if (!text.split('\n').slice(0, 3).join('\n').includes('](' + link + ')')) failures.push(locale + '/' + name + ': reciprocal top link missing');
      if (text.length < 700 || (text.match(/^## /gm) || []).length < 2) failures.push(locale + '/' + name + ': incomplete topic guide');
    }
    if (JSON.stringify(shellBlocks(e)) !== JSON.stringify(shellBlocks(p))) failures.push(name + ': EN/PT shell command blocks differ');
  }
  const license = decode(resolve(root, 'LICENSE')), pkg = JSON.parse(decode(resolve(root, 'package.json')));
  if (!license.startsWith('MIT License\n\nCopyright (c) 2026 Grupo RG Innovation Team\n')) failures.push('Own MIT copyright mismatch');
  if (pkg.license !== 'MIT' || pkg.author !== 'Grupo RG Innovation Team') failures.push('Package license/author metadata mismatch');
  return { files: all.length, pairs: en.length, failures };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = checkDocs();
  if (report.failures.length) { report.failures.forEach(failure => process.stderr.write(failure + '\n')); process.exitCode = 1; }
  else process.stdout.write('Documentation checks passed: ' + report.pairs + ' EN/PT pairs, ' + report.files + ' Markdown files, local links/anchors and shell command parity.\n');
}
