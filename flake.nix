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

      # Each entry maps to `./<name>/default.nix` (package) and `./<name>/check.nix` (check).
      wallpapers = [
        "kitty"
      ];

      formatterFor =
        pkgs:
        pkgs.treefmt.withConfig {
          runtimeInputs = with pkgs; [
            bun
            nixfmt
          ];
          settings = {
            tree-root-file = "flake.nix";
            formatter = {
              nixfmt = {
                command = "nixfmt";
                includes = [ "*.nix" ];
              };
              bun-fmt = {
                command = "bun";
                options = [
                  "fmt"
                  "--print-width=100"
                ];
                includes = [
                  "*.json"
                  "*.md"
                  "*.yaml"
                  "*.yml"
                ];
              };
            };
          };
        };
    in
    {
      packages = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          built = nixpkgs.lib.genAttrs wallpapers (name: import ./${name} { inherit pkgs; });
        in
        built
        // {
          default = built.kitty;
        }
      );

      checks = forAllSystems (
        system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          formatter = formatterFor pkgs;
        in
        nixpkgs.lib.genAttrs wallpapers (name: import ./${name}/check.nix { inherit pkgs; })
        // {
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
              pkgs.nodejs
              pkgs.zip
            ];
          };
        }
      );
    };
}
