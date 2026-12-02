"use client";

import axios from "axios";
import {
  Check,
  Dices,
  Loader2,
  Palette,
  RotateCcw,
  Shuffle,
  Sliders,
  Sparkles,
  X,
} from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";

import api from "@/lib/api";
import {
  AVATAR_PRESETS,
  AVATAR_STYLES,
  BACKGROUND_SWATCHES,
  PRESET_CATEGORIES,
  getStyleDescriptor,
  type PresetCategory,
} from "@/lib/avatars";
import type { User, UserAvatar as UserAvatarConfig } from "@/lib/types";
import UserAvatar from "@/components/UserAvatar";
import { useNotification } from "@/components/notifications/notification-provider";

interface AvatarPickerModalProps {
  open: boolean;
  onClose: () => void;
  currentAvatar?: UserAvatarConfig | null;
  displayName: string;
  username: string;
  onSaved: (updatedUser: User | null) => void;
}

type TabMode = "presets" | "customize";

function randomSeed(): string {
  return `cinema-${Math.random().toString(36).slice(2, 9)}`;
}

function formatTraitLabel(key: string): string {
  return key
    .replace(/Variant$/, "")
    .replace(/Color$/, " Color")
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

export default function AvatarPickerModal({
  open,
  onClose,
  currentAvatar,
  displayName,
  username,
  onSaved,
}: AvatarPickerModalProps) {
  const { showNotification } = useNotification();

  const [tab, setTab] = useState<TabMode>("presets");
  const [presetCategory, setPresetCategory] = useState<PresetCategory>("All");
  const [draft, setDraft] = useState<UserAvatarConfig>(() => ({
    style: currentAvatar?.style || "adventurer",
    seed: currentAvatar?.seed || username || "cinema-fan",
    options: { ...(currentAvatar?.options ?? { backgroundColor: ["f59e0b"] }) },
  }));
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft({
      style: currentAvatar?.style || "adventurer",
      seed: currentAvatar?.seed || username || "cinema-fan",
      options: {
        ...(currentAvatar?.options ?? { backgroundColor: ["f59e0b"] }),
      },
    });
  }, [open, currentAvatar, username]);

  const filteredPresets = useMemo(() => {
    if (presetCategory === "All") return AVATAR_PRESETS;
    return AVATAR_PRESETS.filter((p) => p.category === presetCategory);
  }, [presetCategory]);

  // Discover customizable traits & color options for the active DiceBear style
  const traitControls = useMemo(() => {
    const descriptor = getStyleDescriptor(draft.style);
    if (!descriptor) return [];

    const optionsMap =
      (descriptor as unknown as { options?: Record<string, unknown> })
        .options ?? {};

    const controls: Array<{
      key: string;
      label: string;
      kind: "variant" | "color";
      values: string[];
      probabilityKey?: string;
    }> = [];

    for (const [key, rawSchema] of Object.entries(optionsMap)) {
      if (
        key === "seed" ||
        key === "size" ||
        key === "scale" ||
        key === "rotate" ||
        key === "translateX" ||
        key === "translateY" ||
        key === "radius" ||
        key === "clip" ||
        key === "flip" ||
        key === "randomizeIds" ||
        key === "backgroundColor" ||
        key === "backgroundType" ||
        key === "backgroundRotation"
      ) {
        continue;
      }

      const schema = rawSchema as {
        items?: { enum?: string[]; pattern?: string };
        enum?: string[];
      };

      const enumValues = schema?.items?.enum ?? schema?.enum;
      if (!Array.isArray(enumValues) || enumValues.length === 0) continue;

      const isColor = key.toLowerCase().endsWith("color");
      const baseName = key.replace(/Variant$/, "");
      const probKey = `${baseName}Probability`;
      const hasProbability = Object.prototype.hasOwnProperty.call(
        optionsMap,
        probKey
      );

      controls.push({
        key,
        label: formatTraitLabel(key),
        kind: isColor ? "color" : "variant",
        values: enumValues.slice(0, 24),
        probabilityKey: hasProbability ? probKey : undefined,
      });
    }

    return controls;
  }, [draft.style]);

  if (!open) return null;

  const activeBg = Array.isArray(draft.options?.backgroundColor)
    ? String(draft.options.backgroundColor[0] ?? "")
    : "";

  function handleStyleChange(newStyle: string) {
    setDraft((prev) => ({
      style: newStyle,
      seed: prev.seed || randomSeed(),
      options: activeBg ? { backgroundColor: [activeBg] } : {},
    }));
  }

  function handleShuffleSeed() {
    setDraft((prev) => ({
      ...prev,
      seed: randomSeed(),
      options: activeBg ? { backgroundColor: [activeBg] } : {},
    }));
  }

  function handleRandomizeTraits() {
    const nextOptions: Record<string, unknown> = activeBg
      ? { backgroundColor: [activeBg] }
      : {};

    for (const control of traitControls) {
      if (control.values.length === 0) continue;
      const pick =
        control.values[Math.floor(Math.random() * control.values.length)];
      if (control.kind === "color") {
        nextOptions[control.key] = [pick.replace(/^#/, "")];
      } else {
        // Optional accessories (those with a probability key) appear ~40% of the time
        if (control.probabilityKey && Math.random() > 0.4) {
          nextOptions[control.probabilityKey] = 0;
        } else {
          nextOptions[control.key] = [pick];
          if (control.probabilityKey) {
            nextOptions[control.probabilityKey] = 100;
          }
        }
      }
    }

    setDraft((prev) => ({
      ...prev,
      options: nextOptions,
    }));
  }

  function handleBackgroundSelect(hex: string) {
    setDraft((prev) => {
      const nextOptions = { ...(prev.options ?? {}) };
      if (hex === "transparent") {
        delete nextOptions.backgroundColor;
      } else {
        nextOptions.backgroundColor = [hex];
      }
      return { ...prev, options: nextOptions };
    });
  }

  function handleTraitSelect(
    key: string,
    value: string | null,
    probabilityKey?: string
  ) {
    setDraft((prev) => {
      const nextOptions = { ...(prev.options ?? {}) };
      if (value === null) {
        delete nextOptions[key];
        if (probabilityKey) {
          nextOptions[probabilityKey] = 0;
        }
      } else {
        nextOptions[key] = [value];
        if (probabilityKey) {
          nextOptions[probabilityKey] = 100;
        }
      }
      return { ...prev, options: nextOptions };
    });
  }

  async function handleSave() {
    if (saving || removing) return;
    setSaving(true);
    try {
      const response = await api.patch("/auth/me/avatar", {
        style: draft.style,
        seed: (draft.seed || "").trim() || randomSeed(),
        options: draft.options ?? {},
      });
      onSaved(response.data?.user ?? null);
      showNotification(
        response.data?.message ?? "Avatar updated successfully.",
        "success"
      );
      onClose();
    } catch (error) {
      if (axios.isAxiosError(error)) {
        showNotification(
          error.response?.data?.error ??
            error.response?.data?.message ??
            "Unable to save avatar.",
          "error"
        );
      } else {
        showNotification("Unable to connect to the server.", "error");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveAvatar() {
    if (saving || removing) return;
    setRemoving(true);
    try {
      const response = await api.delete("/auth/me/avatar");
      onSaved(response.data?.user ?? null);
      showNotification(
        response.data?.message ?? "Avatar reset to initials.",
        "success"
      );
      onClose();
    } catch (error) {
      if (axios.isAxiosError(error)) {
        showNotification(
          error.response?.data?.error ??
            error.response?.data?.message ??
            "Unable to remove avatar.",
          "error"
        );
      } else {
        showNotification("Unable to connect to the server.", "error");
      }
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="avatar-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-zinc-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/15 text-amber-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="avatar-modal-title"
                className="text-sm font-bold text-white"
              >
                Choose or Design Your Avatar
              </h2>
              <p className="text-xs text-zinc-400">
                Browse 48 presets, shuffle seeds, or customize individual traits.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close avatar picker"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live Preview + Mode Switcher */}
        <div className="flex flex-col items-center justify-between gap-4 border-b border-white/10 bg-zinc-950/60 px-6 py-4 sm:flex-row">
          <div className="flex items-center gap-4">
            <UserAvatar
              avatar={draft}
              name={displayName}
              username={username}
              size="lg"
              className="rounded-2xl border-2 border-amber-400/60 shadow-lg"
            />
            <div>
              <p className="text-sm font-semibold text-white">{displayName}</p>
              <p className="text-xs text-zinc-400">
                Style:{" "}
                <span className="font-medium text-amber-400 capitalize">
                  {draft.style}
                </span>
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleShuffleSeed}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-amber-400/40 hover:text-amber-300"
                >
                  <Dices className="h-3.5 w-3.5 text-amber-400" />
                  Shuffle Seed
                </button>
                {tab === "customize" && traitControls.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRandomizeTraits}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-amber-400/40 hover:text-amber-300"
                  >
                    <Shuffle className="h-3.5 w-3.5 text-amber-400" />
                    Randomize Traits
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="flex rounded-xl border border-white/10 bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => setTab("presets")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === "presets"
                  ? "bg-amber-400 text-zinc-950"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              48 Presets
            </button>
            <button
              type="button"
              onClick={() => setTab("customize")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                tab === "customize"
                  ? "bg-amber-400 text-zinc-950"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              Edit & Customize
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === "presets" ? (
            <div className="space-y-4">
              {/* Category Filter Pills */}
              <div className="flex flex-wrap gap-1.5">
                {PRESET_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPresetCategory(cat)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      presetCategory === cat
                        ? "border-amber-400 bg-amber-400/15 text-amber-300"
                        : "border-white/10 bg-zinc-950/60 text-zinc-400 hover:border-white/25 hover:text-zinc-200"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {filteredPresets.map((preset) => {
                  const isSelected =
                    draft.style === preset.config.style &&
                    draft.seed === preset.config.seed;

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setDraft({
                          style: preset.config.style,
                          seed: preset.config.seed,
                          options: { ...(preset.config.options ?? {}) },
                        })
                      }
                      className={`group flex cursor-pointer flex-col items-center gap-2 rounded-2xl border p-3 transition ${
                        isSelected
                          ? "border-amber-400 bg-amber-400/10 ring-2 ring-amber-400/30"
                          : "border-white/10 bg-zinc-950/60 hover:border-white/25 hover:bg-zinc-950"
                      }`}
                    >
                      <UserAvatar
                        avatar={preset.config}
                        name={preset.label}
                        size="md"
                        className="rounded-xl transition-transform group-hover:scale-105"
                      />
                      <span
                        className={`truncate text-[11px] font-medium ${
                          isSelected ? "text-amber-300" : "text-zinc-400"
                        }`}
                      >
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Art Style Selector */}
              <div>
                <label className="mb-2 block text-xs font-semibold text-zinc-300">
                  Art Style
                </label>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => handleStyleChange(st.id)}
                      className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        draft.style === st.id
                          ? "border-amber-400 bg-amber-400 text-zinc-950"
                          : "border-white/10 bg-zinc-950 text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Seed Input + Background Color */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="avatar-seed-input"
                    className="mb-2 block text-xs font-semibold text-zinc-300"
                  >
                    Seed Phrase (type any word to generate)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="avatar-seed-input"
                      type="text"
                      maxLength={64}
                      value={draft.seed}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, seed: e.target.value }))
                      }
                      placeholder="e.g. cinephile-42"
                      className="h-9 flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-amber-400/60"
                    />
                    <button
                      type="button"
                      onClick={handleShuffleSeed}
                      title="Random seed"
                      className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-xl border border-white/10 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:border-amber-400/40 hover:text-amber-300"
                    >
                      <Dices className="h-3.5 w-3.5 text-amber-400" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                    <Palette className="h-3.5 w-3.5 text-amber-400" />
                    Background Color
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {BACKGROUND_SWATCHES.map((swatch) => {
                      const selected =
                        swatch.hex === "transparent"
                          ? !activeBg
                          : activeBg === swatch.hex;

                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          title={swatch.label}
                          onClick={() => handleBackgroundSelect(swatch.hex)}
                          className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition ${
                            selected
                              ? "scale-110 border-amber-400 ring-2 ring-amber-400/40"
                              : "border-white/20 hover:scale-105"
                          }`}
                          style={{
                            backgroundColor:
                              swatch.hex === "transparent"
                                ? "transparent"
                                : `#${swatch.hex}`,
                          }}
                        >
                          {swatch.hex === "transparent" && (
                            <span className="text-[10px] font-bold text-zinc-400">
                              ∅
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Dynamic Visual Trait & Palette Controls */}
              {traitControls.map((control) => {
                const currentArr = Array.isArray(draft.options?.[control.key])
                  ? (draft.options?.[control.key] as string[])
                  : [];
                const selectedVal = currentArr[0] ?? null;

                return (
                  <div
                    key={control.key}
                    className="rounded-2xl border border-white/10 bg-zinc-950/50 p-4"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-200">
                        {control.label}
                      </span>
                      {selectedVal && (
                        <button
                          type="button"
                          onClick={() =>
                            handleTraitSelect(
                              control.key,
                              null,
                              control.probabilityKey
                            )
                          }
                          className="cursor-pointer text-[11px] text-zinc-400 hover:text-amber-300"
                        >
                          Reset / None
                        </button>
                      )}
                    </div>

                    {control.kind === "color" ? (
                      <div className="flex flex-wrap gap-2">
                        {control.values.map((hex) => {
                          const cleanHex = hex.replace(/^#/, "");
                          const isSelected = selectedVal === cleanHex;
                          return (
                            <button
                              key={cleanHex}
                              type="button"
                              onClick={() =>
                                handleTraitSelect(control.key, cleanHex)
                              }
                              className={`h-7 w-7 cursor-pointer rounded-full border transition ${
                                isSelected
                                  ? "scale-110 border-amber-400 ring-2 ring-amber-400/40"
                                  : "border-white/20 hover:scale-105"
                              }`}
                              style={{ backgroundColor: `#${cleanHex}` }}
                            />
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
                        {control.values.map((val) => {
                          const isSelected = selectedVal === val;
                          const previewOptions: Record<string, unknown> = {
                            ...(draft.options ?? {}),
                            [control.key]: [val],
                          };
                          if (control.probabilityKey) {
                            previewOptions[control.probabilityKey] = 100;
                          }

                          return (
                            <button
                              key={val}
                              type="button"
                              onClick={() =>
                                handleTraitSelect(
                                  control.key,
                                  val,
                                  control.probabilityKey
                                )
                              }
                              className={`flex cursor-pointer items-center justify-center rounded-xl border p-1.5 transition ${
                                isSelected
                                  ? "border-amber-400 bg-amber-400/15 ring-2 ring-amber-400/30"
                                  : "border-white/10 bg-zinc-900 hover:border-white/30"
                              }`}
                            >
                              <UserAvatar
                                avatar={{
                                  style: draft.style,
                                  seed: draft.seed || "preview",
                                  options: previewOptions,
                                }}
                                size="sm"
                                className="h-10 w-10 rounded-lg border-0"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-zinc-950/80 px-6 py-4">
          {currentAvatar ? (
            <button
              type="button"
              onClick={handleRemoveAvatar}
              disabled={removing || saving}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
            >
              {removing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              Reset to Initials
            </button>
          ) : (
            <span className="text-xs text-zinc-500">
              Currently using default initials
            </span>
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-9 cursor-pointer rounded-xl border border-white/10 px-4 text-xs font-semibold text-zinc-300 transition hover:bg-white/5 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || removing}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-amber-400 px-5 text-xs font-semibold text-zinc-950 shadow-lg shadow-amber-500/15 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Save Avatar
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}