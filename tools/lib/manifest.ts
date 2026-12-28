// Typed schemas and validators for wallpaper.json and frame-rust / Wallpaper Engine project.json.
import fs from "node:fs";
import path from "node:path";

export interface StillSize {
  name: string;
  width: number;
  height: number;
}

export interface SceneFrameSpec {
  type: "scene";
  files: string[];
  shared?: string[];
}

export interface WebFrameSpec {
  type: "web";
  entry: string;
  files: string[];
}

export type FrameSpec = SceneFrameSpec | WebFrameSpec;

export interface ScriptStillSpec {
  engine: "script";
  script: string;
}

export interface WebStillSpec {
  engine: "web";
  seed?: number;
  warmupSeconds?: number;
  seat?: number;
  ballPlace?: number;
  gridExport?: boolean;
  modeSettings?: Record<string, Record<string, unknown>>;
}

export type StillSpec = ScriptStillSpec | WebStillSpec;

export interface WallpaperManifest {
  name: string;
  title: string;
  modes: string[];
  stills: StillSize[];
  frame: FrameSpec;
  still: StillSpec;
}

export interface SliderProperty {
  order: number;
  text: string;
  type: "slider";
  value: number;
  min: number;
  max: number;
}

export interface BoolProperty {
  order: number;
  text: string;
  type: "bool";
  value: boolean;
}

export interface ComboOption {
  label: string;
  value: string | number;
}

export interface ComboProperty {
  order: number;
  text: string;
  type: "combo";
  value: string | number;
  options: ComboOption[];
}

export interface ColorProperty {
  order: number;
  text: string;
  type: "color";
  value: string;
}

export interface HeadingProperty {
  order: number;
  text: string;
  type: "text";
}

export interface TextInputProperty {
  order: number;
  text: string;
  type: "textinput";
  value: string;
}

export type ProjectProperty =
  | SliderProperty
  | BoolProperty
  | ComboProperty
  | ColorProperty
  | HeadingProperty
  | TextInputProperty;

export interface ProjectJson {
  title: string;
  description?: string;
  type: "scene" | "web";
  file: string;
  preview?: string;
  contentrating?: "Everyone" | "Questionable" | "Mature";
  tags?: string[];
  general?: {
    supportsaudioprocessing?: boolean;
    supportsmultimedia?: boolean;
    properties?: Record<string, ProjectProperty>;
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNormalizedRgb(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const parts = value.trim().split(/\s+/);
  if (parts.length !== 3) return false;
  return parts.every((p) => {
    const n = Number(p);
    return Number.isFinite(n) && n >= 0 && n <= 1;
  });
}

export function validateProjectProperty(
  key: string,
  prop: unknown,
): asserts prop is ProjectProperty {
  if (!isObject(prop)) {
    throw new Error(`project.json property "${key}" must be an object`);
  }
  if (typeof prop.text !== "string" || prop.text.length === 0) {
    throw new Error(`project.json property "${key}" must have a non-empty text label`);
  }
  if (typeof prop.order !== "number" || !Number.isInteger(prop.order)) {
    throw new Error(`project.json property "${key}" must have an integer order`);
  }
  switch (prop.type) {
    case "text":
      return;
    case "bool":
      if (typeof prop.value !== "boolean") {
        throw new Error(`project.json bool property "${key}" must have a boolean value`);
      }
      return;
    case "slider":
      if (
        typeof prop.value !== "number" ||
        typeof prop.min !== "number" ||
        typeof prop.max !== "number" ||
        !Number.isFinite(prop.value) ||
        !Number.isFinite(prop.min) ||
        !Number.isFinite(prop.max) ||
        prop.min > prop.max ||
        prop.value < prop.min ||
        prop.value > prop.max
      ) {
        throw new Error(`project.json slider property "${key}" has invalid value/min/max`);
      }
      return;
    case "color":
      if (!isNormalizedRgb(prop.value)) {
        throw new Error(
          `project.json color property "${key}" must be three 0..1 numbers (got "${String(prop.value)}")`,
        );
      }
      return;
    case "combo": {
      if (!Array.isArray(prop.options) || prop.options.length === 0) {
        throw new Error(`project.json combo property "${key}" must have non-empty options`);
      }
      const allValid = prop.options.every(
        (opt) =>
          isObject(opt) &&
          typeof opt.label === "string" &&
          opt.label.length > 0 &&
          (typeof opt.value === "string" ||
            (typeof opt.value === "number" && Number.isFinite(opt.value))),
      );
      if (!allValid) {
        throw new Error(`project.json combo property "${key}" contains a malformed option`);
      }
      const hasDefault = prop.options.some((opt) => opt.value === prop.value);
      if (!hasDefault) {
        throw new Error(
          `project.json combo property "${key}" default value ${JSON.stringify(prop.value)} is not in options`,
        );
      }
      return;
    }
    case "textinput":
      if (typeof prop.value !== "string") {
        throw new Error(`project.json textinput property "${key}" must have a string value`);
      }
      return;
    default:
      throw new Error(`project.json property "${key}" has unsupported type "${String(prop.type)}"`);
  }
}

export function validateProjectJson(
  raw: unknown,
  expectedType: "scene" | "web",
  bundleFiles: Pick<ReadonlySet<string>, "has">,
): ProjectJson {
  if (!isObject(raw)) throw new Error("project.json must be a JSON object");
  if (typeof raw.title !== "string" || raw.title.trim().length === 0) {
    throw new Error("project.json missing non-empty title");
  }
  if (raw.type !== expectedType) {
    throw new Error(
      `project.json type "${String(raw.type)}" does not match expected "${expectedType}"`,
    );
  }
  if (typeof raw.file !== "string" || !bundleFiles.has(raw.file)) {
    throw new Error(`project.json file "${String(raw.file)}" is not present in bundle`);
  }
  if (
    raw.preview !== undefined &&
    (typeof raw.preview !== "string" || !bundleFiles.has(raw.preview))
  ) {
    throw new Error(`project.json preview "${String(raw.preview)}" is not present in bundle`);
  }
  if (raw.general !== undefined) {
    if (!isObject(raw.general)) throw new Error("project.json general must be an object");
    for (const flag of ["supportsaudioprocessing", "supportsmultimedia"] as const) {
      if (raw.general[flag] !== undefined && typeof raw.general[flag] !== "boolean") {
        throw new Error(`project.json general.${flag} must be a boolean`);
      }
    }
    if (raw.general.properties !== undefined) {
      if (!isObject(raw.general.properties)) {
        throw new Error("project.json general.properties must be an object");
      }
      for (const [key, prop] of Object.entries(raw.general.properties)) {
        validateProjectProperty(key, prop);
      }
    }
  }
  return raw as unknown as ProjectJson;
}

export function loadWallpaperManifest(wallpaperDir: string): WallpaperManifest {
  const manifestPath = path.join(wallpaperDir, "wallpaper.json");
  const raw = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as unknown;
  if (!isObject(raw)) throw new Error(`Invalid wallpaper.json in ${wallpaperDir}`);
  if (typeof raw.name !== "string" || typeof raw.title !== "string") {
    throw new Error(`Missing name or title in ${manifestPath}`);
  }
  if (!isObject(raw.frame) || (raw.frame.type !== "scene" && raw.frame.type !== "web")) {
    throw new Error(`Invalid frame spec in ${manifestPath}`);
  }
  if (!Array.isArray(raw.frame.files)) {
    throw new Error(`Missing frame.files in ${manifestPath}`);
  }
  if (raw.frame.type === "web" && typeof raw.frame.entry !== "string") {
    throw new Error(`Missing frame.entry for web wallpaper in ${manifestPath}`);
  }
  if (!isObject(raw.still) || (raw.still.engine !== "script" && raw.still.engine !== "web")) {
    throw new Error(`Invalid still spec in ${manifestPath}`);
  }
  if (!Array.isArray(raw.modes) || !Array.isArray(raw.stills)) {
    throw new Error(`Missing modes or stills in ${manifestPath}`);
  }
  return raw as unknown as WallpaperManifest;
}

export function loadProjectJson(wallpaperDir: string): ProjectJson {
  const projectPath = path.join(wallpaperDir, "project.json");
  return JSON.parse(fs.readFileSync(projectPath, "utf8")) as ProjectJson;
}
