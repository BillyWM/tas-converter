# BizHawk CDL format (`.cdl`)

## Version / source context

- Program: **BizHawk 2.11** (current release line at the time of writing)
- Format behavior documented from the current BizHawk source snapshot examined during analysis
- Primary sources examined:
  - `src/BizHawk.Emulation.Common/Base Implementations/CodeDataLog.cs`
  - `src/BizHawk.Client.EmuHawk/tools/CDL.cs`
  - `src/BizHawk.Emulation.Cores/Consoles/Nintendo/NES/NES.ICodeDataLogger.cs`
- Scope of this document: the native **BizHawk CDL container format**, plus the NES-specific subtype details visible in the examined source snapshot

## Overview

BizHawk uses the extension **`.cdl`** for code/data log files.

Unlike FCEUX and Mesen2, BizHawk's CDL format is a **generic container format** used by multiple cores rather than a single fixed flat byte layout.

A BizHawk CDL file is a **binary structured file** containing:

1. a format identifier string
2. a subtype string
3. a block count
4. a sequence of named blocks, each with raw byte data

The actual meaning of each byte is **core-defined**, not globally defined by the container.

## High-level structure

Current BizHawk files written by `CodeDataLog.Save()` have this logical structure:

```text
file header
subtype string
block count
repeated block entries:
    block name string
    block length (Int32)
    block bytes
```

The exact binary encoding of strings is the standard .NET `BinaryWriter.Write(string)` format:

- length-prefixed
- UTF-8 encoded
- not null-terminated
- not fixed-width except where the code explicitly pads a value before writing it

## File identifier

BizHawk currently writes the identifier string:

```text
BIZHAWK-CDL-2
```

This is written using `.NET BinaryWriter.Write(string)`, so it is **not** stored as raw ASCII alone; it is stored as a .NET length-prefixed string.

## Subtype string

Immediately after the file identifier, BizHawk writes the subtype string.

For current version-2 files, it writes:

- `SubType`, padded right to 15 characters before writing

On load, BizHawk reads that string and trims trailing spaces.

Examples of subtypes depend on the core. In the examined NES implementation, the subtype is:

```text
NES
```

## Block count

After the subtype string, BizHawk writes a 32-bit signed integer block count.

This is the number of named data blocks that follow.

## Block entries

Each block is written as:

1. block name string (`BinaryWriter.Write(string)`)
2. block length (`Int32`)
3. raw block bytes

Each block's byte array is stored exactly as-is.

The container does not impose any meaning on the bytes.

## Generic container properties

### Named blocks

Because blocks are named, BizHawk CDL files are structurally self-describing at the memory-region level.

The names are core-defined, such as memory-domain names.

### Compatibility check

When BizHawk loads a CDL file, it checks structural compatibility against a newly created CDL layout from the active core.

The compatibility check verifies:

- matching subtype
- matching number of blocks
- matching block names
- matching block lengths

It does **not** compare the actual block contents.

### Logical append / merge

BizHawk supports appending one CDL to another by performing a bytewise logical OR on corresponding blocks.

## Legacy format support

BizHawk also recognizes an older identifier:

```text
BIZHAWK-CDL-1
```

For that legacy case, the loader hardcodes the subtype to:

```text
PCE
```

The current writer only writes version 2.

## Notes on `SubVer`

The in-memory `CodeDataLog` object has both:

- `SubType`
- `SubVer`

However, in the current writer examined here, `SubVer` is **not serialized into the file**.

The current on-disk format writes the identifier, subtype, block count, and block data only.

## NES subtype in the examined source snapshot

In the NES implementation examined here, `NewCDL()` constructs a subtype:

- `SubType = "NES"`
- `SubVer = 0`

and allocates blocks using memory-domain names.

The visible block names created by that code are:

- `RAM`
- optionally `Save RAM`
- optionally `Battery RAM`

The examined source snapshot does **not** create a PRG-ROM block in this particular NES implementation.

## NES byte semantics in the examined source snapshot

In the examined NES implementation, byte flags are defined as:

- `0x01` — `ExecFirst`
- `0x02` — `ExecOperand`
- `0x04` — `Data`

These flags are specific to that NES implementation and are not global BizHawk CDL semantics.

### NES logging behavior shown in the examined code

The examined NES code logs:

- execution-first accesses via `ExecFirst`
- data reads via `Data`
- memory-domain hits only for mapped `RAM` and `Save RAM` cases shown in that implementation

As with all BizHawk CDLs, the meaning comes from the core implementation rather than the generic container.

## File extension and UI behavior

BizHawk's UI uses the `.cdl` extension for these files.

The CDL tool supports:

- creating a new CDL
- loading a `.cdl`
- saving a `.cdl`
- appending / OR-merging another `.cdl`
- clearing current data

The container format itself carries no comments, disassembly text, labels, or hashes.

## Practical interpretation

A BizHawk CDL file should be thought of as:

- a structured binary container
- identified by `BIZHAWK-CDL-2`
- containing one or more named byte arrays
- with byte meanings determined by the active core subtype

So, unlike FCEUX and Mesen2, BizHawk CDL files are not just “one byte per ROM byte” in a single flat implicit layout. They are typed, named-region containers.

## Summary

For the current BizHawk format examined here, a `.cdl` file is:

- a binary container using .NET `BinaryWriter` string encoding
- beginning with `BIZHAWK-CDL-2`
- followed by a subtype string and block count
- followed by named blocks of raw bytes
- with byte semantics defined by the core-specific subtype implementation
