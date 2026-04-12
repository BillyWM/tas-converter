# Mesen2 CDL format (`.cdl`)

## Version / source context

- Program: **Mesen2 2.1.1**
- Format behavior documented from the uploaded **`Mesen2-master(1).zip`** source tree
- Primary sources examined:
  - `Core/Debugger/CodeDataLogger.h`
  - `Core/Debugger/CodeDataLogger.cpp`
  - `Core/Debugger/DebugTypes.h`
  - `Core/NES/Debugger/NesCodeDataLogger.h`
  - `Core/NES/Debugger/NesDebugger.cpp`
  - `Core/NES/Debugger/NesDebugger.h`
- Scope of this document: the native **CDL** file format as implemented by Mesen2, with emphasis on NES behavior but including older/optional compatibility behavior too

## Overview

Mesen2 uses the extension **`.cdl`** for code/data log files.

For NES, a CDL file is a **flat binary file**. In current Mesen2, it is written as:

1. a fixed 9-byte header
2. a PRG-ROM CDL byte array
3. optionally, a CHR-ROM CDL byte array immediately appended after PRG-ROM data

The file does **not** use ZIP, JSON, XML, or any text wrapper.

## High-level structure

For NES, the current format is:

```text
offset  size                    meaning
0x00    5                       ASCII "CDLv2"
0x05    4                       little-endian ROM CRC32
0x09    prgRomSize              PRG-ROM CDL bytes
...     chrRomSize (optional)   CHR-ROM CDL bytes
```

The 9-byte prefix exists for current files written by Mesen2.

## Current header

### Magic

The file begins with the ASCII bytes:

```text
CDLv2
```

This is a literal 5-byte header, not a C string and not length-prefixed.

### CRC32

Immediately after the magic, Mesen2 writes the loaded ROM CRC32 as a **4-byte little-endian unsigned integer**.

This CRC is used when loading CDL files if the caller wants auto-reset-on-mismatch behavior.

## Main payload layout

### PRG-ROM section

The PRG-ROM section is always the first payload section after the 9-byte header.

Its length is exactly the size of the emulator's NES PRG-ROM memory region.

Each byte in this section corresponds 1:1 to one byte of PRG ROM.

### CHR-ROM section

If the loaded game has CHR ROM, Mesen2 appends a second byte array immediately after the PRG-ROM section.

Its length is exactly the size of the emulator's NES CHR-ROM memory region.

There is **no extra delimiter or size field** between the PRG and CHR sections. The split is inferred from the known PRG-ROM size of the loaded game.

If the loaded game has **no CHR ROM**, this section is omitted.

## Backward compatibility behavior

When loading, Mesen2 also accepts an older headerless format.

If the file does **not** begin with `CDLv2`, Mesen2 treats the file as an older raw CDL payload without header or CRC and loads it directly as:

- PRG-ROM bytes first
- any remaining bytes as the appended CHR-ROM CDL payload

In this compatibility path, Mesen2 logs a warning that the CDL file does not contain a header/CRC and may be incompatible.

## Generic byte flags

The core generic CDL flags used by Mesen2 are:

- `0x01` — Code
- `0x02` — Data
- `0x04` — JumpTarget
- `0x08` — SubEntryPoint

These are the base flags defined in `DebugTypes.h`.

A given byte may have multiple bits set.

## NES-specific byte semantics

### PRG-ROM bytes

For NES PRG-ROM entries, the generic flags mean:

- `0x01` — byte executed as code
- `0x02` — byte read as data
- `0x04` — marked as a jump target
- `0x08` — marked as a subroutine/function entry point

In addition, NES defines one extra flag:

- `0x80` — PCM / DMC sample data (`PcmData`)

So NES PRG-ROM bytes can use:

- `0x01`
- `0x02`
- `0x04`
- `0x08`
- `0x80`

These bits can combine.

### CHR-ROM bytes

For appended NES CHR-ROM entries, Mesen2 reuses the same byte structure, but the practical interpretation is different:

- `0x01` is used for **PPU rendering reads** (drawn/rendered CHR)
- `0x02` is used for **non-rendering/programmatic reads**

The generic jump-target and sub-entry-point bits are not meaningful for CHR-ROM in ordinary NES use.

## How the data is produced

### PRG-ROM logging

For NES CPU execution and reads:

- instruction fetches / operands mark PRG bytes as code
- non-dummy reads mark PRG bytes as data
- DMC DMA reads mark PRG bytes as data and also set the NES-specific `0x80` PCM-data bit

### CHR-ROM logging

For NES PPU reads:

- rendering reads mark CHR-ROM bytes with the code bit (`0x01`)
- this is treated as “drawn/rendered CHR” in statistics

## File identification / compatibility assumptions

A CDL file is meaningful only relative to the loaded ROM's memory layout.

For current `CDLv2` files, Mesen2 stores the ROM CRC32 in the file header.

When loading with CRC checking enabled, Mesen2 can reject or ignore mismatched files.

Even with a matching CRC, the file structure still assumes the same PRG-ROM and CHR-ROM sizes.

## Statistics / interpretation

For generic PRG-ROM CDL data, Mesen2 counts:

- code bytes
- data bytes
- total bytes

For NES with CHR-ROM present, Mesen2 also reports:

- drawn CHR bytes — derived from the CHR section's `0x01` count
- total CHR bytes

## Strip/export implications

Because the file is just flag bytes aligned to PRG-ROM and CHR-ROM byte positions, it can be used directly to strip or preserve used/unused ROM bytes.

The format itself carries no disassembly text, labels, comments, or symbolic metadata.

## Summary

For NES in Mesen2 2.1.1, a `.cdl` file is:

- a raw binary file
- usually starting with `CDLv2` + little-endian CRC32
- followed by one byte per PRG-ROM byte
- optionally followed by one byte per CHR-ROM byte
- using bit flags to record code/data/render/jump-target/function-entry usage
