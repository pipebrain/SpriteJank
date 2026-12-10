import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Download,
  Eraser,
  FlipHorizontal2,
  Grid,
  Maximize2,
  Minus,
  PaintBucket,
  Pencil,
  Pipette,
  Redo2,
  Replace,
  RotateCcw,
  Save,
  Scissors,
  Undo2,
} from "lucide-react";
import { useStudio } from "../store/StudioContext";

type ToolId = "pencil" | "eraser" | "line" | "bucket" | "swap" | "eyedropper";
type OnionMode = "none" | "prev" | "master";

interface Snapshot {
  width: number;
  height: number;
  leftOffset: number;
  topOffset: number;
  buffer: Int16Array;
}

function range(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}

const DOOM_RAMPS: Array<{ id: string; label: string; indices: number[] | null }> = [
  { id: "all", label: "All 256 PLAYPAL Colors", indices: range(0, 255) },
  { id: "used", label: "Colors Used in Lump", indices: null },
  { id: "bone", label: "Bone Ochre & Tan (48–79)", indices: range(48, 79) },
  { id: "iron", label: "Iron & Steel (80–111)", indices: range(80, 111) },
  { id: "bronze", label: "Bronze & Leather (128–159)", indices: range(128, 159) },
  { id: "crimson", label: "Crimson & Eyes (168–191)", indices: range(168, 191) },
  { id: "green", label: "Toxic Green (112–127)", indices: range(112, 127) },
  { id: "fire", label: "Fire & Brass (160–167, 208–231)", indices: [...range(160, 167), ...range(208, 231)] },
  { id: "flesh", label: "Demon Flesh (16–47)", indices: range(16, 47) },
  { id: "dark", label: "Cobalt & Deep Shadows", indices: [...range(0, 15), ...range(192, 207), ...range(232, 255)] },
];

function hexToRgb(hex: string): [number, number, number] {
  const c = hex.replace("#", "");
  return [
    parseInt(c.slice(0, 2), 16) || 0,
    parseInt(c.slice(2, 4), 16) || 0,
    parseInt(c.slice(4, 6), 16) || 0,
  ];
}

function bresenham(x0: number, y0: number, x1: number, y1: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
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

export function PixelEditorPanel() {
  const {
    meta,
    project,
    busy,
    imageVersion,
    selectedLumpName,
    setSelectedLumpName,
    getSpriteImg,
    saveLumpPixels,
    revertLumpPixels,
    downloadLinks,
  } = useStudio();

  const playpalHex = meta?.playpal || [];
  const playpalRgb = useMemo(() => playpalHex.map(hexToRgb), [playpalHex]);
  const hexMap = useMemo(() => {
    const m = new Map<string, number>();
    playpalHex.forEach((h, idx) => {
      const low = h.toLowerCase();
      if (!m.has(low)) m.set(low, idx);
    });
    return m;
  }, [playpalHex]);

  const nearestIdx = useCallback(
    (r: number, g: number, b: number) => {
      const hex = `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
      const hit = hexMap.get(hex);
      if (hit !== undefined) return hit;
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < playpalRgb.length; i++) {
        const [pr, pg, pb] = playpalRgb[i];
        const dr = r - pr;
        const dg = g - pg;
        const db = b - pb;
        const d = 2 * dr * dr + 4 * dg * dg + db * db;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      return best;
    },
    [hexMap, playpalRgb]
  );

  const activeMeta =
    project?.sprites.find((s) => s.lump_name === selectedLumpName) ?? project?.sprites[0] ?? null;

  const [bufState, setBufState] = useState<{
    lumpName: string | null;
    width: number;
    height: number;
    leftOffset: number;
    topOffset: number;
    buffer: Int16Array;
  }>({
    lumpName: null,
    width: 32,
    height: 72,
    leftOffset: 16,
    topOffset: 69,
    buffer: new Int16Array(32 * 72).fill(-1),
  });

  const [dirty, setDirty] = useState(false);
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [redoStack, setRedoStack] = useState<Snapshot[]>([]);

  const [tool, setTool] = useState<ToolId>("pencil");
  const [brushSize, setBrushSize] = useState(1);
  const [colorIndex, setColorIndex] = useState(179);
  const [recentIndices, setRecentIndices] = useState<number[]>([179, 176, 64, 68, 92, 100, 136, 114]);
  const [rampFilter, setRampFilter] = useState("all");
  const [zoom, setZoom] = useState(8);
  const [showGrid, setShowGrid] = useState(true);
  const [showCrosshair, setShowCrosshair] = useState(true);
  const [onionMode, setOnionMode] = useState<OnionMode>("none");
  const [hoverPt, setHoverPt] = useState<[number, number] | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef<{
    drawing: boolean;
    button: number;
    lastPt: [number, number] | null;
    lineStart: [number, number] | null;
  }>({ drawing: false, button: 0, lastPt: null, lineStart: null });

  // Load selected lump image into Int16 PLAYPAL buffer
  useEffect(() => {
    if (!activeMeta || !playpalHex.length) return;
    const img = getSpriteImg(activeMeta.lump_name);
    const w = activeMeta.width;
    const h = activeMeta.height;
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const octx = off.getContext("2d");
    const nextBuf = new Int16Array(w * h).fill(-1);
    if (octx && img) {
      octx.imageSmoothingEnabled = false;
      octx.drawImage(img, 0, 0, w, h);
      const data = octx.getImageData(0, 0, w, h).data;
      for (let i = 0; i < w * h; i++) {
        if (data[i * 4 + 3] >= 128) {
          nextBuf[i] = nearestIdx(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
        }
      }
    }
    setBufState({
      lumpName: activeMeta.lump_name,
      width: w,
      height: h,
      leftOffset: activeMeta.left_offset,
      topOffset: activeMeta.top_offset,
      buffer: nextBuf,
    });
    setDirty(false);
    setUndoStack([]);
    setRedoStack([]);
  }, [activeMeta?.lump_name, imageVersion, playpalHex.length, getSpriteImg, nearestIdx]);

  const selectColor = useCallback((idx: number) => {
    if (idx < 0 || idx > 255) return;
    setColorIndex(idx);
    setRecentIndices((prev) => [idx, ...prev.filter((c) => c !== idx)].slice(0, 10));
  }, []);

  const pushUndoSnapshot = useCallback((curr: typeof bufState) => {
    setUndoStack((prev) => [
      ...prev.slice(-44),
      {
        width: curr.width,
        height: curr.height,
        leftOffset: curr.leftOffset,
        topOffset: curr.topOffset,
        buffer: curr.buffer.slice(),
      },
    ]);
    setRedoStack([]);
    setDirty(true);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (!prev.length) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [
        ...r,
        {
          width: bufState.width,
          height: bufState.height,
          leftOffset: bufState.leftOffset,
          topOffset: bufState.topOffset,
          buffer: bufState.buffer.slice(),
        },
      ]);
      setBufState((s) => ({ ...s, ...last, buffer: last.buffer.slice() }));
      setDirty(prev.length > 1);
      return prev.slice(0, -1);
    });
  }, [bufState]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (!prev.length) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [
        ...u,
        {
          width: bufState.width,
          height: bufState.height,
          leftOffset: bufState.leftOffset,
          topOffset: bufState.topOffset,
          buffer: bufState.buffer.slice(),
        },
      ]);
      setBufState((s) => ({ ...s, ...next, buffer: next.buffer.slice() }));
      setDirty(true);
      return prev.slice(0, -1);
    });
  }, [bufState]);

  const exportDataUrl = useCallback(() => {
    const off = document.createElement("canvas");
    off.width = bufState.width;
    off.height = bufState.height;
    const octx = off.getContext("2d")!;
    const imgData = octx.createImageData(bufState.width, bufState.height);
    for (let i = 0; i < bufState.buffer.length; i++) {
      const idx = bufState.buffer[i];
      if (idx >= 0 && playpalRgb[idx]) {
        const [r, g, b] = playpalRgb[idx];
        imgData.data[i * 4] = r;
        imgData.data[i * 4 + 1] = g;
        imgData.data[i * 4 + 2] = b;
        imgData.data[i * 4 + 3] = 255;
      }
    }
    octx.putImageData(imgData, 0, 0);
    return off.toDataURL("image/png");
  }, [bufState, playpalRgb]);

  const handleSave = useCallback(async () => {
    if (!bufState.lumpName) return;
    const url = exportDataUrl();
    await saveLumpPixels(bufState.lumpName, url, bufState.leftOffset, bufState.topOffset);
    setDirty(false);
  }, [bufState, exportDataUrl, saveLumpPixels]);

  // Keyboard shortcuts when focus isn't inside an input/textarea
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSave();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "b") setTool("pencil");
      else if (k === "e") setTool("eraser");
      else if (k === "l") setTool("line");
      else if (k === "g") setTool("bucket");
      else if (k === "r") setTool("swap");
      else if (k === "i") setTool("eyedropper");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleUndo, handleRedo, handleSave]);

  // Onion-skin reference lookup
  const onionRef = useMemo(() => {
    if (onionMode === "none" || !project || !activeMeta) return null;
    if (onionMode === "master") {
      const col = activeMeta.strip_id === "IN" ? 0 : activeMeta.column_index;
      const refMeta = project.sprites.find((s) => s.frame === "A" && s.column_index === col);
      return refMeta ? { meta: refMeta, img: getSpriteImg(refMeta.lump_name) } : null;
    }
    const prevMap: Record<string, string> = {
      B: "A", C: "B", D: "C", A: "D",
      F: "E", E: "A", G: "E", H: "G",
      J: "I", K: "J", L: "K", M: "L", N: "M", I: "A",
    };
    const pf = prevMap[activeMeta.frame] || "A";
    const refMeta = project.sprites.find((s) =>
      "IJKLMN".includes(activeMeta.frame)
        ? s.frame === pf
        : s.frame === pf && s.column_index === activeMeta.column_index
    );
    return refMeta ? { meta: refMeta, img: getSpriteImg(refMeta.lump_name) } : null;
  }, [onionMode, project, activeMeta, getSpriteImg, imageVersion]);

  // Render main pixel canvas + 2x mini preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !playpalHex.length) return;
    const z = zoom;
    const cw = bufState.width * z;
    const ch = bufState.height * z;
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;

    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;

    for (let y = 0; y < bufState.height; y++) {
      for (let x = 0; x < bufState.width; x++) {
        ctx.fillStyle = ((x + y) & 1) === 0 ? "#151820" : "#1d212b";
        ctx.fillRect(x * z, y * z, z, z);
      }
    }

    if (onionRef?.img) {
      const dx = bufState.leftOffset - onionRef.meta.left_offset;
      const dy = bufState.topOffset - onionRef.meta.top_offset;
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.drawImage(
        onionRef.img,
        dx * z,
        dy * z,
        onionRef.meta.width * z,
        onionRef.meta.height * z
      );
      ctx.restore();
    }

    for (let y = 0; y < bufState.height; y++) {
      for (let x = 0; x < bufState.width; x++) {
        const idx = bufState.buffer[y * bufState.width + x];
        if (idx >= 0 && playpalHex[idx]) {
          ctx.fillStyle = playpalHex[idx];
          ctx.fillRect(x * z, y * z, z, z);
        }
      }
    }

    // Live straight-line preview
    if (tool === "line" && drawRef.current.drawing && drawRef.current.lineStart && hoverPt) {
      const val = drawRef.current.button === 2 ? -1 : colorIndex;
      ctx.fillStyle = val < 0 ? "rgba(229, 77, 55, 0.55)" : playpalHex[val];
      const half = Math.floor((brushSize - 1) / 2);
      for (const [lx, ly] of bresenham(
        drawRef.current.lineStart[0],
        drawRef.current.lineStart[1],
        hoverPt[0],
        hoverPt[1]
      )) {
        for (let dy = -half; dy < brushSize - half; dy++) {
          for (let dx = -half; dx < brushSize - half; dx++) {
            const px = lx + dx;
            const py = ly + dy;
            if (px >= 0 && px < bufState.width && py >= 0 && py < bufState.height) {
              ctx.fillRect(px * z, py * z, z, z);
            }
          }
        }
      }
    }

    if (showGrid && z >= 5) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < bufState.width; x++) {
        ctx.moveTo(x * z + 0.5, 0);
        ctx.lineTo(x * z + 0.5, ch);
      }
      for (let y = 1; y < bufState.height; y++) {
        ctx.moveTo(0, y * z + 0.5);
        ctx.lineTo(cw, y * z + 0.5);
      }
      ctx.stroke();
    }

    if (showCrosshair) {
      const ox = bufState.leftOffset * z + 0.5;
      const oy = bufState.topOffset * z + 0.5;
      ctx.strokeStyle = "rgba(96, 165, 250, 0.72)";
      ctx.beginPath();
      ctx.moveTo(ox, 0);
      ctx.lineTo(ox, ch);
      ctx.stroke();

      ctx.strokeStyle = "rgba(229, 77, 55, 0.82)";
      ctx.beginPath();
      ctx.moveTo(0, oy);
      ctx.lineTo(cw, oy);
      ctx.stroke();
    }

    if (hoverPt) {
      const [hx, hy] = hoverPt;
      const half = Math.floor((brushSize - 1) / 2);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
      ctx.strokeRect(
        (hx - half) * z + 0.5,
        (hy - half) * z + 0.5,
        brushSize * z - 1,
        brushSize * z - 1
      );
    }

    // 2x mini preview
    const mini = miniRef.current;
    if (mini) {
      const mctx = mini.getContext("2d")!;
      mctx.imageSmoothingEnabled = false;
      mctx.fillStyle = "#121015";
      mctx.fillRect(0, 0, mini.width, mini.height);
      const floorY = mini.height - 16;
      const originX = mini.width >> 1;
      mctx.fillStyle = "#2b221a";
      mctx.fillRect(0, floorY, mini.width, mini.height - floorY);
      const scale = 2;
      const sx = originX - bufState.leftOffset * scale;
      const sy = floorY - bufState.topOffset * scale;
      for (let y = 0; y < bufState.height; y++) {
        for (let x = 0; x < bufState.width; x++) {
          const idx = bufState.buffer[y * bufState.width + x];
          if (idx >= 0 && playpalHex[idx]) {
            mctx.fillStyle = playpalHex[idx];
            mctx.fillRect(sx + x * scale, sy + y * scale, scale, scale);
          }
        }
      }
    }
  }, [
    bufState,
    zoom,
    showGrid,
    showCrosshair,
    onionRef,
    hoverPt,
    tool,
    brushSize,
    colorIndex,
    playpalHex,
  ]);

  const coordsFromPointer = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * bufState.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * bufState.height);
    if (x < 0 || y < 0 || x >= bufState.width || y >= bufState.height) return null;
    return [x, y];
  };

  const paintNibInBuffer = (buf: Int16Array, w: number, h: number, x: number, y: number, val: number) => {
    const half = Math.floor((brushSize - 1) / 2);
    for (let dy = -half; dy < brushSize - half; dy++) {
      for (let dx = -half; dx < brushSize - half; dx++) {
        const px = x + dx;
        const py = y + dy;
        if (px >= 0 && px < w && py >= 0 && py < h) {
          buf[py * w + px] = val;
        }
      }
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = coordsFromPointer(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    const [x, y] = pt;
    if (e.altKey || tool === "eyedropper") {
      const picked = bufState.buffer[y * bufState.width + x];
      if (picked >= 0) {
        selectColor(picked);
        if (tool === "eyedropper") setTool("pencil");
      }
      return;
    }

    const btn = e.button === 2 ? 2 : 0;
    const val = btn === 2 || tool === "eraser" ? -1 : colorIndex;

    if (tool === "bucket") {
      const targetVal = bufState.buffer[y * bufState.width + x];
      if (targetVal === val) return;
      pushUndoSnapshot(bufState);
      const next = bufState.buffer.slice();
      const stack: Array<[number, number]> = [[x, y]];
      while (stack.length) {
        const [cx, cy] = stack.pop()!;
        if (cx < 0 || cx >= bufState.width || cy < 0 || cy >= bufState.height) continue;
        const pos = cy * bufState.width + cx;
        if (next[pos] !== targetVal) continue;
        next[pos] = val;
        stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
      }
      setBufState((s) => ({ ...s, buffer: next }));
      return;
    }

    if (tool === "swap") {
      const targetVal = bufState.buffer[y * bufState.width + x];
      if (targetVal === val) return;
      pushUndoSnapshot(bufState);
      const next = bufState.buffer.slice();
      for (let i = 0; i < next.length; i++) {
        if (next[i] === targetVal) next[i] = val;
      }
      setBufState((s) => ({ ...s, buffer: next }));
      return;
    }

    if (tool === "line") {
      drawRef.current = { drawing: true, button: btn, lastPt: pt, lineStart: pt };
      setHoverPt(pt);
      return;
    }

    pushUndoSnapshot(bufState);
    drawRef.current = { drawing: true, button: btn, lastPt: pt, lineStart: null };
    const next = bufState.buffer.slice();
    paintNibInBuffer(next, bufState.width, bufState.height, x, y, val);
    setBufState((s) => ({ ...s, buffer: next }));
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = coordsFromPointer(e);
    setHoverPt(pt);
    if (!drawRef.current.drawing || !pt) return;
    if (tool === "line") return;

    const val = drawRef.current.button === 2 || tool === "eraser" ? -1 : colorIndex;
    const prev = drawRef.current.lastPt || pt;
    const next = bufState.buffer.slice();
    for (const [px, py] of bresenham(prev[0], prev[1], pt[0], pt[1])) {
      paintNibInBuffer(next, bufState.width, bufState.height, px, py, val);
    }
    drawRef.current.lastPt = pt;
    setBufState((s) => ({ ...s, buffer: next }));
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawRef.current.drawing) return;
    const pt = coordsFromPointer(e) || hoverPt || drawRef.current.lineStart;
    if (tool === "line" && drawRef.current.lineStart && pt) {
      pushUndoSnapshot(bufState);
      const val = drawRef.current.button === 2 ? -1 : colorIndex;
      const next = bufState.buffer.slice();
      for (const [px, py] of bresenham(
        drawRef.current.lineStart[0],
        drawRef.current.lineStart[1],
        pt[0],
        pt[1]
      )) {
        paintNibInBuffer(next, bufState.width, bufState.height, px, py, val);
      }
      setBufState((s) => ({ ...s, buffer: next }));
    }
    drawRef.current = { drawing: false, button: 0, lastPt: null, lineStart: null };
  };

  const expandCanvas = () => {
    const pad = 4;
    pushUndoSnapshot(bufState);
    const nw = bufState.width + pad * 2;
    const nh = bufState.height + pad * 2;
    const nbuf = new Int16Array(nw * nh).fill(-1);
    for (let y = 0; y < bufState.height; y++) {
      for (let x = 0; x < bufState.width; x++) {
        nbuf[(y + pad) * nw + (x + pad)] = bufState.buffer[y * bufState.width + x];
      }
    }
    setBufState((s) => ({
      ...s,
      width: nw,
      height: nh,
      leftOffset: s.leftOffset + pad,
      topOffset: s.topOffset + pad,
      buffer: nbuf,
    }));
  };

  const trimMargins = () => {
    let minX = bufState.width, maxX = -1, minY = bufState.height, maxY = -1;
    for (let y = 0; y < bufState.height; y++) {
      for (let x = 0; x < bufState.width; x++) {
        if (bufState.buffer[y * bufState.width + x] >= 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || (minX === 0 && minY === 0 && maxX === bufState.width - 1 && maxY === bufState.height - 1)) {
      return;
    }
    pushUndoSnapshot(bufState);
    const nw = maxX - minX + 1;
    const nh = maxY - minY + 1;
    const nbuf = new Int16Array(nw * nh).fill(-1);
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        nbuf[y * nw + x] = bufState.buffer[(y + minY) * bufState.width + (x + minX)];
      }
    }
    setBufState((s) => ({
      ...s,
      width: nw,
      height: nh,
      leftOffset: s.leftOffset - minX,
      topOffset: s.topOffset - minY,
      buffer: nbuf,
    }));
  };

  const flipHorizontal = () => {
    pushUndoSnapshot(bufState);
    const nbuf = new Int16Array(bufState.width * bufState.height).fill(-1);
    for (let y = 0; y < bufState.height; y++) {
      for (let x = 0; x < bufState.width; x++) {
        nbuf[y * bufState.width + (bufState.width - 1 - x)] = bufState.buffer[y * bufState.width + x];
      }
    }
    setBufState((s) => ({
      ...s,
      leftOffset: s.width - s.leftOffset,
      buffer: nbuf,
    }));
  };

  const visibleIndices = useMemo(() => {
    const ramp = DOOM_RAMPS.find((r) => r.id === rampFilter) || DOOM_RAMPS[0];
    if (ramp.indices) return ramp.indices;
    const used = new Set<number>();
    for (let i = 0; i < bufState.buffer.length; i++) {
      if (bufState.buffer[i] >= 0) used.add(bufState.buffer[i]);
    }
    return Array.from(used).sort((a, b) => a - b);
  }, [rampFilter, bufState.buffer]);

  const stepLump = (delta: number) => {
    if (!project?.sprites.length) return;
    const list = project.sprites;
    const idx = list.findIndex((s) => s.lump_name === activeMeta?.lump_name);
    const nextIdx = (idx + delta + list.length) % list.length;
    setSelectedLumpName(list[nextIdx].lump_name);
  };

  if (!project || !activeMeta) {
    return <div className="tile-panel tile-empty">No sprite lumps sliced yet.</div>;
  }

  return (
    <div className="tile-panel pixel-studio-tile">
      {/* Top Action & Lump Selector Bar */}
      <div className="tile-toolbar">
        <div className="inline-cluster">
          <button type="button" className="sj-btn sj-btn-xs" onClick={() => stepLump(-1)} aria-label="Previous lump">
            <ChevronLeft size={13} aria-hidden="true" />
          </button>
          <select
            id="px-lump-select"
            className="sj-select sj-select-xs mono-data"
            aria-label="Edited lump"
            value={activeMeta.lump_name}
            onChange={(e) => setSelectedLumpName(e.target.value)}
          >
            {project.sprites.map((sp) => (
              <option key={sp.lump_name} value={sp.lump_name}>
                {sp.lump_name} {sp.is_edited ? "(edited)" : ""}
              </option>
            ))}
          </select>
          <button type="button" className="sj-btn sj-btn-xs" onClick={() => stepLump(1)} aria-label="Next lump">
            <ChevronRight size={13} aria-hidden="true" />
          </button>

          <span className="mono-data muted-text">
            {bufState.width}×{bufState.height} · ofs({bufState.leftOffset},{bufState.topOffset})
          </span>
          {dirty && <span className="dirty-indicator">Unsaved</span>}
        </div>

        <div className="inline-cluster">
          <button
            type="button"
            className="sj-btn sj-btn-xs"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo (Cmd/Ctrl+Z)"
          >
            <Undo2 size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="sj-btn sj-btn-xs"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo (Cmd/Ctrl+Shift+Z)"
          >
            <Redo2 size={13} aria-hidden="true" />
          </button>
          {activeMeta.is_edited && (
            <button
              type="button"
              className="sj-btn sj-btn-ghost sj-btn-xs"
              disabled={busy}
              onClick={() => revertLumpPixels(activeMeta.lump_name)}
              title="Discard custom pixel override and restore sliced sheet"
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Revert</span>
            </button>
          )}
          <button
            type="button"
            id="px-btn-save"
            className="sj-btn sj-btn-primary sj-btn-xs"
            disabled={busy}
            onClick={handleSave}
          >
            <Save size={13} aria-hidden="true" />
            <span>Save Pixels &amp; WAD</span>
          </button>
        </div>
      </div>

      {/* 3-Column Flush Workbench: Tool Strip | Pixel Canvas | PLAYPAL Ramps */}
      <div className="px-studio-columns">
        {/* Left Tool Rail */}
        <div className="px-left-rail">
          <div className="px-tool-buttons" role="group" aria-label="Pixel drawing tools">
            {(
              [
                ["pencil", "Pen (B)", Pencil],
                ["eraser", "Erase (E)", Eraser],
                ["line", "Line (L)", Minus],
                ["bucket", "Fill (G)", PaintBucket],
                ["swap", "Swap (R)", Replace],
                ["eyedropper", "Pick (I)", Pipette],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                className={`px-tool-chip ${tool === id ? "is-active" : ""}`}
                onClick={() => setTool(id)}
              >
                <Icon size={13} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="inline-cluster">
            <span className="muted-text">Nib</span>
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                className={`seg-btn mono-data ${brushSize === n ? "is-active" : ""}`}
                onClick={() => setBrushSize(n)}
              >
                {n}px
              </button>
            ))}
          </div>

          <label className="compact-slider">
            <span>Zoom</span>
            <input
              type="range"
              min={4}
              max={16}
              step={1}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
            <span className="mono-data">{zoom}×</span>
          </label>

          <label className="sj-field">
            <span>Onion-Skin</span>
            <select
              className="sj-select sj-select-xs"
              value={onionMode}
              onChange={(e) => setOnionMode(e.target.value as OnionMode)}
            >
              <option value="none">Off</option>
              <option value="prev">Prev Anim Frame</option>
              <option value="master">Master Frame A</option>
            </select>
          </label>

          <div className="inline-cluster">
            <button
              type="button"
              className={`sj-btn sj-btn-xs ${showGrid ? "is-toggled" : ""}`}
              aria-pressed={showGrid}
              onClick={() => setShowGrid(!showGrid)}
              title="Toggle pixel grid"
            >
              <Grid size={13} aria-hidden="true" />
              <span>Grid</span>
            </button>
            <button
              type="button"
              className={`sj-btn sj-btn-xs ${showCrosshair ? "is-toggled" : ""}`}
              aria-pressed={showCrosshair}
              onClick={() => setShowCrosshair(!showCrosshair)}
              title="Toggle origin & floor crosshair"
            >
              <Crosshair size={13} aria-hidden="true" />
              <span>Axes</span>
            </button>
          </div>

          <div className="px-ops-stack">
            <button type="button" className="sj-btn sj-btn-xs" onClick={expandCanvas}>
              <Maximize2 size={12} aria-hidden="true" />
              <span>Expand +4px</span>
            </button>
            <button type="button" className="sj-btn sj-btn-xs" onClick={trimMargins}>
              <Scissors size={12} aria-hidden="true" />
              <span>Trim Margins</span>
            </button>
            <button type="button" className="sj-btn sj-btn-xs" onClick={flipHorizontal}>
              <FlipHorizontal2 size={12} aria-hidden="true" />
              <span>Flip X</span>
            </button>
          </div>

          <div className="px-mini-preview-wrap">
            <canvas ref={miniRef} width={136} height={154} className="pixelated" aria-label="2x actual sprite preview" />
            <span className="mono-data muted-text">
              {hoverPt
                ? `X:${hoverPt[0]} Y:${hoverPt[1]} ${
                    bufState.buffer[hoverPt[1] * bufState.width + hoverPt[0]] >= 0
                      ? `#${bufState.buffer[hoverPt[1] * bufState.width + hoverPt[0]]}`
                      : "(trans)"
                  }`
                : "2× Actual"}
            </span>
          </div>
        </div>

        {/* Center Scrollable Pixel Canvas */}
        <div className="px-center-stage">
          <canvas
            id="px-canvas"
            ref={canvasRef}
            className="pixelated px-draw-canvas"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={() => setHoverPt(null)}
            aria-label="PLAYPAL-locked Doom sprite pixel canvas"
          />
        </div>

        {/* Right PLAYPAL Swatches & Shading Ramps */}
        <div className="px-right-rail">
          <div className="px-active-swatch-row">
            <span
              className="px-active-chip"
              style={{ backgroundColor: playpalHex[colorIndex] || "#ef1818" }}
            />
            <div>
              <strong className="mono-data">
                #{colorIndex} · {(playpalHex[colorIndex] || "").toUpperCase()}
              </strong>
              <p className="muted-text">Right-click erases · Alt picks</p>
            </div>
          </div>

          <div className="px-recent-row" role="group" aria-label="Recent PLAYPAL colors">
            {recentIndices.map((idx) => (
              <button
                key={idx}
                type="button"
                className={`px-swatch-cell ${idx === colorIndex ? "is-selected" : ""}`}
                style={{ backgroundColor: playpalHex[idx] }}
                title={`PLAYPAL #${idx}`}
                onClick={() => selectColor(idx)}
              />
            ))}
          </div>

          <select
            className="sj-select sj-select-xs"
            aria-label="Doom hardware shading ramp filter"
            value={rampFilter}
            onChange={(e) => setRampFilter(e.target.value)}
          >
            {DOOM_RAMPS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>

          <div className="px-palette-grid" role="group" aria-label="Doom II 256-color PLAYPAL">
            {visibleIndices.map((idx) => (
              <button
                key={idx}
                type="button"
                className={`px-swatch-cell ${idx === colorIndex ? "is-selected" : ""}`}
                style={{ backgroundColor: playpalHex[idx] }}
                title={`PLAYPAL #${idx} (${playpalHex[idx]})`}
                onClick={() => selectColor(idx)}
              />
            ))}
          </div>

          <a
            className="sj-btn sj-btn-ghost sj-btn-xs"
            href={downloadLinks.playpal_gpl.href}
            download={downloadLinks.playpal_gpl.filename || "doom2_playpal.gpl"}
          >
            <Download size={12} aria-hidden="true" />
            <span>Export .GPL Palette</span>
          </a>
        </div>
      </div>
    </div>
  );
}
