# FCEUX movie format (`.fm2`)

## Version / source context

- Program: **FCEUX 2.2.3**
- Format behavior documented from the uploaded **`fceux-2.2.3.src.tar.gz`** source tree
- Primary sources examined:
  - `documentation/fm2.txt`
  - `src/movie.h`
  - `src/movie.cpp`
- Scope of this document: the native **FM2** movie format used by FCEUX 2.2.3, including optional and edge-case parts of the implementation

## Overview

FCEUX 2.2.3's native movie format is **`.fm2`**.

FM2 is primarily a **plain-text** movie format consisting of:

1. a header made of key-value pairs
2. an input log section that begins when a line starts with `|`
3. EOF as the end of the movie

The bundled documentation describes FM2 as ASCII plain text, and that is the normal form of the format. However, the implementation also supports a less common **binary input-log mode** enabled by the optional `binary 1` header key.

FCEUX also contains code for the older **FCM** format, but modern native movie handling in this source tree is centered on **FM2**.

## High-level structure

A normal `.fm2` file looks like this conceptually:

```text
version 3
emuVersion ...
rerecordCount ...
palFlag ...
romFilename ...
romChecksum ...
guid ...
fourscore ...
microphone ...
port0 ...
port1 ...
port2 ...
FDS ...
NewPPU ...
comment ...
subtitle ...
savestate ...
...
|... frame 0 ...|
|... frame 1 ...|
...
```

The first header line **must** be `version 3`.

The parser accepts header keys in any order after that first line, then transitions into record parsing when it encounters a line that starts with `|`.

## Text encoding and line endings

The bundled documentation describes FM2 as **ASCII plain text**.

Newlines may be either:

- `\n`
- `\r\n`

String values are single-line values. They cannot contain embedded newlines.

## Required / common header keys

### Integer / boolean-style keys

These are stored as decimal integers on one line each.

Common keys include:

- `version` — required; in this codebase it must be `3`
- `emuVersion` — emulator version used to create the movie
- `rerecordCount` — rerecord count
- `palFlag` — `0` or `1`
- `fourscore` — `0` or `1`
- `microphone` — `0` or `1`
- `port0`
- `port1`
- `port2`
- `FDS` — `0` or `1`
- `NewPPU` — `0` or `1`
- `binary` — `0` or `1`, enables binary input-log parsing/writing
- `length` — nonstandard / implementation detail used for limited loading in some contexts

### String keys

These consume the remainder of the line after the separating space.

Common keys include:

- `romFilename`
- `comment`
- `subtitle`

### Binary-blob-as-string keys

These use a textual encoding of binary data.

- `romChecksum` — MD5 hash of the ROM
- `savestate` — embedded savestate blob

The implementation will decode these values from either:

- base64-style form
- hex-string form

### GUID key

- `guid` — unique movie identifier used especially for savestate/movie association checks

## Meaning of important header keys

### `version`

This must be `3` for the parser in `src/movie.cpp` to accept the file as FM2.

### `emuVersion`

Numeric emulator version used when the movie was created.

### `rerecordCount`

Stores the rerecord count.

### `palFlag`

Whether the movie uses PAL timing.

### `romFilename`

The ROM filename as recorded by FCEUX.

This is informational. It is not the authoritative sync key.

### `romChecksum`

The MD5 hash of the ROM used to create the movie.

This is the real ROM identity field for matching purposes.

### `guid`

A unique identifier generated when the movie is created.

FCEUX uses this heavily when loading savestates during movie playback/recording to determine whether the savestate belongs to the same movie/timeline.

### `fourscore`

If true, the movie uses Four Score input layout instead of ordinary port-0 / port-1 interpretation.

When `fourscore` is enabled:

- `port0` and `port1` become irrelevant for input-log interpretation
- the input log carries four gamepad fields instead of two normal ports

### `microphone`

Whether the Famicom microphone setting was enabled.

### `port0`, `port1`, `port2`

These describe the configured input device types.

The bundled documentation for FM2 in this source tree describes supported values as:

- `port0`, `port1`
  - `SI_GAMEPAD = 1`
  - `SI_ZAPPER = 2`
- `port2`
  - `SIFC_NONE = 0`

The code stores all three as integers and uses them to decide how to parse or write each record.

### `FDS`

Whether the movie is associated with Famicom Disk System state.

### `NewPPU`

Whether the movie was recorded with the New PPU setting enabled.

### `comment`

Free-form memo text.

The bundled docs note a convention rather than a hard rule:

- the first token is often treated as a subject
- repeated subjects may be used to simulate multiline grouped comments
- the movie author is conventionally stored in a comment whose subject is `author`

The recording path in `src/movie.cpp` follows this convention by pushing `author <name>` into comments when an author is supplied.

### `subtitle`

Stored as raw strings in the header area.

At playback time, FCEUX splits each subtitle string at the first space:

- text before the first space = frame number
- text after the first space = subtitle message

So in practice the subtitle format is:

```text
subtitle <frame> <message>
```

### `savestate`

If present, the movie starts from an embedded savestate rather than plain power-on.

If absent, the movie is treated as starting from power-on.

The embedded savestate is serialized as a textual blob rather than as a separate binary file.

### `binary`

If present and true, the movie's input log is not stored as ordinary text records. Instead, after the header the file switches into a compact binary record stream.

This is an implementation-supported variant, not the usual human-editable FM2 form described by the bundled documentation.

### `length`

The implementation supports an optional `length` field used to stop loading after a specified number of frames.

This is not part of the simple user-facing FM2 description in `documentation/fm2.txt`. It is an implementation detail that shows up in more specialized workflows, including TAS Editor/project-related contexts.

## Input log: normal text form

In ordinary FM2 files, the input log consists of one line per frame.

Each line:

- begins with `|`
- ends with `|`
- encodes command bits and per-port/per-device input fields

The bundled documentation describes the general shape as:

```text
|c|port0|port1|port2|
```

In practice, the implementation includes an additional trailing separator so each line still both begins and ends with `|`, and the FC-expansion / port-2 field is currently empty in standard movie writing.

## Field `c`: command bitfield

The first field after the initial `|` is a decimal integer bitfield representing non-joypad commands that apply at the start of the frame.

The code defines these command bits:

- `MOVIECMD_RESET = 1`
- `MOVIECMD_POWER = 2`
- `MOVIECMD_FDS_INSERT = 4`
- `MOVIECMD_FDS_SELECT = 8`
- `MOVIECMD_VS_INSERTCOIN = 16`

The bundled `fm2.txt` documentation only explicitly documents reset in the command field, but the implementation supports the larger set above.

## Gamepad field format

For ordinary gamepads, a port field is exactly **8 characters** long.

Internally, the bit order mnemonic array in code is:

```text
A B S T U D L R
```

But the file is written from the highest bit down to the lowest bit, so the actual visible column order in FM2 text is:

```text
R L D U T S B A
```

where:

- `R` = Right
- `L` = Left
- `D` = Down
- `U` = Up
- `T` = Start
- `S` = Select
- `B` = B
- `A` = A

Pressed buttons are written using the mnemonic letter.

Unpressed buttons are written as `.`.

Any character other than `.` or space is treated as pressed when parsing.

Examples:

- `........` = no buttons
- `.......A` = A only
- `....T...` = Start only
- `R......A` = Right + A

## Zapper field format

If a port is configured as `SI_ZAPPER`, the text field contains space-separated decimal values:

```text
XXX YYY B Q Z
```

where:

- `XXX` = x coordinate (`%03d` style)
- `YYY` = y coordinate (`%03d` style)
- `B` = trigger/button pressed flag (`0` or `1`)
- `Q` = internal zapper-related field used by the emulator
- `Z` = variable-length decimal integer used internally by the emulator

This is a real part of the format, even though it is not relevant to ordinary joypad-only movies.

## Port-2 / FC-expansion field

In standard FM2 movie writing in this source tree, no FC-expansion-port data is currently logged.

The record writer still emits the empty field position and trailing delimiter.

So ordinary two-port lines end up looking conceptually like:

```text
|<commands>|<port0>|<port1>||
```

with the second-to-last field being the empty expansion-port field.

## Four Score layout

If `fourscore` is true, the record layout changes.

Instead of two ordinary input ports, the movie stores four gamepad fields.

Conceptually:

```text
|<commands>|<p1>|<p2>|<p3>|<p4>||
```

Each player field uses the same 8-character `RLDUTSBA`-style gamepad encoding described above.

When Four Score is enabled, `port0` and `port1` are effectively ignored for interpreting the log.

## Binary FM2 variant

Although FM2 is normally text, the implementation supports a binary input-log form triggered by the header line:

```text
binary 1
```

In this mode:

- the header is still textual
- after the header, the input section begins with a single `|`
- the remainder of the movie is a stream of fixed-size binary records

### Binary record contents

Each binary record begins with:

- 1 byte of command bits

Then input-device payloads follow.

If `fourscore` is enabled:

- 4 bytes for four joystick states

If `fourscore` is not enabled:

- 1 byte for each gamepad port
- 12 bytes for each zapper port
  - x
  - y
  - b
  - bogo
  - 64-bit `zaphit`

The loader computes record size from the header configuration and then reads records until EOF or until an optional `length` limit is reached.

## Movie length

There is no fundamental required header field for movie length in standard FM2.

Normally, length is determined by counting input records until EOF.

The implementation does support an optional `length` key used in some contexts to limit how many records are loaded.

## Start state semantics

### Power-on movie

If there is **no** `savestate` key, the movie starts from power-on.

### Savestate-anchored movie

If a `savestate` key is present, the movie starts from that embedded savestate.

The recording code can create either kind of movie depending on how recording begins.

## Savestate / movie interaction

The `guid` field and movie timeline data are used when loading savestates during movie playback or recording.

The code contains substantial logic for:

- checking whether a savestate belongs to the same movie
- checking whether it belongs to the same timeline
- deciding whether to truncate or replace movie data after load
- handling post-movie savestates

This is not a separate file-format component, but it is an important part of how FM2 metadata is actually used by FCEUX.

## Comments on authoring and compatibility

### Author field convention

FM2 has no dedicated top-level `author` key.

Instead, the author is conventionally stored in comment lines, typically as:

```text
author <name>
```

### Obsolete FCM format

This source tree still contains old-movie support code, but `LoadFM2` explicitly rejects files beginning with the `FCM` signature and tells the user to convert them.

So for FCEUX 2.2.3, FM2 is the relevant native movie format.

### TAS Editor / project-related extensions

The implementation contains support for some nonstandard extras, especially around:

- the optional `length` field
- binary movie storage
- TAS Editor project workflows

Those are real implementation behaviors, but the normal user-facing FM2 format remains the plain-text key/value header followed by `|`-prefixed frame records.
