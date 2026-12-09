// Interactive Doom II (Vanilla DOS v1.666 & Bethesda DOOM + DOOM II ID24) Sprite Studio Client
import { DoomPixelEditor } from "./pixel-editor.js";

const DOOM_TIC_MS = 1000 / 35;

const ANIM_TIMELINES = {
  walk: [
    { frame: "A", tics: 6 },
    { frame: "B", tics: 6 },
    { frame: "C", tics: 6 },
    { frame: "D", tics: 6 },
  ],
  idle: [
    { frame: "A", tics: 10 },
    { frame: "B", tics: 10 },
  ],
  block: [
    { frame: "E", tics: 5 },
    { frame: "F", tics: 10 },
    { frame: "E", tics: 4 },
    { frame: "A", tics: 6 },
  ],
  attack: [
    { frame: "E", tics: 5 },
    { frame: "G", tics: 11 },
    { frame: "H", tics: 9 },
    { frame: "A", tics: 7 },
  ],
  death: [
    { frame: "I", tics: 6 },
    { frame: "J", tics: 6 },
    { frame: "K", tics: 6 },
    { frame: "L", tics: 6 },
    { frame: "M", tics: 6 },
    { frame: "N", tics: 36 },
  ],
  raise: [
    { frame: "N", tics: 7 },
    { frame: "M", tics: 5 },
    { frame: "L", tics: 5 },
    { frame: "K", tics: 5 },
    { frame: "J", tics: 5 },
    { frame: "I", tics: 5 },
    { frame: "A", tics: 10 },
  ],
  combat: [
    { frame: "A", tics: 6 },
    { frame: "B", tics: 6 },
    { frame: "C", tics: 6 },
    { frame: "D", tics: 6 },
    { frame: "E", tics: 4 },
    { frame: "F", tics: 10 },
    { frame: "G", tics: 10 },
    { frame: "H", tics: 9 },
    { frame: "A", tics: 6 },
    { frame: "I", tics: 6 },
    { frame: "J", tics: 6 },
    { frame: "K", tics: 6 },
    { frame: "L", tics: 6 },
    { frame: "M", tics: 6 },
    { frame: "N", tics: 26 },
    { frame: "M", tics: 5 },
    { frame: "L", tics: 5 },
    { frame: "K", tics: 5 },
    { frame: "J", tics: 5 },
    { frame: "I", tics: 5 },
  ],
};

const state = {
  meta: null,
  slug: "skele",
  project: null,
  selectedStripId: "A",
  selectedLumpName: null,
  animKey: "walk",
  animIndex: 0,
  playing: true,
  angle: 1,
  autoOrbit: false,
  showCrosshair: true,
  zoom: 4,
  speedScale: 1.0,
  backdrop: "dungeon",
  cacheBust: Date.now(),
  isStaticMode: false,
  browserBackend: null,
  BrowserBackendClass: null,
  pixelEditor: null,
  imageCache: new Map(),
  spriteLookup: new Map(),
  lastFrameTime: performance.now(),
  ticAccumulatorMs: 0,
  orbitAccumulatorMs: 0,
};

const el = (id) => document.getElementById(id);

function setStatus(msg) {
  el("status-message").textContent = msg;
}

async function apiJson(url, options = {}) {
  if (state.isStaticMode && state.browserBackend) {
    return state.browserBackend.handleApiJson(url, options);
  }
  const res = await fetch(url, options);
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body.detail) detail = body.detail;
    } catch {
      // keep default status text
    }
    throw new Error(detail);
  }
  return res.json();
}

function getSpriteImageUrl(pngFilename) {
  if (state.isStaticMode && state.browserBackend) {
    return state.browserBackend.getSpriteBlobUrl(state.slug, pngFilename);
  }
  return `/api/projects/${encodeURIComponent(state.slug)}/sprites/${encodeURIComponent(pngFilename)}?v=${state.cacheBust}`;
}

function getSheetImageUrl(stripId) {
  if (state.isStaticMode && state.browserBackend) {
    return state.browserBackend.getSheetBlobUrl(state.slug, stripId);
  }
  return `/api/projects/${encodeURIComponent(state.slug)}/sheets/${encodeURIComponent(stripId)}.png?v=${state.cacheBust}`;
}

function resolveLumpForFrameAndAngle(prefix, frame, angle) {
  const f = frame.toUpperCase();
  if ("IJKLMN".includes(f)) {
    return { lumpName: `${prefix}${f}0`, mirrored: false };
  }
  const map = {
    1: { suffix: `${f}1`, mirrored: false },
    2: { suffix: `${f}2${f}8`, mirrored: false },
    3: { suffix: `${f}3${f}7`, mirrored: false },
    4: { suffix: `${f}4${f}6`, mirrored: false },
    5: { suffix: `${f}5`, mirrored: false },
    6: { suffix: `${f}4${f}6`, mirrored: true },
    7: { suffix: `${f}3${f}7`, mirrored: true },
    8: { suffix: `${f}2${f}8`, mirrored: true },
  };
  const entry = map[angle] || map[1];
  return { lumpName: `${prefix}${entry.suffix}`, mirrored: entry.mirrored };
}

async function preloadProjectSprites() {
  state.spriteLookup.clear();
  state.imageCache.clear();
  if (!state.project) return;

  const promises = state.project.sprites.map((sp) => {
    state.spriteLookup.set(sp.lump_name, sp);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        state.imageCache.set(sp.lump_name, img);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = getSpriteImageUrl(sp.png_filename);
    });
  });
  await Promise.all(promises);
}

function drawBackdrop(ctx, w, h, floorY, mode) {
  if (mode === "black") {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (mode === "cyan") {
    ctx.fillStyle = "#007c7c";
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (mode === "checker") {
    const sz = 16;
    for (let y = 0; y < h; y += sz) {
      for (let x = 0; x < w; x += sz) {
        ctx.fillStyle = ((x / sz + y / sz) & 1) === 0 ? "#1f232c" : "#2a303d";
        ctx.fillRect(x, y, sz, sz);
      }
    }
    return;
  }
  const skyGrad = ctx.createLinearGradient(0, 0, 0, floorY);
  skyGrad.addColorStop(0, "#121015");
  skyGrad.addColorStop(1, "#262120");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, floorY);

  const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
  floorGrad.addColorStop(0, "#3d3126");
  floorGrad.addColorStop(1, "#1b1510");
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, w, h - floorY);

  ctx.strokeStyle = "rgba(0, 0, 0, 0.32)";
  ctx.lineWidth = 1;
  for (let y = floorY + 14; y < h; y += 18) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

function renderTheaterCanvas() {
  const canvas = el("preview-canvas");
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const w = canvas.width;
  const h = canvas.height;
  const originX = Math.floor(w / 2);
  const floorY = h - 46;

  drawBackdrop(ctx, w, h, floorY, state.backdrop);

  if (state.showCrosshair) {
    ctx.strokeStyle = "rgba(239, 87, 68, 0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(24, floorY + 0.5);
    ctx.lineTo(w - 24, floorY + 0.5);
    ctx.stroke();

    ctx.strokeStyle = "rgba(96, 165, 250, 0.45)";
    ctx.beginPath();
    ctx.moveTo(originX + 0.5, 18);
    ctx.lineTo(originX + 0.5, h - 14);
    ctx.stroke();
  }

  if (!state.project) return;
  const prefix = state.project.config.effective_prefix;
  const timeline = ANIM_TIMELINES[state.animKey] || ANIM_TIMELINES.walk;
  const step = timeline[state.animIndex % timeline.length];

  let resolved = resolveLumpForFrameAndAngle(prefix, step.frame, state.angle);
  let meta = state.spriteLookup.get(resolved.lumpName);

  let isFallback = false;
  if (!meta) {
    resolved = resolveLumpForFrameAndAngle(prefix, "A", state.angle);
    meta = state.spriteLookup.get(resolved.lumpName);
    isFallback = true;
  }

  if (!meta) {
    el("active-lump-readout").textContent = "Lump: none sliced yet";
    return;
  }

  const img = state.imageCache.get(meta.lump_name);
  const maxFitZoomY = meta.top_offset > 0 ? (floorY - 10) / meta.top_offset : state.zoom;
  const maxFitHalfX = Math.max(meta.left_offset, meta.width - meta.left_offset, 1);
  const maxFitZoomX = (originX - 12) / maxFitHalfX;
  const z = Math.max(1, Math.min(state.zoom, maxFitZoomY, maxFitZoomX));
  if (img) {
    ctx.save();
    ctx.translate(originX, floorY);
    if (resolved.mirrored) {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      img,
      -meta.left_offset * z,
      -meta.top_offset * z,
      meta.width * z,
      meta.height * z
    );
    ctx.restore();
  }

  const mirrorNote = resolved.mirrored ? " · Mirrored ↔" : "";
  const fbNote = isFallback ? ` (Fallback from Frame A — generate Frame ${step.frame})` : "";
  const engTag = state.project.config.effective_engine === "id24" ? "ID24" : "v1.666";
  el("active-lump-readout").textContent =
    `[${engTag}] Lump: ${meta.lump_name} · ${meta.width}×${meta.height}px · ofs(${meta.left_offset}, ${meta.top_offset}) · Angle ${state.angle}${mirrorNote}${fbNote}`;
}

function renderOffsetCanvas() {
  const canvas = el("offset-canvas");
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const w = canvas.width;
  const h = canvas.height;
  const originX = Math.floor(w / 2);
  const floorY = h - 32;

  ctx.fillStyle = "#13161e";
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "#ef5744";
  ctx.beginPath();
  ctx.moveTo(12, floorY + 0.5);
  ctx.lineTo(w - 12, floorY + 0.5);
  ctx.stroke();

  ctx.strokeStyle = "#60a5fa";
  ctx.beginPath();
  ctx.moveTo(originX + 0.5, 12);
  ctx.lineTo(originX + 0.5, h - 12);
  ctx.stroke();

  if (!state.selectedLumpName) return;
  const meta = state.spriteLookup.get(state.selectedLumpName);
  const img = state.imageCache.get(state.selectedLumpName);
  if (!meta || !img) return;

  const leftOfs = Number(el("inp-left-offset").value) || meta.left_offset;
  const topOfs = Number(el("inp-top-offset").value) || meta.top_offset;
  const z = 2;
  ctx.drawImage(
    img,
    originX - leftOfs * z,
    floorY - topOfs * z,
    meta.width * z,
    meta.height * z
  );
}

function selectLump(lumpName) {
  state.selectedLumpName = lumpName;
  const meta = state.spriteLookup.get(lumpName);
  for (const btn of document.querySelectorAll(".lump-card-btn")) {
    btn.classList.toggle("is-selected", btn.dataset.lump === lumpName);
  }
  const pxSel = el("px-lump-select");
  if (pxSel && pxSel.value !== lumpName) {
    pxSel.value = lumpName;
  }
  if (!meta) return;
  el("offset-lump-title").textContent = `${meta.lump_name} (${meta.width}×${meta.height}px)`;
  el("inp-left-offset").value = String(meta.left_offset);
  el("inp-top-offset").value = String(meta.top_offset);
  renderOffsetCanvas();

  if (state.pixelEditor && (!state.pixelEditor.dirty || state.pixelEditor.lumpName !== lumpName)) {
    state.pixelEditor.loadFromImageAndMeta(meta, state.imageCache.get(lumpName));
  }
}

function selectStrip(stripId) {
  state.selectedStripId = stripId;
  for (const btn of document.querySelectorAll(".strip-item-btn")) {
    btn.classList.toggle("is-selected", btn.dataset.strip === stripId);
  }
  if (!state.project) return;
  const strip = state.project.strips.find((s) => s.id === stripId);
  if (!strip) return;

  el("selected-strip-title").textContent = strip.title;
  el("selected-strip-dims").textContent = strip.dimensions
    ? `${strip.dimensions[0]}×${strip.dimensions[1]} PNG`
    : "Not generated yet";
  el("selected-strip-role").textContent = strip.role_summary;
  el("strip-prompt-textarea").value = strip.prompt;

  const imgEl = el("selected-strip-img");
  const emptyEl = el("sheet-empty-msg");
  if (strip.exists) {
    imgEl.src = getSheetImageUrl(strip.id);
    imgEl.hidden = false;
    emptyEl.hidden = true;
  } else {
    imgEl.hidden = true;
    emptyEl.hidden = false;
  }
}

function syncEngineDependentControls(engineKey) {
  const isId24 = engineKey === "id24";
  const badge = el("engine-badge");
  badge.textContent = isId24 ? "ID24" : "ID666";
  badge.classList.toggle("is-id24", isId24);

  // Disable CUSTOM option in slot dropdown when Vanilla DOS v1.666 is selected
  const slotSel = el("cfg-slot");
  for (const opt of slotSel.options) {
    const preset = state.meta?.presets?.[opt.value];
    if (preset?.id24_only) {
      opt.disabled = !isId24;
    }
  }
  if (!isId24 && slotSel.value === "CUSTOM") {
    slotSel.value = "SKEL";
  }

  const activeSlot = slotSel.value;
  const customBox = el("custom-actor-fields");
  const showCustom = isId24 && activeSlot === "CUSTOM";
  customBox.hidden = !showCustom;
  customBox.inert = !showCustom;

  const id24Inner = el("id24-controls-inner");
  id24Inner.inert = !isId24;
  el("id24-lock-hint").hidden = isId24;

  const engSpec = state.meta?.engines?.[engineKey];
  el("engine-desc-note").textContent = engSpec ? engSpec.description : "";
  const preset = state.meta?.presets?.[activeSlot];
  el("slot-desc-note").textContent = preset ? preset.description : "";
}

function buildLaunchCommandsText(p) {
  const cfg = p.config;
  const slug = cfg.slug;
  if (cfg.effective_engine === "id24") {
    return [
      `# 1. Commercial Bethesda / Nightdive DOOM + DOOM II (KEX Engine · ID24 Spec):`,
      `#    Drop ${slug}_test.wad (or ${slug}.wad) into your local DOOM + DOOM II mods folder, or launch with:`,
      `doom -iwad doom2.wad -file projects/${slug}/build/${slug}_test.wad`,
      ``,
      `# 2. DSDA-Doom / Woof! (MBF21 + DSDHacked + ID24 compatible, zero -merge needed):`,
      `dsda-doom -iwad DOOM2.WAD -file projects/${slug}/build/${slug}_test.wad`,
      ``,
      `# 3. Actor Details: Slot=${cfg.effective_slot} · Prefix=${cfg.effective_prefix} · Map Thing ID (DoomEdNum)=${cfg.effective_doomednum}`,
      `#    (Vanilla v1.666 companion WAD is also pre-built at projects/${slug}/build/${slug}_vanilla_v1666_test.wad)`,
    ].join("\n");
  }
  return [
    `# 1. Strict Original DOS Disk / Chocolate Doom (Vanilla v1.666 / v1.9):`,
    `chocolate-doom -iwad DOOM2.WAD -merge projects/${slug}/build/${slug}_test.wad -deh projects/${slug}/build/${slug}.deh`,
    ``,
    `# 2. Crispy Doom / DSDA-Doom / GZDoom (reads embedded DEHACKED + MAP01 test arena):`,
    `gzdoom -iwad DOOM2.WAD -file projects/${slug}/build/${slug}_test.wad`,
    ``,
    `# 3. Actor Details: Replaces Slot=${cfg.effective_slot} (${cfg.effective_prefix}, DoomEdNum=${cfg.effective_doomednum})`,
    `#    (Commercial DOOM + DOOM II ID24 companion WAD is also pre-built at projects/${slug}/build/${slug}_id24_test.wad)`,
  ].join("\n");
}

function renderProjectUI() {
  const p = state.project;
  if (!p) return;

  const cfg = p.config;
  const isId24 = cfg.effective_engine === "id24";

  el("lump-counter").textContent = `${p.sprites.length} / 46 lumps`;
  el("quick-engine-select").value = cfg.effective_engine;
  el("footer-spec-readout").textContent = isId24
    ? `Active Target: DOOM + DOOM II Commercial (ID24) · Prefix ${cfg.effective_prefix} · DoomEdNum ${cfg.effective_doomednum}`
    : `Active Target: Vanilla DOS v1.666 · Slot ${cfg.effective_slot} (${cfg.effective_prefix}) · SS_START..S_END`;

  // Download links
  el("dl-test-wad").textContent = isId24 ? "ID24 MAP01 Test .WAD" : "v1.666 MAP01 Test .WAD";
  if (state.isStaticMode && state.browserBackend) {
    const dl = state.browserBackend.getDownloadLinks(state.slug);
    const bindDl = (id, item) => {
      const node = el(id);
      if (!node || !item) return;
      node.href = item.href;
      node.download = item.filename;
    };
    bindDl("btn-save-project", dl.save_project);
    bindDl("dl-test-wad", dl.test_wad);
    bindDl("dl-wad", dl.wad);
    bindDl("dl-deh", dl.deh);
    bindDl("dl-zip", dl.zip);
    bindDl("dl-vanilla-test", dl.vanilla_test_wad);
    bindDl("dl-id24-test", dl.id24_test_wad);
    bindDl("dl-gameconf", dl.gameconf);
    bindDl("dl-playpal-gpl", dl.playpal_gpl);
    if (dl.contact) {
      el("open-contact-link").href = dl.contact.href;
    }
  } else {
    const baseDl = `/api/projects/${encodeURIComponent(state.slug)}/download`;
    const saveProjEl = el("btn-save-project");
    if (saveProjEl) {
      saveProjEl.href = `/api/projects/${encodeURIComponent(state.slug)}/save`;
    }
    el("dl-test-wad").href = `${baseDl}/test_wad`;
    el("dl-wad").href = `${baseDl}/wad`;
    el("dl-deh").href = `${baseDl}/deh`;
    el("dl-zip").href = `${baseDl}/zip`;
    el("dl-vanilla-test").href = `${baseDl}/vanilla_test_wad`;
    el("dl-id24-test").href = `${baseDl}/id24_test_wad`;
    el("dl-gameconf").href = `${baseDl}/gameconf`;
    el("open-contact-link").href = `${baseDl}/contact?v=${state.cacheBust}`;
  }

  // Strip sidebar
  const stripList = el("strip-list");
  stripList.innerHTML = "";
  for (const st of p.strips) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "strip-item-btn" + (st.id === state.selectedStripId ? " is-selected" : "");
    btn.dataset.strip = st.id;

    const top = document.createElement("div");
    top.className = "strip-row-top";
    const nameSpan = document.createElement("span");
    nameSpan.textContent = `Strip ${st.id} (${st.frames.join(",")})`;
    const badge = document.createElement("span");
    badge.className = st.exists ? "badge-ready" : "badge-missing";
    badge.textContent = st.exists ? "READY" : "MISSING";
    top.append(nameSpan, badge);

    const sub = document.createElement("span");
    sub.className = "muted-copy";
    sub.textContent = st.dimensions
      ? `${st.filename} · ${st.dimensions[0]}×${st.dimensions[1]}`
      : `${st.filename} · ${st.expected_columns} cols`;

    btn.append(top, sub);
    btn.addEventListener("click", () => selectStrip(st.id));
    li.appendChild(btn);
    stripList.appendChild(li);
  }

  // Lumps grid & Pixel Editor dropdown
  const lumpsGrid = el("lumps-grid");
  lumpsGrid.innerHTML = "";
  const pxSelect = el("px-lump-select");
  pxSelect.innerHTML = "";

  for (const sp of p.sprites) {
    const opt = document.createElement("option");
    opt.value = sp.lump_name;
    opt.textContent = sp.is_edited ? `${sp.lump_name} ✎` : sp.lump_name;
    pxSelect.appendChild(opt);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lump-card-btn" + (sp.lump_name === state.selectedLumpName ? " is-selected" : "");
    btn.dataset.lump = sp.lump_name;

    const thumb = document.createElement("img");
    thumb.className = "lump-thumb";
    thumb.alt = sp.lump_name;
    thumb.width = sp.width * 2;
    thumb.height = sp.height * 2;
    thumb.loading = "lazy";
    thumb.src = getSpriteImageUrl(sp.png_filename);

    const lbl = document.createElement("span");
    lbl.className = "mono-meta";
    lbl.textContent = `${sp.lump_name} (${sp.width}×${sp.height})`;
    btn.append(thumb, lbl);
    if (sp.is_edited) {
      const ed = document.createElement("span");
      ed.className = "lump-edited-tag";
      ed.textContent = "EDITED ✎";
      btn.appendChild(ed);
    }
    btn.addEventListener("click", () => selectLump(sp.lump_name));
    lumpsGrid.appendChild(btn);
  }

  if (!state.selectedLumpName || !state.spriteLookup.has(state.selectedLumpName)) {
    if (p.sprites.length > 0) selectLump(p.sprites[0].lump_name);
  } else {
    selectLump(state.selectedLumpName);
  }

  // Config tab fields
  el("cfg-engine").value = cfg.effective_engine;
  el("cfg-name").value = cfg.name;
  el("cfg-slot").value = cfg.effective_slot;
  el("cfg-prefix").value = cfg.custom_prefix || "SKWR";
  el("cfg-doomednum").value = String(cfg.custom_doomednum || 15001);
  el("cfg-health").value = String(cfg.health);
  el("cfg-speed").value = String(cfg.speed);
  el("cfg-pain").value = String(cfg.pain_chance);
  el("cfg-melee-only").checked = Boolean(cfg.melee_only);
  el("cfg-fullbright").checked = Boolean(cfg.attack_fullbright);
  el("cfg-shield-invuln").checked = Boolean(cfg.shield_block_invuln);
  el("cfg-block-tics").value = String(cfg.block_duration_tics);
  el("cfg-riposte-range").value = String(cfg.riposte_range_units);
  el("cfg-dmg-base").value = String(cfg.melee_damage_base);
  el("cfg-dmg-dice").value = String(cfg.melee_damage_dice);
  el("cfg-melee-range").value = String(cfg.melee_range_units);
  el("cfg-height").value = String(cfg.target_height);
  el("cfg-sink").value = String(cfg.foot_sink_px);
  el("cfg-bgtol").value = String(cfg.bg_tolerance);
  el("cfg-holes").checked = Boolean(cfg.key_enclosed_holes);
  el("cfg-dither").checked = Boolean(cfg.dither);
  el("cfg-chardesc").value = cfg.character_description;
  el("gen-model-select").value = cfg.model;
  el("gen-size-select").value = cfg.image_size;

  syncEngineDependentControls(cfg.effective_engine, cfg.effective_slot);

  // WAD, GAMECONF & DeHackEd tab
  el("dehacked-code").textContent = p.dehacked_preview;
  el("launch-cmd-code").textContent = buildLaunchCommandsText(p);

  const id24Box = el("id24-lumps-preview");
  if (isId24 && p.gameconf_preview) {
    id24Box.hidden = false;
    el("gameconf-code").textContent =
      `// === GAMECONF ===\n${p.gameconf_preview}\n// === UMAPINFO (in _test.wad) ===\n${p.umapinfo_preview}`;
  } else {
    id24Box.hidden = true;
  }

  const tbody = el("wad-dir-tbody");
  tbody.innerHTML = "";
  for (const row of p.wad_directory) {
    const tr = document.createElement("tr");
    for (const val of [row.index, row.name, row.filepos, row.size]) {
      const td = document.createElement("td");
      td.textContent = String(val);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }

  selectStrip(state.selectedStripId);
  renderTheaterCanvas();
}

async function loadProject(slug) {
  state.slug = slug;
  state.cacheBust = Date.now();
  setStatus(`Loading project "${slug}"…`);
  state.project = await apiJson(`/api/projects/${encodeURIComponent(slug)}`);
  await preloadProjectSprites();
  renderProjectUI();
  setStatus(
    `Loaded "${state.project.config.name}" [${state.project.config.effective_engine.toUpperCase()}] (${state.project.sprites.length} lumps).`
  );
}

function tickLoop(now) {
  const dt = now - state.lastFrameTime;
  state.lastFrameTime = now;

  if (state.playing && state.project) {
    const timeline = ANIM_TIMELINES[state.animKey] || ANIM_TIMELINES.walk;
    const step = timeline[state.animIndex % timeline.length];
    const targetMs = (step.tics * DOOM_TIC_MS) / state.speedScale;
    state.ticAccumulatorMs += dt;
    if (state.ticAccumulatorMs >= targetMs) {
      state.ticAccumulatorMs = 0;
      state.animIndex = (state.animIndex + 1) % timeline.length;
      renderTheaterCanvas();
    }

    if (state.autoOrbit) {
      state.orbitAccumulatorMs += dt;
      if (state.orbitAccumulatorMs >= 650 / state.speedScale) {
        state.orbitAccumulatorMs = 0;
        state.angle = (state.angle % 8) + 1;
        syncAngleButtons();
        renderTheaterCanvas();
      }
    }
  }

  requestAnimationFrame(tickLoop);
}

function syncAngleButtons() {
  for (const btn of document.querySelectorAll(".angle-btn")) {
    btn.classList.toggle("is-active", Number(btn.dataset.angle) === state.angle);
  }
}

function setupModalLightDismissFallback(dialog) {
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    });
  }
}

function wireEvents() {
  // Tabs
  for (const tabBtn of document.querySelectorAll(".tab-btn")) {
    tabBtn.addEventListener("click", () => {
      const targetId = tabBtn.dataset.tab;
      for (const b of document.querySelectorAll(".tab-btn")) {
        const active = b === tabBtn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", String(active));
      }
      for (const panel of document.querySelectorAll(".tab-panel")) {
        panel.hidden = panel.id !== targetId;
      }
    });
  }

  // Quick Topbar Engine Switcher (1-click instant recompile!)
  el("quick-engine-select").addEventListener("change", async (e) => {
    const newEngine = e.target.value;
    const patchBody = { engine_target: newEngine };
    if (newEngine === "id24" && state.project?.config?.slot_key === "SKEL") {
      // Default to additive CUSTOM actor when upgrading to ID24 unless user overrides in Config tab
      patchBody.slot_key = "CUSTOM";
    }
    setStatus(
      `Switching target engine to ${newEngine === "id24" ? "DOOM + DOOM II (ID24)" : "Vanilla DOS (v1.666)"}…`
    );
    state.project = await apiJson(
      `/api/projects/${encodeURIComponent(state.slug)}/config`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patchBody),
      }
    );
    state.cacheBust = Date.now();
    state.selectedLumpName = null;
    await preloadProjectSprites();
    renderProjectUI();
    setStatus(
      `Compiled ${state.slug} for ${newEngine === "id24" ? "Bethesda DOOM + DOOM II (ID24)" : "Vanilla DOS v1.666"} (${state.project.config.effective_prefix}).`
    );
  });

  el("cfg-engine").addEventListener("change", (e) => {
    if (e.target.value === "id24" && el("cfg-slot").value === "SKEL") {
      el("cfg-slot").value = "CUSTOM";
    }
    syncEngineDependentControls(e.target.value, el("cfg-slot").value);
  });

  el("cfg-slot").addEventListener("change", (e) => {
    syncEngineDependentControls(el("cfg-engine").value, e.target.value);
  });

  // Animation state pills
  for (const pill of document.querySelectorAll(".pill-btn")) {
    pill.addEventListener("click", () => {
      state.animKey = pill.dataset.anim;
      state.animIndex = 0;
      state.ticAccumulatorMs = 0;
      for (const p of document.querySelectorAll(".pill-btn")) {
        p.classList.toggle("is-active", p === pill);
      }
      renderTheaterCanvas();
    });
  }

  // Angle compass
  for (const abtn of document.querySelectorAll(".angle-btn")) {
    abtn.addEventListener("click", () => {
      state.angle = Number(abtn.dataset.angle);
      syncAngleButtons();
      renderTheaterCanvas();
    });
  }

  el("btn-play-pause").addEventListener("click", () => {
    state.playing = !state.playing;
    el("btn-play-pause").textContent = state.playing ? "Pause" : "Play";
  });

  el("btn-step-frame").addEventListener("click", () => {
    state.playing = false;
    el("btn-play-pause").textContent = "Play";
    const timeline = ANIM_TIMELINES[state.animKey] || ANIM_TIMELINES.walk;
    state.animIndex = (state.animIndex + 1) % timeline.length;
    renderTheaterCanvas();
  });

  el("chk-auto-orbit").addEventListener("change", (e) => {
    state.autoOrbit = e.target.checked;
  });

  el("chk-crosshair").addEventListener("change", (e) => {
    state.showCrosshair = e.target.checked;
    renderTheaterCanvas();
  });

  el("zoom-range").addEventListener("input", (e) => {
    state.zoom = Number(e.target.value);
    el("zoom-val").textContent = `${state.zoom}×`;
    renderTheaterCanvas();
  });

  el("speed-range").addEventListener("input", (e) => {
    state.speedScale = Number(e.target.value);
    el("speed-val").textContent = `${state.speedScale.toFixed(2).replace(/\.00$/, ".0")}×`;
  });

  el("backdrop-select").addEventListener("change", (e) => {
    state.backdrop = e.target.value;
    renderTheaterCanvas();
  });

  el("project-select").addEventListener("change", (e) => {
    loadProject(e.target.value);
  });

  el("load-project-input")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setStatus(`Loading project file "${file.name}"…`);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiJson("/api/projects/load", { method: "POST", body: fd });
      if (state.meta) {
        state.meta.projects = res.projects;
      }
      populateProjectDropdown(res.loaded_slug);
      await loadProject(res.loaded_slug);
      setStatus(`Loaded project "${res.loaded_slug}" from ${file.name}.`);
    } catch (err) {
      setStatus(`Load project error: ${err.message}`);
    }
  });

  // Upload strip PNG
  async function uploadStripFile(file) {
    if (!file) return;
    setStatus(`Uploading ${file.name} to Strip ${state.selectedStripId}…`);
    const fd = new FormData();
    fd.append("file", file);
    state.project = await apiJson(
      `/api/projects/${encodeURIComponent(state.slug)}/strips/${encodeURIComponent(state.selectedStripId)}/upload`,
      { method: "POST", body: fd }
    );
    state.cacheBust = Date.now();
    await preloadProjectSprites();
    renderProjectUI();
    setStatus(`Uploaded & sliced Strip ${state.selectedStripId} (${file.name}).`);
  }

  el("strip-file-input").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) uploadStripFile(file);
    e.target.value = "";
  });

  const dropzone = el("sheet-dropzone");
  dropzone.addEventListener("dragover", (e) => e.preventDefault());
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file) uploadStripFile(file);
  });

  // Generate single strip
  el("btn-generate-strip").addEventListener("click", async () => {
    const sid = state.selectedStripId;
    const btn = el("btn-generate-strip");
    btn.disabled = true;
    setStatus(`Generating Strip ${sid} via Nano Banana (${el("gen-model-select").value})…`);
    try {
      state.project = await apiJson(
        `/api/projects/${encodeURIComponent(state.slug)}/strips/${encodeURIComponent(sid)}/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt_override: el("strip-prompt-textarea").value,
            model: el("gen-model-select").value,
            image_size: el("gen-size-select").value,
          }),
        }
      );
      state.cacheBust = Date.now();
      await preloadProjectSprites();
      renderProjectUI();
      setStatus(`Generated Strip ${sid} and recompiled WAD (${state.project.sprites.length} lumps).`);
    } catch (err) {
      setStatus(`Generation error: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });

  // Generate all missing strips
  el("btn-generate-missing").addEventListener("click", async () => {
    if (!state.project) return;
    const missing = state.project.strips.filter((s) => !s.exists);
    if (missing.length === 0) {
      setStatus("All 9 strips (A–N) are already generated! Select any strip to regenerate it.");
      return;
    }
    const btn = el("btn-generate-missing");
    btn.disabled = true;
    try {
      for (const st of missing) {
        setStatus(`Batch generating Strip ${st.id} (${st.title})…`);
        state.project = await apiJson(
          `/api/projects/${encodeURIComponent(state.slug)}/strips/${encodeURIComponent(st.id)}/generate`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: el("gen-model-select").value,
              image_size: el("gen-size-select").value,
            }),
          }
        );
        state.cacheBust = Date.now();
        await preloadProjectSprites();
        renderProjectUI();
      }
      setStatus("Finished generating all strips and compiled both Vanilla & ID24 WADs!");
    } catch (err) {
      setStatus(`Batch generation stopped: ${err.message}`);
    } finally {
      btn.disabled = false;
    }
  });

  el("btn-copy-prompt").addEventListener("click", async () => {
    await navigator.clipboard.writeText(el("strip-prompt-textarea").value);
    setStatus(`Copied Strip ${state.selectedStripId} prompt to clipboard.`);
  });

  el("btn-rebuild-wad").addEventListener("click", async () => {
    setStatus("Slicing sheets, quantizing to PLAYPAL, and compiling Vanilla v1.666 + ID24 WADs…");
    state.project = await apiJson(
      `/api/projects/${encodeURIComponent(state.slug)}/build`,
      { method: "POST" }
    );
    state.cacheBust = Date.now();
    await preloadProjectSprites();
    renderProjectUI();
    setStatus(`Rebuilt Vanilla v1.666 & Commercial ID24 WADs (${state.project.sprites.length} lumps).`);
  });

  // Offset nudging
  el("inp-left-offset").addEventListener("input", renderOffsetCanvas);
  el("inp-top-offset").addEventListener("input", renderOffsetCanvas);
  for (const nbtn of document.querySelectorAll(".nudge-pad button")) {
    nbtn.addEventListener("click", () => {
      const dx = Number(nbtn.dataset.dx);
      const dy = Number(nbtn.dataset.dy);
      el("inp-left-offset").value = String((Number(el("inp-left-offset").value) || 0) + dx);
      el("inp-top-offset").value = String((Number(el("inp-top-offset").value) || 0) + dy);
      renderOffsetCanvas();
    });
  }

  el("btn-save-offset").addEventListener("click", async () => {
    if (!state.selectedLumpName) return;
    setStatus(`Saving crosshair offset for ${state.selectedLumpName}…`);
    state.project = await apiJson(
      `/api/projects/${encodeURIComponent(state.slug)}/offset`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lump_name: state.selectedLumpName,
          left_offset: Number(el("inp-left-offset").value),
          top_offset: Number(el("inp-top-offset").value),
        }),
      }
    );
    await preloadProjectSprites();
    renderProjectUI();
    setStatus(`Saved offset for ${state.selectedLumpName} and rebuilt WADs.`);
  });

  function activateTab(tabId) {
    for (const b of document.querySelectorAll(".tab-btn")) {
      const active = b.dataset.tab === tabId;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    }
    for (const panel of document.querySelectorAll(".tab-panel")) {
      panel.hidden = panel.id !== tabId;
    }
  }

  el("btn-open-in-pixel-editor")?.addEventListener("click", () => {
    activateTab("tab-pixel");
    if (state.selectedLumpName) selectLump(state.selectedLumpName);
  });

  el("px-lump-select")?.addEventListener("change", (e) => {
    if (state.pixelEditor) state.pixelEditor.dirty = false;
    selectLump(e.target.value);
  });

  el("px-prev-lump")?.addEventListener("click", () => {
    if (!state.project?.sprites?.length) return;
    const list = state.project.sprites;
    const idx = list.findIndex((s) => s.lump_name === state.selectedLumpName);
    const prevIdx = idx <= 0 ? list.length - 1 : idx - 1;
    if (state.pixelEditor) state.pixelEditor.dirty = false;
    selectLump(list[prevIdx].lump_name);
  });

  el("px-next-lump")?.addEventListener("click", () => {
    if (!state.project?.sprites?.length) return;
    const list = state.project.sprites;
    const idx = list.findIndex((s) => s.lump_name === state.selectedLumpName);
    const nextIdx = idx < 0 || idx >= list.length - 1 ? 0 : idx + 1;
    if (state.pixelEditor) state.pixelEditor.dirty = false;
    selectLump(list[nextIdx].lump_name);
  });

  // Config form submit
  el("config-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    setStatus("Applying engine & gameplay settings and recompiling PLAYPAL sprites & WADs…");
    state.project = await apiJson(
      `/api/projects/${encodeURIComponent(state.slug)}/config`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          engine_target: el("cfg-engine").value,
          name: el("cfg-name").value,
          slot_key: el("cfg-slot").value,
          custom_prefix: el("cfg-prefix").value.trim().toUpperCase(),
          custom_doomednum: Number(el("cfg-doomednum").value) || 15001,
          health: Number(el("cfg-health").value),
          speed: Number(el("cfg-speed").value),
          pain_chance: Number(el("cfg-pain").value),
          melee_only: el("cfg-melee-only").checked,
          attack_fullbright: el("cfg-fullbright").checked,
          shield_block_invuln: el("cfg-shield-invuln").checked,
          block_duration_tics: Number(el("cfg-block-tics").value),
          riposte_range_units: Number(el("cfg-riposte-range").value),
          melee_damage_base: Number(el("cfg-dmg-base").value),
          melee_damage_dice: Number(el("cfg-dmg-dice").value),
          melee_range_units: Number(el("cfg-melee-range").value),
          target_height: Number(el("cfg-height").value),
          foot_sink_px: Number(el("cfg-sink").value),
          bg_tolerance: Number(el("cfg-bgtol").value),
          key_enclosed_holes: el("cfg-holes").checked,
          dither: el("cfg-dither").checked,
          character_description: el("cfg-chardesc").value,
        }),
      }
    );
    state.cacheBust = Date.now();
    state.selectedLumpName = null;
    await preloadProjectSprites();
    renderProjectUI();
    setStatus("Applied settings and recompiled both Vanilla v1.666 and Commercial ID24 WADs.");
  });

  // Native <dialog> modal for creating a new monster project
  const dialog = el("new-project-dialog");
  setupModalLightDismissFallback(dialog);

  el("btn-new-project").addEventListener("click", () => {
    dialog.returnValue = "";
    dialog.showModal();
  });
  el("btn-close-dialog").addEventListener("click", () => dialog.close("cancel"));
  el("btn-cancel-dialog").addEventListener("click", () => dialog.close("cancel"));

  dialog.addEventListener("close", async () => {
    const choice = dialog.returnValue;
    dialog.returnValue = "";
    if (choice !== "create") return;

    const slug = el("np-slug").value.trim();
    const name = el("np-name").value.trim();
    if (!slug || !name) return;

    setStatus(`Creating project "${slug}"…`);
    const created = await apiJson("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug,
        name,
        engine_target: el("np-engine").value,
        slot_key: el("np-slot").value,
        custom_prefix: el("np-prefix").value.trim().toUpperCase(),
        target_height: Number(el("np-height").value) || 72,
        character_description: el("np-desc").value.trim(),
      }),
    });
    const newSlug = created.config.slug;
    state.meta = await apiJson("/api/meta");
    populateProjectDropdown(newSlug);
    await loadProject(newSlug);
  });
}

function populateProjectDropdown(selectedSlug) {
  const sel = el("project-select");
  sel.innerHTML = "";
  for (const slug of state.meta.projects) {
    const opt = document.createElement("option");
    opt.value = slug;
    opt.textContent = slug;
    opt.selected = slug === selectedSlug;
    sel.appendChild(opt);
  }
}

async function init() {
  wireEvents();

  // Detect FastAPI server vs static GitHub Pages mode
  const forceStatic = new URLSearchParams(window.location.search).get("static") === "1";
  let useStatic = forceStatic;
  if (!useStatic) {
    try {
      const probe = await fetch("./api/meta", { headers: { Accept: "application/json" } });
      const ctype = probe.headers.get("content-type") || "";
      if (probe.ok && ctype.includes("application/json")) {
        state.meta = await probe.json();
      } else {
        useStatic = true;
      }
    } catch {
      useStatic = true;
    }
  }

  if (useStatic) {
    const mod = await import("./browser-engine.js");
    state.BrowserBackendClass = mod.BrowserSpriteJankBackend;
    state.browserBackend = new mod.BrowserSpriteJankBackend();
    state.isStaticMode = true;
    await state.browserBackend.init();
    state.meta = await apiJson("/api/meta");

    const keyBtn = el("btn-api-key");
    const keyDialog = el("api-key-dialog");
    if (keyBtn && keyDialog) {
      keyBtn.hidden = false;
      setupModalLightDismissFallback(keyDialog);
      keyBtn.addEventListener("click", () => {
        el("inp-gemini-key").value = state.BrowserBackendClass.getStoredApiKey();
        keyDialog.returnValue = "";
        keyDialog.showModal();
      });
      el("btn-close-key-dialog")?.addEventListener("click", () => keyDialog.close("cancel"));
      el("btn-clear-key")?.addEventListener("click", async () => {
        state.BrowserBackendClass.setStoredApiKey("");
        el("inp-gemini-key").value = "";
        keyDialog.close("cleared");
        state.meta = await apiJson("/api/meta");
        refreshGeneratorPill();
        setStatus("Cleared session Gemini API key (Upload / WAD compiler remain active).");
      });
      keyDialog.addEventListener("close", async () => {
        if (keyDialog.returnValue !== "save") return;
        state.BrowserBackendClass.setStoredApiKey(el("inp-gemini-key").value);
        state.meta = await apiJson("/api/meta");
        refreshGeneratorPill();
        setStatus("Saved session Gemini API key for browser Nano Banana strip generation.");
      });
    }
  }

  function refreshGeneratorPill() {
    const gen = state.meta.generator;
    const pill = el("gen-status-pill");
    if (state.isStaticMode) {
      pill.textContent = gen.available
        ? "Web Engine · Nano Banana Ready"
        : "Web Engine · Upload & WAD Compiler Ready";
    } else {
      pill.textContent = gen.available
        ? `Nano Banana Ready (${gen.auth_source})`
        : "Nano Banana Unconfigured (Upload Mode)";
    }
  }
  refreshGeneratorPill();

  // Models
  const modelSel = el("gen-model-select");
  modelSel.innerHTML = "";
  for (const m of state.meta.models) {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    modelSel.appendChild(opt);
  }

  // Engine Targets
  for (const selId of ["cfg-engine", "np-engine"]) {
    const s = el(selId);
    s.innerHTML = "";
    for (const [key, eng] of Object.entries(state.meta.engines)) {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = eng.label;
      if (selId === "np-engine" && key === "id24") opt.selected = true;
      s.appendChild(opt);
    }
  }

  // Monster presets
  for (const selId of ["cfg-slot", "np-slot"]) {
    const s = el(selId);
    s.innerHTML = "";
    for (const [key, preset] of Object.entries(state.meta.presets)) {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = preset.label;
      s.appendChild(opt);
    }
  }

  // PLAYPAL 256 swatch
  const palGrid = el("playpal-grid");
  palGrid.innerHTML = "";
  state.meta.playpal.forEach((hex, idx) => {
    const cell = document.createElement("div");
    cell.className = "pal-cell";
    cell.style.backgroundColor = hex;
    cell.setAttribute("aria-label", `Index ${idx}: ${hex}`);
    palGrid.appendChild(cell);
  });

  state.pixelEditor = new DoomPixelEditor({
    playpalHex: state.meta.playpal,
    getContextHooks: {
      getOnionReference(lumpName, mode) {
        if (!state.project) return null;
        const curr = state.spriteLookup.get(lumpName);
        if (!curr) return null;

        if (mode === "master") {
          const targetCol = curr.strip_id === "IN" ? 0 : curr.column_index;
          const refMeta = state.project.sprites.find(
            (s) => s.frame === "A" && s.column_index === targetCol
          );
          return refMeta ? { meta: refMeta, img: state.imageCache.get(refMeta.lump_name) } : null;
        }

        const prevFrameMap = {
          B: "A", C: "B", D: "C", A: "D",
          F: "E", E: "A", G: "E", H: "G",
          J: "I", K: "J", L: "K", M: "L", N: "M", I: "A",
        };
        const pf = prevFrameMap[curr.frame] || "A";
        const refMeta = state.project.sprites.find((s) =>
          "IJKLMN".includes(curr.frame)
            ? s.frame === pf
            : s.frame === pf && s.column_index === curr.column_index
        );
        return refMeta ? { meta: refMeta, img: state.imageCache.get(refMeta.lump_name) } : null;
      },

      async onSavePixels({ lumpName, pngDataUrl, leftOffset, topOffset }) {
        setStatus(`Saving PLAYPAL pixel edits for ${lumpName} & recompiling WADs…`);
        state.project = await apiJson(
          `/api/projects/${encodeURIComponent(state.slug)}/sprites/${encodeURIComponent(lumpName)}/pixels`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              png_base64: pngDataUrl,
              left_offset: leftOffset,
              top_offset: topOffset,
            }),
          }
        );
        state.cacheBust = Date.now();
        if (state.pixelEditor) state.pixelEditor.dirty = false;
        await preloadProjectSprites();
        renderProjectUI();
        setStatus(`Saved custom pixels for ${lumpName} (persists across Vanilla v1.666 & ID24 builds).`);
      },

      async onRevertPixels(lumpName) {
        setStatus(`Reverting ${lumpName} back to clean sliced sheet…`);
        state.project = await apiJson(
          `/api/projects/${encodeURIComponent(state.slug)}/sprites/${encodeURIComponent(lumpName)}/pixels`,
          { method: "DELETE" }
        );
        state.cacheBust = Date.now();
        if (state.pixelEditor) state.pixelEditor.dirty = false;
        await preloadProjectSprites();
        renderProjectUI();
        setStatus(`Reverted ${lumpName} to original sliced sheet and rebuilt WADs.`);
      },
    },
  });

  const initialSlug = state.meta.projects.includes("skele")
    ? "skele"
    : state.meta.projects[0];
  populateProjectDropdown(initialSlug);
  await loadProject(initialSlug);

  state.lastFrameTime = performance.now();
  requestAnimationFrame(tickLoop);
}

init().catch((err) => {
  setStatus(`Startup error: ${err.message}`);
});
