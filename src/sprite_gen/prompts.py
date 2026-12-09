"""Nano Banana prompt templates and animation state definitions for Vanilla Doom II sprites."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class StripSpec:
    """Specification for one horizontal sprite strip in a Doom II monster spriteset."""

    id: str  # e.g. "A", "B", "C", "D", "E", "F", "G", "H", "IN"
    title: str
    frames: tuple[str, ...]  # Doom frame letters covered by this sheet
    expected_columns: int  # 5 for 5-angle directional strip, 6 for 0-angle death strip
    rotations: int  # 5 (mirrored to 8) or 1 (rotation 0)
    aspect_ratio: str
    requires_master_ref: bool
    role_summary: str


STRIP_SPECS: tuple[StripSpec, ...] = (
    StripSpec(
        id="A",
        title="Frame A — Master Turnaround (Idle / Walk 1)",
        frames=("A",),
        expected_columns=5,
        rotations=5,
        aspect_ratio="4:3",
        requires_master_ref=False,
        role_summary="Establishes canonical height, armor proportions, palette, lighting, and 5-angle baseline.",
    ),
    StripSpec(
        id="B",
        title="Frame B — Walk Stride 1 (Left Leg Forward)",
        frames=("B",),
        expected_columns=5,
        rotations=5,
        aspect_ratio="4:3",
        requires_master_ref=True,
        role_summary="First heavy stride phase across all 5 camera angles.",
    ),
    StripSpec(
        id="C",
        title="Frame C — Walk Passing / Mid-Stride",
        frames=("C",),
        expected_columns=5,
        rotations=5,
        aspect_ratio="4:3",
        requires_master_ref=True,
        role_summary="Mid-stride passing pose linking left and right steps in the 4-frame ABCD walk cycle.",
    ),
    StripSpec(
        id="D",
        title="Frame D — Walk Stride 2 (Right Leg Forward)",
        frames=("D",),
        expected_columns=5,
        rotations=5,
        aspect_ratio="4:3",
        requires_master_ref=True,
        role_summary="Opposite stride phase completing the 4-step ABCD chase loop.",
    ),
    StripSpec(
        id="E",
        title="Frame E — Block / Parry Raise",
        frames=("E",),
        expected_columns=5,
        rotations=5,
        aspect_ratio="4:3",
        requires_master_ref=True,
        role_summary="Initial defensive guard raise triggered when hit (DeHackEd high-PainChance parry).",
    ),
    StripSpec(
        id="F",
        title="Frame F — Block / Guard Impact Brace",
        frames=("F",),
        expected_columns=5,
        rotations=5,
        aspect_ratio="4:3",
        requires_master_ref=True,
        role_summary="Full braced guard absorbing impact before counter-attacking.",
    ),
    StripSpec(
        id="G",
        title="Frame G — Attack Wind-Up / Telegraph",
        frames=("G",),
        expected_columns=5,
        rotations=5,
        aspect_ratio="4:3",
        requires_master_ref=True,
        role_summary="Unmistakable high-silhouette attack telegraph (A_FaceTarget / A_SkelWhoosh).",
    ),
    StripSpec(
        id="H",
        title="Frame H — Active Attack Strike",
        frames=("H",),
        expected_columns=5,
        rotations=5,
        aspect_ratio="4:3",
        requires_master_ref=True,
        role_summary="Peak damage delivery frame (A_SkelFist / A_SargAttack / A_TroopAttack).",
    ),
    StripSpec(
        id="IN",
        title="Frames I–N — 6-Frame Pain & Death Sequence (Angle 0)",
        frames=("I", "J", "K", "L", "M", "N"),
        expected_columns=6,
        rotations=1,
        aspect_ratio="4:1",
        requires_master_ref=True,
        role_summary="Ultra-wide 4:1 single-angle (0) 6-frame sequential collapse into a flat floor corpse pile (zero edge cutoff).",
    ),
)

STRIP_SPEC_BY_ID: dict[str, StripSpec] = {s.id: s for s in STRIP_SPECS}


SKELETON_WARRIOR_DEFAULTS: dict[str, str] = {
    "character": (
        "An armored undead skeleton warrior wearing a riveted rusted iron nasal helmet with glowing red eyes, "
        "dark rusted chainmail hauberk with exposed spine vertebrae above a tattered brown leather loincloth belt, "
        "heavy rusted iron forearm bracers and strapped shin greaves, wielding a heavy spiked iron morningstar mace "
        "in its right skeletal hand"
    ),
    "pose_A": "standing in a tense combat-ready idle stance with the spiked iron mace held low at its right side",
    "pose_B": (
        "heavy mid-stride walking pose: left skeletal leg stepping decisively forward in its rusted shin greave, "
        "right leg trailing back, torso twisted slightly with the spiked iron mace held low at the ready and left "
        "armored bracer raised slightly for balance"
    ),
    "pose_C": (
        "compact passing-stride combat march pose: knees slightly bent as the right leg swings past the planted "
        "left foot, shoulders squared and heavy spiked iron mace carried across the lower right hip ready to strike"
    ),
    "pose_D": (
        "heavy opposite-stride walking pose: right skeletal leg stepping decisively forward in its rusted shin greave, "
        "left leg trailing back, shoulders counter-rotated with left bracer forward and right hand trailing the spiked "
        "iron mace behind the hip"
    ),
    "pose_E": (
        "defensive parrying guard raise: left forearm with rusted iron bracer raised horizontally across the upper "
        "chest and jaw, right hand bringing the spiked iron mace diagonally upward across the torso to intercept an "
        "incoming blow, knees slightly bent"
    ),
    "pose_F": (
        "deep braced blocking impact stance: shoulders hunched tightly behind both raised left iron bracer and "
        "diagonally crossed spiked iron mace shielding the helmet and chest, wide low grounded knee bend bracing "
        "against heavy weapon impact"
    ),
    "pose_G": (
        "melee attack wind-up telegraph: right arm cocked high above and behind the right shoulder raising the heavy "
        "spiked iron mace high overhead, ribcage and torso coiled backward, left arm extended forward for balance, "
        "glowing red eyes flaring brightly"
    ),
    "pose_H": (
        "devastating downward melee smash: lunging aggressively forward onto the front leg while swinging the right "
        "arm and spiked iron mace downward in a brutal diagonal strike at chest-to-waist height, left armored bracer "
        "pulled sharply back as counterweight"
    ),
    "pose_IN": (
        "1. Pain recoil: rusted helmet snapped backward, small bone splinters flying from chest\n"
        "2. Chainmail torso buckling inward, spiked iron mace slipping loose toward the ground\n"
        "3. Skeletal knees collapsing onto the ground, arms going limp at the sides\n"
        "4. Crashing forward as bones and chainmail disconnect mid-fall\n"
        "5. Settling pile of disconnected bones, rusted iron helmet, chainmail shirt, and spiked mace low on the floor\n"
        "6. Final flat motionless corpse heap of skeletal remains, rusted helmet, and spiked mace resting low on the ground"
    ),
}


def build_strip_prompt(
    strip_id: str,
    character_description: str,
    pose_descriptions: dict[str, str] | None = None,
) -> str:
    """Build a battle-tested Nano Banana Doom II sprite strip prompt."""
    poses = {**SKELETON_WARRIOR_DEFAULTS, **(pose_descriptions or {})}
    pose_text = poses.get(f"pose_{strip_id}", "")

    if strip_id == "A":
        return (
            "1994 MS-DOS id Tech 1 pixel art enemy sprite sheet, digitized clay-and-latex sculpture aesthetic, "
            "hard 1-pixel silhouette edges, zero anti-aliasing, no sub-pixel blur, limited 256-color Doom PLAYPAL "
            "earthy iron/bone/crimson palette, dramatic top-down directional studio lighting.\n\n"
            f"Subject: {character_description}, {pose_text}.\n\n"
            "Layout: Horizontal 5-sprite turnaround sheet arranged strictly left-to-right in 5 equal-width "
            "non-overlapping columns with generous empty spacing between every sprite so no weapons or elbows touch, "
            "feet aligned on the exact same horizontal baseline:\n"
            "1. Front view (0 degrees, facing directly toward camera)\n"
            "2. Front-left 3/4 view (45 degrees)\n"
            "3. Left profile view (90 degrees, facing screen-left)\n"
            "4. Back-left 3/4 view (135 degrees)\n"
            "5. Rear view (180 degrees, back facing camera)\n\n"
            "Isolated on a transparent background, no cast shadow, no floor plane, no labels, no grid lines."
        )

    if strip_id == "IN":
        return (
            "Using the attached character sprite sheet as an exact visual reference, preserve the character's exact "
            "helmet, chainmail, bone color palette, weapon design, pixel density, and 1994 MS-DOS id Tech 1 digitized "
            "clay-model shading.\n\n"
            "Layout: Ultra-wide panoramic horizontal strip containing ALL 6 complete sequential death animation frames "
            "arranged strictly left-to-right in 6 compact, clearly separated non-overlapping columns with comfortable "
            "empty margin on both the left and right outer borders so Frame 6 is completely visible and never cut off:\n"
            f"{pose_text}\n\n"
            "All 6 frames viewed from the front camera angle (0 degrees), feet and fallen corpses anchored along the "
            "exact same bottom horizontal ground baseline, clear gap between every frame so dropped weapons/helmets "
            "never touch neighboring frames. Crisp hard 1-pixel silhouette edges, zero anti-aliasing, isolated on a "
            "transparent background, no cast shadow, no floor plane, no numbers, no text, no grid lines."
        )

    return (
        "Using the attached character sprite sheet as an exact visual reference, preserve the character's identical "
        "head-to-toe height, helmet, chainmail, rusted greaves, spiked iron mace proportions, color palette, and "
        "1994 MS-DOS id Tech 1 digitized clay-model pixel art shading.\n\n"
        "Layout: Single horizontal row of EXACTLY 5 non-overlapping sprites arranged left-to-right with generous "
        "empty spacing between columns so weapons and limbs never touch adjacent sprites, feet aligned on an identical "
        "horizontal baseline across the exact same 5 camera angles:\n"
        "1. Front view (0 degrees, facing camera)\n"
        "2. Front-left 3/4 view (45 degrees)\n"
        "3. Left profile view (90 degrees, facing screen-left)\n"
        "4. Back-left 3/4 view (135 degrees)\n"
        "5. Rear view (180 degrees, back to camera)\n\n"
        f"IMPORTANT: Apply this exact new pose boldly and unmistakably across ALL FIVE camera angles (1, 2, 3, 4, AND 5 — "
        f"do not leave rear views 4 and 5 in the idle stance): {pose_text}.\n\n"
        "Crisp hard 1-pixel silhouette edges, zero anti-aliasing, isolated on a transparent background, "
        "no cast shadow, no floor plane, no labels, no grid lines."
    )
