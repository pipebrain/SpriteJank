import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Pencil,
} from "lucide-react";
import { useStudio } from "../store/StudioContext";

export function OffsetsPanel() {
  const {
    project,
    busy,
    imageVersion,
    selectedLumpName,
    setSelectedLumpName,
    getSpriteImg,
    getSpriteUrl,
    saveLumpOffset,
    openOrFocusPanel,
  } = useStudio();

  const activeMeta =
    project?.sprites.find((s) => s.lump_name === selectedLumpName) ?? project?.sprites[0] ?? null;

  const [leftOfs, setLeftOfs] = useState(16);
  const [topOfs, setTopOfs] = useState(69);
  const [isDragging, setIsDragging] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
  }>({
    active: false,
    startClientX: 0,
    startClientY: 0,
    startLeft: 16,
    startTop: 69,
  });

  useEffect(() => {
    if (activeMeta) {
      setLeftOfs(activeMeta.left_offset);
      setTopOfs(activeMeta.top_offset);
    }
  }, [activeMeta?.lump_name, activeMeta?.left_offset, activeMeta?.top_offset]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    const w = canvas.width;
    const h = canvas.height;
    const originX = Math.floor(w / 2);
    const floorY = h - 30;

    ctx.fillStyle = "#0e1015";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#e54d37";
    ctx.beginPath();
    ctx.moveTo(10, floorY + 0.5);
    ctx.lineTo(w - 10, floorY + 0.5);
    ctx.stroke();

    ctx.strokeStyle = "#60a5fa";
    ctx.beginPath();
    ctx.moveTo(originX + 0.5, 10);
    ctx.lineTo(originX + 0.5, h - 10);
    ctx.stroke();

    if (!activeMeta) return;
    const img = getSpriteImg(activeMeta.lump_name);
    if (!img) return;
    const z = 2;
    ctx.drawImage(
      img,
      originX - leftOfs * z,
      floorY - topOfs * z,
      activeMeta.width * z,
      activeMeta.height * z
    );
  }, [activeMeta, leftOfs, topOfs, imageVersion, getSpriteImg]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeMeta || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLeft: leftOfs,
      startTop: topOfs,
    };
    setIsDragging(true);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dxCanvas = ((e.clientX - dragRef.current.startClientX) / rect.width) * e.currentTarget.width;
    const dyCanvas = ((e.clientY - dragRef.current.startClientY) / rect.height) * e.currentTarget.height;
    // z = 2 zoom; moving sprite right (+dx) reduces left_offset, moving sprite down (+dy) reduces top_offset
    const deltaX = Math.round(dxCanvas / 2);
    const deltaY = Math.round(dyCanvas / 2);
    setLeftOfs(dragRef.current.startLeft - deltaX);
    setTopOfs(dragRef.current.startTop - deltaY);
  };

  const handleCanvasPointerUp = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
  };

  if (!project) {
    return <div className="tile-panel tile-empty">Loading sliced lumps…</div>;
  }

  const isOffsetModified = Boolean(
    activeMeta && (leftOfs !== activeMeta.left_offset || topOfs !== activeMeta.top_offset)
  );

  return (
    <div className="tile-panel offsets-split-layout">
      {/* Left: SLADE Crosshair Alignment Inspector */}
      <div className="offset-inspector-pane">
        <div className="offset-pane-head">
          <strong className="mono-data">
            {activeMeta ? `${activeMeta.lump_name} (${activeMeta.width}×${activeMeta.height})` : "No lump"}
          </strong>
          {activeMeta && (
            <button
              type="button"
              className="sj-btn sj-btn-ghost sj-btn-xs"
              onClick={() => openOrFocusPanel("pixel")}
            >
              <Pencil size={12} aria-hidden="true" />
              <span>Paint</span>
            </button>
          )}
        </div>

        <canvas
          id="offset-crosshair-canvas"
          ref={canvasRef}
          width={200}
          height={200}
          className={`pixelated offset-crosshair-canvas ${isDragging ? "is-dragging" : ""}`}
          title="Drag sprite to align X-origin and floor crosshair"
          aria-label="Doom patch_t crosshair alignment canvas (drag to reposition)"
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
        />

        <div className="two-col-fields">
          <label className="sj-field">
            <span>Left (X)</span>
            <input
              id="offset-left-input"
              type="number"
              className="sj-input mono-data"
              value={leftOfs}
              onChange={(e) => setLeftOfs(Number(e.target.value))}
            />
          </label>
          <label className="sj-field">
            <span>Top (Y)</span>
            <input
              id="offset-top-input"
              type="number"
              className="sj-input mono-data"
              value={topOfs}
              onChange={(e) => setTopOfs(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="nudge-row" role="group" aria-label="1-pixel offset nudge buttons">
          <button
            type="button"
            className="sj-btn sj-btn-xs"
            onClick={() => setLeftOfs((v) => v + 1)}
            title="Move sprite left (Left Offset + 1)"
          >
            <ArrowLeft size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="sj-btn sj-btn-xs"
            onClick={() => setLeftOfs((v) => v - 1)}
            title="Move sprite right (Left Offset - 1)"
          >
            <ArrowRight size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="sj-btn sj-btn-xs"
            onClick={() => setTopOfs((v) => v + 1)}
            title="Move sprite up (Top Offset + 1)"
          >
            <ArrowUp size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="sj-btn sj-btn-xs"
            onClick={() => setTopOfs((v) => v - 1)}
            title="Move sprite down (Top Offset - 1)"
          >
            <ArrowDown size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            id="btn-apply-offset"
            className="sj-btn sj-btn-primary sj-btn-xs"
            disabled={busy || !activeMeta}
            title={isOffsetModified ? "Save modified offset and recompile WADs" : "Apply offset"}
            onClick={() => activeMeta && saveLumpOffset(activeMeta.lump_name, leftOfs, topOfs)}
          >
            <Check size={13} aria-hidden="true" />
            <span>{isOffsetModified ? "Apply*" : "Apply"}</span>
          </button>
        </div>
      </div>

      {/* Right: All 46 Sliced PLAYPAL Lumps Grid */}
      <div className="lumps-gallery-pane">
        <div className="lumps-gallery-grid" role="list" aria-label="46 quantized Doom sprite lumps">
          {project.sprites.map((sp) => {
            const isSel = sp.lump_name === activeMeta?.lump_name;
            return (
              <button
                key={sp.lump_name}
                type="button"
                role="listitem"
                className={`lump-tile-btn ${isSel ? "is-selected" : ""}`}
                onClick={() => setSelectedLumpName(sp.lump_name)}
                onDoubleClick={() => {
                  setSelectedLumpName(sp.lump_name);
                  openOrFocusPanel("pixel");
                }}
                title={`${sp.lump_name} · Double-click to open in PLAYPAL Pixel Studio`}
              >
                <div className="lump-thumb-box">
                  <img
                    src={getSpriteUrl(sp.png_filename)}
                    alt={sp.lump_name}
                    className="pixelated"
                    loading="lazy"
                  />
                </div>
                <span className="mono-data lump-code">{sp.lump_name}</span>
                {sp.is_edited && <span className="edited-dot" title="Custom pixel override active" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
