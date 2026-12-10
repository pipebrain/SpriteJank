// Client-Side Project Workspace, IndexedDB Persistence, Procedural Demo Monster & WAD Compiler
// Enables 100% functional static hosting on GitHub Pages (https://pipebrain.github.io/SpriteJank/).

import {
  DoomPlaypal,
  ENGINE_TARGETS,
  MONSTER_PRESETS,
  SKELETON_WARRIOR_DEFAULTS,
  STRIP_FILENAMES,
  STRIP_SPECS,
  SUPPORTED_IMAGE_MODELS,
  buildPwad,
  buildStripPrompt,
  createZipBytes,
  directionalLumpNames,
  encodeDoomPatch,
  generateDehackedPatch,
  generateGameconfJson,
  generateUmapinfoLump,
  inspectWad,
  readZipEntries,
} from "./browser-wad.js";
import { computeSheetReferenceRatio, sliceAndScaleSheet } from "./browser-slicer.js";

const DB_NAME = "spritejank_hosted_v1";
const STORE_PROJECTS = "projects";
const SESSION_API_KEY = "spritejank_gemini_api_key";

function defaultConfig(slug, overrides = {}) {
  const poseDefaults = {};
  for (const [k, v] of Object.entries(SKELETON_WARRIOR_DEFAULTS)) {
    if (k.startsWith("pose_")) poseDefaults[k] = v;
  }
  return {
    slug,
    name: "Iron Skull Sentinel",
    engine_target: "id24",
    slot_key: "CUSTOM",
    custom_prefix: "SKWR",
    custom_doomednum: 15001,
    target_height: 72,
    foot_sink_px: 3,
    alpha_threshold: 28,
    bg_tolerance: 36.0,
    key_enclosed_holes: true,
    dither: false,
    health: 300,
    speed: 11,
    pain_chance: 200,
    melee_only: true,
    attack_fullbright: false,
    shield_block_invuln: true,
    block_duration_tics: 10,
    riposte_range_units: 96,
    melee_damage_base: 8,
    melee_damage_dice: 8,
    melee_range_units: 72,
    model: "gemini-nano-banana-2.1",
    image_size: "2K",
    character_description: SKELETON_WARRIOR_DEFAULTS.character,
    pose_descriptions: poseDefaults,
    prompt_overrides: {},
    offset_overrides: {},
    ...overrides,
  };
}

function computeEffectiveConfig(cfg) {
  const rawEng = String(cfg.engine_target || "vanilla").toLowerCase();
  const effective_engine = ENGINE_TARGETS[rawEng] ? rawEng : "vanilla";
  let sk = String(cfg.slot_key || "SKEL").toUpperCase();
  if (!MONSTER_PRESETS[sk]) sk = "SKEL";
  if (effective_engine === "vanilla" && MONSTER_PRESETS[sk].id24_only) sk = "SKEL";
  const effective_slot = sk;

  let effective_prefix;
  let effective_doomednum;
  if (sk === "CUSTOM") {
    const cleaned = String(cfg.custom_prefix || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    effective_prefix = cleaned.length >= 4 ? cleaned.slice(0, 4) : "SKWR";
    effective_doomednum = Math.max(1000, Number(cfg.custom_doomednum) || 15001);
  } else {
    effective_prefix = MONSTER_PRESETS[sk].sprite_prefix;
    effective_doomednum = MONSTER_PRESETS[sk].doomednum;
  }
  return {
    ...cfg,
    effective_engine,
    effective_slot,
    effective_prefix,
    effective_doomednum,
  };
}

function cleanSlug(raw) {
  return (
    String(raw || "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "monster"
  );
}

function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: "slug" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll(db) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readonly");
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(db, slug) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readonly");
    const req = tx.objectStore(STORE_PROJECTS).get(slug);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(db, record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    const req = tx.objectStore(STORE_PROJECTS).put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(db, slug) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    const req = tx.objectStore(STORE_PROJECTS).delete(slug);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function decodePngBytesToRgba(pngBytes) {
  const blob = new Blob([pngBytes], { type: "image/png" });
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, rgba: imgData.data };
}

async function encodeRgbaToPngBytes(rgba, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(imgData, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}

function uint8ToBase64(bytes) {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToUint8(b64) {
  const clean = b64.includes(",") && b64.startsWith("data:") ? b64.split(",", 2)[1] : b64;
  const bin = atob(clean.trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Synthesize a crisp 46-lump PLAYPAL pixel-art starter monster on first visit (zero static images in Git!)
async function synthesizeProceduralDemoSheets() {
  const sheets = {};
  const rect = (ctx, x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  };

  const drawWarriorPose = (ctx, cx, floorY, rotIdx, frame) => {
    // rotIdx: 0=Front, 1=45°FL, 2=90°L, 3=135°BL, 4=180°Rear
    const isRear = rotIdx >= 3;
    const isProfile = rotIdx === 2;
    const strideL = frame === "B" ? -3 : frame === "D" ? 2 : 0;
    const strideR = frame === "D" ? -3 : frame === "B" ? 2 : 0;
    const crouch = frame === "F" ? 3 : frame === "E" || frame === "C" ? 1 : 0;

    // Legs & iron shin greaves
    const lx = isProfile ? cx - 2 : cx - 6;
    const rx = isProfile ? cx + 1 : cx + 3;
    rect(ctx, lx, floorY - 22 + strideL, 4, 10, "#9c7c54"); // bone femur
    rect(ctx, rx, floorY - 22 + strideR, 4, 10, "#846440");
    rect(ctx, lx - 1, floorY - 12 + strideL, 5, 10 - strideL, "#545860"); // iron greave
    rect(ctx, rx - 1, floorY - 12 + strideR, 5, 10 - strideR, "#444850");
    rect(ctx, lx - 2, floorY - 3, 6, 3, "#343840"); // sabaton foot
    rect(ctx, rx - 1, floorY - 3, 6, 3, "#2c3038");

    // Leather belt & tattered loincloth
    const hipY = floorY - 27 + crouch;
    const torsoW = isProfile ? 12 : 16;
    rect(ctx, cx - (torsoW >> 1), hipY, torsoW, 5, "#6c4424");
    rect(ctx, cx - 3, hipY + 4, 6, 6, "#54341c");

    // Rusted chainmail hauberk + shoulder pauldrons + exposed ribs/spine
    const chestY = floorY - 46 + crouch;
    rect(ctx, cx - (torsoW >> 1) - 1, chestY, torsoW + 2, 19, "#4c5058");
    rect(ctx, cx - (torsoW >> 1) + 1, chestY + 2, torsoW - 2, 14, "#646870");
    for (let ry = chestY + 4; ry < chestY + 16; ry += 3) {
      rect(ctx, cx - 3, ry, 6, 1, isRear ? "#b89870" : "#343840");
    }
    if (!isProfile) {
      rect(ctx, cx - (torsoW >> 1) - 4, chestY - 1, 5, 7, "#707884");
      rect(ctx, cx + (torsoW >> 1) - 1, chestY - 1, 5, 7, "#5c6470");
    } else {
      rect(ctx, cx - 4, chestY - 1, 8, 7, "#707884");
    }

    // Riveted Iron Nasal Helmet & Skull
    const headY = floorY - 62 + crouch;
    rect(ctx, cx - 6, headY + 5, 12, 11, "#c4a478"); // skull bone
    rect(ctx, cx - 4, headY + 13, 8, 3, "#9c7c54"); // jaw teeth
    rect(ctx, cx - 7, headY, 14, 8, "#646c78"); // helmet dome
    rect(ctx, cx - 5, headY - 2, 10, 3, "#808894"); // crown highlight
    rect(ctx, cx - 7, headY + 6, 14, 2, "#484c54"); // riveted brow band

    if (!isRear) {
      if (isProfile) {
        rect(ctx, cx - 7, headY + 8, 2, 5, "#707884"); // profile nasal bar
        rect(ctx, cx - 4, headY + 9, 3, 2, "#ef1818"); // glowing crimson eye
      } else {
        const shift = rotIdx === 1 ? -2 : 0;
        rect(ctx, cx - 5 + shift, headY + 8, 9, 4, "#141010"); // eye sockets
        rect(ctx, cx - 4 + shift, headY + 9, 2, 2, "#ef1818");
        rect(ctx, cx + 2 + shift, headY + 9, 2, 2, "#ef1818");
        rect(ctx, cx - 1 + shift, headY + 7, 2, 5, "#7c8490"); // nasal guard
      }
    } else {
      rect(ctx, cx - 7, headY + 7, 14, 7, "#505864"); // rear neck guard
    }

    // Left Shield Bracer & Right Spiked Morningstar Mace by frame
    const weaponSide = isRear ? -1 : 1;
    const wx = cx + weaponSide * ((torsoW >> 1) + 4);
    if (frame === "E" || frame === "F") {
      // Raised parry shield + diagonal mace guard across chest
      rect(ctx, cx - 8, chestY - 2, 13, 14, "#707884");
      rect(ctx, cx - 6, chestY, 9, 10, "#8c94a0");
      rect(ctx, cx - 2, chestY + 3, 3, 4, "#b88438"); // brass shield boss
      rect(ctx, cx + 3, chestY - 10, 3, 20, "#6c4828");
      rect(ctx, cx + 1, chestY - 15, 7, 7, "#58606c");
    } else if (frame === "G") {
      // High overhead attack telegraph
      rect(ctx, wx - 2, chestY - 18, 4, 20, "#9c7c54");
      rect(ctx, wx - 1, chestY - 30, 3, 16, "#6c4828");
      rect(ctx, wx - 5, chestY - 37, 11, 10, "#646c78");
      rect(ctx, wx - 7, chestY - 33, 15, 2, "#98a0ac"); // mace spikes
      rect(ctx, wx - 1, chestY - 40, 3, 16, "#98a0ac");
    } else if (frame === "H") {
      // Brutal downward melee smash
      rect(ctx, wx - 1, chestY + 2, 10, 4, "#9c7c54");
      rect(ctx, wx + 6, chestY + 4, 12, 3, "#6c4828");
      rect(ctx, wx + 15, chestY + 1, 10, 10, "#646c78");
      rect(ctx, wx + 13, chestY + 5, 14, 2, "#b0b8c4");
      rect(ctx, wx + 19, chestY - 2, 2, 16, "#b0b8c4");
    } else {
      // Standard combat-ready mace & forearm bracer
      rect(ctx, cx - weaponSide * ((torsoW >> 1) + 4), chestY + 3, 4, 13, "#5c6470");
      rect(ctx, wx - 1, chestY + 3, 4, 13, "#5c6470");
      rect(ctx, wx, chestY + 14, 10 * weaponSide, 3, "#6c4828");
      const headX = weaponSide > 0 ? wx + 8 : wx - 15;
      rect(ctx, headX, chestY + 11, 8, 8, "#646c78");
      rect(ctx, headX - 2, chestY + 14, 12, 2, "#98a0ac");
      rect(ctx, headX + 3, chestY + 9, 2, 12, "#98a0ac");
    }
  };

  for (const sid of ["A", "B", "C", "D", "E", "F", "G", "H"]) {
    const c = document.createElement("canvas");
    c.width = 360;
    c.height = 120;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    for (let col = 0; col < 5; col++) {
      drawWarriorPose(ctx, 42 + col * 68, 108, col, sid);
    }
    const blob = await new Promise((res) => c.toBlob(res, "image/png"));
    sheets[sid] = new Uint8Array(await blob.arrayBuffer());
  }

  // 6-frame 4:1 panoramic death collapse strip (IN)
  const cin = document.createElement("canvas");
  cin.width = 480;
  cin.height = 120;
  const ictx = cin.getContext("2d");
  ictx.imageSmoothingEnabled = false;
  for (let step = 0; step < 6; step++) {
    const cx = 44 + step * 76;
    const fy = 108;
    const drop = step * 9;
    if (step < 3) {
      rect(ictx, cx - 7, fy - 20 + (step * 4), 5, 18 - step * 4, "#545860");
      rect(ictx, cx + 3, fy - 20 + (step * 4), 5, 18 - step * 4, "#444850");
      rect(ictx, cx - 8, fy - 42 + drop, 16, 18 - step * 2, "#5c6470");
      rect(ictx, cx - 6, fy - 58 + drop, 12, 12, "#c4a478");
      rect(ictx, cx - 7, fy - 61 + drop, 14, 7, "#646c78");
      if (step < 2) rect(ictx, cx - 3, fy - 53 + drop, 2, 2, "#ef1818");
      rect(ictx, cx + 10 + step * 2, fy - 18 + step * 5, 8, 8, "#646c78");
    } else {
      // Collapsing / flat bone, chainmail, helmet & morningstar corpse pile
      const spread = 14 + (step - 3) * 5;
      const pileH = Math.max(8, 22 - (step - 3) * 6);
      rect(ictx, cx - spread, fy - pileH, spread * 2, pileH, "#4c5058");
      rect(ictx, cx - spread + 4, fy - pileH + 2, spread, Math.max(4, pileH - 4), "#b89870");
      rect(ictx, cx + 4, fy - pileH - 3, 11, 8, "#646c78"); // fallen iron helmet
      rect(ictx, cx - spread - 4, fy - 7, 8, 7, "#707884"); // fallen spiked mace
    }
  }
  const inBlob = await new Promise((res) => cin.toBlob(res, "image/png"));
  sheets.IN = new Uint8Array(await inBlob.arrayBuffer());
  return sheets;
}

export class BrowserSpriteJankBackend {
  constructor() {
    this.db = null;
    this.palette = null;
    this.blobUrls = new Set();
    this.projectCache = new Map(); // slug -> compiled state + download blobs
  }

  static getStoredApiKey() {
    try {
      return sessionStorage.getItem(SESSION_API_KEY) || "";
    } catch {
      return "";
    }
  }

  static setStoredApiKey(key) {
    try {
      if (key && key.trim()) {
        sessionStorage.setItem(SESSION_API_KEY, key.trim());
      } else {
        sessionStorage.removeItem(SESSION_API_KEY);
      }
    } catch {
      // ignore restricted storage contexts
    }
  }

  async init() {
    if (this.palette && this.db) return;
    this.palette = await DoomPlaypal.loadFromUrl(new URL("./playpal.lmp", document.baseURI).href);
    this.db = await openIdb();
    const all = await idbGetAll(this.db);
    if (all.length === 0) {
      const demoSheets = await synthesizeProceduralDemoSheets();
      const rec = {
        slug: "demo-sentinel",
        config: defaultConfig("demo-sentinel", {
          name: "Iron Skull Sentinel (Demo)",
        }),
        sheets: demoSheets,
        sprites: {},
        editedSprites: {},
        manifest: [],
      };
      await this.compileProjectRecord(rec);
      await idbPut(this.db, rec);
    }
  }

  makeTrackedBlobUrl(bytes, mimeType) {
    const blob = new Blob([bytes], { type: mimeType });
    const url = URL.createObjectURL(blob);
    this.blobUrls.add(url);
    return url;
  }

  async buildContactSheetBytes(rec, scale = 2) {
    const manifest = rec.manifest || [];
    if (!manifest.length) {
      const empty = new Uint8ClampedArray(320 * 120 * 4);
      for (let i = 0; i < 320 * 120; i++) {
        empty[i * 4] = 20; empty[i * 4 + 1] = 22; empty[i * 4 + 2] = 26; empty[i * 4 + 3] = 255;
      }
      return encodeRgbaToPngBytes(empty, 320, 120);
    }

    const byFrame = new Map();
    for (const m of manifest) {
      const key = m.strip_id === "IN" ? "I-N" : m.frame;
      if (!byFrame.has(key)) byFrame.set(key, []);
      byFrame.get(key).push(m);
    }

    let maxHalfX = 16;
    let maxH = 32;
    for (const m of manifest) {
      maxHalfX = Math.max(maxHalfX, m.left_offset, m.width - m.left_offset);
      maxH = Math.max(maxH, m.height);
    }
    const cellW = maxHalfX * 2 * scale + 32;
    const cellH = maxH * scale + 38;
    let maxCols = 1;
    for (const arr of byFrame.values()) maxCols = Math.max(maxCols, arr.length);

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(480, maxCols * cellW + 32);
    canvas.height = byFrame.size * cellH + 32;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#121419";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let rowI = 0;
    for (const items of byFrame.values()) {
      for (let colI = 0; colI < items.length; colI++) {
        const meta = items[colI];
        const cx0 = 16 + colI * cellW;
        const cy0 = 16 + rowI * cellH;
        ctx.fillStyle = "#1c1f26";
        ctx.fillRect(cx0, cy0, cellW - 8, cellH - 8);
        ctx.strokeStyle = "#343a46";
        ctx.strokeRect(cx0 + 0.5, cy0 + 0.5, cellW - 9, cellH - 9);

        const floorY = cy0 + cellH - 24;
        const originX = cx0 + ((cellW - 8) >> 1);
        ctx.strokeStyle = "#5f4836";
        ctx.beginPath();
        ctx.moveTo(cx0 + 6, floorY + 0.5);
        ctx.lineTo(cx0 + cellW - 14, floorY + 0.5);
        ctx.stroke();

        ctx.strokeStyle = "#3c4c5c";
        ctx.beginPath();
        ctx.moveTo(originX + 0.5, cy0 + 6);
        ctx.lineTo(originX + 0.5, cy0 + cellH - 12);
        ctx.stroke();

        const spBytes = rec.sprites[meta.png_filename];
        if (spBytes) {
          const bmp = await createImageBitmap(new Blob([spBytes], { type: "image/png" }));
          ctx.drawImage(
            bmp,
            originX - meta.left_offset * scale,
            floorY - meta.top_offset * scale,
            bmp.width * scale,
            bmp.height * scale
          );
          bmp.close();
        }
        ctx.fillStyle = "#d2d6e0";
        ctx.font = "11px ui-monospace, monospace";
        ctx.fillText(meta.lump_name, cx0 + 6, cy0 + cellH - 11);
      }
      rowI++;
    }
    const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
    return new Uint8Array(await blob.arrayBuffer());
  }

  async compileProjectRecord(rec) {
    const eff = computeEffectiveConfig(rec.config);
    const prefix = eff.effective_prefix;
    const prevMetaBySuffix = new Map();
    for (const m of rec.manifest || []) {
      prevMetaBySuffix.set(m.lump_name.slice(4), m);
    }
    const existingSpriteBySuffix = new Map();
    for (const [fname, bytes] of Object.entries(rec.sprites || {})) {
      const stem = fname.replace(/\.png$/i, "");
      if (stem.length > 4) existingSpriteBySuffix.set(stem.slice(4).toUpperCase(), bytes);
    }

    let refRatio = null;
    if (rec.sheets.A) {
      const decA = await decodePngBytesToRgba(rec.sheets.A);
      refRatio = computeSheetReferenceRatio(decA.rgba, decA.width, decA.height, {
        expectedCount: 5,
        alphaThreshold: eff.alpha_threshold,
        bgTolerance: eff.bg_tolerance,
      });
    }

    const newSprites = {};
    const manifest = [];
    const patchBySuffix = new Map();

    for (const spec of STRIP_SPECS) {
      const sheetBytes = rec.sheets[spec.id];
      const expectedNames =
        spec.rotations === 5
          ? directionalLumpNames(prefix, spec.frames[0], 5)
          : spec.frames.map((fl) => `${prefix}${fl}0`);

      if (!sheetBytes) {
        // Sheetless fallback for compact .spritejank.zip imports
        for (let colI = 0; colI < expectedNames.length; colI++) {
          const lumpName = expectedNames[colI];
          const sfx = lumpName.slice(4);
          const ovBytes = rec.editedSprites[`${sfx}.png`];
          const srcBytes = ovBytes || existingSpriteBySuffix.get(sfx);
          if (!srcBytes) continue;
          const dec = await decodePngBytesToRgba(srcBytes);
          const q = this.palette.quantizeRgba(dec.rgba, dec.width, dec.height, {
            dither: ovBytes ? false : Boolean(eff.dither),
          });
          const prevM = prevMetaBySuffix.get(sfx);
          let leftOfs = prevM ? prevM.left_offset : dec.width >> 1;
          let topOfs = prevM ? prevM.top_offset : Math.max(1, dec.height - eff.foot_sink_px);
          const ovOfs = eff.offset_overrides[lumpName] || eff.offset_overrides[sfx];
          if (Array.isArray(ovOfs) && ovOfs.length === 2) {
            leftOfs = Number(ovOfs[0]) | 0;
            topOfs = Number(ovOfs[1]) | 0;
          }
          const pngName = `${lumpName}.png`;
          newSprites[pngName] = await encodeRgbaToPngBytes(q.quantizedRgba, dec.width, dec.height);
          patchBySuffix.set(
            sfx,
            encodeDoomPatch(q.indices, q.opaqueMask, dec.width, dec.height, leftOfs, topOfs)
          );
          manifest.push({
            lump_name: lumpName,
            frame: spec.rotations === 5 ? spec.frames[0] : spec.frames[colI],
            strip_id: spec.id,
            column_index: colI,
            width: dec.width,
            height: dec.height,
            left_offset: leftOfs,
            top_offset: topOfs,
            png_filename: pngName,
            is_edited: Boolean(ovBytes),
          });
        }
        continue;
      }

      const decSheet = await decodePngBytesToRgba(sheetBytes);
      const sliced = sliceAndScaleSheet(decSheet.rgba, decSheet.width, decSheet.height, {
        expectedCount: spec.expected_columns,
        targetHeight: eff.target_height,
        referenceHeightRatio: spec.id === "A" ? null : refRatio,
        anchorFirstColumn: spec.id === "IN",
        footSinkPx: eff.foot_sink_px,
        alphaThreshold: eff.alpha_threshold,
        bgTolerance: eff.bg_tolerance,
        keyEnclosedHoles: eff.key_enclosed_holes,
      });
      if (!sliced.length) continue;

      const count = spec.rotations === 5 ? Math.min(sliced.length, expectedNames.length) : expectedNames.length;
      for (let colI = 0; colI < count; colI++) {
        const spr = sliced[Math.min(colI, sliced.length - 1)];
        const lumpName = expectedNames[colI];
        const sfx = lumpName.slice(4);
        const ovBytes = rec.editedSprites[`${sfx}.png`];

        let q, w, h, leftOfs, topOfs;
        if (ovBytes) {
          const decOv = await decodePngBytesToRgba(ovBytes);
          w = decOv.width;
          h = decOv.height;
          q = this.palette.quantizeRgba(decOv.rgba, w, h, { dither: false });
          leftOfs = w >> 1;
          topOfs = Math.max(1, h - eff.foot_sink_px);
        } else {
          w = spr.width;
          h = spr.height;
          q = this.palette.quantizeRgba(spr.rgba, w, h, { dither: Boolean(eff.dither) });
          leftOfs = spr.left_offset;
          topOfs = spr.top_offset;
        }
        const ovOfs = eff.offset_overrides[lumpName] || eff.offset_overrides[sfx];
        if (Array.isArray(ovOfs) && ovOfs.length === 2) {
          leftOfs = Number(ovOfs[0]) | 0;
          topOfs = Number(ovOfs[1]) | 0;
        }

        const pngName = `${lumpName}.png`;
        newSprites[pngName] = await encodeRgbaToPngBytes(q.quantizedRgba, w, h);
        patchBySuffix.set(sfx, encodeDoomPatch(q.indices, q.opaqueMask, w, h, leftOfs, topOfs));
        manifest.push({
          lump_name: lumpName,
          frame: spec.rotations === 5 ? spec.frames[0] : spec.frames[colI],
          strip_id: spec.id,
          column_index: colI,
          width: w,
          height: h,
          left_offset: leftOfs,
          top_offset: topOfs,
          png_filename: pngName,
          is_edited: Boolean(ovBytes),
        });
      }
    }

    rec.sprites = newSprites;
    rec.manifest = manifest;

    // Assemble WAD artifacts when at least 1 lump exists
    const assembleLumps = (targetPrefix) => {
      const out = [];
      const masterSfx = directionalLumpNames(targetPrefix, "A", 5).map((n) => n.slice(4));
      for (const fch of ["A", "B", "C", "D", "E", "F", "G", "H"]) {
        const names = directionalLumpNames(targetPrefix, fch, 5);
        names.forEach((lname, idx) => {
          const sfx = lname.slice(4);
          if (patchBySuffix.has(sfx)) out.push([lname, patchBySuffix.get(sfx)]);
          else if (idx < masterSfx.length && patchBySuffix.has(masterSfx[idx])) {
            out.push([lname, patchBySuffix.get(masterSfx[idx])]);
          }
        });
      }
      for (const fch of ["I", "J", "K", "L", "M", "N"]) {
        const sfx = `${fch}0`;
        const lname = `${targetPrefix}${sfx}`;
        if (patchBySuffix.has(sfx)) out.push([lname, patchBySuffix.get(sfx)]);
        else if (patchBySuffix.has("A1")) out.push([lname, patchBySuffix.get("A1")]);
      }
      return out;
    };

    const dehActive = generateDehackedPatch(eff, eff.effective_engine);
    const gcText = generateGameconfJson({
      title: eff.name,
      description: `${eff.name} — ID24 custom monster with active parry & melee riposte`,
    });
    const umText = generateUmapinfoLump({ monsterName: eff.name });

    const compiled = {
      dehActive,
      gcText,
      umText,
      wadBytes: null,
      testWadBytes: null,
      vWadBytes: null,
      vTestBytes: null,
      vDeh: generateDehackedPatch(eff, "vanilla"),
      id24WadBytes: null,
      id24TestBytes: null,
      id24Deh: generateDehackedPatch(eff, "id24"),
      contactBytes: null,
      bundleZipBytes: null,
      projectZipBytes: null,
      wadDirectory: [],
      sheetDims: {},
    };

    for (const spec of STRIP_SPECS) {
      if (rec.sheets[spec.id]) {
        const d = await decodePngBytesToRgba(rec.sheets[spec.id]);
        compiled.sheetDims[spec.id] = [d.width, d.height];
      }
    }

    if (manifest.length > 0) {
      const activeLumps = assembleLumps(prefix);
      compiled.wadBytes = buildPwad(activeLumps, {
        engineTarget: eff.effective_engine,
        gameconfJson: eff.effective_engine === "id24" ? gcText : null,
        dehackedText: dehActive,
        includeTestMap: false,
        monsterDoomednum: eff.effective_doomednum,
      });
      compiled.testWadBytes = buildPwad(activeLumps, {
        engineTarget: eff.effective_engine,
        gameconfJson: eff.effective_engine === "id24" ? gcText : null,
        umapinfoText: eff.effective_engine === "id24" ? umText : null,
        dehackedText: dehActive,
        includeTestMap: true,
        monsterDoomednum: eff.effective_doomednum,
      });
      compiled.wadDirectory = inspectWad(compiled.wadBytes);

      let vSlot = String(eff.slot_key || "SKEL").toUpperCase();
      if (!MONSTER_PRESETS[vSlot] || MONSTER_PRESETS[vSlot].id24_only) vSlot = "SKEL";
      const vPreset = MONSTER_PRESETS[vSlot];
      const vLumps = assembleLumps(vPreset.sprite_prefix);
      compiled.vWadBytes = buildPwad(vLumps, {
        engineTarget: "vanilla",
        dehackedText: compiled.vDeh,
        includeTestMap: false,
        monsterDoomednum: vPreset.doomednum,
      });
      compiled.vTestBytes = buildPwad(vLumps, {
        engineTarget: "vanilla",
        dehackedText: compiled.vDeh,
        includeTestMap: true,
        monsterDoomednum: vPreset.doomednum,
      });

      const idSlot = MONSTER_PRESETS[String(eff.slot_key || "CUSTOM").toUpperCase()]
        ? String(eff.slot_key || "CUSTOM").toUpperCase()
        : "CUSTOM";
      const idPrefix =
        idSlot === "CUSTOM"
          ? String(eff.custom_prefix || "SKWR").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "SKWR"
          : MONSTER_PRESETS[idSlot].sprite_prefix;
      const idEdnum =
        idSlot === "CUSTOM" ? Math.max(1000, Number(eff.custom_doomednum) || 15001) : MONSTER_PRESETS[idSlot].doomednum;
      const idLumps = assembleLumps(idPrefix);
      compiled.id24WadBytes = buildPwad(idLumps, {
        engineTarget: "id24",
        gameconfJson: gcText,
        dehackedText: compiled.id24Deh,
        includeTestMap: false,
        monsterDoomednum: idEdnum,
      });
      compiled.id24TestBytes = buildPwad(idLumps, {
        engineTarget: "id24",
        gameconfJson: gcText,
        umapinfoText: umText,
        dehackedText: compiled.id24Deh,
        includeTestMap: true,
        monsterDoomednum: idEdnum,
      });

      compiled.contactBytes = await this.buildContactSheetBytes(rec, 2);

      const s = eff.slug;
      const bundleEntries = [
        { name: `vanilla_v1666/${s}_vanilla_v1666.wad`, data: compiled.vWadBytes },
        { name: `vanilla_v1666/${s}_vanilla_v1666_test.wad`, data: compiled.vTestBytes },
        { name: `vanilla_v1666/${s}_vanilla_v1666.deh`, data: compiled.vDeh },
        { name: `commercial_id24/${s}_id24.wad`, data: compiled.id24WadBytes },
        { name: `commercial_id24/${s}_id24_test.wad`, data: compiled.id24TestBytes },
        { name: `commercial_id24/${s}_id24.deh`, data: compiled.id24Deh },
        { name: "commercial_id24/GAMECONF.json", data: gcText },
        { name: `${s}_contact_sheet.png`, data: compiled.contactBytes },
      ];
      for (const m of manifest) {
        if (rec.sprites[m.png_filename]) {
          bundleEntries.push({ name: `sprites/${m.png_filename}`, data: rec.sprites[m.png_filename] });
        }
      }
      compiled.bundleZipBytes = await createZipBytes(bundleEntries);
    }

    // Portable .spritejank.zip project archives (full + compact sheetless)
    const compactEntries = [
      {
        name: "spritejank_meta.json",
        data: JSON.stringify(
          { format: "spritejank-project", version: 1, slug: rec.slug, name: rec.config.name, include_sheets: false },
          null,
          2
        ) + "\n",
      },
      { name: "project.json", data: JSON.stringify(rec.config, null, 2) + "\n" },
      { name: "sprites_manifest.json", data: JSON.stringify(rec.manifest, null, 2) + "\n" },
    ];
    for (const [k, b] of Object.entries(rec.editedSprites || {})) {
      compactEntries.push({ name: `edited_sprites/${k}`, data: b });
    }
    for (const [k, b] of Object.entries(rec.sprites || {})) {
      compactEntries.push({ name: `sprites/${k}`, data: b });
    }
    compiled.projectCompactZipBytes = await createZipBytes(compactEntries);

    const projEntries = [
      {
        name: "spritejank_meta.json",
        data: JSON.stringify(
          { format: "spritejank-project", version: 1, slug: rec.slug, name: rec.config.name, include_sheets: true },
          null,
          2
        ) + "\n",
      },
      ...compactEntries.slice(1),
    ];
    for (const [sid, b] of Object.entries(rec.sheets || {})) {
      if (STRIP_FILENAMES[sid]) projEntries.push({ name: `sheets/${STRIP_FILENAMES[sid]}`, data: b });
    }
    compiled.projectZipBytes = await createZipBytes(projEntries);

    // Revoke any previous memoized blob URLs for this project before replacing cache entry
    const prevEntry = this.projectCache.get(rec.slug);
    if (prevEntry?.compiled?.ownedUrls) {
      for (const u of prevEntry.compiled.ownedUrls) {
        URL.revokeObjectURL(u);
        this.blobUrls.delete(u);
      }
    }
    compiled.ownedUrls = new Set();
    compiled.spriteUrlMap = new Map();
    compiled.sheetUrlMap = new Map();
    compiled.downloadLinks = null;

    this.projectCache.set(rec.slug, { rec, compiled });
    return compiled;
  }

  async ensureLoadedRecord(slug) {
    await this.init();
    if (this.projectCache.has(slug)) return this.projectCache.get(slug);
    let rec = await idbGet(this.db, slug);
    if (!rec) {
      rec = {
        slug,
        config: defaultConfig(slug),
        sheets: {},
        sprites: {},
        editedSprites: {},
        manifest: [],
      };
      await idbPut(this.db, rec);
    }
    await this.compileProjectRecord(rec);
    return this.projectCache.get(slug);
  }

  serializeProjectState(slug) {
    const entry = this.projectCache.get(slug);
    const { rec, compiled } = entry;
    const eff = computeEffectiveConfig(rec.config);
    const strips = STRIP_SPECS.map((spec) => {
      const exists = Boolean(rec.sheets[spec.id]);
      const override = (rec.config.prompt_overrides?.[spec.id] || "").trim();
      return {
        ...spec,
        filename: STRIP_FILENAMES[spec.id],
        exists,
        dimensions: compiled.sheetDims[spec.id] || null,
        prompt: override || buildStripPrompt(spec.id, rec.config.character_description, rec.config.pose_descriptions),
      };
    });

    return {
      config: eff,
      strips,
      sprites: rec.manifest,
      artifacts: {
        wad_exists: Boolean(compiled.wadBytes),
        wad_size: compiled.wadBytes ? compiled.wadBytes.length : 0,
        test_wad_exists: Boolean(compiled.testWadBytes),
        test_wad_size: compiled.testWadBytes ? compiled.testWadBytes.length : 0,
        deh_exists: true,
        zip_exists: Boolean(compiled.bundleZipBytes),
        contact_exists: Boolean(compiled.contactBytes),
      },
      dehacked_preview: compiled.dehActive,
      gameconf_preview: eff.effective_engine === "id24" ? compiled.gcText : "",
      umapinfo_preview: eff.effective_engine === "id24" ? compiled.umText : "",
      wad_directory: compiled.wadDirectory,
    };
  }

  getSpriteBlobUrl(slug, pngFilename) {
    const entry = this.projectCache.get(slug);
    if (!entry) return "";
    if (entry.compiled.spriteUrlMap.has(pngFilename)) {
      return entry.compiled.spriteUrlMap.get(pngFilename);
    }
    const bytes = entry.rec?.sprites?.[pngFilename];
    if (!bytes) return "";
    const url = this.makeTrackedBlobUrl(bytes, "image/png");
    entry.compiled.ownedUrls.add(url);
    entry.compiled.spriteUrlMap.set(pngFilename, url);
    return url;
  }

  getSheetBlobUrl(slug, stripId) {
    const entry = this.projectCache.get(slug);
    if (!entry) return "";
    if (entry.compiled.sheetUrlMap.has(stripId)) {
      return entry.compiled.sheetUrlMap.get(stripId);
    }
    const bytes = entry.rec?.sheets?.[stripId];
    if (!bytes) return "";
    const url = this.makeTrackedBlobUrl(bytes, "image/png");
    entry.compiled.ownedUrls.add(url);
    entry.compiled.sheetUrlMap.set(stripId, url);
    return url;
  }

  getDownloadLinks(slug) {
    const entry = this.projectCache.get(slug);
    if (!entry) return {};
    const { rec, compiled } = entry;
    if (compiled.downloadLinks) return compiled.downloadLinks;
    const s = rec.slug;
    const enc = new TextEncoder();
    const mk = (bytes, mime, filename) => {
      if (!bytes) return { href: "#", filename };
      const url = this.makeTrackedBlobUrl(bytes, mime);
      compiled.ownedUrls.add(url);
      return { href: url, filename };
    };

    compiled.downloadLinks = {
      save_project: mk(compiled.projectZipBytes, "application/zip", `${s}.spritejank.zip`),
      save_project_compact: mk(
        compiled.projectCompactZipBytes,
        "application/zip",
        `${s}-compact.spritejank.zip`
      ),
      test_wad: mk(compiled.testWadBytes, "application/octet-stream", `${s}_test.wad`),
      wad: mk(compiled.wadBytes, "application/octet-stream", `${s}.wad`),
      deh: mk(enc.encode(compiled.dehActive), "text/plain", `${s}.deh`),
      zip: mk(compiled.bundleZipBytes, "application/zip", `${s}_doom2_bundle.zip`),
      vanilla_test_wad: mk(compiled.vTestBytes, "application/octet-stream", `${s}_vanilla_v1666_test.wad`),
      id24_test_wad: mk(compiled.id24TestBytes, "application/octet-stream", `${s}_id24_test.wad`),
      gameconf: mk(enc.encode(compiled.gcText), "application/json", "GAMECONF.json"),
      contact: mk(compiled.contactBytes, "image/png", `${s}_contact_sheet.png`),
      playpal_gpl: mk(enc.encode(this.palette.toGpl()), "text/plain", "doom2_playpal.gpl"),
    };
    return compiled.downloadLinks;
  }

  async generateStripViaBrowserGemini(rec, stripId, { promptOverride, model, imageSize }) {
    const apiKey = BrowserSpriteJankBackend.getStoredApiKey();
    if (!apiKey) {
      throw new Error(
        "Click 'Gemini Key' in the top toolbar to enter a Gemini API key, or upload a strip PNG directly."
      );
    }
    const spec = STRIP_SPECS.find((s) => s.id === stripId);
    if (!spec) throw new Error(`Unknown strip ${stripId}`);
    if (promptOverride && promptOverride.trim()) {
      rec.config.prompt_overrides[stripId] = promptOverride.trim();
    }
    const promptText =
      (rec.config.prompt_overrides[stripId] || "").trim() ||
      buildStripPrompt(stripId, rec.config.character_description, rec.config.pose_descriptions);

    const parts = [];
    if (spec.requires_master_ref) {
      if (!rec.sheets.A) {
        throw new Error("Master turnaround sheet Frame A must exist before generating dependent strips.");
      }
      parts.push({
        inlineData: {
          mimeType: "image/png",
          data: uint8ToBase64(rec.sheets.A),
        },
      });
    }
    parts.push({ text: promptText });

    const chosenModel = model || rec.config.model || "gemini-nano-banana-2.1";
    const aspectRatio =
      spec.aspect_ratio === "4:1" && chosenModel.includes("3-pro") ? "21:9" : spec.aspect_ratio;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: {
            aspectRatio,
            imageSize: imageSize || rec.config.image_size || "2K",
          },
        },
      }),
    });
    if (!res.ok) {
      let msg = `${res.status} ${res.statusText}`;
      try {
        const errJson = await res.json();
        if (errJson?.error?.message) msg = errJson.error.message;
      } catch {
        // ignore
      }
      throw new Error(`Gemini API error: ${msg}`);
    }
    const payload = await res.json();
    const candParts = payload?.candidates?.[0]?.content?.parts || [];
    const imgPart = candParts.find((p) => p.inlineData?.data);
    if (!imgPart) throw new Error("Gemini API returned no image payload.");

    const rawImgBytes = base64ToUint8(imgPart.inlineData.data);
    // Normalize to PNG bytes via ImageBitmap -> canvas
    const dec = await decodePngBytesToRgba(rawImgBytes);
    rec.sheets[stripId] = await encodeRgbaToPngBytes(dec.rgba, dec.width, dec.height);
  }

  async importProjectPayload(payloadBytes, filename = "", slugOverride = null) {
    const dec = new TextDecoder();
    const isZip =
      payloadBytes.length >= 4 &&
      payloadBytes[0] === 0x50 &&
      payloadBytes[1] === 0x4b &&
      payloadBytes[2] === 0x03 &&
      payloadBytes[3] === 0x04;

    if (!isZip) {
      let rawCfg;
      try {
        rawCfg = JSON.parse(dec.decode(payloadBytes));
      } catch {
        throw new Error("Project file must be a valid .spritejank.zip archive or project.json.");
      }
      const stem = filename.replace(/\.(spritejank|json)$/i, "");
      const targetSlug = cleanSlug(slugOverride || rawCfg.slug || stem || "monster");
      const rec = {
        slug: targetSlug,
        config: defaultConfig(targetSlug, { ...rawCfg, slug: targetSlug }),
        sheets: {},
        sprites: {},
        editedSprites: {},
        manifest: [],
      };
      await this.compileProjectRecord(rec);
      await idbPut(this.db, rec);
      return rec.slug;
    }

    const entries = await readZipEntries(payloadBytes);
    const filenameToStripId = Object.fromEntries(
      Object.entries(STRIP_FILENAMES).map(([sid, fn]) => [fn, sid])
    );

    let rawCfg = null;
    let rawManifest = [];
    const sheets = {};
    const sprites = {};
    const editedSprites = {};

    for (const [rawPath, data] of entries.entries()) {
      const norm = rawPath.replaceAll("\\", "/").replace(/^\/+/, "");
      let parts = norm.split("/").filter(Boolean);
      if (!parts.length || parts.some((p) => p === "." || p === "..")) {
        throw new Error(`Unsafe path in archive: ${rawPath}`);
      }
      if (parts.length >= 2 && !["sheets", "sprites", "edited_sprites"].includes(parts[0])) {
        parts = parts.slice(1);
      }
      const rel = parts.join("/");
      if (rel === "project.json") {
        rawCfg = JSON.parse(dec.decode(data));
      } else if (rel === "sprites_manifest.json") {
        rawManifest = JSON.parse(dec.decode(data));
      } else if (parts.length === 2 && parts[0] === "sheets" && filenameToStripId[parts[1]]) {
        await decodePngBytesToRgba(data); // validate PNG
        sheets[filenameToStripId[parts[1]]] = data;
      } else if (
        parts.length === 2 &&
        (parts[0] === "sprites" || parts[0] === "edited_sprites") &&
        /^[A-Za-z0-9_-]{1,24}\.png$/.test(parts[1])
      ) {
        await decodePngBytesToRgba(data); // validate PNG
        if (parts[0] === "sprites") sprites[parts[1]] = data;
        else editedSprites[parts[1]] = data;
      }
    }

    if (!rawCfg || typeof rawCfg !== "object") {
      throw new Error("Archive does not contain a valid project.json file.");
    }
    const stem = filename.replace(/\.(spritejank\.zip|zip)$/i, "");
    const targetSlug = cleanSlug(slugOverride || rawCfg.slug || stem || "monster");
    const rec = {
      slug: targetSlug,
      config: defaultConfig(targetSlug, { ...rawCfg, slug: targetSlug }),
      sheets,
      sprites,
      editedSprites,
      manifest: Array.isArray(rawManifest) ? rawManifest : [],
    };
    await this.compileProjectRecord(rec);
    await idbPut(this.db, rec);
    return rec.slug;
  }

  async handleApiJson(url, options = {}) {
    await this.init();
    const method = (options.method || "GET").toUpperCase();
    const parsed = new URL(url, window.location.origin);
    const path = parsed.pathname.replace(/^.*\/api\//, "/api/");

    if (path === "/api/meta" && method === "GET") {
      const all = await idbGetAll(this.db);
      const projects = all.map((r) => r.slug).sort();
      const hasKey = Boolean(BrowserSpriteJankBackend.getStoredApiKey());
      return {
        projects,
        generator: {
          available: hasKey,
          auth_source: hasKey ? "Browser Gemini Key" : "Static Client-Side Engine",
        },
        models: SUPPORTED_IMAGE_MODELS,
        engines: ENGINE_TARGETS,
        presets: MONSTER_PRESETS,
        strip_specs: STRIP_SPECS,
        playpal: this.palette.toHexList(),
      };
    }

    if (path === "/api/projects" && method === "POST") {
      const body = JSON.parse(options.body || "{}");
      const slug = cleanSlug(body.slug);
      const slotKey = MONSTER_PRESETS[String(body.slot_key || "CUSTOM").toUpperCase()]
        ? String(body.slot_key || "CUSTOM").toUpperCase()
        : "CUSTOM";
      const preset = MONSTER_PRESETS[slotKey];
      const rec = {
        slug,
        config: defaultConfig(slug, {
          name: (body.name || "").trim() || slug,
          engine_target: ENGINE_TARGETS[String(body.engine_target || "id24").toLowerCase()]
            ? String(body.engine_target).toLowerCase()
            : "id24",
          slot_key: preset.key,
          custom_prefix: String(body.custom_prefix || "SKWR").trim().toUpperCase().slice(0, 4) || "SKWR",
          target_height: Math.max(24, Math.min(256, Number(body.target_height) || 72)),
          health: preset.default_health,
          speed: preset.default_speed,
          pain_chance: preset.default_pain_chance,
          character_description: (body.character_description || "").trim() || SKELETON_WARRIOR_DEFAULTS.character,
        }),
        sheets: {},
        sprites: {},
        editedSprites: {},
        manifest: [],
      };
      await this.compileProjectRecord(rec);
      await idbPut(this.db, rec);
      return this.serializeProjectState(slug);
    }

    if (path === "/api/projects/load" && method === "POST") {
      const fd = options.body;
      const file = fd.get("file");
      const slugOverride = fd.get("slug") || null;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const loadedSlug = await this.importProjectPayload(bytes, file.name || "", slugOverride);
      const all = await idbGetAll(this.db);
      return {
        loaded_slug: loadedSlug,
        projects: all.map((r) => r.slug).sort(),
        project: this.serializeProjectState(loadedSlug),
      };
    }

    let m = path.match(/^\/api\/projects\/([^/]+)$/);
    if (m && method === "GET") {
      const slug = decodeURIComponent(m[1]);
      await this.ensureLoadedRecord(slug);
      return this.serializeProjectState(slug);
    }

    if (m && method === "DELETE") {
      const slug = decodeURIComponent(m[1]);
      const prevEntry = this.projectCache.get(slug);
      if (prevEntry?.compiled?.ownedUrls) {
        for (const u of prevEntry.compiled.ownedUrls) {
          URL.revokeObjectURL(u);
          this.blobUrls.delete(u);
        }
      }
      this.projectCache.delete(slug);
      await idbDelete(this.db, slug);

      let all = await idbGetAll(this.db);
      if (all.length === 0) {
        const demoSheets = await synthesizeProceduralDemoSheets();
        const demoRec = {
          slug: "demo-sentinel",
          config: defaultConfig("demo-sentinel", { name: "Iron Skull Sentinel (Demo)" }),
          sheets: demoSheets,
          sprites: {},
          editedSprites: {},
          manifest: [],
        };
        await this.compileProjectRecord(demoRec);
        await idbPut(this.db, demoRec);
        all = [demoRec];
      }
      const projects = all.map((r) => r.slug).sort();
      const nextSlug = projects.includes("demo-sentinel") ? "demo-sentinel" : projects[0];
      await this.ensureLoadedRecord(nextSlug);
      return {
        deleted_slug: slug,
        next_slug: nextSlug,
        projects,
        project: this.serializeProjectState(nextSlug),
      };
    }

    m = path.match(/^\/api\/projects\/([^/]+)\/(rename|duplicate)$/);
    if (m && method === "POST") {
      const slug = decodeURIComponent(m[1]);
      const action = m[2];
      const req = JSON.parse(options.body || "{}");
      const dstSlug = cleanSlug(req.new_slug);
      const { rec } = await this.ensureLoadedRecord(slug);

      if ((action === "duplicate" || dstSlug !== slug) && (await idbGet(this.db, dstSlug))) {
        throw new Error(`A project named '${dstSlug}' already exists.`);
      }

      const clonedCfg = JSON.parse(JSON.stringify(rec.config));
      clonedCfg.slug = dstSlug;
      if (req.new_name && String(req.new_name).trim()) {
        clonedCfg.name = String(req.new_name).trim();
      } else if (action === "duplicate") {
        clonedCfg.name = `${clonedCfg.name} (Copy)`;
      }

      const nextRec = {
        slug: dstSlug,
        config: clonedCfg,
        sheets: { ...rec.sheets },
        sprites: { ...rec.sprites },
        editedSprites: { ...rec.editedSprites },
        manifest: JSON.parse(JSON.stringify(rec.manifest || [])),
      };
      await this.compileProjectRecord(nextRec);
      await idbPut(this.db, nextRec);

      if (action === "rename" && dstSlug !== slug) {
        const oldEntry = this.projectCache.get(slug);
        if (oldEntry?.compiled?.ownedUrls) {
          for (const u of oldEntry.compiled.ownedUrls) {
            URL.revokeObjectURL(u);
            this.blobUrls.delete(u);
          }
        }
        this.projectCache.delete(slug);
        await idbDelete(this.db, slug);
      }

      const all = await idbGetAll(this.db);
      return {
        slug: dstSlug,
        projects: all.map((r) => r.slug).sort(),
        project: this.serializeProjectState(dstSlug),
      };
    }

    m = path.match(/^\/api\/projects\/([^/]+)\/config$/);
    if (m && method === "PATCH") {
      const slug = decodeURIComponent(m[1]);
      const { rec } = await this.ensureLoadedRecord(slug);
      const updates = JSON.parse(options.body || "{}");
      for (const [k, v] of Object.entries(updates)) {
        if (v === null || v === undefined) continue;
        if (k === "pose_descriptions" && typeof v === "object") {
          Object.assign(rec.config.pose_descriptions, v);
        } else if (k === "prompt_overrides" && typeof v === "object") {
          for (const [pk, pv] of Object.entries(v)) {
            if (typeof pv === "string" && pv.trim()) {
              rec.config.prompt_overrides[pk] = pv.trim();
            } else {
              delete rec.config.prompt_overrides[pk];
            }
          }
        } else {
          rec.config[k] = v;
        }
      }
      await this.compileProjectRecord(rec);
      await idbPut(this.db, rec);
      return this.serializeProjectState(slug);
    }

    m = path.match(/^\/api\/projects\/([^/]+)\/offset$/);
    if (m && method === "POST") {
      const slug = decodeURIComponent(m[1]);
      const { rec } = await this.ensureLoadedRecord(slug);
      const req = JSON.parse(options.body || "{}");
      const lumpU = String(req.lump_name || "").toUpperCase();
      const sfx = lumpU.length > 4 ? lumpU.slice(4) : lumpU;
      const pair = [Number(req.left_offset) | 0, Number(req.top_offset) | 0];
      rec.config.offset_overrides[lumpU] = pair;
      rec.config.offset_overrides[sfx] = pair;
      await this.compileProjectRecord(rec);
      await idbPut(this.db, rec);
      return this.serializeProjectState(slug);
    }

    m = path.match(/^\/api\/projects\/([^/]+)\/sprites\/([^/]+)\/pixels$/);
    if (m && (method === "PUT" || method === "DELETE")) {
      const slug = decodeURIComponent(m[1]);
      const lumpU = decodeURIComponent(m[2]).toUpperCase();
      const sfx = lumpU.length > 4 ? lumpU.slice(4) : lumpU;
      const { rec } = await this.ensureLoadedRecord(slug);

      if (method === "PUT") {
        const req = JSON.parse(options.body || "{}");
        const rawBytes = base64ToUint8(req.png_base64);
        const dec = await decodePngBytesToRgba(rawBytes);
        const q = this.palette.quantizeRgba(dec.rgba, dec.width, dec.height, { dither: false });
        rec.editedSprites[`${sfx}.png`] = await encodeRgbaToPngBytes(q.quantizedRgba, dec.width, dec.height);
        if (req.left_offset !== undefined && req.top_offset !== undefined) {
          const pair = [Number(req.left_offset) | 0, Number(req.top_offset) | 0];
          rec.config.offset_overrides[lumpU] = pair;
          rec.config.offset_overrides[sfx] = pair;
        }
      } else {
        delete rec.editedSprites[`${sfx}.png`];
        delete rec.config.offset_overrides[lumpU];
        delete rec.config.offset_overrides[sfx];
      }
      await this.compileProjectRecord(rec);
      await idbPut(this.db, rec);
      return this.serializeProjectState(slug);
    }

    m = path.match(/^\/api\/projects\/([^/]+)\/strips\/([^/]+)\/upload$/);
    if (m && method === "POST") {
      const slug = decodeURIComponent(m[1]);
      const sid = decodeURIComponent(m[2]).toUpperCase();
      const { rec } = await this.ensureLoadedRecord(slug);
      const file = options.body.get("file");
      const rawBytes = new Uint8Array(await file.arrayBuffer());
      const dec = await decodePngBytesToRgba(rawBytes);
      rec.sheets[sid] = await encodeRgbaToPngBytes(dec.rgba, dec.width, dec.height);
      await this.compileProjectRecord(rec);
      await idbPut(this.db, rec);
      return this.serializeProjectState(slug);
    }

    m = path.match(/^\/api\/projects\/([^/]+)\/strips\/([^/]+)\/generate$/);
    if (m && method === "POST") {
      const slug = decodeURIComponent(m[1]);
      const sid = decodeURIComponent(m[2]).toUpperCase();
      const { rec } = await this.ensureLoadedRecord(slug);
      const req = JSON.parse(options.body || "{}");
      await this.generateStripViaBrowserGemini(rec, sid, {
        promptOverride: req.prompt_override,
        model: req.model,
        imageSize: req.image_size,
      });
      await this.compileProjectRecord(rec);
      await idbPut(this.db, rec);
      return this.serializeProjectState(slug);
    }

    m = path.match(/^\/api\/projects\/([^/]+)\/build$/);
    if (m && method === "POST") {
      const slug = decodeURIComponent(m[1]);
      const { rec } = await this.ensureLoadedRecord(slug);
      await this.compileProjectRecord(rec);
      await idbPut(this.db, rec);
      return this.serializeProjectState(slug);
    }

    throw new Error(`Unsupported static API call: ${method} ${path}`);
  }
}
