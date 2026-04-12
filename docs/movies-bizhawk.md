# BizHawk movie format (`.bk2`)

## Version / source context

- Program: **BizHawk 2.11** (latest release as of 2026-04-12)
- Format behavior documented from the current BizHawk movie code paths examined in the `TASEmulators/BizHawk` source snapshot used during analysis
- Scope of this document: the native **BK2** movie format, with emphasis on NES-relevant behavior but including optional/irrelevant parts of the format too

## Overview

BizHawk's standard native movie format is **`.bk2`**.

A BK2 file is a **ZIP archive** containing a handful of named files (BizHawk's code calls them "lumps"). The core movie payload is text-based, plus optional JSON and optional binary blobs when the movie is anchored to a savestate or save RAM.

BK2 is a **cross-system** movie format. It is not NES-specific. What makes a BK2 represent an NES movie is the movie metadata, the sync-settings JSON, and the controller layout used in the input log.

## High-level structure

A normal BK2 archive contains these standard entries:

- `Header.txt`
- `Comments.txt`
- `Subtitles.txt`
- `SyncSettings.json`
- `Input Log.txt`

Optional entries may also be present:

- `Core.bin`
- `CoreText.txt`
- `Framebuffer.bmp`
- `MovieSaveRam.bin`

The standard entries are the movie's metadata, notes, subtitles, sync settings, and input log. The optional entries are used when the movie does not begin from ordinary power-on/reset.

## Required vs optional entries

In practice, the load-bearing entries are:

- `Header.txt`
- `Input Log.txt`

`SyncSettings.json` is highly important for deterministic playback and should normally be treated as part of a valid native movie, but BizHawk's loader treats it as optional at load time.

`Comments.txt` and `Subtitles.txt` are optional.

The savestate / save-RAM-related entries are optional and only appear when relevant.

## `Header.txt`

### Format

`Header.txt` is plain text.

Each line is:

```text
<key> <value>
```

There is no special quoting or escaping layer in the serializer itself. The key and value are separated by the first space on the line.

### Common keys

The code recognizes a standard set of movie-header keys, including:

- `emuVersion`
- `OriginalEmuVersion`
- `MovieVersion`
- `Platform`
- `GameName`
- `Author`
- `rerecordCount`
- `StartsFromSavestate`
- `StartsFromSaveRam`
- `SHA1`
- `SHA256`
- `MD5`
- `CRC32`
- `FirmwareSHA1`
- `PAL`
- `BoardName`
- `SyncSettings`
- `CycleCount`
- `ClockRate`
- `Core`

### Typical NES-relevant header fields

For an ordinary NES BK2, the most important fields are:

- `MovieVersion`
- `Platform` — typically `NES`
- `GameName`
- `Author`
- `rerecordCount`
- a ROM hash field, usually `SHA1`
- `Core` — for example `NesHawk`
- optionally `BoardName`
- optionally `PAL`

Depending on the loaded system and settings, BizHawk may also add other system-specific fields. For NES-family movies, that can include things like a VS-system flag.

### Notes on hashes

Despite the key name `SHA1`, the code comments indicate that the historical hash field naming is a bit messy and may refer to CRC32, MD5, or SHA1 depending on context. For native BK2 generation, using the actual ROM SHA-1 is the cleanest interpretation.

## `Comments.txt`

This file is plain text.

Each non-empty line is one comment entry.

BizHawk writes every comment line and reads them back as a simple list of strings.

## `Subtitles.txt`

This file is plain text.

Each non-empty line is one serialized subtitle entry. BizHawk parses each line into its subtitle structure and sorts the subtitle list after loading.

The exact subtitle record grammar is owned by the subtitle parser, but as a container format matter, `Subtitles.txt` is simply newline-separated serialized subtitle lines.

## `SyncSettings.json`

This file stores the movie's sync settings as JSON.

For NES, this is where controller topology and other sync-relevant emulator settings live. In practice, this is the important machine-readable description of how BizHawk expects the controller/device environment to be configured for the movie.

For example, imported NES movies may set left/right controller ports, Four Score usage, and other controller-related sync settings through this JSON.

## `Input Log.txt`

### Outer wrapper

BizHawk writes the input log in this general form:

```text
[Input]
LogKey:...
|...frame 0...|
|...frame 1...|
...
[/Input]
```

The wrapper is part of the on-disk BK2 format.

### `LogKey`

`LogKey` is documentation for the layout of the frame strings.

It is generated from the controller definition. It describes button names and group order, but it is not itself the enforcement mechanism for playback. It is still important, because it tells a human or converter what the columns in the frame log mean.

### Frame-line encoding

Each input frame is stored as a mnemonic string generated from the current controller definition.

General rules:

- each frame line starts with `|`
- controls are emitted in ordered groups
- **boolean buttons** are single-character mnemonics when pressed, or `.` when not pressed
- **axes** are written as decimal values padded left to width 5 and followed by a comma
- each control group ends with `|`

So the BK2 input log is textual, controller-definition-driven, and self-documented by the `LogKey` line.

### Important consequence

Because the layout is controller-definition-driven, BK2 is not inherently tied to one specific console or peripheral. The same overall format can represent NES, SNES, Game Boy, etc.; the meaning of the frame strings depends on the movie's platform metadata and controller definition.

## Optional start-state data

BK2 supports movies that do **not** begin from ordinary power-on/reset.

### `Core.bin` or `CoreText.txt`

If a movie begins from a savestate, BizHawk stores the initial emulator state in either:

- `Core.bin` — binary savestate, or
- `CoreText.txt` — text savestate

Only one of those will typically be present.

### `Framebuffer.bmp`

If a savestate-anchored movie also has a captured framebuffer preview, it is stored as `Framebuffer.bmp`.

### `MovieSaveRam.bin`

If a movie begins from save RAM instead of a full savestate, the initial save RAM is stored here.

## Time / cycle metadata

For systems or cores where cycle timing is relevant, BizHawk may store:

- `ClockRate`
- `CycleCount`

If the movie was not actually emulated to the end, invalid cycle-count data is removed rather than retained.

## TAS project relation

BizHawk also has a `.tasproj` format used by TAStudio. `.tasproj` is not a separate movie language from scratch; it is effectively BK2 plus extra authoring/project data such as lag logs, greenzone history, markers, branches, and session data.

That format is intentionally out of scope for this document, but it matters conceptually because BK2 is the core playback format underneath it.

## Practical interpretation for NES use

For a normal NES BK2, the key pieces are:

- `Header.txt` with `Platform NES`, ROM hash, core name, author, etc.
- `SyncSettings.json` describing the NES sync/device setup
- `Input Log.txt` containing one textual frame record per frame

Everything else is either optional notes/subtitles or non-power-on startup support.

## Summary

BK2 is:

- a ZIP container
- with plain-text metadata and input log files
- plus JSON sync settings
- plus optional savestate/save-RAM/buffer data
- designed to be cross-system
- made self-describing at the input-log level through `LogKey`

For simple movies, the essential shape is:

- `Header.txt`
- `SyncSettings.json`
- `Input Log.txt`

with optional comments, subtitles, and non-power-on startup data.
