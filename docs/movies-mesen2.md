# Mesen2 movie format (`.mmo`)

## Version / source context

- Program: **Mesen2 2.1.1**
- Version identified from the uploaded source code (`EmuSettings::GetVersion()` returns 2.1.1)
- Scope of this document: the native **MMO** movie format, with emphasis on NES-relevant behavior but including optional/irrelevant parts of the format too

## Overview

Mesen2's native movie format is **`.mmo`**.

An MMO file is a **ZIP archive** containing a small number of named files. The critical files are:

- `Input.txt`
- `GameSettings.txt`

Additional optional files may also be included depending on how the movie was recorded.

Unlike BK2, Mesen's movie input log does **not** carry an explicit log-key/header describing the controller layout. Instead, the movie relies on the emulator settings restored from `GameSettings.txt` and the current control-device order.

## File identification

Mesen2 treats a file as its own movie format when:

- the file is a ZIP archive, and
- the archive contains `GameSettings.txt`

The normal extension used in the UI is `.mmo`.

## High-level structure

A saved MMO may contain:

- `Input.txt`
- `GameSettings.txt`
- `MovieInfo.txt` — optional
- `PatchData.dat` — optional
- `SaveState.mss` — optional
- `Battery...` files — optional

The format is intentionally compact: the movie is basically an input log plus enough emulator/settings state to recreate the expected playback environment.

## `Input.txt`

### Format

`Input.txt` is plain text.

Each line is one input row and is written as:

```text
|device1state|device2state|device3state
```

Each row starts with `|`, and the line is then split on `|` boundaries to recover the per-device text states.

The movie player reads each line, strips the initial `|`, splits the remaining string on `|`, and stores the resulting vector of device-state strings.

### Meaning of each column

Each column is **not named inside the file**.

The meaning of each device-state column depends on the control-device configuration reconstructed from `GameSettings.txt` and the current emulator/device ordering.

In other words, `Input.txt` is not self-describing by itself.

### How playback uses the data

During playback, Mesen iterates the control devices in order and feeds each per-device text-state string back into the matching device with `SetTextState(...)`.

So the input log is device-index-based rather than schema-tagged.

## NES controller text-state format

For ordinary NES controllers, the code uses the following button order string:

```text
UDLRSsBA
```

That means the standard NES controller text-state order is:

- `U` — Up
- `D` — Down
- `L` — Left
- `R` — Right
- `S` — Start
- `s` — Select
- `B`
- `A`

Pressed buttons use their letter; unpressed buttons use `.`.

Examples:

- no buttons pressed: `........`
- A only: `.......A`
- Start only: `....S...`
- Right + A: `...R...A`

For special cases, the state string may be extended. For example, Famicom player 2 microphone support appends an additional `M` position.

### Multi-controller rows

For a normal 2-player NES setup, a row will usually look like:

```text
|P1STATE|P2STATE
```

For example:

```text
|.......A|........
```

The exact number of columns depends on the active control devices.

## `GameSettings.txt`

### Role in the format

This is the most important file besides `Input.txt`.

`GameSettings.txt` is both:

- simple movie metadata, and
- a serialized snapshot of the relevant emulator/settings state needed to recreate the expected playback environment

### Top-level keys

The recorder explicitly writes these simple key/value lines near the top:

- `MesenVersion`
- `MovieFormatVersion`
- `GameFile`
- `SHA1`
- optionally `PatchFile`
- optionally `PatchFileSHA1`
- optionally `PatchedRomSHA1`

The current movie format version gate in the player requires `MovieFormatVersion >= 2`.

### Serialized emulator settings

After writing the basic key/value metadata, Mesen serializes the emulator settings object as text into the same file.

That serialized text includes the console type and many emulator settings fields.

On playback, Mesen re-reads that same text via its serializer, checks the console type, applies the settings, power-cycles, and applies the settings again.

So `GameSettings.txt` is not just informative metadata; it is part of the actual playback reconstruction mechanism.

### Cheat lines

After the settings blob, the recorder also appends cheats as lines like:

```text
Cheat <type> <code>
```

During playback, those cheats are parsed and reinstalled.

## `MovieInfo.txt`

Optional.

If either the author or description is non-empty, Mesen writes this file.

Its format is simple:

```text
Author <author>
Description
<description text>
```

So the author is stored on one line, and the description is stored as raw text following a literal `Description` line.

## `PatchData.dat`

Optional.

If the loaded ROM had a patch file applied when the movie was recorded, the raw patch file bytes are stored here.

Patch-related names and hashes are also recorded in `GameSettings.txt`.

## `SaveState.mss`

Optional.

This is a native Mesen save-state file embedded into the movie archive when the recording needs to begin from a concrete state rather than plain power-on.

The recorder stores a save state when required, including situations such as:

- recording from the current state
- recording in an environment with random power-on state
- creating a movie from rewind/history starting from the middle
- other cases where ordinary startup is not sufficient to reproduce the initial state

On playback, if `SaveState.mss` is present, Mesen loads it after power-cycling and applying the settings.

## `Battery...` files

Optional.

Battery-backed data is stored in additional files whose names start with `Battery` followed by the normal save-data extension.

Examples for NES-family cases may include names like:

- `Battery.sav`
- `Battery.chr.sav`
- `Battery.ips`
- `Battery.chr.ips`

For ordinary battery-backed NES SRAM, `Battery.sav` is the most likely case.

These files allow the movie to carry the save data needed at startup.

## Playback process

At a high level, Mesen playback does this:

1. open the ZIP archive
2. require `GameSettings.txt`
3. require `Input.txt`
4. parse `Input.txt` into per-row arrays of per-device text states
5. parse and apply `GameSettings.txt`
6. verify movie version / console type
7. power-cycle the emulator
8. re-apply settings
9. restore cheats
10. optionally load `SaveState.mss`
11. feed the stored device text states back to each control device during playback

## Recording process

At a high level, Mesen recording does this:

1. initialize a ZIP writer
2. decide whether startup state needs to be preserved
3. optionally capture save-state data
4. record each frame/poll row to `Input.txt` as `|device1|device2|...`
5. write `GameSettings.txt`
6. optionally write `MovieInfo.txt`
7. optionally write `PatchData.dat`
8. optionally write `SaveState.mss`
9. optionally write `Battery...` files
10. save the ZIP archive

## NES-relevant practical interpretation

For a simple NES movie, the important files are usually:

- `Input.txt`
- `GameSettings.txt`

Optionally:

- `MovieInfo.txt`
- `Battery.sav`
- `SaveState.mss`

For ordinary controller-only movies, the input payload is usually a set of `UDLRSsBA`-ordered per-controller text strings, one row per frame/poll.

## Summary

MMO is:

- a ZIP container
- with `Input.txt` and `GameSettings.txt` as the core files
- plus optional metadata, patch, save-state, and battery files
- driven by per-device text-state strings rather than a self-describing log schema
- dependent on the serialized Mesen settings blob in `GameSettings.txt` to reconstruct the playback environment

For simple movies, the essential shape is:

- `Input.txt`
- `GameSettings.txt`

with optional `MovieInfo.txt`, `SaveState.mss`, patch data, and battery data.
