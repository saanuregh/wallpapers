# Offline Nix builder for static PNG stills of Dot Field and Dot Field OLED.
{ pkgs }:
let
  inherit (pkgs) lib;
  root = ../.;
  src = lib.fileset.toSource {
    inherit root;
    fileset = lib.fileset.unions [
      (root + "/tools/lib/args.ts")
      (root + "/tools/lib/png.ts")
      (root + "/wallpapers/dot-field/noise.ts")
      (root + "/wallpapers/dot-field/render.ts")
      (root + "/wallpapers/dot-field-oled/render.ts")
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
          bun ${src}/wallpapers/dot-field/render.ts "work-$mode" ${lib.escapeShellArg colours}
          mv "work-$mode/still.png" "$out/wallpaper-$mode.png"
        '';
    in
    pkgs.runCommand "wallpaper"
      {
        nativeBuildInputs = [
          pkgs.bun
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
        ];
      }
      ''
        mkdir -p $out work-dark work-light
        bun ${src}/wallpapers/dot-field/render.ts work-dark --preset dark
        mv work-dark/still.png $out/wallpaper-dark.png
        bun ${src}/wallpapers/dot-field/render.ts work-light --preset light
        mv work-light/still.png $out/wallpaper-light.png
      '';

  oledPackage =
    pkgs.runCommand "dot-field-oled-wallpaper"
      {
        nativeBuildInputs = [
          pkgs.bun
        ];
      }
      ''
        mkdir -p $out
        bun -e 'import { render } from "${src}/wallpapers/dot-field-oled/render.ts"; await render({ outDir: "work" });'
        mv work/still.png $out/wallpaper-dark.png
      '';
}
