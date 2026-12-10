import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { DockviewApi } from "dockview";
import type {
  AnimKey,
  BackdropMode,
  DownloadLinks,
  ProjectConfig,
  ProjectState,
  SpriteLumpMeta,
  StagePreset,
  StudioMeta,
} from "../types";

export const ANIM_TIMELINES: Record<AnimKey, Array<{ frame: string; tics: number }>> = {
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

export function resolveLumpForFrameAndAngle(prefix: string, frame: string, angle: number) {
  const f = frame.toUpperCase();
  if ("IJKLMN".includes(f)) {
    return { lumpName: `${prefix}${f}0`, mirrored: false };
  }
  const map: Record<number, { suffix: string; mirrored: boolean }> = {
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

export interface StudioContextValue {
  ready: boolean;
  busy: boolean;
  statusMessage: string;
  setStatusMessage: (msg: string) => void;
  isStaticMode: boolean;
  meta: StudioMeta | null;
  slug: string;
  project: ProjectState | null;
  selectedStripId: string;
  setSelectedStripId: (id: string) => void;
  selectedLumpName: string | null;
  setSelectedLumpName: (lump: string) => void;
  imageVersion: number;
  getSpriteImg: (lumpName: string) => HTMLImageElement | undefined;
  getSpriteUrl: (pngFilename: string) => string;
  getSheetUrl: (stripId: string) => string;
  downloadLinks: DownloadLinks;

  // Theater state
  animKey: AnimKey;
  setAnimKey: (k: AnimKey) => void;
  playing: boolean;
  setPlaying: (v: boolean | ((p: boolean) => boolean)) => void;
  angle: number;
  setAngle: (a: number) => void;
  autoOrbit: boolean;
  setAutoOrbit: (v: boolean) => void;
  showCrosshair: boolean;
  setShowCrosshair: (v: boolean) => void;
  zoom: number;
  setZoom: (z: number) => void;
  speedScale: number;
  setSpeedScale: (s: number) => void;
  backdrop: BackdropMode;
  setBackdrop: (b: BackdropMode) => void;
  stepSignal: number;
  triggerStepFrame: () => void;

  // Layout / Dockview
  activePreset: StagePreset | "custom";
  applyStagePreset: (preset: StagePreset) => void;
  openOrFocusPanel: (panelId: string) => void;
  registerDockview: (api: DockviewApi, applyFn: (preset: StagePreset) => void, openFn: (id: string) => void) => void;

  // Mutations
  loadProject: (targetSlug: string) => Promise<void>;
  createNewProject: (payload: {
    slug: string;
    name: string;
    engine_target: string;
    slot_key: string;
    custom_prefix: string;
    target_height: number;
    character_description: string;
  }) => Promise<void>;
  renameProject: (newSlug: string, newName?: string) => Promise<boolean>;
  duplicateProject: (newSlug: string, newName?: string) => Promise<boolean>;
  deleteCurrentProject: () => Promise<boolean>;
  importProjectFile: (file: File) => Promise<void>;
  updateConfig: (patch: Partial<ProjectConfig>) => Promise<void>;
  saveStripPromptOverride: (stripId: string, promptText: string) => Promise<void>;
  uploadStripPng: (stripId: string, file: File) => Promise<void>;
  generateStrip: (stripId: string, opts: { promptOverride?: string; model?: string; imageSize?: string }) => Promise<void>;
  generateMissingStrips: (opts: { model?: string; imageSize?: string }) => Promise<void>;
  rebuildWad: () => Promise<void>;
  saveLumpOffset: (lumpName: string, leftOffset: number, topOffset: number) => Promise<void>;
  saveLumpPixels: (lumpName: string, pngDataUrl: string, leftOffset: number, topOffset: number) => Promise<void>;
  revertLumpPixels: (lumpName: string) => Promise<void>;
  getStoredGeminiKey: () => string;
  saveGeminiKey: (key: string) => Promise<void>;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error("useStudio must be used inside StudioProvider");
  return ctx;
}

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Initializing SpriteJank Studio…");
  const [isStaticMode, setIsStaticMode] = useState(false);
  const [meta, setMeta] = useState<StudioMeta | null>(null);
  const [slug, setSlug] = useState("skele");
  const [project, setProject] = useState<ProjectState | null>(null);
  const [selectedStripId, setSelectedStripId] = useState("A");
  const [selectedLumpName, setSelectedLumpName] = useState<string | null>(null);
  const [cacheBust, setCacheBust] = useState(() => Date.now());
  const [imageVersion, setImageVersion] = useState(0);

  // Theater state
  const [animKey, setAnimKey] = useState<AnimKey>("walk");
  const [playing, setPlaying] = useState(true);
  const [angle, setAngle] = useState(1);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [showCrosshair, setShowCrosshair] = useState(true);
  const [zoom, setZoom] = useState(4);
  const [speedScale, setSpeedScale] = useState(1.0);
  const [backdrop, setBackdrop] = useState<BackdropMode>("dungeon");
  const [stepSignal, setStepSignal] = useState(0);

  // Tiling layout state
  const [activePreset, setActivePreset] = useState<StagePreset | "custom">("strips");
  const dockRef = useRef<{
    api: DockviewApi | null;
    applyFn: ((p: StagePreset) => void) | null;
    openFn: ((id: string) => void) | null;
  }>({ api: null, applyFn: null, openFn: null });

  // Client-side engine refs
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const browserBackendRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const browserClassRef = useRef<any>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const apiJson = useCallback(async (url: string, options: RequestInit = {}) => {
    if (browserBackendRef.current) {
      return browserBackendRef.current.handleApiJson(url, options);
    }
    const res = await fetch(url, options);
    if (!res.ok) {
      let detail = `${res.status} ${res.statusText}`;
      try {
        const body = await res.json();
        if (body.detail) detail = body.detail;
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    return res.json();
  }, []);

  const resolveSpriteUrl = useCallback(
    (pngFilename: string, targetSlug: string, bust: number) => {
      if (browserBackendRef.current) {
        return browserBackendRef.current.getSpriteBlobUrl(targetSlug, pngFilename);
      }
      return `/api/projects/${encodeURIComponent(targetSlug)}/sprites/${encodeURIComponent(pngFilename)}?v=${bust}`;
    },
    []
  );

  const getSpriteUrl = useCallback(
    (pngFilename: string, targetSlug?: string, bust?: number) =>
      resolveSpriteUrl(pngFilename, targetSlug ?? slug, bust ?? cacheBust),
    [resolveSpriteUrl, slug, cacheBust]
  );

  const getSheetUrl = useCallback(
    (stripId: string) => {
      if (browserBackendRef.current) {
        return browserBackendRef.current.getSheetBlobUrl(slug, stripId);
      }
      return `/api/projects/${encodeURIComponent(slug)}/sheets/${encodeURIComponent(stripId)}.png?v=${cacheBust}`;
    },
    [slug, cacheBust]
  );

  const preloadSprites = useCallback(
    async (proj: ProjectState, targetSlug: string, bust: number) => {
      const nextMap = new Map<string, HTMLImageElement>();
      await Promise.all(
        proj.sprites.map(
          (sp: SpriteLumpMeta) =>
            new Promise<void>((resolve) => {
              const img = new Image();
              img.onload = () => {
                nextMap.set(sp.lump_name, img);
                resolve();
              };
              img.onerror = () => resolve();
              img.src = resolveSpriteUrl(sp.png_filename, targetSlug, bust);
            })
        )
      );
      imageCacheRef.current = nextMap;
      setImageVersion((v) => v + 1);
    },
    [resolveSpriteUrl]
  );

  const commitProjectResponse = useCallback(
    async (nextProj: ProjectState, targetSlug?: string) => {
      const s = targetSlug ?? nextProj.config.slug;
      const nextBust = Date.now();
      try {
        localStorage.setItem("spritejank_active_project", s);
      } catch {
        // ignore storage restrictions
      }
      await preloadSprites(nextProj, s, nextBust);
      // Commit slug, cacheBust, project, and selectedLumpName synchronously after preload so UI never tears
      setSlug(s);
      setCacheBust(nextBust);
      setProject(nextProj);
      setSelectedLumpName((prev) => {
        if (prev && nextProj.sprites.some((sp) => sp.lump_name === prev)) return prev;
        return nextProj.sprites[0]?.lump_name ?? null;
      });
    },
    [preloadSprites]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const forceStatic = new URLSearchParams(window.location.search).get("static") === "1";
        let useStatic = forceStatic;
        let fetchedMeta: StudioMeta | null = null;

        if (!useStatic) {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const probe = await fetch("./api/meta", { headers: { Accept: "application/json" } });
              const ctype = probe.headers.get("content-type") || "";
              if (probe.ok && ctype.includes("application/json")) {
                fetchedMeta = await probe.json();
              } else {
                useStatic = true;
              }
              break;
            } catch {
              if (attempt === 0) {
                await new Promise((r) => setTimeout(r, 200));
              } else {
                useStatic = true;
              }
            }
          }
        }

        if (useStatic) {
          const mod = await import("../engine/browser-engine.js");
          const backend = new mod.BrowserSpriteJankBackend();
          await backend.init();
          browserBackendRef.current = backend;
          browserClassRef.current = mod.BrowserSpriteJankBackend;
          setIsStaticMode(true);
          fetchedMeta = (await backend.handleApiJson("/api/meta")) as StudioMeta;
        }

        if (cancelled || !fetchedMeta) return;
        setMeta(fetchedMeta);
        let savedSlug = "";
        try {
          savedSlug = localStorage.getItem("spritejank_active_project") || "";
        } catch {
          // ignore
        }
        const initialSlug =
          savedSlug && fetchedMeta.projects.includes(savedSlug)
            ? savedSlug
            : fetchedMeta.projects.includes("skele")
              ? "skele"
              : fetchedMeta.projects[0] || "skele";
        const initialProj: ProjectState = await (browserBackendRef.current
          ? browserBackendRef.current.handleApiJson(`/api/projects/${encodeURIComponent(initialSlug)}`)
          : (await fetch(`/api/projects/${encodeURIComponent(initialSlug)}`)).json());
        if (cancelled) return;
        await commitProjectResponse(initialProj, initialSlug);
        setReady(true);
        setStatusMessage(
          `Loaded "${initialProj.config.name}" (${initialProj.sprites.length}/46 PLAYPAL lumps).`
        );
      } catch (err) {
        if (!cancelled) {
          setStatusMessage(`Startup error: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Run strictly once on initial studio mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadProject = useCallback(
    async (targetSlug: string) => {
      setBusy(true);
      setStatusMessage(`Loading project "${targetSlug}"…`);
      try {
        const nextProj = await apiJson(`/api/projects/${encodeURIComponent(targetSlug)}`);
        await commitProjectResponse(nextProj, targetSlug);
        setStatusMessage(
          `Loaded "${nextProj.config.name}" (${nextProj.sprites.length}/46 PLAYPAL lumps).`
        );
      } catch (err) {
        setStatusMessage(`Load failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse]
  );

  const createNewProject = useCallback(
    async (payload: {
      slug: string;
      name: string;
      engine_target: string;
      slot_key: string;
      custom_prefix: string;
      target_height: number;
      character_description: string;
    }) => {
      setBusy(true);
      setStatusMessage(`Creating project "${payload.slug}"…`);
      try {
        const created: ProjectState = await apiJson("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const nextMeta: StudioMeta = await apiJson("/api/meta");
        setMeta(nextMeta);
        await commitProjectResponse(created, created.config.slug);
        setStatusMessage(`Created new monster project "${created.config.name}".`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse]
  );

  const renameProject = useCallback(
    async (newSlug: string, newName?: string) => {
      setBusy(true);
      setStatusMessage(`Renaming project "${slug}" → "${newSlug}"…`);
      try {
        const res = await apiJson(`/api/projects/${encodeURIComponent(slug)}/rename`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ new_slug: newSlug, new_name: newName }),
        });
        setMeta((prev) => (prev ? { ...prev, projects: res.projects } : prev));
        await commitProjectResponse(res.project, res.slug);
        setStatusMessage(`Renamed project to "${res.project.config.name}" (${res.slug}).`);
        return true;
      } catch (err) {
        setStatusMessage(`Rename failed: ${err instanceof Error ? err.message : String(err)}`);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, slug]
  );

  const duplicateProject = useCallback(
    async (newSlug: string, newName?: string) => {
      setBusy(true);
      setStatusMessage(`Duplicating "${slug}" → "${newSlug}"…`);
      try {
        const res = await apiJson(`/api/projects/${encodeURIComponent(slug)}/duplicate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ new_slug: newSlug, new_name: newName }),
        });
        setMeta((prev) => (prev ? { ...prev, projects: res.projects } : prev));
        await commitProjectResponse(res.project, res.slug);
        setStatusMessage(`Duplicated project as "${res.project.config.name}" (${res.slug}).`);
        return true;
      } catch (err) {
        setStatusMessage(`Duplicate failed: ${err instanceof Error ? err.message : String(err)}`);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, slug]
  );

  const deleteCurrentProject = useCallback(async () => {
    setBusy(true);
    setStatusMessage(`Deleting project "${slug}"…`);
    try {
      const res = await apiJson(`/api/projects/${encodeURIComponent(slug)}`, {
        method: "DELETE",
      });
      setMeta((prev) => (prev ? { ...prev, projects: res.projects } : prev));
      await commitProjectResponse(res.project, res.next_slug);
      setStatusMessage(`Deleted "${res.deleted_slug}". Active project: "${res.next_slug}".`);
      return true;
    } catch (err) {
      setStatusMessage(`Delete failed: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    } finally {
      setBusy(false);
    }
  }, [apiJson, commitProjectResponse, slug]);

  const saveStripPromptOverride = useCallback(
    async (stripId: string, promptText: string) => {
      setBusy(true);
      try {
        const trimmed = promptText.trim();
        const nextProj = await apiJson(`/api/projects/${encodeURIComponent(slug)}/config`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt_overrides: { [stripId]: trimmed } }),
        });
        await commitProjectResponse(nextProj, slug);
        setStatusMessage(
          trimmed
            ? `Saved custom prompt override for Strip ${stripId}.`
            : `Reset Strip ${stripId} prompt to default character + pose template.`
        );
      } catch (err) {
        setStatusMessage(`Prompt save failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, slug]
  );

  const importProjectFile = useCallback(
    async (file: File) => {
      setBusy(true);
      setStatusMessage(`Importing project file "${file.name}"…`);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await apiJson("/api/projects/load", { method: "POST", body: fd });
        setMeta((prev) => (prev ? { ...prev, projects: res.projects } : prev));
        await commitProjectResponse(res.project, res.loaded_slug);
        setStatusMessage(`Loaded project "${res.loaded_slug}" from ${file.name}.`);
      } catch (err) {
        setStatusMessage(`Import error: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse]
  );

  const updateConfig = useCallback(
    async (patch: Partial<ProjectConfig>) => {
      setBusy(true);
      setStatusMessage("Updating engine & actor rules and recompiling WADs…");
      try {
        const nextProj = await apiJson(`/api/projects/${encodeURIComponent(slug)}/config`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        await commitProjectResponse(nextProj, slug);
        setStatusMessage(
          `Compiled ${nextProj.config.effective_engine === "id24" ? "DOOM + DOOM II (ID24)" : "Vanilla DOS v1.666"} (${nextProj.config.effective_prefix}).`
        );
      } catch (err) {
        setStatusMessage(`Config update failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, slug]
  );

  const uploadStripPng = useCallback(
    async (stripId: string, file: File) => {
      setBusy(true);
      setStatusMessage(`Uploading & slicing ${file.name} into Strip ${stripId}…`);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const nextProj = await apiJson(
          `/api/projects/${encodeURIComponent(slug)}/strips/${encodeURIComponent(stripId)}/upload`,
          { method: "POST", body: fd }
        );
        await commitProjectResponse(nextProj, slug);
        setStatusMessage(`Sliced Strip ${stripId} (${file.name}) and rebuilt WADs.`);
      } catch (err) {
        setStatusMessage(`Upload error: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, slug]
  );

  const generateStrip = useCallback(
    async (stripId: string, opts: { promptOverride?: string; model?: string; imageSize?: string }) => {
      setBusy(true);
      setStatusMessage(`Generating Strip ${stripId} via Nano Banana…`);
      try {
        const nextProj = await apiJson(
          `/api/projects/${encodeURIComponent(slug)}/strips/${encodeURIComponent(stripId)}/generate`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              prompt_override: opts.promptOverride,
              model: opts.model,
              image_size: opts.imageSize,
            }),
          }
        );
        await commitProjectResponse(nextProj, slug);
        setStatusMessage(`Generated Strip ${stripId} and compiled ${nextProj.sprites.length} lumps.`);
      } catch (err) {
        setStatusMessage(`Generation failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, slug]
  );

  const generateMissingStrips = useCallback(
    async (opts: { model?: string; imageSize?: string }) => {
      if (!project) return;
      const missing = project.strips.filter((s) => !s.exists);
      if (missing.length === 0) {
        setStatusMessage("All 9 strips (A–IN) are already present. Select any strip to regenerate.");
        return;
      }
      setBusy(true);
      try {
        for (const st of missing) {
          setStatusMessage(`Generating Strip ${st.id} (${st.title})…`);
          const nextProj = await apiJson(
            `/api/projects/${encodeURIComponent(slug)}/strips/${encodeURIComponent(st.id)}/generate`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ model: opts.model, image_size: opts.imageSize }),
            }
          );
          await commitProjectResponse(nextProj, slug);
        }
        setStatusMessage("Finished generating all strips and compiled Vanilla + ID24 WADs.");
      } catch (err) {
        setStatusMessage(`Batch generation stopped: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, project, slug]
  );

  const rebuildWad = useCallback(async () => {
    setBusy(true);
    setStatusMessage("Slicing strips, quantizing to PLAYPAL, and compiling WADs…");
    try {
      const nextProj = await apiJson(`/api/projects/${encodeURIComponent(slug)}/build`, {
        method: "POST",
      });
      await commitProjectResponse(nextProj, slug);
      setStatusMessage(`Rebuilt Vanilla v1.666 & ID24 WADs (${nextProj.sprites.length} lumps).`);
    } catch (err) {
      setStatusMessage(`Build failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  }, [apiJson, commitProjectResponse, slug]);

  const saveLumpOffset = useCallback(
    async (lumpName: string, leftOffset: number, topOffset: number) => {
      setBusy(true);
      setStatusMessage(`Saving crosshair offset for ${lumpName}…`);
      try {
        const nextProj = await apiJson(`/api/projects/${encodeURIComponent(slug)}/offset`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lump_name: lumpName,
            left_offset: leftOffset,
            top_offset: topOffset,
          }),
        });
        await commitProjectResponse(nextProj, slug);
        setStatusMessage(`Saved offset (${leftOffset}, ${topOffset}) for ${lumpName}.`);
      } catch (err) {
        setStatusMessage(`Offset save failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, slug]
  );

  const saveLumpPixels = useCallback(
    async (lumpName: string, pngDataUrl: string, leftOffset: number, topOffset: number) => {
      setBusy(true);
      setStatusMessage(`Saving PLAYPAL pixel override for ${lumpName} & recompiling WADs…`);
      try {
        const nextProj = await apiJson(
          `/api/projects/${encodeURIComponent(slug)}/sprites/${encodeURIComponent(lumpName)}/pixels`,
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
        await commitProjectResponse(nextProj, slug);
        setStatusMessage(`Saved PLAYPAL pixel edits for ${lumpName} (persists across v1.666 & ID24).`);
      } catch (err) {
        setStatusMessage(`Pixel save failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, slug]
  );

  const revertLumpPixels = useCallback(
    async (lumpName: string) => {
      setBusy(true);
      setStatusMessage(`Reverting ${lumpName} to clean sliced sheet…`);
      try {
        const nextProj = await apiJson(
          `/api/projects/${encodeURIComponent(slug)}/sprites/${encodeURIComponent(lumpName)}/pixels`,
          { method: "DELETE" }
        );
        await commitProjectResponse(nextProj, slug);
        setStatusMessage(`Reverted ${lumpName} to sliced sheet and rebuilt WADs.`);
      } catch (err) {
        setStatusMessage(`Revert failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [apiJson, commitProjectResponse, slug]
  );

  const getStoredGeminiKey = useCallback(() => {
    if (browserClassRef.current) return browserClassRef.current.getStoredApiKey();
    return "";
  }, []);

  const saveGeminiKey = useCallback(
    async (key: string) => {
      if (!browserClassRef.current) return;
      browserClassRef.current.setStoredApiKey(key);
      const nextMeta = await apiJson("/api/meta");
      setMeta(nextMeta);
      setStatusMessage(
        key.trim()
          ? "Saved session Gemini API key for browser Nano Banana strip generation."
          : "Cleared session Gemini API key."
      );
    },
    [apiJson]
  );

  const downloadLinks: DownloadLinks = useMemo(() => {
    const base = `/api/projects/${encodeURIComponent(slug)}/download`;
    const defaults: DownloadLinks = {
      save_project: { href: `/api/projects/${encodeURIComponent(slug)}/save`, filename: `${slug}.spritejank.zip` },
      save_project_compact: {
        href: `/api/projects/${encodeURIComponent(slug)}/save?include_sheets=false`,
        filename: `${slug}-compact.spritejank.zip`,
      },
      test_wad: { href: `${base}/test_wad`, filename: `${slug}_test.wad` },
      wad: { href: `${base}/wad`, filename: `${slug}.wad` },
      deh: { href: `${base}/deh`, filename: `${slug}.deh` },
      zip: { href: `${base}/zip`, filename: `${slug}_doom2_bundle.zip` },
      vanilla_test_wad: { href: `${base}/vanilla_test_wad`, filename: `${slug}_vanilla_v1666_test.wad` },
      id24_test_wad: { href: `${base}/id24_test_wad`, filename: `${slug}_id24_test.wad` },
      gameconf: { href: `${base}/gameconf`, filename: "GAMECONF.json" },
      contact: { href: `${base}/contact?v=${cacheBust}` },
      playpal_gpl: { href: "/api/playpal.gpl", filename: "doom2_playpal.gpl" },
    };
    if (isStaticMode && browserBackendRef.current) {
      const staticLinks = browserBackendRef.current.getDownloadLinks(slug);
      if (staticLinks && staticLinks.test_wad) {
        return { ...defaults, ...staticLinks };
      }
      const empty: DownloadLinks = {
        save_project: { href: "#", filename: `${slug}.spritejank.zip` },
        save_project_compact: { href: "#", filename: `${slug}-compact.spritejank.zip` },
        test_wad: { href: "#", filename: `${slug}_test.wad` },
        wad: { href: "#", filename: `${slug}.wad` },
        deh: { href: "#", filename: `${slug}.deh` },
        zip: { href: "#", filename: `${slug}_doom2_bundle.zip` },
        vanilla_test_wad: { href: "#", filename: `${slug}_vanilla_v1666_test.wad` },
        id24_test_wad: { href: "#", filename: `${slug}_id24_test.wad` },
        gameconf: { href: "#", filename: "GAMECONF.json" },
        contact: { href: "#" },
        playpal_gpl: { href: "#", filename: "doom2_playpal.gpl" },
      };
      return empty;
    }
    return defaults;
  }, [isStaticMode, slug, cacheBust, imageVersion]);

  const registerDockview = useCallback(
    (api: DockviewApi, applyFn: (preset: StagePreset) => void, openFn: (id: string) => void) => {
      dockRef.current = { api, applyFn, openFn };
    },
    []
  );

  const applyStagePreset = useCallback((preset: StagePreset) => {
    setActivePreset(preset);
    dockRef.current.applyFn?.(preset);
  }, []);

  const openOrFocusPanel = useCallback((panelId: string) => {
    dockRef.current.openFn?.(panelId);
  }, []);

  const getSpriteImg = useCallback((lumpName: string) => {
    return imageCacheRef.current.get(lumpName);
  }, []);

  const triggerStepFrame = useCallback(() => {
    setPlaying(false);
    setStepSignal((s) => s + 1);
  }, []);

  const value: StudioContextValue = {
    ready,
    busy,
    statusMessage,
    setStatusMessage,
    isStaticMode,
    meta,
    slug,
    project,
    selectedStripId,
    setSelectedStripId,
    selectedLumpName,
    setSelectedLumpName,
    imageVersion,
    getSpriteImg,
    getSpriteUrl,
    getSheetUrl,
    downloadLinks,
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
    saveStripPromptOverride,
    uploadStripPng,
    generateStrip,
    generateMissingStrips,
    rebuildWad,
    saveLumpOffset,
    saveLumpPixels,
    revertLumpPixels,
    getStoredGeminiKey,
    saveGeminiKey,
  };

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}
