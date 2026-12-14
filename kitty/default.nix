# The Lively Wallpaper package: a zip to drag into Lively. Built by `nix build .#kitty`;
# README.md covers installing it.
{ pkgs }:
let
  inherit (pkgs) lib;
  # What Lively needs, without the tests and tools.
  src = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [
      ./LivelyInfo.json
      ./LivelyProperties.json
      ./index.html
      ./js
      ./preview.gif
      ./thumbnail.jpg
    ];
  };
in
pkgs.runCommand "kitty-wallpaper" { nativeBuildInputs = [ pkgs.zip ]; } ''
  mkdir -p $out
  cd ${src}
  zip --quiet --recurse-paths -X $out/dot-field-kitty.zip .
''
