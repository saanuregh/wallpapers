{
  description = "Live wallpapers";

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
          kitty = (import ./nix/kitty.nix { inherit pkgs; }).package;
          dot-field = (import ./nix/dot-field.nix { inherit pkgs; }).package;
        in
        {
          default = kitty;
          inherit kitty dot-field;
        }
      );

      checks = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          formatter = formatterFor pkgs;
        in
        {
          kitty = (import ./nix/kitty.nix { inherit pkgs; }).check;
          dot-field = (import ./nix/dot-field.nix { inherit pkgs; }).check;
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
        in
        {
          default = pkgs.mkShellNoCC {
            packages = [
              (formatterFor pkgs)
              pkgs.ffmpeg-headless
              pkgs.nodejs
              (pkgs.python3.withPackages (p: [
                p.numpy
                p.pillow
              ]))
              pkgs.zip
            ];
          };
        }
      );
    };
}
