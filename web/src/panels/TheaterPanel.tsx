import React, { useEffect, useRef, useState } from "react";
import {
  Crosshair,
  Pause,
  Pencil,
  Play,
  RotateCw,
  StepForward,
} from "lucide-react";
import {
  ANIM_TIMELINES,
  resolveLumpForFrameAndAngle,
  useStudio,
} from "../store/StudioContext";
import type { AnimKey, BackdropMode } from "../types";

const DOOM_TIC_MS = 1000 / 35;

const ANIM_OPTIONS: Array<{ key: AnimKey; label: string }> = [
  { key: "walk", label: "Walk" },
  { key: "idle", label: "Idle" },
  { key: "block", label: "Parry" },
  { key: "attack", label: "Smash" },
  { key: "death", label: "Death" },
  { key: "raise", label: "Raise" },
  { key: "combat", label: "Full Loop" },
];

const ANGLES: Array<{ angle: number; short: string; title: string; mirrored?: boolean }> = [
  { angle: 1, short: "1 · 0°", title: "Angle 1: Front (0°)" },
  { angle: 2, short: "2 · 45°", title: "Angle 2: Front-Left (45°)" },
  { angle: 3, short: "3 · 90°", title: "Angle 3: Left Profile (90°)" },
  { angle: 4, short: "4 · 135°", title: "Angle 4: Back-Left (135°)" },
  { angle: 5, short: "5 · 180°", title: "Angle 5: Rear (180°)" },
  { angle: 6, short: "6 · 225°", title: "Angle 6: Back-Right (Mirrored from 4)", mirrored: true },
  { angle: 7, short: "7 · 270°", title: "Angle 7: Right Profile (Mirrored from 3)", mirrored: true },
  { angle: 8, short: "8 · 315°", title: "Angle 8: Front-Right (Mirrored from 2)", mirrored: true },
];

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  floorY: number,
  mode: BackdropMode
) {
  if (mode === "black") {
    ctx.fillStyle = "#08090b";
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
        ctx.fillStyle = ((x / sz + y / sz) & 1) === 0 ? "#181b22" : "#222731";
        ctx.fillRect(x, y, sz, sz);
      }
    }
    return;
  }
  const skyGrad = ctx.createLinearGradient(0, 0, 0, floorY);
  skyGrad.addColorStop(0, "#0e0c10");
  skyGrad.addColorStop(1, "#221d1b");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, floorY);

  const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
  floorGrad.addColorStop(0, "#382c22");
  floorGrad.addColorStop(1, "#16110d");
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, w, h - floorY);

  ctx.strokeStyle = "rgba(0, 0, 0, 0.34)";
  ctx.lineWidth = 1;
  for (let y = floorY + 12; y < h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
}

export function TheaterPanel() {
  const {
    project,
    imageVersion,
    getSpriteImg,
    animKey,
    setAnimKey,
    playing,
    setPlaying,
    angle,
    setAngle,
    autoOrbit,
    setAutoOrbit,
    showCrosshair,
    setShowCrosshair,
    zoom,
    setZoom,
    speedScale,
    setSpeedScale,
    backdrop,
    setBackdrop,
    stepSignal,
    triggerStepFrame,
    setSelectedLumpName,
    openOrFocusPanel,
  } = useStudio();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canvasSize, setCanvasSize] = useState<[number, number]>([460, 340]);
  const [animIndex, setAnimIndex] = useState(0);
  const [activeReadout, setActiveReadout] = useState("Lump: —");
  const activeLumpRef = useRef<string | null>(null);

  // Reset frame index when switching animation timeline
  useEffect(() => {
    setAnimIndex(0);
  }, [animKey]);

  // Step button signal
  useEffect(() => {
    if (stepSignal === 0) return;
    const tl = ANIM_TIMELINES[animKey] || ANIM_TIMELINES.walk;
    setAnimIndex((i) => (i + 1) % tl.length);
  }, [stepSignal, animKey]);

  // Resize canvas dynamically to fit Dockview tile container
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const w = Math.max(220, Math.floor(rect.width));
      const h = Math.max(180, Math.floor(rect.height));
      setCanvasSize((prev) => (prev[0] === w && prev[1] === h ? prev : [w, h]));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 35 Hz Doom tic loop + optional 360° orbit
  useEffect(() => {
    if (!playing && !autoOrbit) return;
    let rafId = 0;
    let last = performance.now();
    let ticAcc = 0;
    let orbitAcc = 0;

    const loop = (now: number) => {
      const dt = Math.min(120, now - last);
      last = now;
      if (playing) {
        const tl = ANIM_TIMELINES[animKey] || ANIM_TIMELINES.walk;
        ticAcc += dt * speedScale;
        setAnimIndex((curr) => {
          const stepMs = (tl[curr % tl.length]?.tics ?? 6) * DOOM_TIC_MS;
          if (ticAcc >= stepMs) {
            ticAcc -= stepMs;
            return (curr + 1) % tl.length;
          }
          return curr;
        });
      }
      if (autoOrbit) {
        orbitAcc += dt;
        if (orbitAcc >= 650) {
          orbitAcc = 0;
          setAngle((angle % 8) + 1);
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [playing, autoOrbit, animKey, speedScale, angle, setAngle]);

  // Render quantized sprite lump onto canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const [w, h] = canvasSize;
    const originX = Math.floor(w / 2);
    const floorY = h - 38;

    drawBackdrop(ctx, w, h, floorY, backdrop);

    if (showCrosshair) {
      ctx.strokeStyle = "rgba(229, 77, 55, 0.58)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(16, floorY + 0.5);
      ctx.lineTo(w - 16, floorY + 0.5);
      ctx.stroke();

      ctx.strokeStyle = "rgba(96, 165, 250, 0.45)";
      ctx.beginPath();
      ctx.moveTo(originX + 0.5, 12);
      ctx.lineTo(originX + 0.5, h - 10);
      ctx.stroke();
    }

    if (!project) return;
    const prefix = project.config.effective_prefix;
    const tl = ANIM_TIMELINES[animKey] || ANIM_TIMELINES.walk;
    const step = tl[animIndex % tl.length];

    let resolved = resolveLumpForFrameAndAngle(prefix, step.frame, angle);
    let meta = project.sprites.find((s) => s.lump_name === resolved.lumpName);
    let isFallback = false;

    if (!meta) {
      resolved = resolveLumpForFrameAndAngle(prefix, "A", angle);
      meta = project.sprites.find((s) => s.lump_name === resolved.lumpName);
      isFallback = true;
    }

    if (!meta) {
      activeLumpRef.current = null;
      setActiveReadout("No lumps sliced yet — upload or generate Frame A");
      return;
    }

    activeLumpRef.current = meta.lump_name;
    const img = getSpriteImg(meta.lump_name);
    const maxFitZoomY = meta.top_offset > 0 ? (floorY - 10) / meta.top_offset : zoom;
    const maxFitHalfX = Math.max(meta.left_offset, meta.width - meta.left_offset, 1);
    const maxFitZoomX = (originX - 12) / maxFitHalfX;
    const z = Math.max(1, Math.min(zoom, maxFitZoomY, maxFitZoomX));

    if (img) {
      ctx.save();
      ctx.translate(originX, floorY);
      if (resolved.mirrored) ctx.scale(-1, 1);
      ctx.drawImage(
        img,
        -meta.left_offset * z,
        -meta.top_offset * z,
        meta.width * z,
        meta.height * z
      );
      ctx.restore();
    }

    const engTag = project.config.effective_engine === "id24" ? "ID24" : "v1.666";
    const mirrorTag = resolved.mirrored ? " · Mirrored" : "";
    const fbTag = isFallback ? ` · Fallback (Frame ${step.frame} missing)` : "";
    setActiveReadout(
      `[${engTag}] ${meta.lump_name} · ${meta.width}×${meta.height}px · ofs(${meta.left_offset}, ${meta.top_offset})${mirrorTag}${fbTag}`
    );
  }, [
    project,
    imageVersion,
    canvasSize,
    backdrop,
    showCrosshair,
    animKey,
    animIndex,
    angle,
    zoom,
    getSpriteImg,
  ]);

  return (
    <div className="tile-panel theater-tile">
      {/* Animation state switcher row */}
      <div className="tile-toolbar">
        <div className="seg-group" role="group" aria-label="Animation state">
          {ANIM_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className={`seg-btn ${animKey === opt.key ? "is-active" : ""}`}
              onClick={() => setAnimKey(opt.key)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="sj-btn sj-btn-ghost sj-btn-xs"
          title="Jump straight to editing this lump in PLAYPAL Pixel Studio"
          onClick={() => {
            if (activeLumpRef.current) {
              setSelectedLumpName(activeLumpRef.current);
              openOrFocusPanel("pixel");
            }
          }}
        >
          <Pencil size={13} aria-hidden="true" />
          <span>Edit Lump</span>
        </button>
      </div>

      {/* Live Canvas Viewport */}
      <div className="theater-canvas-stage" ref={stageRef}>
        <canvas
          id="preview-canvas"
          ref={canvasRef}
          width={canvasSize[0]}
          height={canvasSize[1]}
          aria-label="Quantized Doom II 35-tic sprite preview canvas"
        />
        <div className="theater-hud-readout mono-data" id="active-lump-readout">
          {activeReadout}
        </div>
      </div>

      {/* Compact 8-Angle Ring + Transport & Sliders */}
      <div className="theater-footer">
        <div className="angle-strip" role="group" aria-label="Camera rotation angle (1 to 8)">
          {ANGLES.map((a) => (
            <button
              key={a.angle}
              type="button"
              title={a.title}
              className={`angle-chip ${angle === a.angle ? "is-active" : ""}`}
              onClick={() => {
                setAutoOrbit(false);
                setAngle(a.angle);
              }}
            >
              {a.short}
            </button>
          ))}
        </div>

        <div className="theater-controls-row">
          <div className="inline-cluster">
            <button
              type="button"
              id="btn-play-pause"
              className="sj-btn sj-btn-xs"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? "Pause animation" : "Play animation"}
            >
              {playing ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
              <span>{playing ? "Pause" : "Play"}</span>
            </button>
            <button
              type="button"
              id="btn-step-frame"
              className="sj-btn sj-btn-xs"
              onClick={triggerStepFrame}
            >
              <StepForward size={13} aria-hidden="true" />
              <span>Step</span>
            </button>
            <button
              type="button"
              className={`sj-btn sj-btn-xs ${autoOrbit ? "is-toggled" : ""}`}
              aria-pressed={autoOrbit}
              onClick={() => setAutoOrbit(!autoOrbit)}
              title="Orbit camera continuously through all 8 angles"
            >
              <RotateCw size={13} aria-hidden="true" />
              <span>Orbit</span>
            </button>
            <button
              type="button"
              className={`sj-btn sj-btn-xs ${showCrosshair ? "is-toggled" : ""}`}
              aria-pressed={showCrosshair}
              onClick={() => setShowCrosshair(!showCrosshair)}
              title="Toggle Doom X-origin and floor offset crosshair"
            >
              <Crosshair size={13} aria-hidden="true" />
            </button>
          </div>

          <div className="inline-cluster">
            <label className="compact-slider">
              <span>Zoom</span>
              <input
                type="range"
                min={2}
                max={7}
                step={1}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
              />
              <span className="mono-data">{zoom}×</span>
            </label>
            <label className="compact-slider">
              <span>Speed</span>
              <input
                type="range"
                min={0.25}
                max={2.0}
                step={0.25}
                value={speedScale}
                onChange={(e) => setSpeedScale(Number(e.target.value))}
              />
              <span className="mono-data">{speedScale}×</span>
            </label>
            <select
              className="sj-select sj-select-xs"
              aria-label="Preview backdrop"
              value={backdrop}
              onChange={(e) => setBackdrop(e.target.value as BackdropMode)}
            >
              <option value="dungeon">Stone Sector</option>
              <option value="checker">Alpha Grid</option>
              <option value="black">Pitch Black</option>
              <option value="cyan">SLADE Cyan</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
