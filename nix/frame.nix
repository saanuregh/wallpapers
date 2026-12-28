# Builds a frame-rust .zip archive for any wallpaper under `wallpapers/<name>/` via the Bun CLI.
{ pkgs }:
let
  inherit (pkgs) lib;
  root = ../.;
  src = lib.fileset.toSource {
    inherit root;
    fileset = lib.fileset.unions [
      (root + "/tsconfig.json")
      (root + "/types")
      (root + "/shared")
      (root + "/tools/wallpapers.ts")
      (root + "/tools/record-web.ts")
      (root + "/tools/lib")
      (root + "/wallpapers")
    ];
  };
in
{
  mk =
    name:
    pkgs.runCommand "${name}-frame" { nativeBuildInputs = [ pkgs.bun ]; } ''
      mkdir -p $out
      bun ${src}/tools/wallpapers.ts frame ${lib.escapeShellArg name} -o $out
    '';
}
