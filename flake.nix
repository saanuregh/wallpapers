{
  description = "Cross-platform live and looping wallpapers";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems = nixpkgs.lib.genAttrs systems;
      formatterFor = import ./nix/formatter.nix;
      mkDotField = { pkgs, modes }: (import ./nix/dot-field.nix { inherit pkgs; }).mk modes;
    in
    {
      lib = {
        inherit mkDotField;
      };

      overlays.default = final: _prev: {
        mkDotFieldWallpaper =
          modes:
          mkDotField {
            pkgs = final;
            inherit modes;
          };
      };

      packages = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          lively = import ./nix/lively.nix { inherit pkgs; };
          dotField = import ./nix/dot-field.nix { inherit pkgs; };
          dot-field = dotField.package;
          dot-field-oled = dotField.oledPackage;
          dot-field-lively = lively.mk "dot-field";
          dot-field-oled-lively = lively.mk "dot-field-oled";
          dot-field-kitty-lively = lively.mk "dot-field-kitty";
          dot-field-orca-lively = lively.mk "dot-field-orca";
        in
        {
          default = dot-field-kitty-lively;
          inherit
            dot-field
            dot-field-lively
            dot-field-kitty-lively
            dot-field-oled
            dot-field-oled-lively
            dot-field-orca-lively
            ;
          dot-field-kitty = dot-field-kitty-lively;
        }
      );

      apps = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          cli = pkgs.writeShellApplication {
            name = "wallpapers";
            runtimeInputs = [
              pkgs.bun
              pkgs.ffmpeg-headless
            ];
            text = ''
              exec bun ${self}/tools/wallpapers.js "$@"
            '';
          };
        in
        {
          default = {
            type = "app";
            program = "${cli}/bin/wallpapers";
            meta.description = "Build and render cross-platform wallpapers";
          };
        }
      );

      checks = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          formatter = formatterFor pkgs;
        in
        {
          tests =
            pkgs.runCommand "check-wallpapers-tests"
              {
                nativeBuildInputs = [
                  pkgs.bun
                  pkgs.ffmpeg-headless
                  pkgs.unzip
                ];
              }
              ''
                cp -r ${self} src
                chmod -R u+w src
                cd src
                bun tools/wallpapers.js test
                touch $out
              '';
          format = pkgs.runCommand "check-format" { nativeBuildInputs = [ formatter ]; } ''
            cp -r ${self} src
            chmod -R u+w src
            cd src
            treefmt --ci --fail-on-change
            touch $out
          '';
        }
      );

      formatter = forAllSystems (system: formatterFor nixpkgs.legacyPackages.${system});

      devShells = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          basePackages = [
            (formatterFor pkgs)
            pkgs.bun
            pkgs.ffmpeg-headless
          ];
        in
        {
          default = pkgs.mkShellNoCC {
            packages = basePackages;
          };
          render = pkgs.mkShellNoCC {
            packages = basePackages ++ [ pkgs.chromium ];
            BUN_CHROME_PATH = "${pkgs.chromium}/bin/chromium";
          };
        }
      );
    };
}
