# Dot Field Kitty

An interactive live wallpaper for [`frame-rust`](https://github.com/aliumutidiz/frame-rust) on
Windows, Linux Wayland, and macOS, plus static PNG stills. It draws a dithered dot field with stars,
glowing ribbons, and a moon (or sun in light mode), and a kitty that chases, bats, and pounces on a
yarn ball—and now and then catches it.

It reacts to the mouse: moving over the kitty pets it, clicking it makes it jump, and clicking
elsewhere throws the ball.

## Install

- **`frame-rust` (Windows, Linux Wayland, macOS):** download `dot-field-kitty-frame.zip` from GitHub
  Releases (or build locally with `bun tools/wallpapers.ts frame dot-field-kitty -o dist`) and drag
  it into `frame-rust`. Customize coats, accessories, themes, speed, and optional **Audio reactive**
  mode (off by default) in the inspector panel. On Hyprland, enable **Settings → Playback & Rules →
  Interactive web wallpapers** (or run `frame-tools run-web <dir> --interactive`) for click-to-throw
  support.
- **Static PNG still:** download `dot-field-kitty-stills.zip` from GitHub Releases, or render
  locally:

  ```sh
  bun tools/wallpapers.ts still dot-field-kitty --mode light --size 4k -o dist
  ```

The live page requires WebGL and shows a blank screen without it.

## Layout

| Path                                         | What it holds                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------- |
| `wallpaper.json`                             | Manifest for the unified CLI, `frame-rust` packager, and still capture      |
| `project.json`                               | `frame-rust` / Wallpaper Engine metadata and inspector properties           |
| `../../shared/web/`                          | Shared dot field, colour helpers and `frame-rust` page wiring               |
| `src/coats.ts`                               | The kitty's coats: colours, markings and build                              |
| `src/cat-pose.ts`, `src/cat.ts`              | The kitty's pose geometry and rendering                                     |
| `src/toys.ts`                                | The yarn ball, the butterfly, and the hearts and sparkles                   |
| `src/magic.ts`                               | The moon/sun, fireflies and shooting stars behind the kitty                 |
| `src/mind.ts`, `src/play.ts`, `src/brain.ts` | What the kitty does                                                         |
| `src/main.ts`                                | Screen layout, settings, pointer input and the drawing of one frame         |
| `preview.gif`, `thumbnail.jpg`               | Library preview images; made with `tools/record-preview.ts`                 |
| `tests/`                                     | Offline Bun behaviour and package tests                                     |
| `tools/`                                     | Maintainer helpers (`coat-sheet.ts`, `fingerprint.ts`, `record-preview.ts`) |

## Working on it

Add `?hold=sit` (or any state in `src/brain.ts` or `src/play.ts`) when previewing to keep the kitty
in one pose.

| Task                                   | Command                                                                |
| -------------------------------------- | ---------------------------------------------------------------------- |
| Run the tests                          | `bun test wallpapers/dot-field-kitty/tests/`                           |
| Prove a change kept behaviour the same | `bun wallpapers/dot-field-kitty/tools/fingerprint.ts` before & after   |
| Look over every coat                   | `bun wallpapers/dot-field-kitty/tools/coat-sheet.ts OUT [dark\|light]` |
| Re-record the looping preview          | `bun wallpapers/dot-field-kitty/tools/record-preview.ts DIR 12.55 20`  |

To add a coat, add an entry to `src/coats.ts` and its option to `kitty` in `project.json`, before
`"Surprise me"`. The test suite checks that the two lists agree.
