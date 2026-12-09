// Client-Side Doom II PLAYPAL Quantizer, patch_t Encoder, Vanilla/ID24 DeHackEd, MAP01 BSP & ZIP Codec
// Powers 100% static browser execution on GitHub Pages with byte-for-byte valid PWAD exports.

export const FRACUNIT = 65536;
const MF_SOLID = 2;
const MF_SHOOTABLE = 4;
const MF_COUNTKILL = 0x400000;
const MONSTER_DEFAULT_BITS = MF_SOLID | MF_SHOOTABLE | MF_COUNTKILL;

const SFX_POPAIN = 27;
const SFX_SKEPCH = 53;
const SFX_SKEDTH = 74;
const SFX_SKEACT = 105;
const SFX_SKESIT = 106;

const BAYER_2X2 = [
  [-0.375, 0.125],
  [0.375, -0.125],
];

export const SUPPORTED_IMAGE_MODELS = [
  "gemini-nano-banana-2.1",
  "gemini-3-pro-image",
];

export const ENGINE_TARGETS = {
  vanilla: {
    key: "vanilla",
    label: "Vanilla DOS Disk (v1.666 / v1.9 — DOOM2.EXE & Chocolate Doom)",
    short_badge: "VANILLA 1.666",
    deh_doom_version: 19,
    supports_additive_actor: false,
    supports_shield_invuln: false,
    supports_custom_melee: false,
    embeds_gameconf: false,
    description:
      "Original 1994 MS-DOS executable format (DeHackEd Format 6, Doom version = 19). Replaces a stock Doom II monster slot using SS_START..S_END binary patch_t lumps.",
  },
  id24: {
    key: "id24",
    label: "DOOM + DOOM II Commercial (Bethesda / Nightdive KEX · ID24 Spec)",
    short_badge: "DOOM+II · ID24",
    deh_doom_version: 2021,
    supports_additive_actor: true,
    supports_shield_invuln: true,
    supports_custom_melee: true,
    embeds_gameconf: true,
    description:
      "Official modern Bethesda / Nightdive commercial release specification (ID24 + MBF21 + DSDHacked). Supports brand-new additive enemies (zero stock monsters overwritten), real damage-deflecting shield parries with riposte counter-attacks, custom melee damage/reach, GAMECONF, and UMAPINFO.",
  },
};

export const MONSTER_PRESETS = {
  CUSTOM: {
    key: "CUSTOM",
    label: "Additive New Enemy (ID24 Custom Slot — Overwrites Nothing!)",
    sprite_prefix: "SKWR",
    sprite_num: 145,
    deh_thing_num: 151,
    doomednum: 15001,
    default_health: 300,
    default_speed: 11,
    default_radius: 20,
    default_height: 56,
    default_pain_chance: 200,
    id24_only: true,
    description:
      "Allocates a brand-new actor (Thing 151, custom 4-letter [SPRITES] prefix, custom DoomEdNum) so every stock Doom II monster (Revenant, Imp, Hell Knight, etc.) stays 100% untouched.",
  },
  SKEL: {
    key: "SKEL",
    label: "Revenant Slot (SKEL — DoomEdNum 66, Melee Whoosh + Crunch SFX)",
    sprite_prefix: "SKEL",
    sprite_num: 35,
    deh_thing_num: 6,
    doomednum: 66,
    default_health: 300,
    default_speed: 11,
    default_radius: 20,
    default_height: 56,
    default_pain_chance: 200,
    id24_only: false,
    description:
      "Rewires Revenant into a pure melee Armored Skeleton Warrior with authentic whoosh/punch SFX and active parry block.",
  },
  TROO: {
    key: "TROO",
    label: "Imp Slot (TROO — DoomEdNum 3001, Appears in Doom II MAP01)",
    sprite_prefix: "TROO",
    sprite_num: 0,
    deh_thing_num: 12,
    doomednum: 3001,
    default_health: 180,
    default_speed: 10,
    default_radius: 20,
    default_height: 56,
    default_pain_chance: 200,
    id24_only: false,
    description:
      "Replaces the Imp right inside Doom II MAP01 (Entryway) with melee + block/parry behavior.",
  },
  SARG: {
    key: "SARG",
    label: "Demon / Pinky Slot (SARG — DoomEdNum 3002, Pure Melee)",
    sprite_prefix: "SARG",
    sprite_num: 39,
    deh_thing_num: 13,
    doomednum: 3002,
    default_health: 220,
    default_speed: 12,
    default_radius: 30,
    default_height: 56,
    default_pain_chance: 200,
    id24_only: false,
    description: "Replaces the Pinky Demon with a fast-charging melee Skeleton Warrior.",
  },
  BOS2: {
    key: "BOS2",
    label: "Hell Knight Slot (BOS2 — DoomEdNum 69, Heavy Mini-Boss)",
    sprite_prefix: "BOS2",
    sprite_num: 43,
    deh_thing_num: 18,
    doomednum: 69,
    default_health: 500,
    default_speed: 9,
    default_radius: 24,
    default_height: 64,
    default_pain_chance: 180,
    id24_only: false,
    description: "Replaces the Hell Knight as a tanky heavy armored mini-boss.",
  },
  SSWV: {
    key: "SSWV",
    label: "Wolfenstein SS Slot (SSWV — DoomEdNum 84, Modding Slot)",
    sprite_prefix: "SSWV",
    sprite_num: 51,
    deh_thing_num: 24,
    doomednum: 84,
    default_health: 240,
    default_speed: 10,
    default_radius: 20,
    default_height: 56,
    default_pain_chance: 200,
    id24_only: false,
    description:
      "Dedicated modding slot that leaves standard Doom II campaign monsters untouched.",
  },
};

export const STRIP_SPECS = [
  {
    id: "A",
    title: "Frame A — Master Turnaround (Idle / Walk 1)",
    frames: ["A"],
    expected_columns: 5,
    rotations: 5,
    aspect_ratio: "4:3",
    requires_master_ref: false,
    role_summary: "Establishes canonical height, armor proportions, palette, lighting, and 5-angle baseline.",
  },
  {
    id: "B",
    title: "Frame B — Walk Stride 1 (Left Leg Forward)",
    frames: ["B"],
    expected_columns: 5,
    rotations: 5,
    aspect_ratio: "4:3",
    requires_master_ref: true,
    role_summary: "First heavy stride phase across all 5 camera angles.",
  },
  {
    id: "C",
    title: "Frame C — Walk Passing / Mid-Stride",
    frames: ["C"],
    expected_columns: 5,
    rotations: 5,
    aspect_ratio: "4:3",
    requires_master_ref: true,
    role_summary: "Mid-stride passing pose linking left and right steps in the 4-frame ABCD walk cycle.",
  },
  {
    id: "D",
    title: "Frame D — Walk Stride 2 (Right Leg Forward)",
    frames: ["D"],
    expected_columns: 5,
    rotations: 5,
    aspect_ratio: "4:3",
    requires_master_ref: true,
    role_summary: "Opposite stride phase completing the 4-step ABCD chase loop.",
  },
  {
    id: "E",
    title: "Frame E — Block / Parry Raise",
    frames: ["E"],
    expected_columns: 5,
    rotations: 5,
    aspect_ratio: "4:3",
    requires_master_ref: true,
    role_summary: "Initial defensive guard raise triggered when hit (DeHackEd high-PainChance parry).",
  },
  {
    id: "F",
    title: "Frame F — Block / Guard Impact Brace",
    frames: ["F"],
    expected_columns: 5,
    rotations: 5,
    aspect_ratio: "4:3",
    requires_master_ref: true,
    role_summary: "Full braced guard absorbing impact before counter-attacking.",
  },
  {
    id: "G",
    title: "Frame G — Attack Wind-Up / Telegraph",
    frames: ["G"],
    expected_columns: 5,
    rotations: 5,
    aspect_ratio: "4:3",
    requires_master_ref: true,
    role_summary: "Unmistakable high-silhouette attack telegraph (A_FaceTarget / A_SkelWhoosh).",
  },
  {
    id: "H",
    title: "Frame H — Active Attack Strike",
    frames: ["H"],
    expected_columns: 5,
    rotations: 5,
    aspect_ratio: "4:3",
    requires_master_ref: true,
    role_summary: "Peak damage delivery frame (A_MonsterMeleeAttack / A_SkelFist).",
  },
  {
    id: "IN",
    title: "Frames I–N — 6-Frame Pain & Death Sequence (Angle 0)",
    frames: ["I", "J", "K", "L", "M", "N"],
    expected_columns: 6,
    rotations: 1,
    aspect_ratio: "4:1",
    requires_master_ref: true,
    role_summary: "Ultra-wide 4:1 single-angle (0) 6-frame sequential collapse into a flat floor corpse pile (zero edge cutoff).",
  },
];

export const STRIP_FILENAMES = {
  A: "A_idle.png",
  B: "B_walk1.png",
  C: "C_walk2.png",
  D: "D_walk3.png",
  E: "E_block1.png",
  F: "F_block2.png",
  G: "G_attack1.png",
  H: "H_attack2.png",
  IN: "IN_death.png",
};

export const SKELETON_WARRIOR_DEFAULTS = {
  character:
    "An armored undead skeleton warrior wearing a riveted rusted iron nasal helmet with glowing red eyes, dark rusted chainmail hauberk with exposed spine vertebrae above a tattered brown leather loincloth belt, heavy rusted iron forearm bracers and strapped shin greaves, wielding a heavy spiked iron morningstar mace in its right skeletal hand",
  pose_A: "standing in a tense combat-ready idle stance with the spiked iron mace held low at its right side",
  pose_B:
    "heavy mid-stride walking pose: left skeletal leg stepping decisively forward in its rusted shin greave, right leg trailing back, torso twisted slightly with the spiked iron mace held low at the ready and left armored bracer raised slightly for balance",
  pose_C:
    "compact passing-stride combat march pose: knees slightly bent as the right leg swings past the planted left foot, shoulders squared and heavy spiked iron mace carried across the lower right hip ready to strike",
  pose_D:
    "heavy opposite-stride walking pose: right skeletal leg stepping decisively forward in its rusted shin greave, left leg trailing back, shoulders counter-rotated with left bracer forward and right hand trailing the spiked iron mace behind the hip",
  pose_E:
    "defensive parrying guard raise: left forearm with rusted iron bracer raised horizontally across the upper chest and jaw, right hand bringing the spiked iron mace diagonally upward across the torso to intercept an incoming blow, knees slightly bent",
  pose_F:
    "deep braced blocking impact stance: shoulders hunched tightly behind both raised left iron bracer and diagonally crossed spiked iron mace shielding the helmet and chest, wide low grounded knee bend bracing against heavy weapon impact",
  pose_G:
    "melee attack wind-up telegraph: right arm cocked high above and behind the right shoulder raising the heavy spiked iron mace high overhead, ribcage and torso coiled backward, left arm extended forward for balance, glowing red eyes flaring brightly",
  pose_H:
    "devastating downward melee smash: lunging aggressively forward onto the front leg while swinging the right arm and spiked iron mace downward in a brutal diagonal strike at chest-to-waist height, left armored bracer pulled sharply back as counterweight",
  pose_IN:
    "1. Pain recoil: rusted helmet snapped backward, small bone splinters flying from chest\n2. Chainmail torso buckling inward, spiked iron mace slipping loose toward the ground\n3. Skeletal knees collapsing onto the ground, arms going limp at the sides\n4. Crashing forward as bones and chainmail disconnect mid-fall\n5. Settling pile of disconnected bones, rusted iron helmet, chainmail shirt, and spiked mace low on the floor\n6. Final flat motionless corpse heap of skeletal remains, rusted helmet, and spiked mace resting low on the ground",
};

export function buildStripPrompt(stripId, characterDescription, poseDescriptions = {}) {
  const poses = { ...SKELETON_WARRIOR_DEFAULTS, ...(poseDescriptions || {}) };
  const poseText = poses[`pose_${stripId}`] || "";
  if (stripId === "A") {
    return (
      "1994 MS-DOS id Tech 1 pixel art enemy sprite sheet, digitized clay-and-latex sculpture aesthetic, " +
      "hard 1-pixel silhouette edges, zero anti-aliasing, no sub-pixel blur, limited 256-color Doom PLAYPAL " +
      "earthy iron/bone/crimson palette, dramatic top-down directional studio lighting.\n\n" +
      `Subject: ${characterDescription}, ${poseText}.\n\n` +
      "Layout: Horizontal 5-sprite turnaround sheet arranged strictly left-to-right in 5 equal-width " +
      "non-overlapping columns with generous empty spacing between every sprite so no weapons or elbows touch, " +
      "feet aligned on the exact same horizontal baseline:\n" +
      "1. Front view (0 degrees, facing directly toward camera)\n" +
      "2. Front-left 3/4 view (45 degrees)\n" +
      "3. Left profile view (90 degrees, facing screen-left)\n" +
      "4. Back-left 3/4 view (135 degrees)\n" +
      "5. Rear view (180 degrees, back facing camera)\n\n" +
      "Isolated on a transparent background, no cast shadow, no floor plane, no labels, no grid lines."
    );
  }
  if (stripId === "IN") {
    return (
      "Using the attached character sprite sheet as an exact visual reference, preserve the character's exact " +
      "helmet, chainmail, bone color palette, weapon design, pixel density, and 1994 MS-DOS id Tech 1 digitized " +
      "clay-sculpture pixel art style.\n\n" +
      "Generate a wide panoramic 6-frame horizontal death animation sprite sheet (left-to-right, front-facing Angle 0) " +
      "with generous spacing and complete margins around all 6 poses so neither Pose 1 nor Pose 6 touches the canvas edge:\n" +
      `${poseText}\n\n` +
      "Hard 1-pixel silhouette edges, zero anti-aliasing, isolated on a clean flat solid white background, no cast shadows, no text."
    );
  }
  return (
    "Using the attached character sprite sheet as an exact visual reference, preserve the character's exact " +
    "proportions, armor, weapon, Doom PLAYPAL earthy palette, and 1994 MS-DOS id Tech 1 pixel-art style.\n\n" +
    `Pose for all 5 angles: ${poseText}.\n\n` +
    "Layout: Horizontal 5-sprite turnaround strip arranged strictly left-to-right in 5 equal-width non-overlapping " +
    "columns (1. Front 0°, 2. Front-Left 45°, 3. Left Profile 90°, 4. Back-Left 135°, 5. Rear 180°), feet aligned on " +
    "the same baseline, isolated on a clean flat background, zero anti-aliasing, no floor shadow, no text."
  );
}

export class DoomPlaypal {
  constructor(rgbBytes) {
    this.rgb = new Uint8Array(768);
    this.rgb.set(rgbBytes.subarray(0, 768));
    this.exactCache = new Map();
    for (let i = 0; i < 256; i++) {
      const key = (this.rgb[i * 3] << 16) | (this.rgb[i * 3 + 1] << 8) | this.rgb[i * 3 + 2];
      if (!this.exactCache.has(key)) this.exactCache.set(key, i);
    }
  }

  static async loadFromUrl(url = "./static/playpal.lmp") {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load PLAYPAL (${res.status})`);
    const buf = new Uint8Array(await res.arrayBuffer());
    return new DoomPlaypal(buf);
  }

  toHexList() {
    const out = [];
    for (let i = 0; i < 256; i++) {
      const r = this.rgb[i * 3].toString(16).padStart(2, "0");
      const g = this.rgb[i * 3 + 1].toString(16).padStart(2, "0");
      const b = this.rgb[i * 3 + 2].toString(16).padStart(2, "0");
      out.push(`#${r}${g}${b}`);
    }
    return out;
  }

  toGpl(name = "Doom II PLAYPAL") {
    const lines = [
      "GIMP Palette",
      `Name: ${name}`,
      "Columns: 16",
      "# Authentic 256-color Doom II Palette 0 (PLAYPAL)",
    ];
    for (let i = 0; i < 256; i++) {
      const r = String(this.rgb[i * 3]).padStart(3, " ");
      const g = String(this.rgb[i * 3 + 1]).padStart(3, " ");
      const b = String(this.rgb[i * 3 + 2]).padStart(3, " ");
      lines.push(`${r} ${g} ${b}\tIndex ${i}`);
    }
    return lines.join("\n") + "\n";
  }

  nearestIndex(r, g, b) {
    const key = (r << 16) | (g << 8) | b;
    const hit = this.exactCache.get(key);
    if (hit !== undefined) return hit;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < 256; i++) {
      const pr = this.rgb[i * 3];
      const pg = this.rgb[i * 3 + 1];
      const pb = this.rgb[i * 3 + 2];
      const rMean = 0.5 * (r + pr);
      const dr = r - pr;
      const dg = g - pg;
      const db = b - pb;
      const d = (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  quantizeRgba(rgba, width, height, { alphaCutoff = 128, dither = false, ditherStrength = 10.0 } = {}) {
    const total = width * height;
    const indices = new Uint8Array(total);
    const opaqueMask = new Uint8Array(total);
    const quantizedRgba = new Uint8ClampedArray(total * 4);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const a = rgba[i * 4 + 3];
        if (a < alphaCutoff) continue;
        opaqueMask[i] = 1;
        let r = rgba[i * 4];
        let g = rgba[i * 4 + 1];
        let b = rgba[i * 4 + 2];
        if (dither) {
          const d = BAYER_2X2[y & 1][x & 1] * ditherStrength;
          r = Math.max(0, Math.min(255, Math.round(r + d)));
          g = Math.max(0, Math.min(255, Math.round(g + d)));
          b = Math.max(0, Math.min(255, Math.round(b + d)));
        }
        const idx = this.nearestIndex(r, g, b);
        indices[i] = idx;
        quantizedRgba[i * 4] = this.rgb[idx * 3];
        quantizedRgba[i * 4 + 1] = this.rgb[idx * 3 + 1];
        quantizedRgba[i * 4 + 2] = this.rgb[idx * 3 + 2];
        quantizedRgba[i * 4 + 3] = 255;
      }
    }
    return { indices, opaqueMask, quantizedRgba };
  }
}

export function directionalLumpNames(prefix, frameLetter, numAngles = 5) {
  const p = prefix.toUpperCase().slice(0, 4);
  const f = frameLetter.toUpperCase()[0];
  if (numAngles === 1) return [`${p}${f}0`];
  return [`${p}${f}1`, `${p}${f}2${f}8`, `${p}${f}3${f}7`, `${p}${f}4${f}6`, `${p}${f}5`];
}

export function encodeDoomPatch(indices, opaqueMask, width, height, leftOffset, topOffset) {
  const colTableOffset = 8 + width * 4;
  const colOffsets = new Uint32Array(width);
  const colBlobs = [];
  let runningOffset = colTableOffset;

  for (let x = 0; x < width; x++) {
    colOffsets[x] = runningOffset;
    const posts = [];
    let y = 0;
    let tallPrevDelta = 0;
    let isTallMode = false;

    while (y < height) {
      if (!opaqueMask[y * width + x]) {
        y++;
        continue;
      }
      const yStart = y;
      while (y < height && opaqueMask[y * width + x] && y - yStart < 128) {
        y++;
      }
      const runLen = y - yStart;
      const firstPx = indices[yStart * width + x];
      const lastPx = indices[(y - 1) * width + x];

      if (yStart < 254 && !isTallMode) {
        posts.push(yStart);
        tallPrevDelta = yStart;
      } else {
        isTallMode = true;
        let rel = yStart - tallPrevDelta;
        while (rel >= 254) {
          posts.push(0xfe, 0, 0, 0);
          rel -= 254;
        }
        posts.push(rel);
        tallPrevDelta = yStart;
      }

      posts.push(runLen, firstPx);
      for (let py = yStart; py < y; py++) {
        posts.push(indices[py * width + x]);
      }
      posts.push(lastPx);
    }

    posts.push(0xff);
    const colArr = new Uint8Array(posts);
    colBlobs.push(colArr);
    runningOffset += colArr.length;
  }

  const out = new Uint8Array(runningOffset);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, width, true);
  dv.setUint16(2, height, true);
  dv.setInt16(4, leftOffset | 0, true);
  dv.setInt16(6, topOffset | 0, true);
  for (let x = 0; x < width; x++) {
    dv.setUint32(8 + x * 4, colOffsets[x], true);
  }
  let pos = colTableOffset;
  for (const blob of colBlobs) {
    out.set(blob, pos);
    pos += blob.length;
  }
  return out;
}

export function generateGameconfJson({ title, author = "SpriteJank", description = "", executable = "id24" }) {
  return (
    JSON.stringify(
      {
        type: "gameconf",
        version: "1.0.0",
        metadata: { generator: "SpriteJank" },
        data: {
          title,
          author,
          description: description || `${title} — ID24 custom monster package`,
          version: "1.0",
          iwad: "doom2.wad",
          pwadfiles: null,
          dehfiles: null,
          executable,
          mode: "commercial",
          options: null,
        },
      },
      null,
      2
    ) + "\n"
  );
}

export function generateUmapinfoLump({ monsterName, author = "SpriteJank" }) {
  const safeTitle = String(monsterName).replaceAll('"', "'");
  const safeAuthor = String(author).replaceAll('"', "'");
  return `MAP MAP01\n{\n    levelname = "${safeTitle} Proving Grounds"\n    author = "${safeAuthor}"\n}\n`;
}

export function generateDehackedPatch(cfg, engineOverride = null) {
  const eng = (engineOverride || cfg.engine_target || "vanilla").toLowerCase();
  const monsterName = cfg.name || "Armored Skeleton Warrior";
  const attackFullbright = Boolean(cfg.attack_fullbright);
  const atkSubH = 7 + (attackFullbright ? 32768 : 0);

  if (eng === "id24") {
    const key = MONSTER_PRESETS[(cfg.slot_key || "CUSTOM").toUpperCase()]
      ? (cfg.slot_key || "CUSTOM").toUpperCase()
      : "CUSTOM";
    const preset = MONSTER_PRESETS[key];
    const isCustom = preset.key === "CUSTOM";
    const cleanedPfx = String(cfg.custom_prefix || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const prefix = isCustom && cleanedPfx.length >= 4 ? cleanedPfx.slice(0, 4) : preset.sprite_prefix;
    const sprNum = preset.sprite_num;
    const thingId = preset.deh_thing_num;
    const ednum = isCustom ? Math.max(1000, Number(cfg.custom_doomednum) || 15001) : preset.doomednum;

    const hp = Number(cfg.health ?? preset.default_health);
    const spd = Number(cfg.speed ?? preset.default_speed);
    const pc = Number(cfg.pain_chance ?? preset.default_pain_chance);
    const meleeFixed = Math.max(32, Number(cfg.melee_range_units ?? 72)) * FRACUNIT;
    const riposteFixed = Math.max(0, Number(cfg.riposte_range_units ?? 96)) * FRACUNIT;
    const blkTics = Math.max(2, Number(cfg.block_duration_tics ?? 10));
    const dmgBase = Math.max(1, Number(cfg.melee_damage_base ?? 8));
    const dmgDice = Math.max(1, Number(cfg.melee_damage_dice ?? 8));
    const shieldInvuln = cfg.shield_block_invuln !== false;

    const base = 1100;
    const sStnd1 = base;
    const sStnd2 = base + 1;
    const sRun1 = base + 2;
    const sAtk1 = base + 10;
    const sAtk2 = base + 11;
    const sAtk3 = base + 12;
    const sAtk4 = base + 13;
    const sBlk1 = base + 14;
    const sBlk2 = base + 15;
    const sBlk3 = base + 16;
    const sBlk4 = base + 17;
    const sBlk5 = base + 18;
    const sDie1 = base + 19;
    const sRaise1 = base + 25;

    const lines = [
      "Patch File for DeHackEd v3.0",
      `# Created by SpriteJank for ${monsterName} (DOOM + DOOM II Commercial / ID24 + MBF21)`,
      "# Compatible with Bethesda/Nightdive DOOM + DOOM II (KEX), DSDA-Doom, and Woof!",
      "",
      "Doom version = 2021",
      "Patch format = 6",
      "",
      `Thing ${thingId} (${monsterName})`,
    ];

    if (isCustom) {
      lines.push(
        `ID # = ${ednum}`,
        `Width = ${preset.default_radius * FRACUNIT}`,
        `Height = ${preset.default_height * FRACUNIT}`,
        "Mass = 250",
        "Reaction time = 8",
        `Bits = ${MONSTER_DEFAULT_BITS}`,
        `Alert sound = ${SFX_SKESIT}`,
        `Action sound = ${SFX_SKEACT}`,
        `Pain sound = ${SFX_POPAIN}`,
        `Death sound = ${SFX_SKEDTH}`
      );
    }

    lines.push(
      `Hit points = ${hp}`,
      `Speed = ${spd}`,
      `Fast speed = ${spd + 4}`,
      `Pain chance = ${pc}`,
      `Melee range = ${meleeFixed}`,
      `Initial frame = ${sStnd1}`,
      `First moving frame = ${sRun1}`,
      `Injury frame = ${sBlk1}`,
      `Close attack frame = ${sAtk1}`,
      "Far attack frame = 0",
      `Death frame = ${sDie1}`,
      "Exploding frame = 0",
      `Respawn frame = ${sRaise1}`,
      ""
    );

    const codeptrs = [];
    const emitState = (fid, subnum, tics, nxt, action = "NULL", args = null, skill5fast = false) => {
      lines.push(
        `Frame ${fid}`,
        `Sprite number = ${sprNum}`,
        `Sprite subnumber = ${subnum}`,
        `Duration = ${tics}`,
        `Next frame = ${nxt}`
      );
      if (skill5fast) lines.push("MBF21 Bits = 1");
      if (args) {
        args.forEach((v, idx) => lines.push(`Args${idx + 1} = ${v}`));
      }
      lines.push("");
      codeptrs.push([fid, action]);
    };

    emitState(sStnd1, 0, 10, sStnd2, "Look");
    emitState(sStnd2, 1, 10, sStnd1, "Look");
    [0, 0, 1, 1, 2, 2, 3, 3].forEach((sub, i) => {
      emitState(sRun1 + i, sub, 3, i < 7 ? sRun1 + i + 1 : sRun1, "Chase", null, true);
    });
    emitState(sAtk1, 4, 4, sAtk2, "FaceTarget", null, true);
    emitState(sAtk2, 6, 7, sAtk3, "SkelWhoosh", null, true);
    emitState(sAtk3, 6, 4, sAtk4, "FaceTarget", null, true);
    emitState(sAtk4, atkSubH, 8, sRun1, "MonsterMeleeAttack", [dmgBase, dmgDice, SFX_SKEPCH, meleeFixed], true);

    emitState(sBlk1, 4, 3, sBlk2, "FaceTarget");
    if (shieldInvuln) {
      emitState(sBlk2, 4, 0, sBlk3, "RemoveFlags", [MF_SHOOTABLE, 0]);
      emitState(sBlk3, 5, blkTics, sBlk4, "Pain");
      emitState(sBlk4, 4, 3, sBlk5, "AddFlags", [MF_SHOOTABLE, 0]);
    } else {
      emitState(sBlk2, 4, 0, sBlk3, "Null");
      emitState(sBlk3, 5, blkTics, sBlk4, "Pain");
      emitState(sBlk4, 4, 3, sBlk5, "Null");
    }
    if (riposteFixed > 0) {
      emitState(sBlk5, 4, 0, sRun1, "JumpIfTargetCloser", [sAtk2, riposteFixed]);
    } else {
      emitState(sBlk5, 4, 0, sRun1, "Null");
    }

    emitState(sDie1 + 0, 8, 6, sDie1 + 1, "Null");
    emitState(sDie1 + 1, 9, 6, sDie1 + 2, "Scream");
    emitState(sDie1 + 2, 10, 6, sDie1 + 3, "Null");
    emitState(sDie1 + 3, 11, 6, sDie1 + 4, "Fall");
    emitState(sDie1 + 4, 12, 6, sDie1 + 5, "Null");
    emitState(sDie1 + 5, 13, -1, 0, "Null");
    for (let idx = 0; idx < 6; idx++) {
      const fid = sRaise1 + idx;
      emitState(fid, 13 - idx, 5, idx < 5 ? fid + 1 : sRun1, "Null");
    }

    lines.push("[CODEPTR]");
    for (const [fid, act] of codeptrs) lines.push(`FRAME ${fid} = ${act}`);
    lines.push("");
    if (isCustom) {
      lines.push("[SPRITES]", `${sprNum} = ${prefix}`, "");
    }
    return lines.join("\n") + "\n";
  }

  // Vanilla DOS v1.666 Format 6 DeHackEd
  let vSlot = (cfg.slot_key || "SKEL").toUpperCase();
  if (!MONSTER_PRESETS[vSlot] || MONSTER_PRESETS[vSlot].id24_only) vSlot = "SKEL";
  const preset = MONSTER_PRESETS[vSlot];
  const spr = preset.sprite_num;
  const hp = Number(cfg.health ?? preset.default_health);
  const spd = Number(cfg.speed ?? preset.default_speed);
  const pc = Number(cfg.pain_chance ?? preset.default_pain_chance);
  const meleeOnly = cfg.melee_only !== false;

  const lines = [
    "Patch File for DeHackEd v3.0",
    `# Created by SpriteJank for ${monsterName} (Vanilla Doom II v1.666 compatible)`,
    "# Note: Use the pound sign ('#') to start comment lines.",
    "",
    "Doom version = 19",
    "Patch format = 6",
    "",
  ];
  const addFrame = (fid, subnum, duration, nxt) => {
    lines.push(
      `Frame ${fid}`,
      `Sprite number = ${spr}`,
      `Sprite subnumber = ${subnum}`,
      `Duration = ${duration}`,
      `Next frame = ${nxt}`,
      ""
    );
  };

  if (preset.key === "SKEL") {
    lines.push(
      `Thing ${preset.deh_thing_num} (${monsterName})`,
      `Hit points = ${hp}`,
      `Speed = ${spd}`,
      `Pain chance = ${pc}`,
      "Initial frame = 321",
      "First moving frame = 323",
      "Injury frame = 339",
      "Close attack frame = 335",
      `Far attack frame = ${meleeOnly ? 0 : 335}`,
      "Death frame = 345",
      "Exploding frame = 0",
      "Respawn frame = 351",
      ""
    );
    addFrame(321, 0, 10, 322);
    addFrame(322, 1, 10, 321);
    [0, 0, 1, 1, 2, 2, 3, 3].forEach((sub, i) => addFrame(323 + i, sub, 3, i < 7 ? 324 + i : 323));
    for (let fid = 331; fid < 335; fid++) addFrame(fid, 0, 2, 323);
    addFrame(335, 4, 4, 336);
    addFrame(336, 6, 7, 337);
    addFrame(337, 6, 4, 338);
    addFrame(338, atkSubH, 8, 323);
    addFrame(339, 4, 5, 343);
    addFrame(340, 5, 4, 323);
    addFrame(341, 4, 4, 323);
    addFrame(342, 4, 4, 323);
    addFrame(343, 5, 6, 344);
    addFrame(344, 4, 4, 323);
    for (let i = 0; i < 6; i++) addFrame(345 + i, 8 + i, i < 5 ? 6 : -1, i < 5 ? 346 + i : 0);
    for (let i = 0; i < 6; i++) addFrame(351 + i, 13 - i, 5, i < 5 ? 352 + i : 323);
  } else if (preset.key === "TROO") {
    lines.push(
      `Thing ${preset.deh_thing_num} (${monsterName})`,
      `Hit points = ${hp}`,
      `Speed = ${spd}`,
      `Pain chance = ${pc}`,
      "Initial frame = 442",
      "First moving frame = 444",
      "Injury frame = 455",
      "Close attack frame = 452",
      `Far attack frame = ${meleeOnly ? 0 : 452}`,
      "Death frame = 457",
      "Exploding frame = 0",
      "Respawn frame = 470",
      ""
    );
    addFrame(442, 0, 10, 443);
    addFrame(443, 1, 10, 442);
    [0, 0, 1, 1, 2, 2, 3, 3].forEach((sub, i) => addFrame(444 + i, sub, 3, i < 7 ? 445 + i : 444));
    addFrame(452, 4, 5, 453);
    addFrame(453, 6, 8, 454);
    addFrame(454, atkSubH, 7, 444);
    addFrame(455, 4, 6, 456);
    addFrame(456, 5, 6, 444);
    addFrame(457, 8, 6, 458);
    addFrame(458, 9, 6, 459);
    addFrame(459, 10, 6, 460);
    addFrame(460, 11, 6, 462);
    addFrame(462, 12, 6, 461);
    addFrame(461, 13, -1, 0);
    [[470, 13], [471, 12], [472, 11], [473, 10], [474, 8]].forEach(([fid, sub], idx) =>
      addFrame(fid, sub, 6, idx < 4 ? fid + 1 : 444)
    );
  } else if (preset.key === "SARG") {
    lines.push(
      `Thing ${preset.deh_thing_num} (${monsterName})`,
      `Hit points = ${hp}`,
      `Speed = ${spd}`,
      `Pain chance = ${pc}`,
      "Initial frame = 475",
      "First moving frame = 477",
      "Injury frame = 488",
      "Close attack frame = 485",
      "Far attack frame = 0",
      "Death frame = 490",
      "Exploding frame = 0",
      "Respawn frame = 496",
      ""
    );
    addFrame(475, 0, 10, 476);
    addFrame(476, 1, 10, 475);
    [0, 0, 1, 1, 2, 2, 3, 3].forEach((sub, i) => addFrame(477 + i, sub, 3, i < 7 ? 478 + i : 477));
    addFrame(485, 4, 5, 486);
    addFrame(486, 6, 8, 487);
    addFrame(487, atkSubH, 8, 477);
    addFrame(488, 4, 6, 489);
    addFrame(489, 5, 6, 477);
    for (let i = 0; i < 6; i++) addFrame(490 + i, 8 + i, i < 5 ? 6 : -1, i < 5 ? 491 + i : 0);
    for (let i = 0; i < 6; i++) addFrame(496 + i, 13 - i, 5, i < 5 ? 497 + i : 477);
  } else if (preset.key === "BOS2") {
    lines.push(
      `Thing ${preset.deh_thing_num} (${monsterName})`,
      `Hit points = ${hp}`,
      `Speed = ${spd}`,
      `Pain chance = ${pc}`,
      "Initial frame = 556",
      "First moving frame = 558",
      "Injury frame = 569",
      "Close attack frame = 566",
      `Far attack frame = ${meleeOnly ? 0 : 566}`,
      "Death frame = 571",
      "Exploding frame = 0",
      "Respawn frame = 578",
      ""
    );
    addFrame(556, 0, 10, 557);
    addFrame(557, 1, 10, 556);
    [0, 0, 1, 1, 2, 2, 3, 3].forEach((sub, i) => addFrame(558 + i, sub, 3, i < 7 ? 559 + i : 558));
    addFrame(566, 4, 5, 567);
    addFrame(567, 6, 8, 568);
    addFrame(568, atkSubH, 8, 558);
    addFrame(569, 4, 6, 570);
    addFrame(570, 5, 6, 558);
    addFrame(571, 8, 7, 572);
    addFrame(572, 9, 7, 573);
    addFrame(573, 10, 7, 574);
    addFrame(574, 11, 7, 575);
    addFrame(575, 12, 7, 577);
    addFrame(576, 13, 7, 577);
    addFrame(577, 13, -1, 0);
    [[578, 13], [579, 12], [580, 11], [581, 10], [582, 9], [583, 8]].forEach(([fid, sub], idx) =>
      addFrame(fid, sub, 6, idx < 5 ? fid + 1 : 558)
    );
    addFrame(584, 8, 6, 558);
  } else {
    lines.push(
      `Thing ${preset.deh_thing_num} (${monsterName})`,
      `Hit points = ${hp}`,
      `Speed = ${spd}`,
      `Pain chance = ${pc}`,
      "Initial frame = 726",
      "First moving frame = 728",
      "Injury frame = 739",
      "Close attack frame = 736",
      `Far attack frame = ${meleeOnly ? 0 : 736}`,
      "Death frame = 744",
      "Exploding frame = 0",
      "Respawn frame = 758",
      ""
    );
    addFrame(726, 0, 10, 727);
    addFrame(727, 1, 10, 726);
    [0, 0, 1, 1, 2, 2, 3, 3].forEach((sub, i) => addFrame(728 + i, sub, 3, i < 7 ? 729 + i : 728));
    addFrame(736, 4, 5, 737);
    addFrame(737, 6, 8, 738);
    addFrame(738, atkSubH, 7, 728);
    addFrame(739, 4, 5, 742);
    addFrame(740, 4, 4, 728);
    addFrame(741, 4, 4, 728);
    addFrame(742, 5, 6, 743);
    addFrame(743, 4, 4, 728);
    addFrame(744, 8, 6, 745);
    addFrame(745, 9, 6, 746);
    addFrame(746, 10, 6, 747);
    addFrame(747, 11, 6, 749);
    addFrame(749, 12, 6, 748);
    addFrame(748, 13, -1, 0);
    [[758, 13], [759, 12], [760, 11], [761, 10], [762, 8]].forEach(([fid, sub], idx) =>
      addFrame(fid, sub, 5, idx < 4 ? fid + 1 : 728)
    );
  }
  return lines.join("\n") + "\n";
}

function writeAscii8(buf, offset, str) {
  const s = String(str).toUpperCase().slice(0, 8);
  for (let i = 0; i < 8; i++) {
    buf[offset + i] = i < s.length ? s.charCodeAt(i) : 0;
  }
}

function bamAngle(x0, y0, x1, y1) {
  const rad = Math.atan2(y1 - y0, x1 - x0);
  const u16 = Math.round((rad / (2 * Math.PI)) * 65536) & 0xffff;
  return u16 >= 32768 ? u16 - 65536 : u16;
}

export function buildTestArenaLumps(monsterDoomednum = 66) {
  const verts = [
    [-512, 0], [-512, 256], [-256, 512], [256, 512], [512, 256],
    [512, 0], [512, -256], [256, -512], [-256, -512], [-512, -256],
  ];
  const vertexes = new Uint8Array(verts.length * 4);
  const vDv = new DataView(vertexes.buffer);
  verts.forEach(([x, y], i) => {
    vDv.setInt16(i * 4, x, true);
    vDv.setInt16(i * 4 + 2, y, true);
  });

  const sidedefs = new Uint8Array(30);
  const sdDv = new DataView(sidedefs.buffer);
  sdDv.setInt16(0, 0, true);
  sdDv.setInt16(2, 0, true);
  writeAscii8(sidedefs, 4, "-");
  writeAscii8(sidedefs, 12, "-");
  writeAscii8(sidedefs, 20, "STONE2");
  sdDv.setInt16(28, 0, true);

  const linedefs = new Uint8Array(10 * 14);
  const ldDv = new DataView(linedefs.buffer);
  for (let i = 0; i < 10; i++) {
    const o = i * 14;
    ldDv.setUint16(o, i, true);
    ldDv.setUint16(o + 2, (i + 1) % 10, true);
    ldDv.setUint16(o + 4, 1, true);
    ldDv.setUint16(o + 6, 0, true);
    ldDv.setUint16(o + 8, 0, true);
    ldDv.setUint16(o + 10, 0, true);
    ldDv.setInt16(o + 12, -1, true);
  }

  const sectors = new Uint8Array(26);
  const secDv = new DataView(sectors.buffer);
  secDv.setInt16(0, 0, true);
  secDv.setInt16(2, 160, true);
  writeAscii8(sectors, 4, "FLOOR4_8");
  writeAscii8(sectors, 12, "CEIL3_5");
  secDv.setInt16(20, 192, true);
  secDv.setInt16(22, 0, true);
  secDv.setInt16(24, 0, true);

  const segs = new Uint8Array(10 * 12);
  const segDv = new DataView(segs.buffer);
  for (let i = 0; i < 10; i++) {
    const v0 = i;
    const v1 = (i + 1) % 10;
    const o = i * 12;
    segDv.setUint16(o, v0, true);
    segDv.setUint16(o + 2, v1, true);
    segDv.setInt16(o + 4, bamAngle(verts[v0][0], verts[v0][1], verts[v1][0], verts[v1][1]), true);
    segDv.setUint16(o + 6, i, true);
    segDv.setUint16(o + 8, 0, true);
    segDv.setInt16(o + 10, 0, true);
  }

  const ssectors = new Uint8Array(8);
  const ssDv = new DataView(ssectors.buffer);
  ssDv.setUint16(0, 5, true);
  ssDv.setUint16(2, 5, true);
  ssDv.setUint16(4, 5, true);
  ssDv.setUint16(6, 0, true);

  const nodes = new Uint8Array(28);
  const nDv = new DataView(nodes.buffer);
  [-512, 0, 1024, 0, 0, -512, -512, 512, 512, 0, -512, 512].forEach((val, idx) =>
    nDv.setInt16(idx * 2, val, true)
  );
  nDv.setUint16(24, 0x8000 | 0, true);
  nDv.setUint16(26, 0x8000 | 1, true);

  const reject = new Uint8Array([0]);

  const numBlocks = 64;
  const blockmap = new Uint8Array(8 + numBlocks * 2 + 24);
  const bmDv = new DataView(blockmap.buffer);
  bmDv.setInt16(0, -512, true);
  bmDv.setInt16(2, -512, true);
  bmDv.setUint16(4, 8, true);
  bmDv.setUint16(6, 8, true);
  const firstWordOfs = 4 + numBlocks;
  for (let i = 0; i < numBlocks; i++) bmDv.setUint16(8 + i * 2, firstWordOfs, true);
  const listBase = 8 + numBlocks * 2;
  bmDv.setUint16(listBase, 0, true);
  for (let i = 0; i < 10; i++) bmDv.setUint16(listBase + 2 + i * 2, i, true);
  bmDv.setInt16(listBase + 22, -1, true);

  const thingRows = [
    [-288, 0, 0, 1, 7],
    [192, 0, 180, monsterDoomednum, 7],
    [288, 176, 225, monsterDoomednum, 4],
    [-192, -48, 0, 2001, 7],
    [-192, 48, 0, 82, 7],
    [-192, 0, 0, 2049, 7],
    [-224, 96, 0, 2002, 7],
    [-224, -96, 0, 2048, 7],
    [-288, 96, 0, 2018, 7],
    [-288, -96, 0, 2012, 7],
  ];
  const things = new Uint8Array(thingRows.length * 10);
  const tDv = new DataView(things.buffer);
  thingRows.forEach((row, i) => {
    const o = i * 10;
    tDv.setInt16(o, row[0], true);
    tDv.setInt16(o + 2, row[1], true);
    tDv.setInt16(o + 4, row[2], true);
    tDv.setInt16(o + 6, row[3], true);
    tDv.setUint16(o + 8, row[4], true);
  });

  const empty = new Uint8Array(0);
  return [
    ["MAP01", empty],
    ["THINGS", things],
    ["LINEDEFS", linedefs],
    ["SIDEDEFS", sidedefs],
    ["VERTEXES", vertexes],
    ["SEGS", segs],
    ["SSECTORS", ssectors],
    ["NODES", nodes],
    ["SECTORS", sectors],
    ["REJECT", reject],
    ["BLOCKMAP", blockmap],
  ];
}

export function buildPwad(
  spriteLumps,
  {
    engineTarget = "vanilla",
    gameconfJson = null,
    umapinfoText = null,
    dehackedText = null,
    includeTestMap = false,
    monsterDoomednum = 66,
  } = {}
) {
  const enc = new TextEncoder();
  const isId24 = engineTarget.toLowerCase() === "id24";
  const allLumps = [];

  if (isId24 && gameconfJson) allLumps.push(["GAMECONF", enc.encode(gameconfJson)]);
  if (isId24 && includeTestMap && umapinfoText) allLumps.push(["UMAPINFO", enc.encode(umapinfoText)]);
  if (dehackedText) allLumps.push(["DEHACKED", enc.encode(dehackedText)]);
  if (includeTestMap) allLumps.push(...buildTestArenaLumps(monsterDoomednum));

  const empty = new Uint8Array(0);
  allLumps.push([isId24 ? "S_START" : "SS_START", empty]);
  allLumps.push(...spriteLumps);
  allLumps.push(["S_END", empty]);

  let payloadLen = 0;
  for (const [, raw] of allLumps) {
    if (raw.length > 0) {
      payloadLen += raw.length + ((4 - (raw.length % 4)) % 4);
    }
  }

  const totalSize = 12 + payloadLen + allLumps.length * 16;
  const out = new Uint8Array(totalSize);
  const dv = new DataView(out.buffer);
  writeAscii8(out, 0, "PWAD");
  dv.setUint32(4, allLumps.length, true);
  const dirOfs = 12 + payloadLen;
  dv.setUint32(8, dirOfs, true);

  let writePos = 12;
  allLumps.forEach(([name, raw], idx) => {
    const dPos = dirOfs + idx * 16;
    if (raw.length === 0) {
      dv.setUint32(dPos, 0, true);
      dv.setUint32(dPos + 4, 0, true);
    } else {
      dv.setUint32(dPos, writePos, true);
      dv.setUint32(dPos + 4, raw.length, true);
      out.set(raw, writePos);
      writePos += raw.length + ((4 - (raw.length % 4)) % 4);
    }
    writeAscii8(out, dPos + 8, name);
  });
  return out;
}

export function inspectWad(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const numLumps = dv.getUint32(4, true);
  const dirOfs = dv.getUint32(8, true);
  const entries = [];
  for (let i = 0; i < numLumps; i++) {
    const base = dirOfs + i * 16;
    const filepos = dv.getUint32(base, true);
    const size = dv.getUint32(base + 4, true);
    let name = "";
    for (let k = 0; k < 8; k++) {
      const ch = bytes[base + 8 + k];
      if (ch === 0) break;
      name += String.fromCharCode(ch);
    }
    entries.push({ index: i, name, filepos, size });
  }
  return entries;
}

// --- Zero-Dependency ZIP Reader & Writer (CRC32 + Deflate-Raw / Store) ---
const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

async function deflateRaw(bytes) {
  if (typeof CompressionStream === "undefined") return null;
  const cs = new CompressionStream("deflate-raw");
  const writer = cs.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Browser DecompressionStream unavailable for deflate ZIP entry.");
  }
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export async function createZipBytes(files) {
  const enc = new TextEncoder();
  const localChunks = [];
  const centralChunks = [];
  let localOffset = 0;

  for (const { name, data } of files) {
    const raw = typeof data === "string" ? enc.encode(data) : data;
    const nameBytes = enc.encode(name);
    const sum = crc32(raw);
    let comp = await deflateRaw(raw);
    let method = 8;
    if (!comp || comp.length >= raw.length) {
      comp = raw;
      method = 0;
    }

    const localHdr = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(localHdr.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true);
    ldv.setUint16(6, 0x0800, true); // UTF-8 flag
    ldv.setUint16(8, method, true);
    ldv.setUint16(10, 0, true);
    ldv.setUint16(12, 0x5989, true);
    ldv.setUint32(14, sum, true);
    ldv.setUint32(18, comp.length, true);
    ldv.setUint32(22, raw.length, true);
    ldv.setUint16(26, nameBytes.length, true);
    ldv.setUint16(28, 0, true);
    localHdr.set(nameBytes, 30);

    localChunks.push(localHdr, comp);

    const centralHdr = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(centralHdr.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, method, true);
    cdv.setUint16(12, 0, true);
    cdv.setUint16(14, 0x5989, true);
    cdv.setUint32(16, sum, true);
    cdv.setUint32(20, comp.length, true);
    cdv.setUint32(24, raw.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, localOffset, true);
    centralHdr.set(nameBytes, 46);
    centralChunks.push(centralHdr);

    localOffset += localHdr.length + comp.length;
  }

  let centralLen = 0;
  for (const c of centralChunks) centralLen += c.length;

  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, files.length, true);
  edv.setUint16(10, files.length, true);
  edv.setUint32(12, centralLen, true);
  edv.setUint32(16, localOffset, true);

  const out = new Uint8Array(localOffset + centralLen + 22);
  let p = 0;
  for (const chunk of localChunks) {
    out.set(chunk, p);
    p += chunk.length;
  }
  for (const chunk of centralChunks) {
    out.set(chunk, p);
    p += chunk.length;
  }
  out.set(eocd, p);
  return out;
}

export async function readZipEntries(zipBytes) {
  const dv = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const dec = new TextDecoder();
  let eocdPos = -1;
  for (let i = zipBytes.length - 22; i >= Math.max(0, zipBytes.length - 65558); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) throw new Error("Invalid ZIP archive (missing EOCD header).");

  const entryCount = dv.getUint16(eocdPos + 10, true);
  if (entryCount > 256) throw new Error("Archive contains too many entries (> 256).");
  let cdPos = dv.getUint32(eocdPos + 16, true);
  const out = new Map();
  let totalBytes = 0;

  for (let idx = 0; idx < entryCount; idx++) {
    if (dv.getUint32(cdPos, true) !== 0x02014b50) throw new Error("Corrupt ZIP central directory.");
    const method = dv.getUint16(cdPos + 10, true);
    const compSize = dv.getUint32(cdPos + 20, true);
    const uncompSize = dv.getUint32(cdPos + 24, true);
    const nameLen = dv.getUint16(cdPos + 28, true);
    const extraLen = dv.getUint16(cdPos + 30, true);
    const commentLen = dv.getUint16(cdPos + 32, true);
    const localOfs = dv.getUint32(cdPos + 42, true);
    const rawName = dec.decode(zipBytes.subarray(cdPos + 46, cdPos + 46 + nameLen));
    cdPos += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith("/")) continue;
    totalBytes += uncompSize;
    if (totalBytes > 260 * 1024 * 1024) throw new Error("Archive exceeds 260 MB uncompressed limit.");

    const lNameLen = dv.getUint16(localOfs + 26, true);
    const lExtraLen = dv.getUint16(localOfs + 28, true);
    const dataStart = localOfs + 30 + lNameLen + lExtraLen;
    const compData = zipBytes.subarray(dataStart, dataStart + compSize);
    let fileData;
    if (method === 0) {
      fileData = compData.slice();
    } else if (method === 8) {
      fileData = await inflateRaw(compData);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} on ${rawName}`);
    }
    out.set(rawName, fileData);
  }
  return out;
}
