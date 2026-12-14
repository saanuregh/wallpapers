# Dot Field Kitty

A live wallpaper for [Lively Wallpaper](https://github.com/lively-community/lively) on Windows (and
any WebGL-capable browser), plus seamless looping MP4s and PNG stills for Linux. It draws a dithered
dot field with stars, glowing ribbons, and a moon (or sun in light mode), and a kitty that chases,
bats, and pounces on a yarn ball—and now and then catches it.

In Lively or a browser it runs live at your monitor's refresh rate and reacts to the mouse: moving
over the kitty pets it, clicking it makes it jump, and clicking elsewhere throws the ball.

## Install

- **Windows (Lively Wallpaper):** download `dot-field-kitty-lively.zip` from GitHub Releases (or
  build locally with `bun tools/wallpapers.js lively dot-field-kitty -o dist`) and drag it into the
  Lively window. Right-click → **Customise** for coats, accessories, themes, and speed settings.
- **Linux (MP4 loop / PNG still):** download `dot-field-kitty-video-<res>-<fps>fps.zip` or
  `dot-field-kitty-stills.zip` from GitHub Releases, or render locally:

  ```sh
  bun tools/wallpapers.js video dot-field-kitty --mode dark --preset 4k60 -o dist
  bun tools/wallpapers.js still dot-field-kitty --mode light --size 4k -o dist
  ```

The live page requires WebGL and shows a blank screen without it.

## Layout

| Path                                      | What it holds                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `wallpaper.json`                          | Manifest for the unified CLI, Lively packager, and release matrix           |
| `LivelyInfo.json`                         | Lively's description of the package                                         |
| `LivelyProperties.json`                   | The settings Lively shows; `js/main.js` reads them                          |
| `../../shared/web/field.js`, `colour.js`  | Shared WebGL dot field and colour helpers (bundled into `js/` in zip)       |
| `js/coats.js`                             | The kitty's coats: colours, markings and build                              |
| `js/cat.js`                               | The kitty's poses and how a pose is drawn                                   |
| `js/toys.js`                              | The yarn ball, the butterfly, and the hearts and sparkles                   |
| `js/magic.js`                             | The moon/sun, fireflies and shooting stars behind the kitty                 |
| `js/mind.js`, `js/play.js`, `js/brain.js` | What the kitty does                                                         |
| `js/main.js`                              | Screen layout, settings, pointer input and the frame loop                   |
| `preview.gif`, `thumbnail.jpg`            | Lively gallery preview; made with `tools/record-preview.js`                 |
| `tests/`                                  | Offline Bun behaviour and package tests                                     |
| `tools/`                                  | Maintainer helpers (`coat-sheet.js`, `fingerprint.js`, `record-preview.js`) |

## Working on it

Open `index.html` in Chromium to preview it. Add `?hold=sit` (or any state in `js/brain.js` or
`js/play.js`) to keep the kitty in one pose.

| Task                                   | Command                                                                |
| -------------------------------------- | ---------------------------------------------------------------------- |
| Run the tests                          | `bun test wallpapers/dot-field-kitty/tests/`                           |
| Prove a change kept behaviour the same | `bun wallpapers/dot-field-kitty/tools/fingerprint.js` before & after   |
| Look over every coat                   | `bun wallpapers/dot-field-kitty/tools/coat-sheet.js OUT [dark\|light]` |
| Re-record the looping preview          | `bun wallpapers/dot-field-kitty/tools/record-preview.js DIR 12.55 20`  |

To add a coat, add an entry to `js/coats.js` and its name to the `kitty` list in
`LivelyProperties.json`, before `"Surprise me"`. The test suite checks that the two lists agree.
