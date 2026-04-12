# Famtasia movie format (`.fmv`)

## Version / source context

- Program: **Famtasia 5.1**
- Format behavior documented from the uploaded **`nesmock-1.7.2.tar.gz`** source tree
- Primary source examined:
  - `famtasia.hh`
- Scope of this document: the **FMV** movie format associated with Famtasia 5.1, including the fixed header, per-frame input encoding, and optional header fields visible from the available format description

## Overview

Famtasia 5.1 movie files use the **`.fmv`** extension.

In the format description available from the examined source, an FMV file consists of:

1. a fixed **0x90-byte header**
2. a packed stream of per-frame input bytes beginning at offset **0x90**

The file is binary, not text.

## High-level structure

Conceptually, an FMV file looks like this:

```text
0x0000  header (0x90 bytes total)
0x0090  frame data
```

The amount of data per frame depends on which controller / device streams are enabled in the header.

## File signature

Offset `0x00` contains a 4-byte magic value:

- ASCII: `FMV\x1A`
- Hex: `46 4D 56 1A`

This is the format signature used to identify an FMV file.

## Header layout

### `0x00..0x03` — magic

4 bytes:

- `FMV\x1A`

### `0x04` — flags byte 1

Bit layout documented by the available format description:

- bit 7 (`0x80`) — **save flag**

The remaining bits in this byte are not characterized by the available format description.

### `0x05` — flags byte 2

This byte indicates which per-frame streams are present in the data section.

- bit 7 (`0x80`) — Controller 1 present
- bit 6 (`0x40`) — Controller 2 present
- bit 5 (`0x20`) — FDS stream present
- bit 3 (`0x08`) — Controller 3 present
- bit 2 (`0x04`) — Controller 4 present

Bits 4, 1, and 0 are not characterized by the available format description.

### `0x06..0x09` — reserved / unknown

4 bytes.

The available format description preserves these bytes as zero when writing. Their semantic meaning is not established here.

### `0x0A..0x0D` — rerecord count field

32-bit little-endian unsigned integer.

The stored on-disk value is:

- **rerecord count minus one**

So if the logical rerecord count is `N`, the file stores `N - 1`.

### `0x0E..0x0F` — reserved / unknown

2 bytes.

The available format description preserves these bytes as zero when writing. Their semantic meaning is not established here.

### `0x10..0x4F` — emulator name

64-byte fixed-width ASCII field.

This field stores the emulator name as a zero-terminated string within the 64-byte slot.

Unused trailing bytes are zero-filled.

### `0x50..0x8F` — movie name

64-byte fixed-width ASCII field.

This field stores the movie name as a zero-terminated string within the 64-byte slot.

Unused trailing bytes are zero-filled.

## Data section

The frame-data section begins at offset:

- **`0x90`**

Each frame contributes one byte for each enabled stream, in a fixed order.

### Bytes per frame

The number of bytes per frame is the count of enabled streams:

- +1 if Controller 1 is present
- +1 if Controller 2 is present
- +1 if Controller 3 is present
- +1 if Controller 4 is present
- +1 if FDS stream is present

Examples:

- P1 only: 1 byte per frame
- P1 + P2: 2 bytes per frame
- P1 + P2 + P3 + P4: 4 bytes per frame
- P1 + P2 + FDS: 3 bytes per frame

### Per-frame stream order

For each frame, the bytes are stored in this exact order:

1. Controller 1 byte, if present
2. Controller 2 byte, if present
3. Controller 3 byte, if present
4. Controller 4 byte, if present
5. FDS byte, if present

There is no delimiter or padding between frames.

## Frame count derivation

In the available format description, total frame count is derived from file size:

- `frame_count = (file_size - 0x90) / bytes_per_frame`

So the format, as described here, does not require a dedicated frame-count field in the header.

## Controller byte encoding

Each controller byte uses Famtasia's button-bit layout.

### Bit assignments

- Right = `0x01`
- Left = `0x02`
- Up = `0x04`
- Down = `0x08`
- B = `0x10`
- A = `0x20`
- Select = `0x40`
- Start = `0x80`

So the controller-byte bit order is:

```text
R L U D B A Select Start
```

### Example values

- no buttons pressed: `0x00`
- Right only: `0x01`
- A only: `0x20`
- Start only: `0x80`
- Right + A: `0x21`

## FDS stream byte

If the FDS stream flag is enabled in the header, each frame also contains one FDS byte after the controller bytes.

The available format description establishes that this byte exists as a per-frame stream, but does not characterize the individual bit meanings of that byte.

## Save-associated movie data

The header contains a save flag in byte `0x04` bit 7.

This indicates that save-associated movie state may be part of the format. However, the available format description used for this document does not establish an on-disk payload layout for such data beyond the fixed header and frame-data region described above.

## Summary

A practical description of Famtasia 5.1 FMV is:

- binary file format
- 4-byte magic `FMV\x1A`
- fixed 0x90-byte header
- header includes:
  - save flag
  - stream-presence flags
  - rerecord count minus one
  - 64-byte emulator name
  - 64-byte movie name
- per-frame data begins at offset `0x90`
- each frame is a packed sequence of controller/FDS bytes
- controller bytes use the Famtasia-specific bit order:
  - Right, Left, Up, Down, B, A, Select, Start
