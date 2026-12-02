import {
  Avatar,
  OptionsDescriptor,
  Style,
  type StyleDefinition,
} from "@dicebear/core";
import adventurer from "@dicebear/styles/adventurer.json";
import avataaars from "@dicebear/styles/avataaars.json";
import bottts from "@dicebear/styles/bottts.json";
import lorelei from "@dicebear/styles/lorelei.json";
import micah from "@dicebear/styles/micah.json";
import notionists from "@dicebear/styles/notionists.json";
import openPeeps from "@dicebear/styles/open-peeps.json";
import personas from "@dicebear/styles/personas.json";
import pixelArt from "@dicebear/styles/pixel-art.json";
import shapes from "@dicebear/styles/shapes.json";
import type { UserAvatar } from "@/lib/types";

export const AVATAR_STYLE_DEFINITIONS: Record<
  string,
  { label: string; definition: StyleDefinition }
> = {
  adventurer: { label: "Adventurer", definition: adventurer as unknown as StyleDefinition },
  avataaars: { label: "Characters", definition: avataaars as unknown as StyleDefinition },
  lorelei: { label: "Lorelei", definition: lorelei as unknown as StyleDefinition },
  micah: { label: "Micah", definition: micah as unknown as StyleDefinition },
  "open-peeps": { label: "Open Peeps", definition: openPeeps as unknown as StyleDefinition },
  notionists: { label: "Notionists", definition: notionists as unknown as StyleDefinition },
  personas: { label: "Personas", definition: personas as unknown as StyleDefinition },
  "pixel-art": { label: "Pixel Art", definition: pixelArt as unknown as StyleDefinition },
  bottts: { label: "Robots", definition: bottts as unknown as StyleDefinition },
  shapes: { label: "Abstract", definition: shapes as unknown as StyleDefinition },
};

export const AVATAR_STYLES = Object.entries(AVATAR_STYLE_DEFINITIONS).map(
  ([id, meta]) => ({ id, label: meta.label })
);

export type PresetCategory =
  | "All"
  | "Characters"
  | "Illustrated"
  | "Minimalist"
  | "Robots"
  | "Abstract";

export const PRESET_CATEGORIES: PresetCategory[] = [
  "All",
  "Characters",
  "Illustrated",
  "Minimalist",
  "Robots",
  "Abstract",
];

export interface AvatarPreset {
  id: string;
  label: string;
  category: Exclude<PresetCategory, "All">;
  config: UserAvatar;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  // Characters (Adventurer & Avataaars)
  { id: "p-01", label: "Director", category: "Characters", config: { style: "adventurer", seed: "cinema-director", options: { backgroundColor: ["f59e0b"] } } },
  { id: "p-02", label: "Cinephile", category: "Characters", config: { style: "adventurer", seed: "midnight-screening", options: { backgroundColor: ["3b82f6"] } } },
  { id: "p-03", label: "Sci-Fi", category: "Characters", config: { style: "adventurer", seed: "nebula-explorer", options: { backgroundColor: ["8b5cf6"] } } },
  { id: "p-04", label: "Noir", category: "Characters", config: { style: "adventurer", seed: "shadow-detective", options: { backgroundColor: ["334155"] } } },
  { id: "p-05", label: "Premiere", category: "Characters", config: { style: "adventurer", seed: "red-carpet-vip", options: { backgroundColor: ["e11d48"] } } },
  { id: "p-06", label: "Matinee", category: "Characters", config: { style: "adventurer", seed: "sunday-matinee", options: { backgroundColor: ["10b981"] } } },
  { id: "p-07", label: "Leading Role", category: "Characters", config: { style: "avataaars", seed: "oscar-night", options: { backgroundColor: ["e11d48"] } } },
  { id: "p-08", label: "Producer", category: "Characters", config: { style: "avataaars", seed: "studio-exec", options: { backgroundColor: ["2563eb"] } } },
  { id: "p-09", label: "Editor", category: "Characters", config: { style: "avataaars", seed: "directors-cut", options: { backgroundColor: ["059669"] } } },
  { id: "p-10", label: "Showrunner", category: "Characters", config: { style: "avataaars", seed: "pilot-episode", options: { backgroundColor: ["d97706"] } } },
  { id: "p-11", label: "Casting", category: "Characters", config: { style: "avataaars", seed: "audition-room", options: { backgroundColor: ["7c3aed"] } } },
  { id: "p-12", label: "Stunt Double", category: "Characters", config: { style: "avataaars", seed: "wire-work", options: { backgroundColor: ["0891b2"] } } },

  // Illustrated (Lorelei, Micah, Open Peeps)
  { id: "p-13", label: "Indie Critic", category: "Illustrated", config: { style: "lorelei", seed: "festival-jury", options: { backgroundColor: ["ec4899"] } } },
  { id: "p-14", label: "Screenwriter", category: "Illustrated", config: { style: "lorelei", seed: "final-draft", options: { backgroundColor: ["10b981"] } } },
  { id: "p-15", label: "Stunt Ace", category: "Illustrated", config: { style: "lorelei", seed: "action-cut", options: { backgroundColor: ["ef4444"] } } },
  { id: "p-16", label: "Soundtrack", category: "Illustrated", config: { style: "lorelei", seed: "vinyl-score", options: { backgroundColor: ["06b6d4"] } } },
  { id: "p-17", label: "Auteur", category: "Illustrated", config: { style: "micah", seed: "cannes-palme", options: { backgroundColor: ["f59e0b"] } } },
  { id: "p-18", label: "Cinematographer", category: "Illustrated", config: { style: "micah", seed: "golden-hour-lens", options: { backgroundColor: ["4f46e5"] } } },
  { id: "p-19", label: "Composer", category: "Illustrated", config: { style: "micah", seed: "orchestra-pit", options: { backgroundColor: ["059669"] } } },
  { id: "p-20", label: "Colorist", category: "Illustrated", config: { style: "micah", seed: "teal-and-orange", options: { backgroundColor: ["ea580c"] } } },
  { id: "p-21", label: "Doc Maker", category: "Illustrated", config: { style: "open-peeps", seed: "verite-camera", options: { backgroundColor: ["334155"] } } },
  { id: "p-22", label: "Film Student", category: "Illustrated", config: { style: "open-peeps", seed: "super-8-reel", options: { backgroundColor: ["db2777"] } } },
  { id: "p-23", label: "Festival Fan", category: "Illustrated", config: { style: "open-peeps", seed: "sundance-pass", options: { backgroundColor: ["2563eb"] } } },
  { id: "p-24", label: "Story Editor", category: "Illustrated", config: { style: "open-peeps", seed: "script-doctor", options: { backgroundColor: ["7c3aed"] } } },

  // Minimalist (Notionists & Personas)
  { id: "p-25", label: "Animator", category: "Minimalist", config: { style: "notionists", seed: "storyboard-pro", options: { backgroundColor: ["f97316"] } } },
  { id: "p-26", label: "Archivist", category: "Minimalist", config: { style: "notionists", seed: "film-vault", options: { backgroundColor: ["6366f1"] } } },
  { id: "p-27", label: "Binge Watcher", category: "Minimalist", config: { style: "notionists", seed: "season-finale", options: { backgroundColor: ["14b8a6"] } } },
  { id: "p-28", label: "Popcorn Fan", category: "Minimalist", config: { style: "notionists", seed: "front-row", options: { backgroundColor: ["eab308"] } } },
  { id: "p-29", label: "Box Office", category: "Minimalist", config: { style: "notionists", seed: "opening-weekend", options: { backgroundColor: ["e11d48"] } } },
  { id: "p-30", label: "Trailer Buff", category: "Minimalist", config: { style: "notionists", seed: "teaser-drop", options: { backgroundColor: ["0891b2"] } } },
  { id: "p-31", label: "Cameo", category: "Minimalist", config: { style: "personas", seed: "secret-cameo", options: { backgroundColor: ["7c3aed"] } } },
  { id: "p-32", label: "Cult Classic", category: "Minimalist", config: { style: "personas", seed: "vhs-rewind", options: { backgroundColor: ["d97706"] } } },
  { id: "p-33", label: "Plot Twist", category: "Minimalist", config: { style: "personas", seed: "cliffhanger", options: { backgroundColor: ["0284c7"] } } },
  { id: "p-34", label: "Post Credits", category: "Minimalist", config: { style: "personas", seed: "bonus-scene", options: { backgroundColor: ["059669"] } } },

  // Robots & Retro (Bottts & Pixel Art)
  { id: "p-35", label: "Mecha Bot", category: "Robots", config: { style: "bottts", seed: "cyber-reel", options: { backgroundColor: ["0f172a"] } } },
  { id: "p-36", label: "Projectionist", category: "Robots", config: { style: "bottts", seed: "imax-laser", options: { backgroundColor: ["1e293b"] } } },
  { id: "p-37", label: "AI Critic", category: "Robots", config: { style: "bottts", seed: "rotten-bot", options: { backgroundColor: ["312e81"] } } },
  { id: "p-38", label: "Droid Unit", category: "Robots", config: { style: "bottts", seed: "astromech-77", options: { backgroundColor: ["18181b"] } } },
  { id: "p-39", label: "Arcade Hero", category: "Robots", config: { style: "pixel-art", seed: "8bit-cinema", options: { backgroundColor: ["4f46e5"] } } },
  { id: "p-40", label: "Retro Gamer", category: "Robots", config: { style: "pixel-art", seed: "vhs-arcade", options: { backgroundColor: ["db2777"] } } },
  { id: "p-41", label: "Pixel Knight", category: "Robots", config: { style: "pixel-art", seed: "fantasy-quest", options: { backgroundColor: ["059669"] } } },
  { id: "p-42", label: "Cyber Punk", category: "Robots", config: { style: "pixel-art", seed: "neon-tokyo", options: { backgroundColor: ["d97706"] } } },

  // Abstract (Shapes)
  { id: "p-43", label: "Prism", category: "Abstract", config: { style: "shapes", seed: "anamorphic-lens", options: { backgroundColor: ["18181b"] } } },
  { id: "p-44", label: "Aperture", category: "Abstract", config: { style: "shapes", seed: "35mm-shutter", options: { backgroundColor: ["27272a"] } } },
  { id: "p-45", label: "Spotlight", category: "Abstract", config: { style: "shapes", seed: "premiere-gold", options: { backgroundColor: ["1c1917"] } } },
  { id: "p-46", label: "Kaleidoscope", category: "Abstract", config: { style: "shapes", seed: "technicolor", options: { backgroundColor: ["0f172a"] } } },
  { id: "p-47", label: "Monolith", category: "Abstract", config: { style: "shapes", seed: "odyssey-2001", options: { backgroundColor: ["1e1b4b"] } } },
  { id: "p-48", label: "Eclipse", category: "Abstract", config: { style: "shapes", seed: "solar-flare", options: { backgroundColor: ["3f1d2e"] } } },
];

export const BACKGROUND_SWATCHES: ReadonlyArray<{ label: string; hex: string }> = [
  { label: "Amber", hex: "f59e0b" },
  { label: "Crimson", hex: "e11d48" },
  { label: "Violet", hex: "7c3aed" },
  { label: "Indigo", hex: "4f46e5" },
  { label: "Blue", hex: "2563eb" },
  { label: "Cyan", hex: "0891b2" },
  { label: "Emerald", hex: "059669" },
  { label: "Orange", hex: "ea580c" },
  { label: "Pink", hex: "db2777" },
  { label: "Slate", hex: "334155" },
  { label: "Zinc", hex: "18181b" },
  { label: "Transparent", hex: "transparent" },
];

const styleInstances = new Map<string, Style<unknown>>();
const descriptorInstances = new Map<string, OptionsDescriptor>();
const dataUriCache = new Map<string, string>();

function getStyleInstance(styleKey: string): Style<unknown> | null {
  const entry = AVATAR_STYLE_DEFINITIONS[styleKey];
  if (!entry) return null;
  if (!styleInstances.has(styleKey)) {
    styleInstances.set(styleKey, new Style(entry.definition));
  }
  return styleInstances.get(styleKey)!;
}

export function getStyleDescriptor(styleKey: string): OptionsDescriptor | null {
  const style = getStyleInstance(styleKey);
  if (!style) return null;
  if (!descriptorInstances.has(styleKey)) {
    descriptorInstances.set(styleKey, new OptionsDescriptor(style));
  }
  return descriptorInstances.get(styleKey)!;
}

export function renderAvatarDataUri(
  avatar?: UserAvatar | null,
  size = 128
): string | null {
  if (!avatar?.style || !avatar?.seed) return null;
  const style = getStyleInstance(avatar.style);
  if (!style) return null;

  const cacheKey = `${size}:${avatar.style}:${avatar.seed}:${JSON.stringify(
    avatar.options ?? {}
  )}`;
  const cached = dataUriCache.get(cacheKey);
  if (cached) return cached;

  try {
    const uri = new Avatar(style, {
      seed: avatar.seed,
      size,
      ...(avatar.options ?? {}),
    }).toDataUri();

    if (dataUriCache.size > 400) {
      dataUriCache.clear();
    }
    dataUriCache.set(cacheKey, uri);
    return uri;
  } catch {
    return null;
  }
}