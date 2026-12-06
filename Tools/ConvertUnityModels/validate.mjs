#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import validator from 'gltf-validator';

const toolDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(toolDir, '../..');
const output = path.resolve(process.argv[2] || path.join(repoRoot, 'Exports', 'GLB', 'Characters'));

function walk(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(file) : /\.glb$/i.test(entry.name) ? [file] : [];
  });
}

const files = walk(output).sort();
if (files.length === 0) {
  console.error(`No GLB files found in ${output}`);
  process.exit(1);
}

let failed = false;
for (const file of files) {
  const result = await validator.validateBytes(new Uint8Array(fs.readFileSync(file)), {
    uri: path.basename(file),
    maxIssues: 20,
  });
  const label = path.relative(output, file);
  console.log(
    `${label}: ${result.issues.numErrors} errors, ${result.issues.numWarnings} warnings, ${result.issues.numInfos} infos`,
  );
  if (result.issues.numErrors > 0) {
    failed = true;
    for (const issue of result.issues.messages.filter((item) => item.severity === 0)) {
      console.error(`  ${issue.code}: ${issue.message} (${issue.pointer})`);
    }
  }
}

if (failed) process.exit(1);
