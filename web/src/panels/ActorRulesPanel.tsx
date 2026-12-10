import React, { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useStudio } from "../store/StudioContext";

export function ActorRulesPanel() {
  const { meta, project, busy, updateConfig } = useStudio();
  const cfg = project?.config;

  const [form, setForm] = useState({
    engine_target: "id24" as "vanilla" | "id24",
    name: "Armored Skeleton Warrior",
    slot_key: "CUSTOM",
    custom_prefix: "SKWR",
    custom_doomednum: 15001,
    health: 300,
    speed: 11,
    pain_chance: 200,
    melee_only: true,
    attack_fullbright: false,
    shield_block_invuln: true,
    block_duration_tics: 10,
    riposte_range_units: 96,
    melee_damage_base: 8,
    melee_damage_dice: 8,
    melee_range_units: 72,
    target_height: 72,
    foot_sink_px: 3,
    bg_tolerance: 36,
    key_enclosed_holes: true,
    dither: false,
    character_description: "",
  });

  useEffect(() => {
    if (!cfg) return;
    setForm({
      engine_target: cfg.effective_engine,
      name: cfg.name,
      slot_key: cfg.effective_slot,
      custom_prefix: cfg.custom_prefix || "SKWR",
      custom_doomednum: cfg.custom_doomednum || 15001,
      health: cfg.health,
      speed: cfg.speed,
      pain_chance: cfg.pain_chance,
      melee_only: cfg.melee_only,
      attack_fullbright: cfg.attack_fullbright,
      shield_block_invuln: cfg.shield_block_invuln,
      block_duration_tics: cfg.block_duration_tics,
      riposte_range_units: cfg.riposte_range_units,
      melee_damage_base: cfg.melee_damage_base,
      melee_damage_dice: cfg.melee_damage_dice,
      melee_range_units: cfg.melee_range_units,
      target_height: cfg.target_height,
      foot_sink_px: cfg.foot_sink_px,
      bg_tolerance: cfg.bg_tolerance,
      key_enclosed_holes: cfg.key_enclosed_holes,
      dither: cfg.dither,
      character_description: cfg.character_description,
    });
  }, [cfg]);

  if (!project || !meta) {
    return <div className="tile-panel tile-empty">Loading actor rules…</div>;
  }

  const isId24 = form.engine_target === "id24";
  const showCustom = isId24 && form.slot_key === "CUSTOM";

  return (
    <form
      className="tile-panel"
      onSubmit={(e) => {
        e.preventDefault();
        updateConfig({
          ...form,
          custom_prefix: form.custom_prefix.trim().toUpperCase().slice(0, 4) || "SKWR",
        });
      }}
    >
      <div className="tile-toolbar">
        <strong className="tile-section-title">Engine, Actor Slot &amp; Combat Rules</strong>
        <button type="submit" className="sj-btn sj-btn-primary sj-btn-xs" disabled={busy}>
          <Check size={13} aria-hidden="true" />
          <span>Apply &amp; Recompile WADs</span>
        </button>
      </div>

      <div className="tile-scroll-body rules-scroll-grid">
        <section className="rules-section">
          <h4>Target Engine &amp; Slot</h4>
          <label className="sj-field">
            <span>Official Doom II Target</span>
            <select
              className="sj-select"
              value={form.engine_target}
              onChange={(e) => {
                const nextEng = e.target.value as "vanilla" | "id24";
                const nextSlot = !nextEng || (nextEng === "vanilla" && form.slot_key === "CUSTOM") ? "SKEL" : form.slot_key;
                setForm((f) => ({ ...f, engine_target: nextEng, slot_key: nextSlot }));
              }}
            >
              {Object.entries(meta.engines).map(([k, eng]) => (
                <option key={k} value={k}>
                  {eng.label}
                </option>
              ))}
            </select>
          </label>
          <p className="muted-text">{meta.engines[form.engine_target]?.description}</p>

          <div className="two-col-fields">
            <label className="sj-field">
              <span>Monster Name</span>
              <input
                type="text"
                className="sj-input"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </label>
            <label className="sj-field">
              <span>Actor Slot</span>
              <select
                className="sj-select"
                value={form.slot_key}
                onChange={(e) => {
                  const sk = e.target.value;
                  const p = meta.presets[sk];
                  setForm((f) => ({
                    ...f,
                    slot_key: sk,
                    health: p ? p.default_health : f.health,
                    speed: p ? p.default_speed : f.speed,
                    pain_chance: p ? p.default_pain_chance : f.pain_chance,
                  }));
                }}
              >
                {Object.entries(meta.presets).map(([k, p]) => (
                  <option key={k} value={k} disabled={!isId24 && p.id24_only}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {showCustom && (
            <div className="two-col-fields">
              <label className="sj-field">
                <span>Custom 4-Char Prefix</span>
                <input
                  type="text"
                  maxLength={4}
                  className="sj-input mono-data"
                  value={form.custom_prefix}
                  onChange={(e) => setForm((f) => ({ ...f, custom_prefix: e.target.value.toUpperCase() }))}
                />
              </label>
              <label className="sj-field">
                <span>Map DoomEdNum</span>
                <input
                  type="number"
                  min={1000}
                  max={32767}
                  className="sj-input mono-data"
                  value={form.custom_doomednum}
                  onChange={(e) => setForm((f) => ({ ...f, custom_doomednum: Number(e.target.value) }))}
                />
              </label>
            </div>
          )}

          <div className="three-col-fields">
            <label className="sj-field">
              <span>Hit Points</span>
              <input
                type="number"
                min={1}
                max={10000}
                className="sj-input mono-data"
                value={form.health}
                onChange={(e) => setForm((f) => ({ ...f, health: Number(e.target.value) }))}
              />
            </label>
            <label className="sj-field">
              <span>Speed</span>
              <input
                type="number"
                min={1}
                max={40}
                className="sj-input mono-data"
                value={form.speed}
                onChange={(e) => setForm((f) => ({ ...f, speed: Number(e.target.value) }))}
              />
            </label>
            <label className="sj-field">
              <span>Parry / Pain (0–256)</span>
              <input
                type="number"
                min={0}
                max={256}
                className="sj-input mono-data"
                value={form.pain_chance}
                onChange={(e) => setForm((f) => ({ ...f, pain_chance: Number(e.target.value) }))}
              />
            </label>
          </div>
        </section>

        <section className="rules-section" inert={!isId24 ? true : undefined}>
          <h4>ID24 Shield Parry &amp; Melee Riposte {!isId24 && "(Select ID24 to unlock)"}</h4>
          <label className="sj-checkbox">
            <input
              type="checkbox"
              checked={form.shield_block_invuln}
              onChange={(e) => setForm((f) => ({ ...f, shield_block_invuln: e.target.checked }))}
            />
            <span>Deflect damage during Parry (E–F toggles MF_SHOOTABLE)</span>
          </label>
          <div className="two-col-fields">
            <label className="sj-field">
              <span>Guard Hold (tics)</span>
              <input
                type="number"
                min={2}
                max={70}
                className="sj-input mono-data"
                value={form.block_duration_tics}
                onChange={(e) => setForm((f) => ({ ...f, block_duration_tics: Number(e.target.value) }))}
              />
            </label>
            <label className="sj-field">
              <span>Riposte Reach (units)</span>
              <input
                type="number"
                min={0}
                max={256}
                className="sj-input mono-data"
                value={form.riposte_range_units}
                onChange={(e) => setForm((f) => ({ ...f, riposte_range_units: Number(e.target.value) }))}
              />
            </label>
          </div>
          <div className="three-col-fields">
            <label className="sj-field">
              <span>Dmg Base</span>
              <input
                type="number"
                min={1}
                max={100}
                className="sj-input mono-data"
                value={form.melee_damage_base}
                onChange={(e) => setForm((f) => ({ ...f, melee_damage_base: Number(e.target.value) }))}
              />
            </label>
            <label className="sj-field">
              <span>Dmg Dice (1dN)</span>
              <input
                type="number"
                min={1}
                max={20}
                className="sj-input mono-data"
                value={form.melee_damage_dice}
                onChange={(e) => setForm((f) => ({ ...f, melee_damage_dice: Number(e.target.value) }))}
              />
            </label>
            <label className="sj-field">
              <span>Melee Range</span>
              <input
                type="number"
                min={32}
                max={192}
                className="sj-input mono-data"
                value={form.melee_range_units}
                onChange={(e) => setForm((f) => ({ ...f, melee_range_units: Number(e.target.value) }))}
              />
            </label>
          </div>
        </section>

        <section className="rules-section">
          <h4>Slicer, Quantizer &amp; Character Prompt</h4>
          <div className="three-col-fields">
            <label className="sj-field">
              <span>Frame A Height (px)</span>
              <input
                type="number"
                min={32}
                max={180}
                className="sj-input mono-data"
                value={form.target_height}
                onChange={(e) => setForm((f) => ({ ...f, target_height: Number(e.target.value) }))}
              />
            </label>
            <label className="sj-field">
              <span>Floor Sink (px)</span>
              <input
                type="number"
                min={0}
                max={16}
                className="sj-input mono-data"
                value={form.foot_sink_px}
                onChange={(e) => setForm((f) => ({ ...f, foot_sink_px: Number(e.target.value) }))}
              />
            </label>
            <label className="sj-field">
              <span>BG Key Tol</span>
              <input
                type="number"
                min={4}
                max={90}
                className="sj-input mono-data"
                value={form.bg_tolerance}
                onChange={(e) => setForm((f) => ({ ...f, bg_tolerance: Number(e.target.value) }))}
              />
            </label>
          </div>

          <div className="inline-cluster">
            <label className="sj-checkbox">
              <input
                type="checkbox"
                checked={form.key_enclosed_holes}
                onChange={(e) => setForm((f) => ({ ...f, key_enclosed_holes: e.target.checked }))}
              />
              <span>Key interior holes</span>
            </label>
            <label className="sj-checkbox">
              <input
                type="checkbox"
                checked={form.dither}
                onChange={(e) => setForm((f) => ({ ...f, dither: e.target.checked }))}
              />
              <span>2×2 Bayer dither</span>
            </label>
            <label className="sj-checkbox">
              <input
                type="checkbox"
                checked={form.attack_fullbright}
                onChange={(e) => setForm((f) => ({ ...f, attack_fullbright: e.target.checked }))}
              />
              <span>Fullbright strike (H)</span>
            </label>
          </div>

          <label className="sj-field">
            <span>Character Visual Prompt Seed</span>
            <textarea
              className="sj-textarea"
              rows={3}
              value={form.character_description}
              onChange={(e) => setForm((f) => ({ ...f, character_description: e.target.value }))}
            />
          </label>
        </section>
      </div>
    </form>
  );
}
