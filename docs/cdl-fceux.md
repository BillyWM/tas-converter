# FCEUX CDL format (`.cdl`)

## Version / source context

- Program: **FCEUX 2.2.3**
- Format behavior documented from the uploaded **`fceux-2.2.3.src.tar.gz`** source tree
- Primary sources examined:
  - `src/drivers/win/cdlogger.cpp`
  - `src/debug.cpp`
  - `src/ppu.cpp`
  - `src/sound.cpp`
  - `src/drivers/win/memview.cpp`
- Scope of this document: the native **CDL** file format as implemented by FCEUX 2.2.3, with emphasis on NES cartridge ROM logging including optional/less-important flag bits

## Overview

FCEUX uses the extension **`.cdl`** for code/data log files.

For FCEUX 2.2.3, a CDL file is a **flat binary blob with no header**.

For ordinary NES cartridge games, the file is written as:

1. one byte per PRG-ROM byte
2. optionally, one byte per CHR-ROM byte immediately appended after the PRG section

The file does **not** contain:

- a magic string
- a version number
- a checksum / hash
- an embedded ROM size field
- any text or metadata wrapper

## High-level structure

The save routine writes:

```text
offset  size                    meaning
0x00    prgSize                 PRG-ROM CDL bytes
...     chrSize (optional)      CHR-ROM CDL bytes
```

The exact sizes are not stored in the file; they are taken from the currently loaded game.

## PRG-ROM section

The first section is always the PRG-ROM CDL array.

Its length is exactly the loaded PRG-ROM size.

Each byte corresponds 1:1 to one byte of PRG ROM.

## CHR-ROM section

If the loaded game has CHR ROM, FCEUX appends a CHR-ROM CDL array immediately after the PRG-ROM section.

Its length is exactly the CHR-ROM size.

If the game does **not** have CHR ROM, FCEUX does **not** write a CHR section to the file.

Internally, FCEUX may still allocate a temporary 8 KiB video-log buffer for CHR-RAM cases, but that buffer is **not** written to the `.cdl` file when `cdloggerVideoDataSize == 0`.

## Loading behavior

When loading a `.cdl`, FCEUX simply reads bytes sequentially:

- first into the PRG-ROM CDL array
- then, if CHR-ROM logging exists for the current cart, into the CHR-ROM CDL array

There is no structural validation beyond EOF.

Loaded bytes are **OR-merged** into the current in-memory CDL arrays rather than replacing them byte-for-byte.

This means:

- partial files can still contribute data
- loading the same file multiple times is idempotent
- mismatched files are not rejected by signature or checksum

## Core byte semantics

### Low two bits

For both PRG and CHR arrays, the low two bits are the main usage flags:

- `0x01` — first category
- `0x02` — second category
- `0x03` — both categories

The meaning of those categories differs between PRG and CHR.

## PRG-ROM byte meanings

For PRG-ROM bytes, the primary meanings are:

- `0x01` — code
- `0x02` — data
- `0x03` — both code and data

These are the bits used for the main code/data coloring and for stripped-ROM export decisions.

### Additional PRG bits

FCEUX also stores extra implementation-specific metadata in higher bits.

Observed higher-bit uses in FCEUX 2.2.3 include:

- `0x04` / `0x08` — bank/location metadata derived from the CPU address at the time of logging
- `0x10` — marks code reached after an indirect `JMP ($xxxx)` target transition
- `0x20` — marks certain memory-access classes for data reads, based on opcode classification
- `0x40` — DPCM / PCM sample data
- `0x80` — code executed from the lower area (`$6000-$7FFF`), per source comment

These higher bits are not required to decide whether a byte was logged as code/data at all; the main code/data state is still the low two bits.

## CHR-ROM byte meanings

For CHR-ROM bytes, the primary meanings are:

- `0x01` — rendered by the PPU
- `0x02` — read programmatically (for example via `$2007` access paths)
- `0x03` — both rendered and programmatically read

FCEUX's UI treats these as distinct from PRG code/data even though they use the same low-bit pattern.

## How PRG logging is generated

FCEUX marks PRG bytes during CPU activity.

### Code marking

Instruction bytes are marked as code when executed.

### Data marking
n
Reads of mapped PRG-ROM data are marked as data.

### DPCM marking

DPCM sample reads additionally set the `0x40` bit on the affected PRG bytes.

## How CHR logging is generated

FCEUX marks CHR bytes during PPU activity.

### Render usage

CHR bytes used by rendering set the CHR `0x01` bit.

### Programmatic read usage

CHR bytes read through non-rendering access paths set the CHR `0x02` bit.

## File compatibility characteristics

The format carries no self-description.

A `.cdl` file only makes sense relative to the exact loaded cartridge layout, because the loader assumes:

- the current PRG-ROM size
- the current CHR-ROM size
- the current emulator/cart mapping context

There is no checksum or game identity in the file itself.

## Use in stripped-ROM export

When FCEUX exports a stripped NES ROM using CDL data, it checks only whether a byte's low two bits are nonzero.

That is, a PRG or CHR byte is considered “used” for stripping purposes if:

```text
(byte & 3) != 0
```

Higher metadata bits do not matter for that preserve/strip decision.

## Summary

For FCEUX 2.2.3, a `.cdl` file is:

- a raw binary file with no header
- PRG-ROM bytes first
- optional CHR-ROM bytes appended after PRG-ROM
- one byte per ROM byte
- with low two bits expressing the main code/data or render/read state
- and several higher PRG bits used for FCEUX-specific metadata
