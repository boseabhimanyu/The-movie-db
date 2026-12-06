"use client";

import axios from "axios";
import { FormEvent, useEffect, useState } from "react";
import { Switch } from "@headlessui/react";
import { Plus, ShieldAlert, ShieldCheck, X } from "lucide-react";
import api from "@/lib/api";
import { useNotification } from "@/components/notifications/notification-provider";

type MenuMaxDepth = {
  top: number;
  left: number;
  bottom: number;
};

type StreamingSetupMode = "cuelinks" | "amazonaffiliate";

type StreamingMonthlyUsage = {
  month: string;
  used: number;
  limit: number;
  remaining: number;
};

type Settings = {
  registration_enabled: boolean;
  two_factor_enabled: boolean;
  login_with_primary_email: boolean;
  login_with_username: boolean;
  login_with_phone: boolean;
  unverified_max_reviews: number;
  daily_report_limit: number;
  streaming_enabled: boolean;
  streaming_setup_mode: StreamingSetupMode;
  menu_max_depth: MenuMaxDepth;
};

type ModerationWordType = "blocked" | "allowed";

type ModerationWords = {
  blocked: string[];
  allowed: string[];
};

const defaultSettings: Settings = {
  registration_enabled: false,
  two_factor_enabled: false,
  login_with_primary_email: false,
  login_with_username: false,
  login_with_phone: false,
  unverified_max_reviews: 3,
  daily_report_limit: 10,
  streaming_enabled: false,
  streaming_setup_mode: "cuelinks",
  menu_max_depth: {
    top: 1,
    left: 1,
    bottom: 1,
  },
};

const defaultModerationWords: ModerationWords = {
  blocked: [],
  allowed: [],
};

const REVIEW_LIMIT_PRESETS = [0, 1, 2, 3, 5, 10, 20, 50];
const REPORT_LIMIT_PRESETS = [0, 3, 5, 10, 15, 25, 50];

function getErrorMessage(error: unknown, fallback: string) {
  if (axios.isAxiosError(error)) {
    return (
      error.response?.data?.error ??
      error.response?.data?.message ??
      fallback
    );
  }

  return fallback;
}

function normalizeModerationResponse(data: unknown): ModerationWords {
  const raw = (data ?? {}) as Partial<ModerationWords>;
  return {
    blocked: Array.isArray(raw.blocked) ? raw.blocked : [],
    allowed: Array.isArray(raw.allowed) ? raw.allowed : [],
  };
}

function parseWordInput(raw: string): string[] {
  const parts = raw
    .split(/[,\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  return Array.from(new Set(parts));
}

function ToggleRow({
  label,
  description,
  enabled,
  onChange,
}: {
  label: string;
  description?: string;
  enabled: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-4 rounded-2xl border px-4 py-4 backdrop-blur-xl transition-all ${
        enabled
          ? "border-green-200/80 bg-green-50/60"
          : "border-red-200/80 bg-red-50/60"
      }`}
    >
      <div className="min-w-0">
        <p
          className={`text-sm font-medium ${
            enabled ? "text-green-900" : "text-red-900"
          }`}
        >
          {label}
        </p>

        {description && (
          <p
            className={`mt-1 text-sm ${
              enabled ? "text-green-800/70" : "text-red-800/70"
            }`}
          >
            {description}
          </p>
        )}
      </div>

      <Switch
        checked={enabled}
        onChange={onChange}
        aria-label={label}
        className={`group relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition ${
          enabled ? "bg-green-500/80" : "bg-red-400/80"
        }`}
      >
        <span
          className={`inline-block size-6 rounded-full bg-white shadow-md transition-transform ${
            enabled ? "translate-x-7" : "translate-x-1"
          }`}
        />
      </Switch>
    </div>
  );
}

function MenuDepthSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-zinc-800">{label}</span>

      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 h-11 w-full rounded-xl border border-white/70 bg-white/60 px-3 text-sm text-zinc-900 outline-none backdrop-blur-xl transition focus:border-white focus:ring-2 focus:ring-white/60"
      >
        {[1, 2, 3, 4, 5].map((depth) => (
          <option key={depth} value={depth}>
            {depth}
          </option>
        ))}
      </select>
    </label>
  );
}

export default function SettingsPage() {
  const { showNotification } = useNotification();

  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [originalSettings, setOriginalSettings] =
    useState<Settings>(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Streaming API monthly usage state
  const [streamingUsage, setStreamingUsage] =
    useState<StreamingMonthlyUsage | null>(null);

  // Word moderation state
  const [moderationWords, setModerationWords] = useState<ModerationWords>(
    defaultModerationWords,
  );
  const [moderationLoading, setModerationLoading] = useState(true);
  const [wordInput, setWordInput] = useState("");
  const [wordType, setWordType] = useState<ModerationWordType>("blocked");
  const [addingWords, setAddingWords] = useState(false);
  const [removingWordKey, setRemovingWordKey] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      const [settingsRes, moderationRes, usageRes] = await Promise.allSettled([
        api.get<Settings>("/admin/settings"),
        api.get<ModerationWords>("/admin/moderation/words"),
        api.get<StreamingMonthlyUsage>("/admin/streaming/usage"),
      ]);

      if (settingsRes.status === "fulfilled") {
        const data = settingsRes.value.data;
        const loaded: Settings = {
          ...defaultSettings,
          ...data,
          streaming_enabled:
            typeof data?.streaming_enabled === "boolean"
              ? data.streaming_enabled
              : defaultSettings.streaming_enabled,
          streaming_setup_mode:
            data?.streaming_setup_mode === "amazonaffiliate"
              ? "amazonaffiliate"
              : "cuelinks",
          unverified_max_reviews:
            typeof data?.unverified_max_reviews === "number"
              ? data.unverified_max_reviews
              : defaultSettings.unverified_max_reviews,
          daily_report_limit:
            typeof data?.daily_report_limit === "number"
              ? data.daily_report_limit
              : defaultSettings.daily_report_limit,
        };
        setSettings(loaded);
        setOriginalSettings(loaded);
      } else {
        showNotification(
          getErrorMessage(settingsRes.reason, "Unable to load settings."),
          "error",
        );
      }

      if (moderationRes.status === "fulfilled") {
        setModerationWords(
          normalizeModerationResponse(moderationRes.value.data),
        );
      } else {
        showNotification(
          getErrorMessage(
            moderationRes.reason,
            "Unable to load moderation words.",
          ),
          "error",
        );
      }

      if (usageRes.status === "fulfilled" && usageRes.value.data) {
        setStreamingUsage(usageRes.value.data);
      }

      setLoading(false);
      setModerationLoading(false);
    }

    loadData();
  }, [showNotification]);

  function updateSetting<K extends keyof Settings>(
    key: K,
    value: Settings[K],
  ) {
    setSettings((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function updateMenuDepth(key: keyof MenuMaxDepth, value: number) {
    setSettings((current) => ({
      ...current,
      menu_max_depth: {
        ...current.menu_max_depth,
        [key]: value,
      },
    }));
  }

  function handleUnverifiedMaxReviewsChange(rawValue: string) {
    if (rawValue === "") {
      updateSetting("unverified_max_reviews", 0);
      return;
    }

    const parsed = Number.parseInt(rawValue, 10);
    if (Number.isNaN(parsed)) {
      return;
    }

    updateSetting("unverified_max_reviews", Math.max(0, parsed));
  }

  function handleDailyReportLimitChange(rawValue: string) {
    if (rawValue === "") {
      updateSetting("daily_report_limit", 0);
      return;
    }

    const parsed = Number.parseInt(rawValue, 10);
    if (Number.isNaN(parsed)) {
      return;
    }

    updateSetting("daily_report_limit", Math.max(0, parsed));
  }

  function handleCancel() {
    setSettings(originalSettings);
  }

  async function handleSave() {
    setSaving(true);

    try {
      const payload: Settings = {
        ...settings,
        unverified_max_reviews: Math.max(
          0,
          Math.floor(settings.unverified_max_reviews || 0),
        ),
        daily_report_limit: Math.max(
          0,
          Math.floor(settings.daily_report_limit || 0),
        ),
      };

      const response = await api.patch("/admin/settings", payload);

      const updatedSettings: Settings = {
        ...payload,
        ...(response.data ?? {}),
      };

      setSettings(updatedSettings);
      setOriginalSettings(updatedSettings);

      showNotification(
        response.data?.message ?? "Settings updated successfully.",
        "success",
      );
    } catch (error) {
      showNotification(
        getErrorMessage(error, "Unable to update settings."),
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAddModerationWords(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const words = parseWordInput(wordInput);
    if (words.length === 0 || addingWords) return;

    setAddingWords(true);
    try {
      const response = await api.post<ModerationWords>(
        "/admin/moderation/words",
        {
          words,
          type: wordType,
        },
      );

      setModerationWords(normalizeModerationResponse(response.data));
      setWordInput("");
      showNotification(
        `Added ${words.length} ${words.length === 1 ? "word" : "words"} to ${wordType} list.`,
        "success",
      );
    } catch (error) {
      showNotification(
        getErrorMessage(error, "Unable to add moderation words."),
        "error",
      );
    } finally {
      setAddingWords(false);
    }
  }

  async function handleRemoveModerationWord(
    word: string,
    type: ModerationWordType,
  ) {
    const key = `${type}:${word}`;
    if (removingWordKey) return;

    setRemovingWordKey(key);
    try {
      const response = await api.delete<ModerationWords>(
        "/admin/moderation/words",
        {
          data: {
            words: [word],
            type,
          },
        },
      );

      setModerationWords(normalizeModerationResponse(response.data));
      showNotification(
        `Removed "${word}" from ${type} list.`,
        "success",
      );
    } catch (error) {
      showNotification(
        getErrorMessage(error, "Unable to remove word."),
        "error",
      );
    } finally {
      setRemovingWordKey(null);
    }
  }

  if (loading) {
    return (
      <main className="p-4 sm:p-6 lg:p-8">
        <div className="glass rounded-3xl p-6">
          <p className="text-sm text-zinc-600">Loading settings...</p>
        </div>
      </main>
    );
  }

  const isPresetValue = REVIEW_LIMIT_PRESETS.includes(
    settings.unverified_max_reviews,
  );
  const isReportPresetValue = REPORT_LIMIT_PRESETS.includes(
    settings.daily_report_limit,
  );

  const usagePercentage =
    streamingUsage && streamingUsage.limit > 0
      ? Math.min(
          100,
          Math.round((streamingUsage.used / streamingUsage.limit) * 100),
        )
      : 0;

  return (
    <main className="p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

        <p className="mt-1 text-sm text-zinc-600">
          Manage application settings.
        </p>
      </div>

      <div className="space-y-6">
        <section className="glass rounded-3xl p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">Registration</h2>

            <p className="mt-1 text-sm text-zinc-600">
              Control whether new users can register.
            </p>
          </div>

          <div className="mt-5">
            <ToggleRow
              label="Registration"
              description="Allow new users to create an account."
              enabled={settings.registration_enabled}
              onChange={(value) =>
                updateSetting("registration_enabled", value)
              }
            />
          </div>
        </section>

        <section className="glass rounded-3xl p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">Login methods</h2>

            <p className="mt-1 text-sm text-zinc-600">
              Choose which identifiers users can use to sign in.
            </p>
          </div>

          <div className="mt-5 space-y-3">
            <ToggleRow
              label="Primary email"
              enabled={settings.login_with_primary_email}
              onChange={(value) =>
                updateSetting("login_with_primary_email", value)
              }
            />

            <ToggleRow
              label="Username"
              enabled={settings.login_with_username}
              onChange={(value) =>
                updateSetting("login_with_username", value)
              }
            />

            <ToggleRow
              label="Phone"
              enabled={settings.login_with_phone}
              onChange={(value) => updateSetting("login_with_phone", value)}
            />
          </div>
        </section>

        <section className="glass rounded-3xl p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">
              Two-factor authentication
            </h2>

            <p className="mt-1 text-sm text-zinc-600">
              Control whether two-factor authentication is enabled for the
              application.
            </p>
          </div>

          <div className="mt-5">
            <ToggleRow
              label="Two-factor authentication"
              description="Enable the application's 2FA configuration."
              enabled={settings.two_factor_enabled}
              onChange={(value) =>
                updateSetting("two_factor_enabled", value)
              }
            />
          </div>
        </section>

        <section className="glass rounded-3xl p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">
              Unverified account limits
            </h2>

            <p className="mt-1 text-sm text-zinc-600">
              Set the maximum number of reviews a user can submit before
              verifying their email address.
            </p>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-zinc-800">
                Quick preset
              </span>

              <select
                value={
                  isPresetValue
                    ? String(settings.unverified_max_reviews)
                    : "custom"
                }
                onChange={(event) => {
                  const val = event.target.value;
                  if (val !== "custom") {
                    updateSetting("unverified_max_reviews", Number(val));
                  }
                }}
                className="mt-2 h-11 w-full rounded-xl border border-white/70 bg-white/60 px-3 text-sm text-zinc-900 outline-none backdrop-blur-xl transition focus:border-white focus:ring-2 focus:ring-white/60"
              >
                {REVIEW_LIMIT_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset === 0
                      ? "0 (Require verification first)"
                      : `${preset} ${preset === 1 ? "review" : "reviews"}`}
                  </option>
                ))}
                {!isPresetValue && (
                  <option value="custom">
                    Custom ({settings.unverified_max_reviews})
                  </option>
                )}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-zinc-800">
                Max reviews (manual entry)
              </span>

              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={settings.unverified_max_reviews}
                onChange={(event) =>
                  handleUnverifiedMaxReviewsChange(event.target.value)
                }
                className="mt-2 h-11 w-full rounded-xl border border-white/70 bg-white/60 px-3 text-sm text-zinc-900 outline-none backdrop-blur-xl transition focus:border-white focus:ring-2 focus:ring-white/60"
              />
            </label>
          </div>
        </section>

        <section className="glass rounded-3xl p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">
              Reporting &amp; moderation
            </h2>

            <p className="mt-1 text-sm text-zinc-600">
              Set the maximum number of reports a user can submit within a
              24-hour window.
            </p>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-zinc-800">
                Quick preset
              </span>

              <select
                value={
                  isReportPresetValue
                    ? String(settings.daily_report_limit)
                    : "custom"
                }
                onChange={(event) => {
                  const val = event.target.value;
                  if (val !== "custom") {
                    updateSetting("daily_report_limit", Number(val));
                  }
                }}
                className="mt-2 h-11 w-full rounded-xl border border-white/70 bg-white/60 px-3 text-sm text-zinc-900 outline-none backdrop-blur-xl transition focus:border-white focus:ring-2 focus:ring-white/60"
              >
                {REPORT_LIMIT_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset === 0
                      ? "0 (Disable reporting)"
                      : `${preset} ${preset === 1 ? "report" : "reports"} / 24h`}
                  </option>
                ))}
                {!isReportPresetValue && (
                  <option value="custom">
                    Custom ({settings.daily_report_limit})
                  </option>
                )}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-zinc-800">
                Max daily reports (manual entry)
              </span>

              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={settings.daily_report_limit}
                onChange={(event) =>
                  handleDailyReportLimitChange(event.target.value)
                }
                className="mt-2 h-11 w-full rounded-xl border border-white/70 bg-white/60 px-3 text-sm text-zinc-900 outline-none backdrop-blur-xl transition focus:border-white focus:ring-2 focus:ring-white/60"
              />
            </label>
          </div>
        </section>

        <section className="glass rounded-3xl p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">Word moderation</h2>

            <p className="mt-1 text-sm text-zinc-600">
              Manage custom blocked words and allowed exceptions for user
              reviews and text content. Changes apply immediately.
            </p>
          </div>

          <form
            onSubmit={handleAddModerationWords}
            className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <label className="block flex-1">
              <span className="text-sm font-medium text-zinc-800">
                Words or phrases (comma-separated)
              </span>

              <input
                type="text"
                value={wordInput}
                onChange={(event) => setWordInput(event.target.value)}
                placeholder="e.g. spoilerspam, fakegiveaway"
                disabled={addingWords}
                className="mt-2 h-11 w-full rounded-xl border border-white/70 bg-white/60 px-3.5 text-sm text-zinc-900 placeholder-zinc-400 outline-none backdrop-blur-xl transition focus:border-white focus:ring-2 focus:ring-white/60 disabled:opacity-60"
              />
            </label>

            <label className="block sm:w-44">
              <span className="text-sm font-medium text-zinc-800">List</span>

              <select
                value={wordType}
                onChange={(event) =>
                  setWordType(event.target.value as ModerationWordType)
                }
                disabled={addingWords}
                className="mt-2 h-11 w-full rounded-xl border border-white/70 bg-white/60 px-3 text-sm text-zinc-900 outline-none backdrop-blur-xl transition focus:border-white focus:ring-2 focus:ring-white/60 disabled:opacity-60"
              >
                <option value="blocked">Blocked</option>
                <option value="allowed">Allowed</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={addingWords || parseWordInput(wordInput).length === 0}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-sm font-medium text-white shadow-sm transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>{addingWords ? "Adding..." : "Add words"}</span>
            </button>
          </form>

          {moderationLoading ? (
            <p className="mt-5 text-sm text-zinc-500">
              Loading moderation words...
            </p>
          ) : (
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {/* Blocked words */}
              <div className="rounded-2xl border border-red-200/80 bg-red-50/50 p-4 backdrop-blur-xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-red-700" />
                    <h3 className="text-sm font-semibold text-red-900">
                      Blocked words
                    </h3>
                  </div>
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                    {moderationWords.blocked.length}
                  </span>
                </div>

                {moderationWords.blocked.length === 0 ? (
                  <p className="mt-3 text-xs text-red-800/70">
                    No custom blocked words configured.
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {moderationWords.blocked.map((word) => {
                      const isRemoving = removingWordKey === `blocked:${word}`;
                      return (
                        <span
                          key={word}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white/80 px-2.5 py-1 text-xs font-medium text-red-950 shadow-2xs"
                        >
                          <span>{word}</span>
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveModerationWord(word, "blocked")
                            }
                            disabled={Boolean(removingWordKey)}
                            aria-label={`Remove blocked word ${word}`}
                            className="rounded-md p-0.5 text-red-600 transition hover:bg-red-100 hover:text-red-900 disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Allowed words */}
              <div className="rounded-2xl border border-green-200/80 bg-green-50/50 p-4 backdrop-blur-xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-green-700" />
                    <h3 className="text-sm font-semibold text-green-900">
                      Allowed exceptions
                    </h3>
                  </div>
                  <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                    {moderationWords.allowed.length}
                  </span>
                </div>

                {moderationWords.allowed.length === 0 ? (
                  <p className="mt-3 text-xs text-green-800/70">
                    No allowed exceptions configured.
                  </p>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {moderationWords.allowed.map((word) => {
                      const isRemoving = removingWordKey === `allowed:${word}`;
                      return (
                        <span
                          key={word}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-green-200 bg-white/80 px-2.5 py-1 text-xs font-medium text-green-950 shadow-2xs"
                        >
                          <span>{word}</span>
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveModerationWord(word, "allowed")
                            }
                            disabled={Boolean(removingWordKey)}
                            aria-label={`Remove allowed word ${word}`}
                            className="rounded-md p-0.5 text-green-600 transition hover:bg-green-100 hover:text-green-900 disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="glass rounded-3xl p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">Where to Watch</h2>

            <p className="mt-1 text-sm text-zinc-600">
              Show or hide streaming availability sections across movie and TV
              show pages.
            </p>
          </div>

          <div className="mt-5 space-y-4">
            <ToggleRow
              label="Streaming availability"
              description="Display streaming, rental, and purchase providers on title pages."
              enabled={settings.streaming_enabled}
              onChange={(value) => updateSetting("streaming_enabled", value)}
            />

            {settings.streaming_enabled && (
              <label className="block pt-1">
                <span className="text-sm font-medium text-zinc-800">
                  Active setup mode
                </span>

                <select
                  value={settings.streaming_setup_mode}
                  onChange={(event) =>
                    updateSetting(
                      "streaming_setup_mode",
                      event.target.value as StreamingSetupMode,
                    )
                  }
                  className="mt-2 h-11 w-full rounded-xl border border-white/70 bg-white/60 px-3 text-sm text-zinc-900 outline-none backdrop-blur-xl transition focus:border-white focus:ring-2 focus:ring-white/60 sm:max-w-md"
                >
                  <option value="cuelinks">
                    Setup 1 — RapidAPI + Cuelinks
                  </option>
                  <option value="amazonaffiliate">
                    Setup 2 — Amazon Affiliate (Reserved)
                  </option>
                </select>
              </label>
            )}

            {settings.streaming_enabled &&
              settings.streaming_setup_mode === "cuelinks" &&
              streamingUsage && (
                <div className="rounded-2xl border border-white/70 bg-white/40 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-zinc-800">
                      Monthly RapidAPI usage ({streamingUsage.month} UTC)
                    </span>
                    <span className="text-sm font-semibold text-zinc-900">
                      {streamingUsage.used}
                      {streamingUsage.limit > 0
                        ? ` / ${streamingUsage.limit}`
                        : ""}{" "}
                      calls
                    </span>
                  </div>

                  {streamingUsage.limit > 0 && (
                    <>
                      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-zinc-200/80">
                        <div
                          className={`h-full rounded-full transition-all ${
                            usagePercentage >= 90
                              ? "bg-red-500"
                              : usagePercentage >= 70
                                ? "bg-amber-500"
                                : "bg-emerald-500"
                          }`}
                          style={{ width: `${usagePercentage}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-zinc-500">
                        {streamingUsage.remaining} requests remaining this
                        month.
                      </p>
                    </>
                  )}
                </div>
              )}
          </div>
        </section>

        <section className="glass rounded-3xl p-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">Menu depth</h2>

            <p className="mt-1 text-sm text-zinc-600">
              Set the maximum nesting depth for each menu position.
            </p>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <MenuDepthSelect
              label="Top"
              value={settings.menu_max_depth.top}
              onChange={(value) => updateMenuDepth("top", value)}
            />

            <MenuDepthSelect
              label="Left"
              value={settings.menu_max_depth.left}
              onChange={(value) => updateMenuDepth("left", value)}
            />

            <MenuDepthSelect
              label="Bottom"
              value={settings.menu_max_depth.bottom}
              onChange={(value) => updateMenuDepth("bottom", value)}
            />
          </div>
        </section>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            className="h-11 rounded-xl border border-white/80 bg-white/60 px-5 text-sm font-medium text-zinc-800 shadow-sm transition hover:bg-white/80 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="h-11 rounded-xl bg-zinc-900 px-5 text-sm font-medium text-white shadow-lg shadow-black/10 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </div>
    </main>
  );
}