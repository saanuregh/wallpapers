pkgs:
pkgs.treefmt.withConfig {
  runtimeInputs = with pkgs; [
    bun
    nixfmt
    ruff
  ];
  settings = {
    tree-root-file = "flake.nix";
    formatter = {
      nixfmt = {
        command = "nixfmt";
        includes = [ "*.nix" ];
      };
      ruff-check = {
        command = "ruff";
        options = [
          "check"
          "--fix"
        ];
        includes = [ "*.py" ];
        priority = 1;
      };
      ruff-format = {
        command = "ruff";
        options = [ "format" ];
        includes = [ "*.py" ];
        priority = 2;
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
}
