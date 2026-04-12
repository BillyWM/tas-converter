#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { convertFile, isSupportedInputPath, outputPathForInput } = require('./converter');

function fail(message) {
  console.error(message);
  process.exit(1);
}

function parseArgs(argv) {
  if (argv.length === 0) {
    const cwd = process.cwd();
    return { inputDir: cwd, outputDir: cwd };
  }

  const dirIndex = argv.indexOf('-dir');
  if (dirIndex === -1) {
    fail('Unknown arguments. Usage: node convertall.js [-dir <inputDir> <outputDir>]');
  }

  if (argv.length !== 3 || dirIndex !== 0) {
    fail('The -dir flag requires exactly two following paths: an input directory and an output directory.');
  }

  const inputDir = path.resolve(argv[1]);
  const outputDir = path.resolve(argv[2]);
  return { inputDir, outputDir };
}

function ensureDirectoryExists(dirPath, label) {
  let stat;
  try {
    stat = fs.statSync(dirPath);
  } catch (error) {
    fail(`${label} does not exist: ${dirPath}`);
  }

  if (!stat.isDirectory()) {
    fail(`${label} is not a directory: ${dirPath}`);
  }
}

function main() {
  const { inputDir, outputDir } = parseArgs(process.argv.slice(2));
  ensureDirectoryExists(inputDir, 'Input directory');
  ensureDirectoryExists(outputDir, 'Output directory');

  const entries = fs.readdirSync(inputDir, { withFileTypes: true });
  const movieFiles = entries
    .filter(entry => entry.isFile())
    .map(entry => entry.name)
    .filter(name => isSupportedInputPath(name))
    .sort((a, b) => a.localeCompare(b));

  let converted = 0;
  let skipped = 0;
  let failed = 0;

  for (const name of movieFiles) {
    const inputPath = path.join(inputDir, name);
    const outputPath = path.join(outputDir, path.basename(outputPathForInput(name)));
    if (fs.existsSync(outputPath)) {
      console.log(`Skipping ${name} -> ${path.basename(outputPath)} (already exists)`);
      skipped += 1;
      continue;
    }

    try {
      convertFile(inputPath, outputPath);
      console.log(`Converted ${name} -> ${path.basename(outputPath)}`);
      converted += 1;
    } catch (error) {
      console.error(`Failed ${name}: ${error && error.message ? error.message : String(error)}`);
      failed += 1;
    }
  }

  console.log(`Done. Converted: ${converted}, skipped: ${skipped}, failed: ${failed}`);
  if (failed > 0) {
    process.exit(1);
  }
}

main();
