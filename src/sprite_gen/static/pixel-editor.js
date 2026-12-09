// PLAYPAL-Locked Doom II Pixel Editor Module
// Borrows Piskel / lucanenni VGA-indexed canvas patterns: Int16 (-1 | 0..255) indexed buffer,
// Bresenham stroke & line interpolation, 4-connected flood fill, global palette swap,
// origin-aligned onion-skin ghosting, and offset-preserving canvas expand/trim.

export const DOOM_PALETTE_RAMPS = [
  { id: "all", label: "All 256 PLAYPAL Colors", indices: Array.from({ length: 256 }, (_, i) => i) },
  { id: "used", label: "Colors Used in Current Lump", indices: null },
  { id: "bone", label: "Bone Ochre & Tan (48–79)", indices: range(48, 79) },
  { id: "iron", label: "Iron & Steel Grey (80–111)", indices: range(80, 111) },
  { id: "bronze", label: "Bronze, Rust & Leather (128–159)", indices: range(128, 159) },
  { id: "crimson", label: "Crimson & Glowing Eyes (168–191)", indices: range(168, 191) },
  { id: "green", label: "Toxic & Plasma Green (112–127)", indices: range(112, 127) },
  { id: "fire", label: "Fire, Gold & Brass (160–167, 208–231)", indices: [...range(160, 167), ...range(208, 231)] },
  { id: "flesh", label: "Demon Flesh & Rose (16–47)", indices: range(16, 47) },
  { id: "dark", label: "Neutrals, Cobalt & Deep Shadows", indices: [...range(0, 15), ...range(192, 207), ...range(232, 255)] },
];

function range(start, endInclusive) {
  const out = [];
  for (let i = start; i <= endInclusive; i++) out.push(i);
  return out;
}

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function bresenhamPoints(x0, y0, x1, y1) {
  const pts = [];
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  while (true) {
    pts.push([cx, cy]);
    if (cx === x1 && cy === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      cx += sx;
    }
    if (e2 <= dx) {
      err += dx;
      cy += sy;
    }
  }
  return pts;
}

export class DoomPixelEditor {
  constructor({ playpalHex, getContextHooks }) {
    this.playpalHex = playpalHex;
    this.playpalRgb = playpalHex.map(hexToRgb);
    this.hexToIndex = new Map();
    playpalHex.forEach((h, idx) => {
      if (!this.hexToIndex.has(h.toLowerCase())) {
        this.hexToIndex.set(h.toLowerCase(), idx);
      }
    });

    this.hooks = getContextHooks;
    this.lumpName = null;
    this.width = 32;
    this.height = 72;
    this.leftOffset = 16;
    this.topOffset = 69;
    this.isEditedOnDisk = false;
    this.dirty = false;

    // -1 = transparent, 0..255 = PLAYPAL index
    this.buffer = new Int16Array(this.width * this.height).fill(-1);
    this.undoStack = [];
    this.redoStack = [];

    this.tool = "pencil"; // pencil | eraser | line | bucket | swap | eyedropper
    this.brushSize = 1;
    this.colorIndex = 179; // bright crimson eye red default
    this.recentIndices = [179, 176, 64, 68, 92, 100, 136, 114];
    this.rampFilter = "all";
    this.zoom = 9;
    this.showGrid = true;
    this.showCrosshair = true;
    this.onionMode = "none"; // none | prev | master

    this.isDrawing = false;
    this.activeButton = 0;
    this.lastPt = null;
    this.lineStartPt = null;
    this.hoverPt = null;

    this.canvas = document.getElementById("px-canvas");
    this.previewCanvas = document.getElementById("px-mini-preview");
    this.bindDOM();
  }

  nearestPaletteIndex(r, g, b) {
    const hex = `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
    if (this.hexToIndex.has(hex)) return this.hexToIndex.get(hex);
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < 256; i++) {
      const [pr, pg, pb] = this.playpalRgb[i];
      const dr = r - pr;
      const dg = g - pg;
      const db = b - pb;
      const d = 2 * dr * dr + 4 * dg * dg + db * db;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  loadFromImageAndMeta(meta, img) {
    this.lumpName = meta.lump_name;
    this.width = meta.width;
    this.height = meta.height;
    this.leftOffset = meta.left_offset;
    this.topOffset = meta.top_offset;
    this.isEditedOnDisk = Boolean(meta.is_edited);
    this.dirty = false;
    this.undoStack = [];
    this.redoStack = [];

    const off = document.createElement("canvas");
    off.width = this.width;
    off.height = this.height;
    const octx = off.getContext("2d");
    octx.imageSmoothingEnabled = false;
    if (img) {
      octx.drawImage(img, 0, 0, this.width, this.height);
    }
    const data = octx.getImageData(0, 0, this.width, this.height).data;
    this.buffer = new Int16Array(this.width * this.height);
    for (let i = 0; i < this.width * this.height; i++) {
      const a = data[i * 4 + 3];
      if (a < 128) {
        this.buffer[i] = -1;
      } else {
        this.buffer[i] = this.nearestPaletteIndex(
          data[i * 4],
          data[i * 4 + 1],
          data[i * 4 + 2]
        );
      }
    }

    this.syncHeaderUI();
    this.renderPaletteSwatches();
    this.render();
  }

  snapshotState() {
    return {
      width: this.width,
      height: this.height,
      leftOffset: this.leftOffset,
      topOffset: this.topOffset,
      buffer: this.buffer.slice(),
    };
  }

  pushUndo() {
    this.undoStack.push(this.snapshotState());
    if (this.undoStack.length > 45) this.undoStack.shift();
    this.redoStack = [];
    this.dirty = true;
    this.syncHeaderUI();
  }

  restoreSnapshot(snap) {
    this.width = snap.width;
    this.height = snap.height;
    this.leftOffset = snap.leftOffset;
    this.topOffset = snap.topOffset;
    this.buffer = snap.buffer.slice();
    this.syncHeaderUI();
    if (this.rampFilter === "used") this.renderPaletteSwatches();
    this.render();
  }

  undo() {
    if (this.undoStack.length === 0) return;
    this.redoStack.push(this.snapshotState());
    const prev = this.undoStack.pop();
    this.dirty = this.undoStack.length > 0;
    this.restoreSnapshot(prev);
  }

  redo() {
    if (this.redoStack.length === 0) return;
    this.undoStack.push(this.snapshotState());
    const next = this.redoStack.pop();
    this.dirty = true;
    this.restoreSnapshot(next);
  }

  selectColor(idx) {
    if (idx < 0 || idx > 255) return;
    this.colorIndex = idx;
    this.recentIndices = [idx, ...this.recentIndices.filter((c) => c !== idx)].slice(0, 10);
    this.syncActiveSwatchUI();
    this.renderPaletteSwatches();
  }

  setTool(toolName) {
    this.tool = toolName;
    for (const btn of document.querySelectorAll(".px-tool-btn")) {
      btn.classList.toggle("is-active", btn.dataset.tool === toolName);
    }
  }

  paintNib(x, y, val) {
    const half = Math.floor((this.brushSize - 1) / 2);
    for (let dy = -half; dy < this.brushSize - half; dy++) {
      for (let dx = -half; dx < this.brushSize - half; dx++) {
        const px = x + dx;
        const py = y + dy;
        if (px >= 0 && px < this.width && py >= 0 && py < this.height) {
          this.buffer[py * this.width + px] = val;
        }
      }
    }
  }

  floodFill(sx, sy, newVal) {
    if (sx < 0 || sx >= this.width || sy < 0 || sy >= this.height) return;
    const targetVal = this.buffer[sy * this.width + sx];
    if (targetVal === newVal) return;

    const stack = [[sx, sy]];
    while (stack.length > 0) {
      const [cx, cy] = stack.pop();
      if (cx < 0 || cx >= this.width || cy < 0 || cy >= this.height) continue;
      const pos = cy * this.width + cx;
      if (this.buffer[pos] !== targetVal) continue;
      this.buffer[pos] = newVal;
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
  }

  globalColorSwap(sx, sy, newVal) {
    if (sx < 0 || sx >= this.width || sy < 0 || sy >= this.height) return;
    const targetVal = this.buffer[sy * this.width + sx];
    if (targetVal === newVal) return;
    for (let i = 0; i < this.buffer.length; i++) {
      if (this.buffer[i] === targetVal) this.buffer[i] = newVal;
    }
  }

  expandCanvas(pad = 4) {
    this.pushUndo();
    const nw = this.width + pad * 2;
    const nh = this.height + pad * 2;
    const nbuf = new Int16Array(nw * nh).fill(-1);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        nbuf[(y + pad) * nw + (x + pad)] = this.buffer[y * this.width + x];
      }
    }
    this.width = nw;
    this.height = nh;
    this.leftOffset += pad;
    this.topOffset += pad;
    this.buffer = nbuf;
    this.syncHeaderUI();
    this.render();
  }

  trimMargins() {
    let minX = this.width;
    let maxX = -1;
    let minY = this.height;
    let maxY = -1;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.buffer[y * this.width + x] >= 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return;
    if (minX === 0 && minY === 0 && maxX === this.width - 1 && maxY === this.height - 1) return;

    this.pushUndo();
    const nw = maxX - minX + 1;
    const nh = maxY - minY + 1;
    const nbuf = new Int16Array(nw * nh).fill(-1);
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        nbuf[y * nw + x] = this.buffer[(y + minY) * this.width + (x + minX)];
      }
    }
    this.width = nw;
    this.height = nh;
    this.leftOffset -= minX;
    this.topOffset -= minY;
    this.buffer = nbuf;
    this.syncHeaderUI();
    this.render();
  }

  flipHorizontal() {
    this.pushUndo();
    const nbuf = new Int16Array(this.width * this.height).fill(-1);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        nbuf[y * this.width + (this.width - 1 - x)] = this.buffer[y * this.width + x];
      }
    }
    this.leftOffset = this.width - this.leftOffset;
    this.buffer = nbuf;
    this.syncHeaderUI();
    this.render();
  }

  exportPngDataUrl() {
    const off = document.createElement("canvas");
    off.width = this.width;
    off.height = this.height;
    const octx = off.getContext("2d");
    const imgData = octx.createImageData(this.width, this.height);
    const d = imgData.data;
    for (let i = 0; i < this.buffer.length; i++) {
      const idx = this.buffer[i];
      if (idx < 0) {
        d[i * 4 + 3] = 0;
      } else {
        const [r, g, b] = this.playpalRgb[idx];
        d[i * 4] = r;
        d[i * 4 + 1] = g;
        d[i * 4 + 2] = b;
        d[i * 4 + 3] = 255;
      }
    }
    octx.putImageData(imgData, 0, 0);
    return off.toDataURL("image/png");
  }

  pointerToPixel(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;
    return [
      Math.floor(cx / this.zoom),
      Math.floor(cy / this.zoom),
    ];
  }

  resolveOnionReference() {
    if (this.onionMode === "none" || !this.lumpName) return null;
    return this.hooks.getOnionReference(this.lumpName, this.onionMode);
  }

  render() {
    if (!this.canvas) return;
    const z = this.zoom;
    const cw = this.width * z;
    const ch = this.height * z;
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }

    const ctx = this.canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;

    // 1. Crisp pixel-aligned transparency checkerboard
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        ctx.fillStyle = ((x + y) & 1) === 0 ? "#1a1e27" : "#232834";
        ctx.fillRect(x * z, y * z, z, z);
      }
    }

    // 2. Origin-aligned Onion-Skin reference ghost underneath (28% opacity)
    const onion = this.resolveOnionReference();
    if (onion && onion.img && onion.meta) {
      const dx = (this.leftOffset - onion.meta.left_offset) * z;
      const dy = (this.topOffset - onion.meta.top_offset) * z;
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.drawImage(
        onion.img,
        dx,
        dy,
        onion.meta.width * z,
        onion.meta.height * z
      );
      ctx.restore();
    }

    // 3. Active sprite pixels from Int16 PLAYPAL buffer
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = this.buffer[y * this.width + x];
        if (idx >= 0) {
          ctx.fillStyle = this.playpalHex[idx];
          ctx.fillRect(x * z, y * z, z, z);
        }
      }
    }

    // 4. Live straight-line preview overlay while dragging Line Tool
    if (this.isDrawing && this.tool === "line" && this.lineStartPt && this.hoverPt) {
      const pts = bresenhamPoints(
        this.lineStartPt[0],
        this.lineStartPt[1],
        this.hoverPt[0],
        this.hoverPt[1]
      );
      ctx.fillStyle = this.playpalHex[this.colorIndex];
      for (const [lx, ly] of pts) {
        if (lx >= 0 && lx < this.width && ly >= 0 && ly < this.height) {
          ctx.fillRect(lx * z, ly * z, z, z);
        }
      }
    }

    // 5. Hairline pixel grid
    if (this.showGrid && z >= 6) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < this.width; x++) {
        ctx.moveTo(x * z + 0.5, 0);
        ctx.lineTo(x * z + 0.5, ch);
      }
      for (let y = 1; y < this.height; y++) {
        ctx.moveTo(0, y * z + 0.5);
        ctx.lineTo(cw, y * z + 0.5);
      }
      ctx.stroke();
    }

    // 6. Doom Origin & Floor Baseline Crosshairs
    if (this.showCrosshair) {
      const ox = this.leftOffset * z + 0.5;
      const fy = this.topOffset * z + 0.5;
      ctx.strokeStyle = "rgba(239, 87, 68, 0.78)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, fy);
      ctx.lineTo(cw, fy);
      ctx.stroke();

      ctx.strokeStyle = "rgba(96, 165, 250, 0.72)";
      ctx.beginPath();
      ctx.moveTo(ox, 0);
      ctx.lineTo(ox, ch);
      ctx.stroke();
    }

    // 7. Hover cursor outline
    if (this.hoverPt) {
      const [hx, hy] = this.hoverPt;
      if (hx >= 0 && hx < this.width && hy >= 0 && hy < this.height) {
        const half = Math.floor((this.brushSize - 1) / 2);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
        ctx.lineWidth = 1;
        ctx.strokeRect(
          (hx - half) * z + 0.5,
          (hy - half) * z + 0.5,
          this.brushSize * z - 1,
          this.brushSize * z - 1
        );
      }
    }

    // 8. Live 2x mini preview canvas
    if (this.previewCanvas) {
      const pctx = this.previewCanvas.getContext("2d");
      pctx.imageSmoothingEnabled = false;
      const pw = this.previewCanvas.width;
      const ph = this.previewCanvas.height;
      pctx.fillStyle = "#141720";
      pctx.fillRect(0, 0, pw, ph);

      const floorY = ph - 22;
      const origX = Math.floor(pw / 2);
      pctx.strokeStyle = "rgba(239, 87, 68, 0.45)";
      pctx.beginPath();
      pctx.moveTo(8, floorY + 0.5);
      pctx.lineTo(pw - 8, floorY + 0.5);
      pctx.stroke();

      const scale = 2;
      const startX = origX - this.leftOffset * scale;
      const startY = floorY - this.topOffset * scale;
      for (let y = 0; y < this.height; y++) {
        for (let x = 0; x < this.width; x++) {
          const idx = this.buffer[y * this.width + x];
          if (idx >= 0) {
            pctx.fillStyle = this.playpalHex[idx];
            pctx.fillRect(startX + x * scale, startY + y * scale, scale, scale);
          }
        }
      }
    }
  }

  syncHeaderUI() {
    const titleEl = document.getElementById("px-lump-heading");
    if (titleEl) {
      const stateTag = this.dirty
        ? " · Unsaved Edits ●"
        : this.isEditedOnDisk
          ? " · Custom Edited ✎"
          : " · Sliced Sheet";
      titleEl.textContent = `${this.lumpName || "—"} (${this.width}×${this.height}px · ofs ${this.leftOffset},${this.topOffset})${stateTag}`;
    }
    const undoBtn = document.getElementById("px-btn-undo");
    const redoBtn = document.getElementById("px-btn-redo");
    const revBtn = document.getElementById("px-btn-revert");
    if (undoBtn) undoBtn.disabled = this.undoStack.length === 0;
    if (redoBtn) redoBtn.disabled = this.redoStack.length === 0;
    if (revBtn) revBtn.disabled = !this.isEditedOnDisk && !this.dirty;
  }

  syncActiveSwatchUI() {
    const hex = this.playpalHex[this.colorIndex];
    const chip = document.getElementById("px-active-color-chip");
    const lbl = document.getElementById("px-active-color-label");
    if (chip) chip.style.backgroundColor = hex;
    if (lbl) lbl.textContent = `PLAYPAL #${this.colorIndex} (${hex.toUpperCase()})`;

    const recentWrap = document.getElementById("px-recent-swatches");
    if (recentWrap) {
      recentWrap.innerHTML = "";
      for (const idx of this.recentIndices) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "px-swatch-btn" + (idx === this.colorIndex ? " is-selected" : "");
        b.style.backgroundColor = this.playpalHex[idx];
        b.setAttribute("aria-label", `Recent PLAYPAL index ${idx}`);
        b.addEventListener("click", () => this.selectColor(idx));
        recentWrap.appendChild(b);
      }
    }
  }

  renderPaletteSwatches() {
    const grid = document.getElementById("px-palette-swatches");
    if (!grid) return;
    grid.innerHTML = "";

    let indices;
    if (this.rampFilter === "used") {
      const usedSet = new Set();
      for (let i = 0; i < this.buffer.length; i++) {
        if (this.buffer[i] >= 0) usedSet.add(this.buffer[i]);
      }
      indices = Array.from(usedSet).sort((a, b) => a - b);
      if (indices.length === 0) indices = [this.colorIndex];
    } else {
      const ramp = DOOM_PALETTE_RAMPS.find((r) => r.id === this.rampFilter) || DOOM_PALETTE_RAMPS[0];
      indices = ramp.indices;
    }

    for (const idx of indices) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "px-swatch-btn" + (idx === this.colorIndex ? " is-selected" : "");
      btn.style.backgroundColor = this.playpalHex[idx];
      btn.setAttribute("aria-label", `PLAYPAL index ${idx} (${this.playpalHex[idx]})`);
      btn.addEventListener("click", () => this.selectColor(idx));
      grid.appendChild(btn);
    }
  }

  bindDOM() {
    // Populate ramp filter dropdown
    const rampSel = document.getElementById("px-ramp-select");
    if (rampSel) {
      rampSel.innerHTML = "";
      for (const r of DOOM_PALETTE_RAMPS) {
        const opt = document.createElement("option");
        opt.value = r.id;
        opt.textContent = r.label;
        rampSel.appendChild(opt);
      }
      rampSel.addEventListener("change", (e) => {
        this.rampFilter = e.target.value;
        this.renderPaletteSwatches();
      });
    }

    this.syncActiveSwatchUI();
    this.renderPaletteSwatches();

    // Tool buttons
    for (const btn of document.querySelectorAll(".px-tool-btn")) {
      btn.addEventListener("click", () => this.setTool(btn.dataset.tool));
    }

    document.getElementById("px-brush-size")?.addEventListener("change", (e) => {
      this.brushSize = Number(e.target.value) || 1;
    });

    document.getElementById("px-zoom-range")?.addEventListener("input", (e) => {
      this.zoom = Number(e.target.value) || 9;
      const zv = document.getElementById("px-zoom-val");
      if (zv) zv.textContent = `${this.zoom}×`;
      this.render();
    });

    document.getElementById("px-chk-grid")?.addEventListener("change", (e) => {
      this.showGrid = e.target.checked;
      this.render();
    });

    document.getElementById("px-chk-crosshair")?.addEventListener("change", (e) => {
      this.showCrosshair = e.target.checked;
      this.render();
    });

    document.getElementById("px-onion-select")?.addEventListener("change", (e) => {
      this.onionMode = e.target.value;
      this.render();
    });

    document.getElementById("px-btn-undo")?.addEventListener("click", () => this.undo());
    document.getElementById("px-btn-redo")?.addEventListener("click", () => this.redo());
    document.getElementById("px-btn-expand")?.addEventListener("click", () => this.expandCanvas(4));
    document.getElementById("px-btn-trim")?.addEventListener("click", () => this.trimMargins());
    document.getElementById("px-btn-flip")?.addEventListener("click", () => this.flipHorizontal());

    document.getElementById("px-btn-save")?.addEventListener("click", () => {
      if (!this.lumpName) return;
      this.hooks.onSavePixels({
        lumpName: this.lumpName,
        pngDataUrl: this.exportPngDataUrl(),
        leftOffset: this.leftOffset,
        topOffset: this.topOffset,
      });
    });

    document.getElementById("px-btn-revert")?.addEventListener("click", () => {
      if (!this.lumpName) return;
      this.hooks.onRevertPixels(this.lumpName);
    });

    // Canvas pointer interaction (right-click erase + Alt-click eyedropper)
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.lumpName) return;
      const [px, py] = this.pointerToPixel(e);
      if (px < 0 || px >= this.width || py < 0 || py >= this.height) return;

      if (e.altKey || this.tool === "eyedropper") {
        const picked = this.buffer[py * this.width + px];
        if (picked >= 0) {
          this.selectColor(picked);
          if (this.tool === "eyedropper") this.setTool("pencil");
        }
        return;
      }

      this.canvas.setPointerCapture(e.pointerId);
      this.isDrawing = true;
      this.activeButton = e.button;
      this.lastPt = [px, py];
      this.hoverPt = [px, py];

      const isRightErase = e.button === 2;
      const drawVal = isRightErase || this.tool === "eraser" ? -1 : this.colorIndex;

      if (this.tool === "bucket" && !isRightErase) {
        this.pushUndo();
        this.floodFill(px, py, this.colorIndex);
        this.isDrawing = false;
        if (this.rampFilter === "used") this.renderPaletteSwatches();
        this.render();
        return;
      }

      if (this.tool === "swap" && !isRightErase) {
        this.pushUndo();
        this.globalColorSwap(px, py, this.colorIndex);
        this.isDrawing = false;
        if (this.rampFilter === "used") this.renderPaletteSwatches();
        this.render();
        return;
      }

      if (this.tool === "line" && !isRightErase) {
        this.lineStartPt = [px, py];
        this.render();
        return;
      }

      this.pushUndo();
      this.paintNib(px, py, drawVal);
      this.render();
    });

    this.canvas.addEventListener("pointermove", (e) => {
      const [px, py] = this.pointerToPixel(e);
      this.hoverPt = [px, py];
      const coordEl = document.getElementById("px-coords-readout");
      if (coordEl) {
        if (px >= 0 && px < this.width && py >= 0 && py < this.height) {
          const idx = this.buffer[py * this.width + px];
          const ctext = idx >= 0 ? `#${idx} (${this.playpalHex[idx]})` : "transparent";
          coordEl.textContent = `X:${px} Y:${py} · ${ctext}`;
        } else {
          coordEl.textContent = "X:— Y:—";
        }
      }

      if (!this.isDrawing) {
        this.render();
        return;
      }

      if (this.tool === "line" && this.activeButton !== 2) {
        this.render();
        return;
      }

      const isRightErase = this.activeButton === 2;
      const drawVal = isRightErase || this.tool === "eraser" ? -1 : this.colorIndex;
      const [lx, ly] = this.lastPt || [px, py];
      for (const [bx, by] of bresenhamPoints(lx, ly, px, py)) {
        this.paintNib(bx, by, drawVal);
      }
      this.lastPt = [px, py];
      this.render();
    });

    const finishStroke = (e) => {
      if (!this.isDrawing) return;
      if (this.tool === "line" && this.activeButton !== 2 && this.lineStartPt) {
        const [px, py] = this.pointerToPixel(e);
        this.pushUndo();
        for (const [bx, by] of bresenhamPoints(this.lineStartPt[0], this.lineStartPt[1], px, py)) {
          this.paintNib(bx, by, this.colorIndex);
        }
        this.lineStartPt = null;
      }
      this.isDrawing = false;
      this.lastPt = null;
      if (this.rampFilter === "used") this.renderPaletteSwatches();
      this.render();
    };

    this.canvas.addEventListener("pointerup", finishStroke);
    this.canvas.addEventListener("pointercancel", finishStroke);
    this.canvas.addEventListener("pointerleave", () => {
      if (!this.isDrawing) {
        this.hoverPt = null;
        this.render();
      }
    });

    // Keyboard shortcuts (only when Pixel Editor tab is visible and no text input is focused)
    window.addEventListener("keydown", (e) => {
      const panel = document.getElementById("tab-pixel");
      if (!panel || panel.hidden) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        document.getElementById("px-btn-save")?.click();
        return;
      }
      const keyMap = {
        b: "pencil",
        e: "eraser",
        l: "line",
        g: "bucket",
        r: "swap",
        i: "eyedropper",
      };
      const mapped = keyMap[e.key.toLowerCase()];
      if (mapped && !e.metaKey && !e.ctrlKey && !e.altKey) {
        this.setTool(mapped);
      }
    });
  }
}
