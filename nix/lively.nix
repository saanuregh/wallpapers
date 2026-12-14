# Builds a Lively Wallpaper .zip for any wallpaper under `wallpapers/<name>/` via the shared Bun CLI.
{ pkgs }:
let
  inherit (pkgs) lib;
  root = ../.;
  src = lib.fileset.toSource {
    inherit root;
    fileset = lib.fileset.unions [
      (root + "/shared/web")
      (root + "/tools/wallpapers.js")
      (root + "/tools/record-web.js")
      (root + "/tools/lib")
      (root + "/wallpapers")
    ];
  };
in
{
  mk =
    name:
    pkgs.runCommand "${name}-lively" { nativeBuildInputs = [ pkgs.bun ]; } ''
      mkdir -p $out
      bun ${src}/tools/wallpapers.js lively ${lib.escapeShellArg name} -o $out
    '';
}
