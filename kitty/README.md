# Dot Field Kitty

A live wallpaper for [Lively Wallpaper](https://github.com/lively-community/lively) on Windows. It
draws a dithered dot field with stars, glowing ribbons, and a moon, and a kitty that chases, bats,
and pounces on a yarn ball—and now and then catches it.

It is a web page (`index.html` and `js/`), not a video, so it runs at the monitor's refresh rate
and reacts to the mouse: moving over the kitty pets it, clicking it makes it jump, and clicking
elsewhere throws the ball from there.

## Install

1. Get the zip, one of two ways:
   - Build it: `nix build .#kitty`. The zip is `result/dot-field-kitty.zip`.
   - Download it: the `kitty` workflow builds it whenever `kitty/` changes on `main`.
     `gh run download --name dot-field-kitty.zip` fetches the newest, or open the run on GitHub
     and download it from its Artifacts.
2. Copy the zip to the Windows machine and drag it into the Lively window.
3. Right-click the wallpaper in Lively and choose Customise for the settings.

The page needs WebGL and shows a blank screen without it.

## Layout

| Path                                      | What it holds                                                         |
| ----------------------------------------- | --------------------------------------------------------------------- |
| `LivelyInfo.json`                         | Lively's description of the package                                   |
| `LivelyProperties.json`                   | The settings Lively shows; `js/main.js` reads them                    |
| `js/field.js`                             | The dot field, drawn with WebGL                                       |
| `js/coats.js`                             | The kitty's coats: colours, markings and build                        |
| `js/cat.js`                               | The kitty's poses and how a pose is drawn                             |
| `js/toys.js`                              | The yarn ball, the butterfly, and the hearts and sparkles             |
| `js/magic.js`                             | The moon, fireflies and shooting stars behind the kitty               |
| `js/mind.js`, `js/play.js`, `js/brain.js` | What the kitty does                                                   |
| `js/main.js`                              | Screen layout, settings, pointer input and the frame loop             |
| `preview.gif`, `thumbnail.jpg`            | What Lively shows in its library; made with `tools/record-preview.js` |
| `tests/`                                  | Tests run by the `kitty` flake check                                  |
| `tools/`                                  | Scripts for working on the wallpaper                                  |

## Working on it

Open `index.html` in Chromium to see it. Add `?hold=sit` (or any state in `js/brain.js` or
`js/play.js`) to keep the kitty in one pose.

| Task                                   | Command                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------ |
| Run the tests                          | `node --test` in this folder, or `nix build .#checks.x86_64-linux.kitty` |
| Prove a change kept behaviour the same | `node tools/fingerprint.js` before and after; compare                    |
| Look over every coat                   | `node tools/coat-sheet.js OUT_DIR [dark\|light]`                         |
| Re-record the looping preview          | `node tools/record-preview.js FRAMES_DIR 12.55 20`                       |

The last two need `chromium` on the PATH; `tools/record-preview.js` explains how to turn its frames
into `preview.gif`.

To add a coat, add an entry to `js/coats.js` and its name to the `kitty` list in
`LivelyProperties.json`, before "Surprise me". A test fails when the two lists differ.
