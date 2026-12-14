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
          "*.js"
          "*.json"
          "*.md"
          "*.yaml"
          "*.yml"
        ];
      };
    };
  };
}
