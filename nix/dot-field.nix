# Offline Nix builder for the procedural dot-field wallpaper (`wallpapers/dot-field/`).
{ pkgs }:
let
  inherit (pkgs) lib;
  root = ../.;
  src = lib.fileset.toSource {
    inherit root;
    fileset = lib.fileset.unions [
      (root + "/tools/lib/ffmpeg.js")
      (root + "/tools/lib/png.js")
      (root + "/wallpapers/dot-field/noise.js")
      (root + "/wallpapers/dot-field/render.js")
      (root + "/wallpapers/dot-field-oled/render.js")
    ];
  };

  mk =
    modes:
    let
      render =
        mode: spec:
        let
          colours = builtins.toJSON {
            inherit (spec) ground border hues;
          };
        in
        ''
          mode=${lib.escapeShellArg mode}
          mkdir -p "work-$mode"
          bun ${src}/wallpapers/dot-field/render.js "work-$mode" ${lib.escapeShellArg colours}
          mv "work-$mode/still.png" "$out/wallpaper-$mode.png"
          mv "work-$mode/loop.mp4" "$out/loop-$mode.mp4"
        '';
    in
    pkgs.runCommand "wallpaper"
      {
        nativeBuildInputs = [
          pkgs.bun
          pkgs.ffmpeg-headless
        ];
      }
      ''
        mkdir -p $out
        ${lib.concatStringsSep "\n" (lib.mapAttrsToList render modes)}
      '';
in
{
  inherit mk;

  package =
    pkgs.runCommand "dot-field-wallpaper"
      {
        nativeBuildInputs = [
          pkgs.bun
          pkgs.ffmpeg-headless
        ];
      }
      ''
        mkdir -p $out work-dark work-light
        bun ${src}/wallpapers/dot-field/render.js work-dark --preset dark
        mv work-dark/still.png $out/wallpaper-dark.png
        mv work-dark/loop.mp4 $out/loop-dark.mp4
        bun ${src}/wallpapers/dot-field/render.js work-light --preset light
        mv work-light/still.png $out/wallpaper-light.png
        mv work-light/loop.mp4 $out/loop-light.mp4
      '';

  oledPackage =
    pkgs.runCommand "dot-field-oled-wallpaper"
      {
        nativeBuildInputs = [
          pkgs.bun
          pkgs.ffmpeg-headless
        ];
      }
      ''
        mkdir -p $out
        bun -e 'import { render } from "${src}/wallpapers/dot-field-oled/render.js"; await render({ outDir: "work" });'
        mv work/still.png $out/wallpaper-dark.png
        mv work/loop.mp4 $out/loop-dark.mp4
      '';
}
