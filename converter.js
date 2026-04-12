'use strict';

const fs = require('fs');
const path = require('path');
const { unzipSync, zipSync, strToU8 } = require('fflate');

const MESEN_VERSION = '2.1.1';
const MOVIE_FORMAT_VERSION = 2;
const SUPPORTED_EXTENSIONS = new Set(['.bk2', '.fm2', '.fmv']);

function fail(message) {
  throw new Error(message);
}

function extLower(filePath) {
  return path.extname(filePath).toLowerCase();
}

function isSupportedInputPath(filePath) {
  return SUPPORTED_EXTENSIONS.has(extLower(filePath));
}

function parseIntStrict(value, context) {
  const num = Number.parseInt(String(value).trim(), 10);
  if (!Number.isFinite(num)) {
    fail(`Invalid integer for ${context}: ${value}`);
  }
  return num;
}

function boolFromHeader(value) {
  return value === '1' || /^true$/i.test(String(value).trim());
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function parseSimpleKeyValueLines(text) {
  const map = Object.create(null);
  const lines = stripBom(text).split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line) continue;
    const space = line.indexOf(' ');
    if (space === -1) {
      map[line] = '';
    } else {
      const key = line.slice(0, space);
      const value = line.slice(space + 1);
      map[key] = value;
    }
  }
  return map;
}

function findZipEntry(entries, wantedName) {
  const lowered = wantedName.toLowerCase();
  for (const [name, data] of Object.entries(entries)) {
    if (name.toLowerCase() === lowered) {
      return data;
    }
  }
  return null;
}

function normalizeRomName(name, inputPath) {
  if (name && String(name).trim()) {
    return String(name).trim();
  }
  return path.basename(inputPath);
}

function parsePlayerButton(buttonName) {
  const trimmed = String(buttonName).trim();
  let player = 1;
  let rest = trimmed;

  let match = /^P([1-4])\s+(.+)$/i.exec(trimmed);
  if (!match) {
    match = /^Player\s*([1-4])\s+(.+)$/i.exec(trimmed);
  }
  if (match) {
    player = Number.parseInt(match[1], 10);
    rest = match[2];
  }

  const canonical = rest.toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (canonical === 'reset') {
    return { systemAction: 'reset' };
  }
  if (canonical === 'power') {
    return { systemAction: 'power' };
  }

  const bitMap = {
    a: 0x01,
    b: 0x02,
    select: 0x04,
    start: 0x08,
    up: 0x10,
    down: 0x20,
    left: 0x40,
    right: 0x80,
  };

  if (!bitMap[canonical]) {
    return null;
  }

  return { player, bit: bitMap[canonical] };
}

function normalizedToMesenState(byte) {
  return [
    byte & 0x10 ? 'U' : '.',
    byte & 0x20 ? 'D' : '.',
    byte & 0x40 ? 'L' : '.',
    byte & 0x80 ? 'R' : '.',
    byte & 0x08 ? 'S' : '.',
    byte & 0x04 ? 's' : '.',
    byte & 0x02 ? 'B' : '.',
    byte & 0x01 ? 'A' : '.',
  ].join('');
}

function mesenSystemActionState(actions) {
  const reset = actions && actions.reset;
  const power = actions && actions.power;
  return `${reset ? 'R' : '.'}${power ? 'P' : '.'}`;
}

function parseBk2(inputBuffer, inputPath) {
  const entries = unzipSync(new Uint8Array(inputBuffer));
  const inputLogEntry = findZipEntry(entries, 'Input Log.txt');
  const headerEntry = findZipEntry(entries, 'Header.txt');
  if (!inputLogEntry) {
    fail('BK2 is missing Input Log.txt');
  }

  const header = headerEntry
    ? parseSimpleKeyValueLines(Buffer.from(headerEntry).toString('utf8'))
    : Object.create(null);

  if (boolFromHeader(header.StartsFromSavestate) || boolFromHeader(header.StartsFromSaveRam)) {
    fail('Savestate-anchored and save-RAM-anchored BK2 movies are not supported');
  }
  if (findZipEntry(entries, 'Core.bin') || findZipEntry(entries, 'CoreText.txt') || findZipEntry(entries, 'MovieSaveRam.bin')) {
    fail('Savestate-anchored and save-RAM-anchored BK2 movies are not supported');
  }

  const inputText = Buffer.from(inputLogEntry).toString('utf8');
  const lines = stripBom(inputText).split(/\r?\n/);
  let logKey = null;
  const frameLines = [];
  for (const line of lines) {
    if (line.startsWith('LogKey:')) {
      logKey = line.slice('LogKey:'.length);
    } else if (line.startsWith('|')) {
      frameLines.push(line.trimEnd());
    }
  }

  if (!logKey) {
    fail('BK2 Input Log.txt is missing LogKey');
  }

  const groups = logKey
    .split('#')
    .filter(Boolean)
    .map(group => group.split('|').filter(Boolean));

  if (!groups.length) {
    fail('BK2 LogKey did not contain any control groups');
  }

  let maxPlayer = 0;
  const frames = frameLines.map((line, frameIndex) => {
    const segments = line.split('|').slice(1, -1);
    if (segments.length !== groups.length) {
      fail(`BK2 frame ${frameIndex} does not match LogKey group count`);
    }

    const players = [0, 0, 0, 0];
    const systemActions = { reset: false, power: false };
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
      const names = groups[groupIndex];
      const segment = segments[groupIndex];
      if (segment.includes(',')) {
        fail('BK2 movies with axis inputs are not supported');
      }
      if (segment.length !== names.length) {
        fail(`BK2 frame ${frameIndex} has a group length mismatch`);
      }

      for (let i = 0; i < names.length; i += 1) {
        const pressed = segment[i] !== '.' && segment[i] !== ' ';
        const mapping = parsePlayerButton(names[i]);
        if (!mapping) {
          if (pressed) {
            fail(`Unsupported BK2 control encountered while pressed: ${names[i]}`);
          }
          continue;
        }
        if (mapping.systemAction) {
          if (pressed) {
            systemActions[mapping.systemAction] = true;
          }
          continue;
        }
        maxPlayer = Math.max(maxPlayer, mapping.player);
        if (pressed) {
          players[mapping.player - 1] |= mapping.bit;
        }
      }
    }

    return { players, systemActions };
  });

  if (!frames.length) {
    fail('BK2 did not contain any frames');
  }

  return {
    sourceFormat: 'bk2',
    frames,
    playerCount: Math.max(1, maxPlayer || 1),
    romName: normalizeRomName(header.GameName, inputPath),
    sha1: header.SHA1 || '',
    region: header.PAL === '1' ? 'Pal' : 'Ntsc',
  };
}

function unsupported(reason) {
  fail(`Unsupported: ${reason}`);
}

function fm2FieldHasMeaningfulInput(field) {
  return /[^.\s]/.test(field || '');
}

function parseFm2Joy(field, context = 'FM2 gamepad field') {
  if (field.length !== 8) {
    fail(`Expected an 8-character ${context}, got ${field.length}`);
  }
  let byte = 0;
  const isPressed = ch => ch !== '.' && ch !== ' ';
  if (isPressed(field[0])) byte |= 0x80; // R
  if (isPressed(field[1])) byte |= 0x40; // L
  if (isPressed(field[2])) byte |= 0x20; // D
  if (isPressed(field[3])) byte |= 0x10; // U
  if (isPressed(field[4])) byte |= 0x08; // T(Start)
  if (isPressed(field[5])) byte |= 0x04; // S(Select)
  if (isPressed(field[6])) byte |= 0x02; // B
  if (isPressed(field[7])) byte |= 0x01; // A
  return byte;
}

function findFm2RecordStart(buffer) {
  let lineStart = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    if (i === lineStart && buffer[i] === 0x7c) {
      return i;
    }
    if (buffer[i] === 0x0a) {
      lineStart = i + 1;
    }
  }
  return -1;
}

function parseFm2(inputBuffer, inputPath) {
  const recordStart = findFm2RecordStart(inputBuffer);
  if (recordStart === -1) {
    fail('FM2 did not contain an input log');
  }

  const headerText = Buffer.from(inputBuffer.subarray(0, recordStart)).toString('utf8');
  const headerLines = stripBom(headerText).split(/\r?\n/).filter(Boolean);
  if (!headerLines.length || headerLines[0] !== 'version 3') {
    fail('Only FM2 version 3 is supported');
  }

  const header = Object.create(null);
  const comments = [];
  for (const line of headerLines) {
    const space = line.indexOf(' ');
    const key = space === -1 ? line : line.slice(0, space);
    const value = space === -1 ? '' : line.slice(space + 1);
    if (key === 'comment') {
      comments.push(value);
    } else {
      header[key] = value;
    }
  }

  if (typeof header.savestate === 'string' && header.savestate.trim() !== '') {
    unsupported('Relies on savestates');
  }

  const binary = boolFromHeader(header.binary);
  const fourscore = boolFromHeader(header.fourscore);
  const port0 = header.port0 ? parseIntStrict(header.port0, 'port0') : 1;
  const port1 = header.port1 ? parseIntStrict(header.port1, 'port1') : 1;
  const port2 = header.port2 ? parseIntStrict(header.port2, 'port2') : 0;

  const declaredNonstandardStandardPorts = !fourscore && (port0 !== 1 || port1 !== 1);
  const declaredExpansionHardware = port2 !== 0;

  const frames = [];
  if (binary) {
    if (declaredNonstandardStandardPorts || declaredExpansionHardware) {
      unsupported('Relies on nonstandard hardware (binary FM2 cannot be safely inspected)');
    }

    let pos = recordStart;
    if (inputBuffer[pos] !== 0x7c) {
      fail('Malformed binary FM2 input log');
    }
    pos += 1;

    const recordSize = fourscore ? 5 : 3; // command + pads
    while (pos + recordSize <= inputBuffer.length) {
      const command = inputBuffer[pos++];
      const systemActions = { reset: false, power: false };
      if (command === 1) {
        systemActions.reset = true;
      } else if (command === 2) {
        systemActions.power = true;
      } else if (command === 4 || command === 8) {
        unsupported('Relies on FDS input');
      } else if (command !== 0) {
        unsupported(`Relies on unsupported FM2 command ${command}`);
      }

      const players = [0, 0, 0, 0];
      if (fourscore) {
        players[0] = inputBuffer[pos++];
        players[1] = inputBuffer[pos++];
        players[2] = inputBuffer[pos++];
        players[3] = inputBuffer[pos++];
      } else {
        players[0] = inputBuffer[pos++];
        players[1] = inputBuffer[pos++];
      }
      frames.push({ players, systemActions });
    }
  } else {
    const bodyText = Buffer.from(inputBuffer.subarray(recordStart)).toString('latin1');
    const lines = bodyText.split(/\r?\n/).filter(line => line.startsWith('|'));
    for (const line of lines) {
      const parts = line.split('|');
      const command = parseIntStrict(parts[1] || '0', 'FM2 command');
      const systemActions = { reset: false, power: false };
      if (command === 1) {
        systemActions.reset = true;
      } else if (command === 2) {
        systemActions.power = true;
      } else if (command === 4 || command === 8) {
        unsupported('Relies on FDS input');
      } else if (command !== 0) {
        unsupported(`Relies on unsupported FM2 command ${command}`);
      }

      const players = [0, 0, 0, 0];
      if (fourscore) {
        if (parts.length < 7) {
          fail('Malformed Four Score FM2 record');
        }
        players[0] = parseFm2Joy(parts[2], 'FM2 player 1 gamepad field');
        players[1] = parseFm2Joy(parts[3], 'FM2 player 2 gamepad field');
        players[2] = parseFm2Joy(parts[4], 'FM2 player 3 gamepad field');
        players[3] = parseFm2Joy(parts[5], 'FM2 player 4 gamepad field');
        if (fm2FieldHasMeaningfulInput(parts[6] || '')) {
          unsupported('Relies on expansion-port input');
        }
      } else {
        if (parts.length < 5) {
          fail('Malformed FM2 record');
        }

        const port0Field = parts[2] || '';
        const port1Field = parts[3] || '';
        const port2Field = parts[4] || '';

        if (port0 === 1) {
          players[0] = parseFm2Joy(port0Field, 'FM2 player 1 gamepad field');
        } else if (fm2FieldHasMeaningfulInput(port0Field)) {
          unsupported('Relies on nonstandard hardware on controller port 1');
        }

        if (port1 === 1) {
          players[1] = parseFm2Joy(port1Field, 'FM2 player 2 gamepad field');
        } else if (fm2FieldHasMeaningfulInput(port1Field)) {
          unsupported('Relies on nonstandard hardware on controller port 2');
        }

        if (declaredExpansionHardware && fm2FieldHasMeaningfulInput(port2Field)) {
          unsupported('Relies on expansion-port input');
        }

        if (!declaredExpansionHardware && fm2FieldHasMeaningfulInput(port2Field)) {
          unsupported('Relies on expansion-port input');
        }
      }
      frames.push({ players, systemActions });
    }
  }
  if (!frames.length) {
    fail('FM2 did not contain any frames');
  }

  let romName = header.romFilename || path.basename(inputPath);
  let author = '';
  for (const comment of comments) {
    const match = /^author\s+(.+)$/i.exec(comment);
    if (match) {
      author = match[1].trim();
      break;
    }
  }

  return {
    sourceFormat: 'fm2',
    frames,
    playerCount: fourscore ? 4 : 2,
    romName: normalizeRomName(romName, inputPath),
    sha1: '',
    region: boolFromHeader(header.palFlag) ? 'Pal' : 'Ntsc',
    author,
  };
}

function famtasiaToNormal(byte) {
  let out = 0;
  if (byte & 0x20) out |= 0x01; // A
  if (byte & 0x10) out |= 0x02; // B
  if (byte & 0x40) out |= 0x04; // Select
  if (byte & 0x80) out |= 0x08; // Start
  if (byte & 0x04) out |= 0x10; // Up
  if (byte & 0x08) out |= 0x20; // Down
  if (byte & 0x02) out |= 0x40; // Left
  if (byte & 0x01) out |= 0x80; // Right
  return out;
}

function readAsciiZ(buffer, start, length) {
  const slice = buffer.subarray(start, start + length);
  const zero = slice.indexOf(0);
  const end = zero === -1 ? slice.length : zero;
  return Buffer.from(slice.subarray(0, end)).toString('latin1');
}

function parseFmv(inputBuffer, inputPath) {
  if (inputBuffer.length < 0x90) {
    fail('FMV file is too small');
  }
  if (inputBuffer[0] !== 0x46 || inputBuffer[1] !== 0x4d || inputBuffer[2] !== 0x56 || inputBuffer[3] !== 0x1a) {
    fail('Not a Famtasia FMV file');
  }

  const saveFlag = (inputBuffer[4] & 0x80) !== 0;
  if (saveFlag) {
    fail('Savestate-anchored FMV movies are not supported');
  }

  const ctrl1 = (inputBuffer[5] & 0x80) !== 0;
  const ctrl2 = (inputBuffer[5] & 0x40) !== 0;
  const fds = (inputBuffer[5] & 0x20) !== 0;
  const ctrl3 = (inputBuffer[5] & 0x08) !== 0;
  const ctrl4 = (inputBuffer[5] & 0x04) !== 0;

  if (fds) {
    fail('FMV movies using FDS input are not supported');
  }

  const enabled = [ctrl1, ctrl2, ctrl3, ctrl4];
  const bytesPerFrame = enabled.filter(Boolean).length;
  if (!bytesPerFrame) {
    fail('FMV does not contain any controllers');
  }

  const frameBytes = inputBuffer.length - 0x90;
  const frameCount = Math.floor(frameBytes / bytesPerFrame);
  const frames = [];
  let pos = 0x90;
  for (let frame = 0; frame < frameCount; frame += 1) {
    const players = [0, 0, 0, 0];
    if (ctrl1) players[0] = famtasiaToNormal(inputBuffer[pos++]);
    if (ctrl2) players[1] = famtasiaToNormal(inputBuffer[pos++]);
    if (ctrl3) players[2] = famtasiaToNormal(inputBuffer[pos++]);
    if (ctrl4) players[3] = famtasiaToNormal(inputBuffer[pos++]);
    frames.push({ players, systemActions: { reset: false, power: false } });
  }

  if (!frames.length) {
    fail('FMV did not contain any frames');
  }

  const playerCount = enabled.reduce((count, flag) => count + (flag ? 1 : 0), 0);
  return {
    sourceFormat: 'fmv',
    frames,
    playerCount,
    romName: normalizeRomName(readAsciiZ(inputBuffer, 0x50, 64), inputPath),
    sha1: '',
    region: 'Ntsc',
    author: '',
  };
}

function buildGameSettings(movie) {
  const lines = [
    `MesenVersion ${MESEN_VERSION}`,
    `MovieFormatVersion ${MOVIE_FORMAT_VERSION}`,
    `GameFile ${movie.romName}`,
    'emu.consoleType Nes',
    'nes.consoleType Nes001',
    `nes.region ${movie.region === 'Pal' ? 'Pal' : 'Ntsc'}`,
    'nes.ramPowerOnState AllZeros',
    'nes.randomizeMapperPowerOnState false',
    'nes.randomizeCpuPpuAlignment false',
    'nes.port1.type NesController',
    'nes.port2.type NesController',
    'nes.expport.type None',
  ];

  if (movie.sha1) {
    lines.splice(3, 0, `SHA1 ${movie.sha1}`);
  }

  if (movie.playerCount > 2) {
    const replaceLine = (prefix, value) => {
      const index = lines.findIndex(line => line.startsWith(prefix));
      if (index >= 0) lines[index] = `${prefix}${value}`;
    };
    replaceLine('nes.port1.type ', 'FourScore');
    replaceLine('nes.port2.type ', 'None');
    lines.push('nes.port1subports[0].type NesController');
    lines.push('nes.port1subports[1].type NesController');
    lines.push('nes.port1subports[2].type NesController');
    lines.push('nes.port1subports[3].type NesController');
  }

  return `${lines.join('\n')}\n`;
}

function buildInputTxt(movie) {
  const rows = [];
  for (const frame of movie.frames) {
    const players = frame.players || [0, 0, 0, 0];
    const p1 = normalizedToMesenState(players[0] || 0);
    const p2 = normalizedToMesenState(players[1] || 0);
    const p3 = normalizedToMesenState(players[2] || 0);
    const p4 = normalizedToMesenState(players[3] || 0);
    const system = mesenSystemActionState(frame.systemActions);

    if (movie.playerCount > 2) {
      const combined = `${p1}:${p2}:${p3}:${p4}`;
      rows.push(`|${system}|${combined}`);
    } else {
      rows.push(`|${system}|${p1}|${p2}`);
    }
  }
  return `${rows.join('\n')}\n`;
}

function buildMmo(movie, outputPath) {
  const entries = {
    'Input.txt': strToU8(buildInputTxt(movie)),
    'GameSettings.txt': strToU8(buildGameSettings(movie)),
  };

  if (movie.author) {
    entries['MovieInfo.txt'] = strToU8(`Author ${movie.author}\nDescription\nConverted from ${movie.sourceFormat.toUpperCase()} by tas-converter\n`);
  }

  const zipped = zipSync(entries, { level: 6 });
  fs.writeFileSync(outputPath, Buffer.from(zipped));
}

function parseMovie(inputBuffer, inputPath) {
  const ext = extLower(inputPath);
  switch (ext) {
    case '.bk2': return parseBk2(inputBuffer, inputPath);
    case '.fm2': return parseFm2(inputBuffer, inputPath);
    case '.fmv': return parseFmv(inputBuffer, inputPath);
    default:
      fail(`Unsupported input extension: ${ext}`);
  }
}

function outputPathForInput(inputPath) {
  return path.join(path.dirname(inputPath), `${path.parse(inputPath).name}.mmo`);
}

function convertFile(inputPath, explicitOutputPath) {
  const resolvedInputPath = path.resolve(inputPath);
  if (!fs.existsSync(resolvedInputPath)) {
    fail(`Input file not found: ${resolvedInputPath}`);
  }

  const inputBuffer = fs.readFileSync(resolvedInputPath);
  const movie = parseMovie(inputBuffer, resolvedInputPath);
  const outputPath = explicitOutputPath ? path.resolve(explicitOutputPath) : outputPathForInput(resolvedInputPath);
  buildMmo(movie, outputPath);
  return outputPath;
}

module.exports = {
  SUPPORTED_EXTENSIONS,
  convertFile,
  isSupportedInputPath,
  outputPathForInput,
};
