#!/usr/bin/env node
'use strict';

const { convertFile } = require('./converter');

function usage() {
  console.error('Usage: node index.js <movie.bk2|movie.fm2|movie.fmv>');
  process.exit(1);
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    usage();
  }

  const outputPath = convertFile(args[0]);
  console.log(`Wrote ${outputPath}`);
}

try {
  main();
} catch (error) {
  console.error(error && error.message ? error.message : String(error));
  process.exit(1);
}
