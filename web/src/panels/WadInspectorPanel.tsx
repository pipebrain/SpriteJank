import React, { useState } from "react";
import { Download } from "lucide-react";
import { useStudio } from "../store/StudioContext";

export function WadInspectorPanel() {
  const { project, downloadLinks } = useStudio();
  const [subView, setSubView] = useState<"launch" | "dehacked" | "directory">("launch");

  if (!project) {
    return <div className="tile-panel tile-empty">Loading WAD inspector…</div>;
  }

  const cfg = project.config;
  const slug = cfg.slug;
  const isId24 = cfg.effective_engine === "id24";

  const launchText = isId24
    ? [
        `# 1. Commercial Bethesda / Nightdive DOOM + DOOM II (KEX · ID24):`,
        `doom -iwad doom2.wad -file ${slug}_test.wad`,
        ``,
        `# 2. DSDA-Doom / Woof! (MBF21 + DSDHacked + ID24, zero -merge needed):`,
        `dsda-doom -iwad DOOM2.WAD -file ${slug}_test.wad`,
        ``,
        `# Actor: Slot=${cfg.effective_slot} · Prefix=${cfg.effective_prefix} · DoomEdNum=${cfg.effective_doomednum}`,
      ].join("\n")
    : [
        `# 1. Original DOS Disk / Chocolate Doom (Vanilla v1.666 / v1.9):`,
        `chocolate-doom -iwad DOOM2.WAD -merge ${slug}_test.wad -deh ${slug}.deh`,
        ``,
        `# 2. GZDoom / Crispy Doom (reads embedded DEHACKED + MAP01 arena):`,
        `gzdoom -iwad DOOM2.WAD -file ${slug}_test.wad`,
        ``,
        `# Replaces Slot=${cfg.effective_slot} (${cfg.effective_prefix}, DoomEdNum=${cfg.effective_doomednum})`,
      ].join("\n");

  return (
    <div className="tile-panel">
      <div className="tile-toolbar">
        <div className="seg-group" role="group" aria-label="WAD inspector view">
          <button
            type="button"
            className={`seg-btn ${subView === "launch" ? "is-active" : ""}`}
            onClick={() => setSubView("launch")}
          >
            Launch &amp; Exports
          </button>
          <button
            type="button"
            className={`seg-btn ${subView === "dehacked" ? "is-active" : ""}`}
            onClick={() => setSubView("dehacked")}
          >
            DEHACKED {isId24 ? "+ GAMECONF" : ""}
          </button>
          <button
            type="button"
            className={`seg-btn ${subView === "directory" ? "is-active" : ""}`}
            onClick={() => setSubView("directory")}
          >
            PWAD Directory ({project.wad_directory.length})
          </button>
        </div>
      </div>

      <div className="tile-scroll-body wad-inspector-body">
        {subView === "launch" && (
          <div className="wad-launch-stack">
            <div className="export-matrix">
              <a
                className="sj-btn sj-btn-primary"
                href={downloadLinks.id24_test_wad.href}
                download={downloadLinks.id24_test_wad.filename}
              >
                <Download size={14} aria-hidden="true" />
                <span>DOOM+II (ID24) Test .WAD</span>
              </a>
              <a
                className="sj-btn"
                href={downloadLinks.vanilla_test_wad.href}
                download={downloadLinks.vanilla_test_wad.filename}
              >
                <Download size={14} aria-hidden="true" />
                <span>Vanilla v1.666 Test .WAD</span>
              </a>
              <a
                className="sj-btn"
                href={downloadLinks.zip.href}
                download={downloadLinks.zip.filename}
              >
                <Download size={14} aria-hidden="true" />
                <span>Dual-Engine .ZIP Bundle</span>
              </a>
              <a
                className="sj-btn sj-btn-ghost"
                href={downloadLinks.gameconf.href}
                download={downloadLinks.gameconf.filename}
              >
                <Download size={14} aria-hidden="true" />
                <span>GAMECONF.json</span>
              </a>
            </div>

            <pre className="sj-code-block mono-data">{launchText}</pre>
          </div>
        )}

        {subView === "dehacked" && (
          <div className="wad-launch-stack">
            {isId24 && project.gameconf_preview && (
              <pre className="sj-code-block mono-data">
                {`// --- GAMECONF ---\n${project.gameconf_preview}\n// --- UMAPINFO ---\n${project.umapinfo_preview}`}
              </pre>
            )}
            <pre className="sj-code-block mono-data">{project.dehacked_preview}</pre>
          </div>
        )}

        {subView === "directory" && (
          <table className="sj-data-table mono-data">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Lump</th>
                <th scope="col">Offset</th>
                <th scope="col">Bytes</th>
              </tr>
            </thead>
            <tbody>
              {project.wad_directory.map((entry) => (
                <tr key={entry.index}>
                  <td>{entry.index}</td>
                  <td>{entry.name}</td>
                  <td>{entry.filepos}</td>
                  <td>{entry.size}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
