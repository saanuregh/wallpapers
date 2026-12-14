# Nix builder and offline unit check for the procedural dot-field wallpaper (`dot-field/`).
{ pkgs }:
let
  inherit (pkgs) lib;
  python = pkgs.python3.withPackages (p: [
    p.numpy
    p.pillow
  ]);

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
          mkdir -p work-${mode}
          python3 -I ${../dot-field/make_wallpaper.py} work-${mode} '${colours}'
          mv work-${mode}/still.png $out/wallpaper-${mode}.png
          mv work-${mode}/loop.mp4 $out/loop-${mode}.mp4
        '';
    in
    pkgs.runCommand "wallpaper"
      {
        nativeBuildInputs = [
          pkgs.ffmpeg-headless
          python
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
          pkgs.ffmpeg-headless
          python
        ];
      }
      ''
        mkdir -p $out work-dark work-light
        python3 -I ${../dot-field/make_wallpaper.py} work-dark --preset dark
        mv work-dark/still.png $out/wallpaper-dark.png
        mv work-dark/loop.mp4 $out/loop-dark.mp4
        python3 -I ${../dot-field/make_wallpaper.py} work-light --preset light
        mv work-light/still.png $out/wallpaper-light.png
        mv work-light/loop.mp4 $out/loop-light.mp4
      '';

  check = pkgs.runCommand "check-dot-field" { nativeBuildInputs = [ python ]; } ''
    PYTHONPATH=${../dot-field} python3 -I -m unittest discover -s ${../dot-field} -p 'test_*.py' -v
    touch $out
  '';
}
