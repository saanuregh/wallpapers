# Runs the wallpaper's tests offline in Node: the simulated play sessions and the checks that the
# files Lively reads agree with the code.
{ pkgs }:
let
  inherit (pkgs) lib;
  src = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [
      ./LivelyInfo.json
      ./LivelyProperties.json
      ./index.html
      ./js
      ./preview.gif
      ./thumbnail.jpg
      ./tests
      ./tools/load.js
    ];
  };
in
pkgs.runCommand "check-kitty-wallpaper" { nativeBuildInputs = [ pkgs.nodejs ]; } ''
  cd ${src}
  node --test
  touch $out
''
