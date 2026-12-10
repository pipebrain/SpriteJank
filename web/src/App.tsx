import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
  type DockviewTheme,
  type IDockviewPanelProps,
} from "dockview";
import {
  Check,
  ChevronDown,
  Columns3,
  CopyPlus,
  Cpu,
  Download,
  FileArchive,
  FolderOpen,
  Hammer,
  KeyRound,
  Layers,
  LayoutGrid,
  Paintbrush,
  PencilLine,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useStudio } from "./store/StudioContext";
import type { StagePreset } from "./types";
import { TheaterPanel } from "./panels/TheaterPanel";
import { StripsGridPanel } from "./panels/StripsGridPanel";
import { StripForgePanel } from "./panels/StripForgePanel";
import { PixelEditorPanel } from "./panels/PixelEditorPanel";
import { OffsetsPanel } from "./panels/OffsetsPanel";
import { ActorRulesPanel } from "./panels/ActorRulesPanel";
import { WadInspectorPanel } from "./panels/WadInspectorPanel";

const LAYOUT_STORAGE_KEY = "spritejank_dockview_layout_v1";

const IRON_DOCKVIEW_THEME: DockviewTheme = {
  name: "iron",
  className: "dockview-theme-iron",
  gap: 2,
  dndOverlayMounting: "relative",
  dndPanelOverlay: "group",
};

interface PanelMeta {
  id: string;
  title: string;
  description: string;
}

const PANEL_CATALOG: PanelMeta[] = [
  { id: "theater", title: "35-Tic Theater", description: "Live 8-angle Doom tic preview" },
  { id: "strips", title: "Strip Contact Grid", description: "9 turnaround strips (A–IN)" },
  { id: "forge", title: "Strip Forge & Prompt", description: "PNG upload & Nano Banana generator" },
  { id: "pixel", title: "PLAYPAL Pixel Studio", description: "256-color indexed lump painter" },
  { id: "offsets", title: "Lumps & Offsets", description: "SLADE crosshair & 46-lump gallery" },
  { id: "actor", title: "Actor & ID24 Rules", description: "Engine target, parry & slicer config" },
  { id: "wad", title: "WAD & DeHackEd", description: "Exports, GAMECONF & PWAD directory" },
];

const PANEL_COMPONENTS: Record<string, React.FC<IDockviewPanelProps>> = {
  theater: () => <TheaterPanel />,
  strips: () => <StripsGridPanel />,
  forge: () => <StripForgePanel />,
  pixel: () => <PixelEditorPanel />,
  offsets: () => <OffsetsPanel />,
  actor: () => <ActorRulesPanel />,
  wad: () => <WadInspectorPanel />,
};

function getPanelTitle(id: string): string {
  return PANEL_CATALOG.find((p) => p.id === id)?.title ?? id;
}

export function App() {
  const {
    meta,
    project,
    slug,
    busy,
    statusMessage,
    isStaticMode,
    selectedStripId,
    setSelectedStripId,
    setSelectedLumpName,
    downloadLinks,
    activePreset,
    applyStagePreset,
    openOrFocusPanel,
    registerDockview,
    loadProject,
    createNewProject,
    renameProject,
    duplicateProject,
    deleteCurrentProject,
    importProjectFile,
    updateConfig,
    rebuildWad,
    getStoredGeminiKey,
    saveGeminiKey,
  } = useStudio();

  const dockApiRef = useRef<DockviewApi | null>(null);
  const suppressSaveRef = useRef(false);
  const [openPanelIds, setOpenPanelIds] = useState<string[]>([]);

  // Top-bar dropdown state ("file" | "panels" | "export" | null)
  const [openMenu, setOpenMenu] = useState<"file" | "panels" | "export" | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);

  // Dialog refs & form states
  const newModalRef = useRef<HTMLDialogElement | null>(null);
  const cloneRenameModalRef = useRef<HTMLDialogElement | null>(null);
  const deleteModalRef = useRef<HTMLDialogElement | null>(null);
  const keyModalRef = useRef<HTMLDialogElement | null>(null);

  const [cloneRenameState, setCloneRenameState] = useState<{
    mode: "rename" | "duplicate";
    slug: string;
    name: string;
  }>({
    mode: "rename",
    slug: "",
    name: "",
  });

  const [newForm, setNewForm] = useState({
    slug: "",
    name: "",
    engine_target: "id24",
    slot_key: "CUSTOM",
    custom_prefix: "SKWR",
    target_height: 72,
    character_description:
      "Gritty 1994 Doom II digitized clay-and-latex stop-motion miniature monster, battle-worn iron armor, dramatic top-left dungeon lighting, crisp pixel silhouette on neutral mid-grey background.",
  });

  const [apiKeyDraft, setApiKeyDraft] = useState("");

  // Close top menus on click outside or Escape
  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  const syncOpenPanelList = useCallback((api: DockviewApi) => {
    setOpenPanelIds(api.panels.map((p) => p.id));
  }, []);

  const buildPresetLayout = useCallback(
    (api: DockviewApi, preset: StagePreset) => {
      suppressSaveRef.current = true;
      try {
        api.clear();
        const totalW = Math.max(960, api.width || window.innerWidth);
        const totalH = Math.max(520, api.height || window.innerHeight - 88);

        if (preset === "strips") {
          const leftW = Math.round(totalW * 0.34);
          const midW = Math.round(totalW * 0.34);
          const rightW = Math.max(300, totalW - leftW - midW);

          const pStrips = api.addPanel({
            id: "strips",
            component: "strips",
            title: getPanelTitle("strips"),
          });
          const pForge = api.addPanel({
            id: "forge",
            component: "forge",
            title: getPanelTitle("forge"),
            position: { referencePanel: "strips", direction: "right" },
          });
          const pTheater = api.addPanel({
            id: "theater",
            component: "theater",
            title: getPanelTitle("theater"),
            position: { referencePanel: "forge", direction: "right" },
          });

          pStrips.group?.api.setSize({ width: leftW });
          pForge.group?.api.setSize({ width: midW });
          pTheater.group?.api.setSize({ width: rightW });
        } else if (preset === "paint") {
          const leftW = Math.round(totalW * 0.56);
          const rightW = Math.max(320, totalW - leftW);
          const topH = Math.round(totalH * 0.53);
          const botH = Math.max(220, totalH - topH);

          const pPixel = api.addPanel({
            id: "pixel",
            component: "pixel",
            title: getPanelTitle("pixel"),
          });
          const pTheater = api.addPanel({
            id: "theater",
            component: "theater",
            title: getPanelTitle("theater"),
            position: { referencePanel: "pixel", direction: "right" },
          });
          const pOffsets = api.addPanel({
            id: "offsets",
            component: "offsets",
            title: getPanelTitle("offsets"),
            position: { referencePanel: "theater", direction: "below" },
          });

          pPixel.group?.api.setSize({ width: leftW });
          pTheater.group?.api.setSize({ width: rightW, height: topH });
          pOffsets.group?.api.setSize({ height: botH });
        } else {
          const leftW = Math.round(totalW * 0.36);
          const midW = Math.round(totalW * 0.32);
          const rightW = Math.max(300, totalW - leftW - midW);

          const pActor = api.addPanel({
            id: "actor",
            component: "actor",
            title: getPanelTitle("actor"),
          });
          const pTheater = api.addPanel({
            id: "theater",
            component: "theater",
            title: getPanelTitle("theater"),
            position: { referencePanel: "actor", direction: "right" },
          });
          const pWad = api.addPanel({
            id: "wad",
            component: "wad",
            title: getPanelTitle("wad"),
            position: { referencePanel: "theater", direction: "right" },
          });

          pActor.group?.api.setSize({ width: leftW });
          pTheater.group?.api.setSize({ width: midW });
          pWad.group?.api.setSize({ width: rightW });
        }

        syncOpenPanelList(api);
        try {
          localStorage.setItem(
            LAYOUT_STORAGE_KEY,
            JSON.stringify({ preset, serialized: api.toJSON() })
          );
        } catch {
          // ignore storage quota errors
        }
      } finally {
        suppressSaveRef.current = false;
      }
    },
    [syncOpenPanelList]
  );

  const openOrFocusInDock = useCallback(
    (api: DockviewApi, panelId: string) => {
      const existing = api.getPanel(panelId);
      if (existing) {
        existing.api.setActive();
        return;
      }
      const anchor =
        (panelId === "forge" && api.getPanel("strips")) ||
        (panelId === "pixel" && api.getPanel("offsets")) ||
        api.activePanel ||
        api.panels[0];

      if (anchor) {
        const direction =
          panelId === "theater" || panelId === "wad"
            ? "right"
            : panelId === "offsets"
              ? "below"
              : "within";
        api.addPanel({
          id: panelId,
          component: panelId,
          title: getPanelTitle(panelId),
          position: { referencePanel: anchor.id, direction },
        });
      } else {
        api.addPanel({
          id: panelId,
          component: panelId,
          title: getPanelTitle(panelId),
        });
      }
      syncOpenPanelList(api);
    },
    [syncOpenPanelList]
  );

  const closePanelInDock = useCallback(
    (panelId: string) => {
      const api = dockApiRef.current;
      if (!api || api.totalPanels <= 1) return;
      const p = api.getPanel(panelId);
      if (p) {
        p.api.close();
        syncOpenPanelList(api);
      }
    },
    [syncOpenPanelList]
  );

  const onDockReady = useCallback(
    (event: DockviewReadyEvent) => {
      const api = event.api;
      dockApiRef.current = api;

      registerDockview(
        api,
        (preset: StagePreset) => buildPresetLayout(api, preset),
        (panelId: string) => openOrFocusInDock(api, panelId)
      );

      let restored = false;
      try {
        const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.serialized) {
            suppressSaveRef.current = true;
            api.fromJSON(parsed.serialized);
            suppressSaveRef.current = false;
            restored = api.totalPanels > 0;
          }
        }
      } catch {
        suppressSaveRef.current = false;
        restored = false;
      }

      if (!restored) {
        buildPresetLayout(api, "strips");
      } else {
        syncOpenPanelList(api);
      }

      api.onDidLayoutChange(() => {
        syncOpenPanelList(api);
        if (suppressSaveRef.current) return;
        try {
          localStorage.setItem(
            LAYOUT_STORAGE_KEY,
            JSON.stringify({ preset: "custom", serialized: api.toJSON() })
          );
        } catch {
          // ignore
        }
      });
    },
    [buildPresetLayout, openOrFocusInDock, registerDockview, syncOpenPanelList]
  );

  const openNewProjectModal = () => {
    setOpenMenu(null);
    newModalRef.current?.showModal();
  };

  const openCloneOrRenameModal = (mode: "rename" | "duplicate") => {
    setOpenMenu(null);
    const currName = project?.config.name || slug;
    setCloneRenameState({
      mode,
      slug: mode === "duplicate" ? `${slug}-copy` : slug,
      name: mode === "duplicate" ? `${currName} (Copy)` : currName,
    });
    cloneRenameModalRef.current?.showModal();
  };

  const openDeleteProjectModal = () => {
    setOpenMenu(null);
    deleteModalRef.current?.showModal();
  };

  const openApiKeyModal = () => {
    setOpenMenu(null);
    setApiKeyDraft(getStoredGeminiKey());
    keyModalRef.current?.showModal();
  };

  const handleStripPipClick = (stripId: string, forceOpenForge = false) => {
    setSelectedStripId(stripId);
    const api = dockApiRef.current;
    const forgeOpen = api?.getPanel("forge");
    if (forceOpenForge || forgeOpen) {
      openOrFocusPanel("forge");
      return;
    }
    // When in Paint & Align mode (forge closed), jump selected lump to the first lump of this strip
    const firstLump = project?.sprites.find((s) => s.strip_id === stripId);
    if (firstLump) {
      setSelectedLumpName(firstLump.lump_name);
    }
  };

  const genBadgeText = useMemo(() => {
    if (!meta) return "Checking API…";
    if (meta.generator.available) {
      return isStaticMode ? "Gemini Key Active" : `Nano Banana (${meta.generator.auth_source})`;
    }
    return isStaticMode ? "Set Gemini Key" : "Generator Offline";
  }, [meta, isStaticMode]);

  const effectiveEngine = project?.config.effective_engine ?? "id24";

  return (
    <div className="iron-console-shell">
      {/* Single-Row Top Iron Console Chrome */}
      <header className="console-topbar" ref={headerRef}>
        <div className="topbar-left">
          <div className="brand-lockup">
            <img
              src="./logo-64.png"
              width={24}
              height={24}
              alt="SpriteJank logo"
              className="pixelated brand-mark"
            />
            <span className="brand-wordmark">SpriteJank</span>
          </div>

          <select
            id="project-select"
            className="sj-select sj-select-sm mono-data"
            aria-label="Active monster project"
            value={slug}
            disabled={busy || !meta}
            onChange={(e) => loadProject(e.target.value)}
          >
            {(meta?.projects || [slug]).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {/* File Dropdown */}
          <div className="menu-anchor">
            <button
              type="button"
              className={`sj-btn sj-btn-sm ${openMenu === "file" ? "is-toggled" : ""}`}
              aria-haspopup="menu"
              aria-expanded={openMenu === "file"}
              onClick={() => setOpenMenu((m) => (m === "file" ? null : "file"))}
            >
              <span>File</span>
              <ChevronDown size={13} aria-hidden="true" />
            </button>
            {openMenu === "file" && (
              <div className="console-menu console-menu-wide" role="menu" aria-label="Project file actions">
                <button
                  type="button"
                  role="menuitem"
                  className="console-menu-item"
                  onClick={openNewProjectModal}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>New Monster Project…</span>
                </button>

                <button
                  type="button"
                  id="btn-duplicate-project"
                  role="menuitem"
                  className="console-menu-item"
                  disabled={busy || !project}
                  onClick={() => openCloneOrRenameModal("duplicate")}
                >
                  <CopyPlus size={14} aria-hidden="true" />
                  <span>Duplicate Project…</span>
                </button>

                <button
                  type="button"
                  id="btn-rename-project"
                  role="menuitem"
                  className="console-menu-item"
                  disabled={busy || !project}
                  onClick={() => openCloneOrRenameModal("rename")}
                >
                  <PencilLine size={14} aria-hidden="true" />
                  <span>Rename Project…</span>
                </button>

                <button
                  type="button"
                  id="btn-delete-project"
                  role="menuitem"
                  className="console-menu-item menu-item-danger"
                  disabled={busy || !project}
                  onClick={openDeleteProjectModal}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Delete Project…</span>
                </button>

                <div className="console-menu-sep" role="separator" />

                <a
                  id="btn-save-project"
                  role="menuitem"
                  className="console-menu-item"
                  href={downloadLinks.save_project.href}
                  download={downloadLinks.save_project.filename}
                  onClick={() => setOpenMenu(null)}
                >
                  <FileArchive size={14} aria-hidden="true" />
                  <span>Save Full Project (.spritejank.zip)</span>
                </a>

                <a
                  id="btn-save-compact"
                  role="menuitem"
                  className="console-menu-item"
                  href={downloadLinks.save_project_compact.href}
                  download={downloadLinks.save_project_compact.filename}
                  title="Exports config + 46 PLAYPAL sprites + pixel edits (~200 KB), omitting raw 2K turnaround sheets"
                  onClick={() => setOpenMenu(null)}
                >
                  <FileArchive size={14} aria-hidden="true" />
                  <span>Save Compact Project (No 2K Sheets)</span>
                </a>

                <label role="menuitem" className="console-menu-item file-btn-label">
                  <FolderOpen size={14} aria-hidden="true" />
                  <span>Load Project (.zip / .json)…</span>
                  <input
                    id="load-project-input"
                    type="file"
                    accept=".zip,.json,application/zip,application/json"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      setOpenMenu(null);
                      if (f) importProjectFile(f);
                    }}
                  />
                </label>

                <div className="console-menu-sep" role="separator" />

                <button
                  type="button"
                  id="btn-rebuild-wad"
                  role="menuitem"
                  className="console-menu-item"
                  disabled={busy}
                  onClick={() => {
                    setOpenMenu(null);
                    rebuildWad();
                  }}
                >
                  <Hammer size={14} aria-hidden="true" />
                  <span>Slice &amp; Rebuild WADs</span>
                </button>

                {isStaticMode && (
                  <>
                    <div className="console-menu-sep" role="separator" />
                    <button
                      type="button"
                      id="btn-api-key"
                      role="menuitem"
                      className="console-menu-item"
                      onClick={openApiKeyModal}
                    >
                      <KeyRound size={14} aria-hidden="true" />
                      <span>Browser Gemini API Key…</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Panels Menu (Summon / Focus / Close any Tiling Window) */}
          <div className="menu-anchor">
            <button
              type="button"
              className={`sj-btn sj-btn-sm ${openMenu === "panels" ? "is-toggled" : ""}`}
              aria-haspopup="menu"
              aria-expanded={openMenu === "panels"}
              onClick={() => setOpenMenu((m) => (m === "panels" ? null : "panels"))}
            >
              <Columns3 size={13} aria-hidden="true" />
              <span>Panels</span>
              <ChevronDown size={13} aria-hidden="true" />
            </button>
            {openMenu === "panels" && (
              <div className="console-menu console-menu-wide" role="menu" aria-label="Tiling panels">
                {PANEL_CATALOG.map((pm) => {
                  const isOpen = openPanelIds.includes(pm.id);
                  return (
                    <div key={pm.id} className="panel-menu-row">
                      <button
                        type="button"
                        role="menuitem"
                        className="console-menu-item panel-menu-main"
                        onClick={() => {
                          openOrFocusPanel(pm.id);
                          setOpenMenu(null);
                        }}
                      >
                        <span className={`menu-check-slot ${isOpen ? "is-open" : ""}`}>
                          {isOpen && <Check size={13} aria-hidden="true" />}
                        </span>
                        <span className="panel-menu-text">
                          <strong>{pm.title}</strong>
                          <small>{pm.description}</small>
                        </span>
                      </button>
                      {isOpen && openPanelIds.length > 1 && (
                        <button
                          type="button"
                          className="panel-menu-close"
                          aria-label={`Close ${pm.title} tile`}
                          title="Close tile"
                          onClick={() => closePanelInDock(pm.id)}
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <div className="console-menu-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="console-menu-item"
                  onClick={() => {
                    const target: StagePreset =
                      activePreset === "custom" ? "strips" : activePreset;
                    applyStagePreset(target);
                    setOpenMenu(null);
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Reset Tiling Layout</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Center: Guided 1 → 2 → 3 Tiling Stage Presets (Direction B) */}
        <nav className="stage-preset-bar" aria-label="Guided tiling workspace stages">
          <button
            type="button"
            id="preset-strips"
            className={`stage-step-btn ${activePreset === "strips" ? "is-active" : ""}`}
            onClick={() => applyStagePreset("strips")}
          >
            <LayoutGrid size={13} aria-hidden="true" />
            <span>1 · Strips</span>
          </button>
          <button
            type="button"
            id="preset-paint"
            className={`stage-step-btn ${activePreset === "paint" ? "is-active" : ""}`}
            onClick={() => applyStagePreset("paint")}
          >
            <Paintbrush size={13} aria-hidden="true" />
            <span>2 · Paint &amp; Align</span>
          </button>
          <button
            type="button"
            id="preset-export"
            className={`stage-step-btn ${activePreset === "export" ? "is-active" : ""}`}
            onClick={() => applyStagePreset("export")}
          >
            <Sliders size={13} aria-hidden="true" />
            <span>3 · Actor &amp; Export</span>
          </button>
        </nav>

        {/* Right: Engine Target Switcher + Primary Split Export WAD Action */}
        <div className="topbar-right">
          <select
            id="quick-engine-select"
            className="sj-select sj-select-sm"
            aria-label="Target Doom II engine"
            value={effectiveEngine}
            disabled={busy || !project}
            onChange={(e) => {
              const nextEng = e.target.value as "vanilla" | "id24";
              const patch: { engine_target: "vanilla" | "id24"; slot_key?: string } = {
                engine_target: nextEng,
              };
              if (nextEng === "vanilla" && project?.config.effective_slot === "CUSTOM") {
                patch.slot_key = "SKEL";
              }
              updateConfig(patch);
            }}
          >
            <option value="id24">DOOM + DOOM II (ID24)</option>
            <option value="vanilla">Vanilla DOS v1.666</option>
          </select>

          <div className="split-export-group menu-anchor">
            <a
              id="dl-test-wad"
              className="sj-btn sj-btn-primary sj-btn-sm split-main-btn"
              href={downloadLinks.test_wad.href}
              download={downloadLinks.test_wad.filename}
              title="Download playable MAP01 Test Arena PWAD for the active engine target"
            >
              <Download size={13} aria-hidden="true" />
              <span>Export Test .WAD</span>
            </a>
            <button
              type="button"
              className={`sj-btn sj-btn-primary sj-btn-sm split-caret-btn ${
                openMenu === "export" ? "is-toggled" : ""
              }`}
              aria-label="More WAD and bundle export formats"
              aria-haspopup="menu"
              aria-expanded={openMenu === "export"}
              onClick={() => setOpenMenu((m) => (m === "export" ? null : "export"))}
            >
              <ChevronDown size={13} aria-hidden="true" />
            </button>

            {openMenu === "export" && (
              <div
                className="console-menu console-menu-right"
                role="menu"
                aria-label="Export WAD and DeHackEd artifacts"
              >
                <a
                  role="menuitem"
                  className="console-menu-item"
                  href={downloadLinks.id24_test_wad.href}
                  download={downloadLinks.id24_test_wad.filename}
                  onClick={() => setOpenMenu(null)}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>DOOM + DOOM II (ID24) Test .WAD</span>
                </a>
                <a
                  role="menuitem"
                  className="console-menu-item"
                  href={downloadLinks.vanilla_test_wad.href}
                  download={downloadLinks.vanilla_test_wad.filename}
                  onClick={() => setOpenMenu(null)}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>Vanilla DOS v1.666 Test .WAD</span>
                </a>
                <a
                  role="menuitem"
                  className="console-menu-item"
                  href={downloadLinks.zip.href}
                  download={downloadLinks.zip.filename}
                  onClick={() => setOpenMenu(null)}
                >
                  <FileArchive size={14} aria-hidden="true" />
                  <span>Dual-Engine .ZIP Bundle</span>
                </a>
                <div className="console-menu-sep" role="separator" />
                <a
                  role="menuitem"
                  className="console-menu-item"
                  href={downloadLinks.wad.href}
                  download={downloadLinks.wad.filename}
                  onClick={() => setOpenMenu(null)}
                >
                  <Layers size={14} aria-hidden="true" />
                  <span>Sprites-Only .WAD</span>
                </a>
                <a
                  role="menuitem"
                  className="console-menu-item"
                  href={downloadLinks.deh.href}
                  download={downloadLinks.deh.filename}
                  onClick={() => setOpenMenu(null)}
                >
                  <Cpu size={14} aria-hidden="true" />
                  <span>Standalone .DEH Patch</span>
                </a>
                <a
                  role="menuitem"
                  className="console-menu-item"
                  href={downloadLinks.gameconf.href}
                  download={downloadLinks.gameconf.filename}
                  onClick={() => setOpenMenu(null)}
                >
                  <Cpu size={14} aria-hidden="true" />
                  <span>ID24 GAMECONF.json</span>
                </a>
                <a
                  role="menuitem"
                  className="console-menu-item"
                  href={downloadLinks.playpal_gpl.href}
                  download={downloadLinks.playpal_gpl.filename}
                  onClick={() => setOpenMenu(null)}
                >
                  <Paintbrush size={14} aria-hidden="true" />
                  <span>Doom II PLAYPAL (.GPL)</span>
                </a>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Center Dockview Tiling Workspace */}
      <main className="dockview-host" aria-label="Dockview tiling sprite workspace">
        <DockviewReact
          theme={IRON_DOCKVIEW_THEME}
          components={PANEL_COMPONENTS}
          onReady={onDockReady}
          singleTabMode="default"
          disableFloatingGroups={false}
        />
      </main>

      {/* Bottom Persistent STBAR Filmstrip & Telemetry Dock (Direction C) */}
      <footer className="stbar-dock" aria-label="Turnaround strip filmstrip and compiler status">
        <div className="stbar-strips" role="group" aria-label="Turnaround strip quick selector">
          {(project?.strips || []).map((st) => {
            const isSel = st.id === selectedStripId;
            return (
              <button
                key={st.id}
                type="button"
                className={`stbar-pip mono-data ${isSel ? "is-selected" : ""} ${
                  st.exists ? "is-ready" : "is-empty"
                }`}
                title={`${st.title} (${st.exists ? "Ready" : "Empty"}) — Click to select, double-click for Strip Forge`}
                onClick={() => handleStripPipClick(st.id, false)}
                onDoubleClick={() => handleStripPipClick(st.id, true)}
              >
                <span className="pip-led" aria-hidden="true" />
                <span>{st.id}</span>
              </button>
            );
          })}
        </div>

        <div className="stbar-status" role="status" aria-live="polite">
          {busy && <span className="busy-pulse" aria-hidden="true" />}
          <span id="status-message" className="stbar-status-text">
            {statusMessage}
          </span>
        </div>

        <div className="stbar-telemetry">
          {project && (
            <span className="telemetry-tag mono-data">
              {project.config.effective_engine === "id24" ? "ID24" : "v1.666"} ·{" "}
              {project.config.effective_prefix}
            </span>
          )}
          <span id="lump-counter-pill" className="telemetry-tag mono-data">
            {project ? `${project.sprites.length} / 46 LUMPS` : "0 / 46 LUMPS"}
          </span>
          {isStaticMode ? (
            <button
              type="button"
              id="gen-status-pill"
              className={`telemetry-tag telemetry-btn ${
                meta?.generator.available ? "is-online" : ""
              }`}
              onClick={openApiKeyModal}
              title="Configure session-only Gemini API key for browser Nano Banana generation"
            >
              <Sparkles size={11} aria-hidden="true" />
              <span>{genBadgeText}</span>
            </button>
          ) : (
            <span
              id="gen-status-pill"
              className={`telemetry-tag ${meta?.generator.available ? "is-online" : ""}`}
            >
              {genBadgeText}
            </span>
          )}
        </div>
      </footer>

      {/* Native <dialog>: Create New Monster Project */}
      <dialog
        ref={newModalRef}
        id="new-project-dialog"
        className="iron-dialog"
        closedby="any"
        onClick={(e) => {
          if (e.target === newModalRef.current) newModalRef.current?.close();
        }}
      >
        <form
          className="dialog-surface"
          onSubmit={async (e) => {
            e.preventDefault();
            const cleanSlug = newForm.slug
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, "-");
            if (!cleanSlug) return;
            await createNewProject({
              ...newForm,
              slug: cleanSlug,
              name: newForm.name.trim() || cleanSlug,
              custom_prefix: newForm.custom_prefix.trim().toUpperCase().slice(0, 4) || "SKWR",
            });
            newModalRef.current?.close();
          }}
        >
          <div className="dialog-head">
            <h3>Create New Doom II Monster</h3>
            <button
              type="button"
              className="sj-btn sj-btn-ghost sj-btn-xs"
              aria-label="Close dialog"
              onClick={() => newModalRef.current?.close()}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="dialog-body">
            <div className="two-col-fields">
              <label className="sj-field">
                <span>Project Slug</span>
                <input
                  type="text"
                  className="sj-input mono-data"
                  placeholder="cyber-knight"
                  value={newForm.slug}
                  onChange={(e) => setNewForm((f) => ({ ...f, slug: e.target.value }))}
                  required
                />
              </label>
              <label className="sj-field">
                <span>Display Name</span>
                <input
                  type="text"
                  className="sj-input"
                  placeholder="Cyber Hell Knight"
                  value={newForm.name}
                  onChange={(e) => setNewForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
              </label>
            </div>

            <div className="two-col-fields">
              <label className="sj-field">
                <span>Engine Target</span>
                <select
                  className="sj-select"
                  value={newForm.engine_target}
                  onChange={(e) => {
                    const eng = e.target.value;
                    setNewForm((f) => ({
                      ...f,
                      engine_target: eng,
                      slot_key: eng === "vanilla" && f.slot_key === "CUSTOM" ? "SKEL" : f.slot_key,
                    }));
                  }}
                >
                  <option value="id24">DOOM + DOOM II (Commercial ID24)</option>
                  <option value="vanilla">Original DOS v1.666 (Vanilla)</option>
                </select>
              </label>
              <label className="sj-field">
                <span>Actor Slot</span>
                <select
                  className="sj-select"
                  value={newForm.slot_key}
                  onChange={(e) => setNewForm((f) => ({ ...f, slot_key: e.target.value }))}
                >
                  {meta &&
                    Object.entries(meta.presets).map(([k, p]) => (
                      <option
                        key={k}
                        value={k}
                        disabled={newForm.engine_target !== "id24" && p.id24_only}
                      >
                        {p.label}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            <div className="two-col-fields">
              <label className="sj-field">
                <span>Custom 4-Char Prefix (ID24)</span>
                <input
                  type="text"
                  maxLength={4}
                  className="sj-input mono-data"
                  value={newForm.custom_prefix}
                  disabled={!(newForm.engine_target === "id24" && newForm.slot_key === "CUSTOM")}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, custom_prefix: e.target.value.toUpperCase() }))
                  }
                />
              </label>
              <label className="sj-field">
                <span>Target Height (px)</span>
                <input
                  type="number"
                  min={32}
                  max={180}
                  className="sj-input mono-data"
                  value={newForm.target_height}
                  onChange={(e) =>
                    setNewForm((f) => ({ ...f, target_height: Number(e.target.value) }))
                  }
                />
              </label>
            </div>

            <label className="sj-field">
              <span>Character Visual Prompt Seed</span>
              <textarea
                className="sj-textarea"
                rows={3}
                value={newForm.character_description}
                onChange={(e) =>
                  setNewForm((f) => ({ ...f, character_description: e.target.value }))
                }
              />
            </label>
          </div>

          <div className="dialog-foot">
            <button
              type="button"
              className="sj-btn sj-btn-ghost"
              onClick={() => newModalRef.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className="sj-btn sj-btn-primary" disabled={busy}>
              <Plus size={14} aria-hidden="true" />
              <span>Create Monster</span>
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Rename or Duplicate Current Project */}
      <dialog
        ref={cloneRenameModalRef}
        id="clone-rename-dialog"
        className="iron-dialog"
        closedby="any"
        onClick={(e) => {
          if (e.target === cloneRenameModalRef.current) cloneRenameModalRef.current?.close();
        }}
      >
        <form
          className="dialog-surface"
          onSubmit={async (e) => {
            e.preventDefault();
            const cleanTarget = cloneRenameState.slug
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]+/g, "-")
              .replace(/^-+|-+$/g, "");
            if (!cleanTarget) return;
            const ok =
              cloneRenameState.mode === "duplicate"
                ? await duplicateProject(cleanTarget, cloneRenameState.name.trim())
                : await renameProject(cleanTarget, cloneRenameState.name.trim());
            if (ok) cloneRenameModalRef.current?.close();
          }}
        >
          <div className="dialog-head">
            <h3>
              {cloneRenameState.mode === "duplicate"
                ? `Duplicate "${slug}"`
                : `Rename "${slug}"`}
            </h3>
            <button
              type="button"
              className="sj-btn sj-btn-ghost sj-btn-xs"
              aria-label="Close dialog"
              onClick={() => cloneRenameModalRef.current?.close()}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="dialog-body">
            <label className="sj-field">
              <span>Target Project Slug</span>
              <input
                type="text"
                className="sj-input mono-data"
                value={cloneRenameState.slug}
                onChange={(e) =>
                  setCloneRenameState((s) => ({ ...s, slug: e.target.value }))
                }
                required
              />
            </label>
            <label className="sj-field">
              <span>Monster Display Name</span>
              <input
                type="text"
                className="sj-input"
                value={cloneRenameState.name}
                onChange={(e) =>
                  setCloneRenameState((s) => ({ ...s, name: e.target.value }))
                }
                required
              />
            </label>
          </div>

          <div className="dialog-foot">
            <button
              type="button"
              className="sj-btn sj-btn-ghost"
              onClick={() => cloneRenameModalRef.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className="sj-btn sj-btn-primary" disabled={busy}>
              {cloneRenameState.mode === "duplicate" ? (
                <>
                  <CopyPlus size={14} aria-hidden="true" />
                  <span>Duplicate Project</span>
                </>
              ) : (
                <>
                  <Check size={14} aria-hidden="true" />
                  <span>Save Name &amp; Slug</span>
                </>
              )}
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Confirm Delete Current Project */}
      <dialog
        ref={deleteModalRef}
        id="delete-project-dialog"
        className="iron-dialog"
        closedby="any"
        onClick={(e) => {
          if (e.target === deleteModalRef.current) deleteModalRef.current?.close();
        }}
      >
        <form
          className="dialog-surface"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await deleteCurrentProject();
            if (ok) deleteModalRef.current?.close();
          }}
        >
          <div className="dialog-head">
            <h3>Delete Project &ldquo;{slug}&rdquo;?</h3>
            <button
              type="button"
              className="sj-btn sj-btn-ghost sj-btn-xs"
              aria-label="Close dialog"
              onClick={() => deleteModalRef.current?.close()}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="dialog-body">
            <p className="muted-text">
              This permanently deletes <strong className="mono-data">{slug}</strong> (
              {project?.sprites.length ?? 0} sliced lumps, sheets, pixel edits, and compiled WADs).
              Export a <code className="mono-data">.spritejank.zip</code> backup first if you want
              to keep a copy.
            </p>
          </div>

          <div className="dialog-foot">
            <button
              type="button"
              className="sj-btn sj-btn-ghost"
              onClick={() => deleteModalRef.current?.close()}
            >
              Cancel
            </button>
            <button type="submit" className="sj-btn sj-btn-danger" disabled={busy}>
              <Trash2 size={14} aria-hidden="true" />
              <span>Delete Project</span>
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Browser Session Gemini API Key (GitHub Pages Static Mode) */}
      <dialog
        ref={keyModalRef}
        id="api-key-dialog"
        className="iron-dialog"
        closedby="any"
        onClick={(e) => {
          if (e.target === keyModalRef.current) keyModalRef.current?.close();
        }}
      >
        <form
          className="dialog-surface"
          onSubmit={async (e) => {
            e.preventDefault();
            await saveGeminiKey(apiKeyDraft);
            keyModalRef.current?.close();
          }}
        >
          <div className="dialog-head">
            <h3>Browser Gemini API Key (Session Only)</h3>
            <button
              type="button"
              className="sj-btn sj-btn-ghost sj-btn-xs"
              aria-label="Close dialog"
              onClick={() => keyModalRef.current?.close()}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="dialog-body">
            <p className="muted-text">
              Sprite slicing, PLAYPAL quantization, pixel painting, and Vanilla/ID24 WAD compilation
              run 100% locally in your browser without any key. Optionally enter a Gemini API key to
              call Nano Banana strip generation directly from this browser tab (stored only in{" "}
              <code className="mono-data">sessionStorage</code> and cleared when the tab closes).
            </p>
            <label className="sj-field">
              <span>Gemini API Key</span>
              <input
                type="password"
                autoComplete="off"
                className="sj-input mono-data"
                placeholder="AIza..."
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
              />
            </label>
          </div>

          <div className="dialog-foot">
            <button
              type="button"
              className="sj-btn sj-btn-ghost"
              onClick={async () => {
                setApiKeyDraft("");
                await saveGeminiKey("");
                keyModalRef.current?.close();
              }}
            >
              Clear Key
            </button>
            <button type="submit" className="sj-btn sj-btn-primary">
              <Check size={14} aria-hidden="true" />
              <span>Save Session Key</span>
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
