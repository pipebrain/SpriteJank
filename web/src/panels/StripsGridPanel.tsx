import React from "react";
import { Check, Sparkles, Upload } from "lucide-react";
import { useStudio } from "../store/StudioContext";

export function StripsGridPanel() {
  const {
    project,
    busy,
    selectedStripId,
    setSelectedStripId,
    getSheetUrl,
    generateMissingStrips,
    openOrFocusPanel,
  } = useStudio();

  if (!project) {
    return <div className="tile-panel tile-empty">Loading project strips…</div>;
  }

  const readyCount = project.strips.filter((s) => s.exists).length;

  return (
    <div className="tile-panel">
      <div className="tile-toolbar">
        <div className="inline-cluster">
          <strong className="tile-section-title">Turnaround Strips (A–IN)</strong>
          <span className="status-chip mono-data">
            {readyCount}/9 strips · {project.sprites.length}/46 lumps
          </span>
        </div>
        <button
          type="button"
          id="btn-generate-missing"
          className="sj-btn sj-btn-primary sj-btn-xs"
          disabled={busy || readyCount === 9}
          onClick={() =>
            generateMissingStrips({
              model: project.config.model,
              imageSize: project.config.image_size,
            })
          }
        >
          <Sparkles size={13} aria-hidden="true" />
          <span>{readyCount === 9 ? "All 9 Strips Ready" : "Generate Missing"}</span>
        </button>
      </div>

      <div className="tile-scroll-body">
        <div className="strips-contact-grid" role="list" aria-label="Monster turnaround strips">
          {project.strips.map((st) => {
            const isSelected = st.id === selectedStripId;
            return (
              <button
                key={st.id}
                type="button"
                role="listitem"
                className={`strip-cell ${isSelected ? "is-selected" : ""}`}
                onClick={() => {
                  setSelectedStripId(st.id);
                  openOrFocusPanel("forge");
                }}
              >
                <div className="strip-cell-head">
                  <span className="strip-cell-id mono-data">
                    Strip {st.id} ({st.frames.join(",")})
                  </span>
                  <span className={`strip-state-tag ${st.exists ? "is-ready" : "is-missing"}`}>
                    {st.exists ? (
                      <>
                        <Check size={11} aria-hidden="true" />
                        <span>READY</span>
                      </>
                    ) : (
                      <>
                        <Upload size={11} aria-hidden="true" />
                        <span>EMPTY</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="strip-thumb-frame">
                  {st.exists ? (
                    <img
                      src={getSheetUrl(st.id)}
                      alt={st.title}
                      className="pixelated strip-thumb-img"
                      loading="lazy"
                    />
                  ) : (
                    <span className="strip-empty-hint">Click to upload or generate</span>
                  )}
                </div>

                <div className="strip-cell-foot">
                  <span className="strip-role-title">{st.title.replace(/^Frame[s]?\s+\S+\s+—\s+/, "")}</span>
                  <span className="mono-data muted-text">
                    {st.dimensions ? `${st.dimensions[0]}×${st.dimensions[1]}` : `${st.expected_columns} cols`}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
