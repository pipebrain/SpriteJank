import React, { useEffect, useState } from "react";
import { Copy, ExternalLink, RotateCcw, Save, Sparkles, Upload } from "lucide-react";
import { useStudio } from "../store/StudioContext";

export function StripForgePanel() {
  const {
    meta,
    project,
    busy,
    selectedStripId,
    setSelectedStripId,
    getSheetUrl,
    uploadStripPng,
    generateStrip,
    saveStripPromptOverride,
    downloadLinks,
    setStatusMessage,
  } = useStudio();

  const strip = project?.strips.find((s) => s.id === selectedStripId) ?? project?.strips[0];
  const [promptDraft, setPromptDraft] = useState("");
  const [model, setModel] = useState("gemini-nano-banana-2.1");
  const [imageSize, setImageSize] = useState("2K");
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (strip) setPromptDraft(strip.prompt);
  }, [strip?.id, strip?.prompt]);

  useEffect(() => {
    if (project) {
      setModel(project.config.model || "gemini-nano-banana-2.1");
      setImageSize(project.config.image_size || "2K");
    }
  }, [project?.config.model, project?.config.image_size]);

  if (!project || !strip) {
    return <div className="tile-panel tile-empty">Select a strip to inspect or generate.</div>;
  }

  const hasSavedOverride = Boolean(project.config.prompt_overrides?.[strip.id]?.trim());
  const isPromptModified = promptDraft.trim() !== strip.prompt.trim();

  return (
    <div className="tile-panel">
      <div className="tile-toolbar">
        <div className="inline-cluster">
          <select
            className="sj-select sj-select-xs mono-data"
            aria-label="Active turnaround strip"
            value={strip.id}
            onChange={(e) => setSelectedStripId(e.target.value)}
          >
            {project.strips.map((s) => (
              <option key={s.id} value={s.id}>
                Strip {s.id} · {s.exists ? "READY" : "EMPTY"}
              </option>
            ))}
          </select>
          <span className="mono-data muted-text">
            {strip.dimensions ? `${strip.dimensions[0]}×${strip.dimensions[1]} PNG` : `${strip.aspect_ratio} target`}
          </span>
          {hasSavedOverride && (
            <span className="status-chip mono-data" title="Custom prompt override saved in project.json">
              Custom Prompt
            </span>
          )}
        </div>

        <div className="inline-cluster">
          <label className="sj-btn sj-btn-xs file-btn-label">
            <Upload size={13} aria-hidden="true" />
            <span>Upload PNG</span>
            <input
              type="file"
              accept="image/png,image/webp,image/jpeg"
              hidden
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) uploadStripPng(strip.id, f);
              }}
            />
          </label>
          <a
            className="sj-btn sj-btn-ghost sj-btn-xs"
            href={downloadLinks.contact.href}
            target="_blank"
            rel="noopener noreferrer"
            title="Open full 2x PLAYPAL contact sheet in a new tab"
          >
            <ExternalLink size={13} aria-hidden="true" />
            <span>Contact Sheet</span>
          </a>
        </div>
      </div>

      <div className="tile-scroll-body forge-body">
        <div
          className={`forge-dropzone ${dragOver ? "is-dragover" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer?.files?.[0];
            if (f) uploadStripPng(strip.id, f);
          }}
        >
          {strip.exists ? (
            <img
              src={getSheetUrl(strip.id)}
              alt={strip.title}
              className="pixelated forge-sheet-img"
            />
          ) : (
            <div className="forge-drop-empty">
              <Upload size={20} aria-hidden="true" />
              <p>Drop a PNG strip here, click Upload PNG, or generate with Nano Banana below.</p>
            </div>
          )}
        </div>

        <div className="forge-prompt-section">
          <div className="forge-prompt-header">
            <div>
              <strong className="tile-section-title">{strip.title}</strong>
              <p className="muted-text">{strip.role_summary}</p>
            </div>
            <div className="inline-cluster">
              <select
                className="sj-select sj-select-xs"
                aria-label="Nano Banana model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              >
                {(meta?.models || ["gemini-nano-banana-2.1"]).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                className="sj-select sj-select-xs mono-data"
                aria-label="Image resolution"
                value={imageSize}
                onChange={(e) => setImageSize(e.target.value)}
              >
                <option value="1K">1K</option>
                <option value="2K">2K</option>
                <option value="4K">4K</option>
              </select>
            </div>
          </div>

          <textarea
            id="strip-prompt-textarea"
            className="sj-textarea"
            rows={6}
            aria-label={`Nano Banana prompt for Strip ${strip.id}`}
            value={promptDraft}
            onChange={(e) => setPromptDraft(e.target.value)}
          />

          <div className="inline-cluster">
            <button
              type="button"
              id="btn-generate-strip"
              className="sj-btn sj-btn-primary"
              disabled={busy}
              onClick={() =>
                generateStrip(strip.id, {
                  promptOverride: promptDraft,
                  model,
                  imageSize,
                })
              }
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>{strip.exists ? `Regenerate Strip ${strip.id}` : `Generate Strip ${strip.id}`}</span>
            </button>

            <button
              type="button"
              id="btn-save-prompt"
              className="sj-btn"
              disabled={busy || !isPromptModified}
              title="Persist prompt edits to project.json without running API generation"
              onClick={() => saveStripPromptOverride(strip.id, promptDraft)}
            >
              <Save size={14} aria-hidden="true" />
              <span>Save Prompt</span>
            </button>

            <button
              type="button"
              id="btn-copy-prompt"
              className="sj-btn sj-btn-ghost"
              disabled={busy}
              title="Copy prompt for pasting into Gemini App (auto-saves edits if modified)"
              onClick={async () => {
                await navigator.clipboard.writeText(promptDraft);
                if (isPromptModified) {
                  await saveStripPromptOverride(strip.id, promptDraft);
                  setStatusMessage(`Saved & copied Strip ${strip.id} prompt to clipboard.`);
                } else {
                  setStatusMessage(`Copied Strip ${strip.id} prompt to clipboard.`);
                }
              }}
            >
              <Copy size={14} aria-hidden="true" />
              <span>Copy Prompt</span>
            </button>

            {(hasSavedOverride || isPromptModified) && (
              <button
                type="button"
                id="btn-reset-prompt"
                className="sj-btn sj-btn-ghost"
                disabled={busy}
                title="Clear custom prompt override and restore template prompt"
                onClick={async () => {
                  if (hasSavedOverride) {
                    await saveStripPromptOverride(strip.id, "");
                  } else {
                    setPromptDraft(strip.prompt);
                  }
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset Prompt</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
