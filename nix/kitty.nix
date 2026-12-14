# Packages Dot Field Kitty (`kitty/`) as a Lively Wallpaper zip and runs its offline Node tests.
{ pkgs }:
let
  inherit (pkgs) lib;
  root = ../kitty;
  runtimeFiles = [
    (root + "/LivelyInfo.json")
    (root + "/LivelyProperties.json")
    (root + "/index.html")
    (root + "/js")
    (root + "/preview.gif")
    (root + "/thumbnail.jpg")
  ];
  packageSrc = lib.fileset.toSource {
    inherit root;
    fileset = lib.fileset.unions runtimeFiles;
  };
  checkSrc = lib.fileset.toSource {
    inherit root;
    fileset = lib.fileset.unions (
      runtimeFiles
      ++ [
        (root + "/tests")
        (root + "/tools/load.js")
      ]
    );
  };
in
{
  package = pkgs.runCommand "kitty-wallpaper" { nativeBuildInputs = [ pkgs.zip ]; } ''
    mkdir -p $out
    cd ${packageSrc}
    zip --quiet --recurse-paths -X $out/dot-field-kitty.zip .
  '';

  check = pkgs.runCommand "check-kitty-wallpaper" { nativeBuildInputs = [ pkgs.nodejs ]; } ''
    cd ${checkSrc}
    node --test
    touch $out
  '';
}
