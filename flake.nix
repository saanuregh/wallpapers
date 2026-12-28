{
  description = "Cross-platform live wallpapers for frame-rust and static PNG stills";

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
          frame = import ./nix/frame.nix { inherit pkgs; };
          dotField = import ./nix/dot-field.nix { inherit pkgs; };
          dot-field = dotField.package;
          dot-field-oled = dotField.oledPackage;
          dot-field-frame = frame.mk "dot-field";
          dot-field-oled-frame = frame.mk "dot-field-oled";
          dot-field-kitty-frame = frame.mk "dot-field-kitty";
          dot-field-orca-frame = frame.mk "dot-field-orca";
        in
        {
          default = dot-field-kitty-frame;
          inherit
            dot-field
            dot-field-frame
            dot-field-kitty-frame
            dot-field-oled
            dot-field-oled-frame
            dot-field-orca-frame
            ;
          dot-field-kitty = dot-field-kitty-frame;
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
            ];
            text = ''
              exec bun ${self}/tools/wallpapers.ts "$@"
            '';
          };
        in
        {
          default = {
            type = "app";
            program = "${cli}/bin/wallpapers";
            meta.description = "Build frame-rust wallpaper archives and static PNG stills";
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
                  pkgs.unzip
                ];
              }
              ''
                cp -r ${self} src
                chmod -R u+w src
                cd src
                bun tools/wallpapers.ts test
                touch $out
              '';
          typecheck =
            pkgs.runCommand "check-wallpapers-typecheck"
              {
                nativeBuildInputs = [ pkgs.typescript ];
              }
              ''
                cp -r ${self} src
                chmod -R u+w src
                cd src
                tsc --noEmit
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
            pkgs.typescript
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
