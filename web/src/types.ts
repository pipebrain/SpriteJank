export interface EngineSpec {
  key: "vanilla" | "id24";
  label: string;
  short_badge: string;
  deh_doom_version: number;
  supports_additive_actor: boolean;
  supports_shield_invuln: boolean;
  supports_custom_melee: boolean;
  embeds_gameconf: boolean;
  description: string;
}

export interface MonsterPreset {
  key: string;
  label: string;
  sprite_prefix: string;
  sprite_num: number;
  deh_thing_num: number;
  doomednum: number;
  default_health: number;
  default_speed: number;
  default_radius: number;
  default_height: number;
  default_pain_chance: number;
  id24_only: boolean;
  description: string;
}

export interface StripItem {
  id: string;
  title: string;
  frames: string[];
  expected_columns: number;
  rotations: number;
  aspect_ratio: string;
  requires_master_ref: boolean;
  role_summary: string;
  filename: string;
  exists: boolean;
  dimensions: [number, number] | null;
  prompt: string;
}

export interface SpriteLumpMeta {
  lump_name: string;
  frame: string;
  strip_id: string;
  column_index: number;
  width: number;
  height: number;
  left_offset: number;
  top_offset: number;
  png_filename: string;
  is_edited: boolean;
}

export interface ProjectConfig {
  slug: string;
  name: string;
  engine_target: "vanilla" | "id24";
  slot_key: string;
  custom_prefix: string;
  custom_doomednum: number;
  target_height: number;
  foot_sink_px: number;
  alpha_threshold: number;
  bg_tolerance: number;
  key_enclosed_holes: boolean;
  dither: boolean;
  health: number;
  speed: number;
  pain_chance: number;
  melee_only: boolean;
  attack_fullbright: boolean;
  shield_block_invuln: boolean;
  block_duration_tics: number;
  riposte_range_units: number;
  melee_damage_base: number;
  melee_damage_dice: number;
  melee_range_units: number;
  model: string;
  image_size: string;
  character_description: string;
  pose_descriptions: Record<string, string>;
  prompt_overrides: Record<string, string>;
  offset_overrides: Record<string, [number, number]>;
  effective_engine: "vanilla" | "id24";
  effective_slot: string;
  effective_prefix: string;
  effective_doomednum: number;
}

export interface WadDirectoryEntry {
  index: number;
  name: string;
  filepos: number;
  size: number;
}

export interface ProjectState {
  config: ProjectConfig;
  strips: StripItem[];
  sprites: SpriteLumpMeta[];
  artifacts: {
    wad_exists: boolean;
    wad_size: number;
    test_wad_exists: boolean;
    test_wad_size: number;
    deh_exists: boolean;
    zip_exists: boolean;
    contact_exists: boolean;
  };
  dehacked_preview: string;
  gameconf_preview: string;
  umapinfo_preview: string;
  wad_directory: WadDirectoryEntry[];
}

export interface StudioMeta {
  projects: string[];
  generator: {
    available: boolean;
    auth_source: string;
  };
  models: string[];
  engines: Record<string, EngineSpec>;
  presets: Record<string, MonsterPreset>;
  playpal: string[];
}

export type AnimKey = "walk" | "idle" | "block" | "attack" | "death" | "raise" | "combat";
export type BackdropMode = "dungeon" | "checker" | "black" | "cyan";
export type StagePreset = "strips" | "paint" | "export";

export interface DownloadLinkItem {
  href: string;
  filename?: string;
}

export interface DownloadLinks {
  save_project: DownloadLinkItem;
  save_project_compact: DownloadLinkItem;
  test_wad: DownloadLinkItem;
  wad: DownloadLinkItem;
  deh: DownloadLinkItem;
  zip: DownloadLinkItem;
  vanilla_test_wad: DownloadLinkItem;
  id24_test_wad: DownloadLinkItem;
  gameconf: DownloadLinkItem;
  contact: DownloadLinkItem;
  playpal_gpl: DownloadLinkItem;
}
