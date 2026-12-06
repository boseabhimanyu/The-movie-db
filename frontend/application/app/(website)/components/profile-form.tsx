"use client";

import axios from "axios";
import Link from "next/link";
import {
  AlertCircle,
  BadgeCheck,
  Bookmark,
  Calendar,
  Camera,
  Check,
  ExternalLink,
  EyeOff,
  FileText,
  Globe,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Send,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";

import api from "@/lib/api";
import type { User, UserAvatar as UserAvatarConfig } from "@/lib/types";
import { useAuth } from "@/app/context/AuthContext";
import UserAvatar from "@/components/UserAvatar";
import AvatarPickerModal from "@/components/AvatarPickerModal";
import { useNotification } from "@/components/notifications/notification-provider";

type ProfileFormProps = {
  user: User;
};

type CountryOption = {
  code: string;
  name: string;
};

const MAX_BIO_LENGTH = 500;
const RESEND_COOLDOWN_SECONDS = 60;

const GENDER_OPTIONS = [
  { value: "", label: "Prefer not to specify" },
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "non-binary", label: "Non-binary" },
  { value: "prefer-not-to-say", label: "Prefer not to say" },
  { value: "other", label: "Other" },
];

function formatDateForApi(value: string) {
  if (!value) return "";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  const [, year, month, day] = match;
  return `${day}-${month}-${year}`;
}

function formatDateForInput(value?: string | null) {
  if (!value) return "";
  const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})T/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return `${year}-${month}-${day}`;
  }
  const dmyMatch = value.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmyMatch) {
    const [, day, month, year] = dmyMatch;
    return `${year}-${month}-${day}`;
  }
  return "";
}

export default function ProfileFormRoot({ user }: ProfileFormProps) {
  const { showNotification } = useNotification();
  const { refreshAuth } = useAuth();

  const isGoogleAccount = Boolean(user.isGoogleAccount);

  const [firstName, setFirstName] = useState(user.firstName ?? "");
  const [lastName, setLastName] = useState(user.lastName ?? "");
  const [username, setUsername] = useState(user.username ?? "");
  const [email, setEmail] = useState(user.email ?? "");
  const [savedEmail, setSavedEmail] = useState(user.email ?? "");
  const [emailVerified, setEmailVerified] = useState(
    Boolean(user.emailVerified),
  );
  const [phone, setPhone] = useState(user.phone ?? "");
  const [gender, setGender] = useState(user.gender ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(
    formatDateForInput(user.dateOfBirth),
  );
  const [country, setCountry] = useState(user.country ?? "");
  const [bio, setBio] = useState(user.bio ?? "");
  const [isProfilePublic, setIsProfilePublic] = useState(
    Boolean(user.isProfilePublic),
  );
  const [avatar, setAvatar] = useState<UserAvatarConfig | null>(
    user.avatar ?? null,
  );
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);

  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [countriesLoading, setCountriesLoading] = useState(false);
  const [loading, setLoading] = useState(false);

  // Email verification dispatch state
  const [sendingVerification, setSendingVerification] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    let active = true;

    async function fetchCountries() {
      setCountriesLoading(true);
      try {
        const response = await api.get("/countries");
        if (active && Array.isArray(response.data?.countries)) {
          setCountries(response.data.countries);
        }
      } catch {
        // Keep current country code selectable even if list fails to load
      } finally {
        if (active) setCountriesLoading(false);
      }
    }

    fetchCountries();
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);

    try {
      const apiDateOfBirth = formatDateForApi(dateOfBirth);
      const trimmedEmail = email.trim();

      const payload: Record<string, unknown> = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: username.trim(),
        phone: phone.trim(),
        gender: gender.trim(),
        dateOfBirth: apiDateOfBirth,
        country: country.trim(),
        bio: bio.trim(),
        isProfilePublic,
      };

      if (!isGoogleAccount) {
        payload.email = trimmedEmail;
      }

      const response = await api.patch("/auth/me", payload);

      if (response.data?.user) {
        const updatedUser = response.data.user as User;
        setBio(updatedUser.bio ?? "");
        setCountry(updatedUser.country ?? "");
        setGender(updatedUser.gender ?? "");
        setEmail(updatedUser.email ?? trimmedEmail);
        setSavedEmail(updatedUser.email ?? trimmedEmail);
        setEmailVerified(Boolean(updatedUser.emailVerified));
        setIsProfilePublic(Boolean(updatedUser.isProfilePublic));
      } else if (
        !isGoogleAccount &&
        trimmedEmail.toLowerCase() !== savedEmail.toLowerCase()
      ) {
        setSavedEmail(trimmedEmail);
        setEmailVerified(false);
        setVerificationSent(false);
      }

      await refreshAuth();

      showNotification(
        response.data?.message ?? "Profile updated successfully.",
        "success",
      );
    } catch (error) {
      if (axios.isAxiosError(error)) {
        showNotification(
          error.response?.data?.message ??
            error.response?.data?.error ??
            "Unable to update profile.",
          "error",
        );
      } else {
        showNotification("Unable to connect to the server.", "error");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSendVerificationEmail() {
    if (sendingVerification || resendCooldown > 0 || !savedEmail) return;

    setSendingVerification(true);
    try {
      const response = await api.post("/auth/send-verification-email", {
        email: savedEmail,
      });

      setVerificationSent(true);
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      showNotification(
        response.data?.message ??
          `Verification email sent to ${savedEmail}. Please check your inbox.`,
        "success",
      );
    } catch (error) {
      if (axios.isAxiosError(error)) {
        showNotification(
          error.response?.data?.message ??
            error.response?.data?.error ??
            "Unable to send verification email.",
          "error",
        );
      } else {
        showNotification("Unable to connect to the server.", "error");
      }
    } finally {
      setSendingVerification(false);
    }
  }

  const displayName =
    [firstName, lastName].filter(Boolean).join(" ") || username || "Member";
  const selectedCountryName =
    countries.find((c) => c.code === country)?.name || country;

  const hasUnsavedEmailChange =
    !isGoogleAccount &&
    email.trim().toLowerCase() !== savedEmail.trim().toLowerCase();

  return (
    <>
      <AvatarPickerModal
        open={avatarModalOpen}
        onClose={() => setAvatarModalOpen(false)}
        currentAvatar={avatar}
        displayName={displayName}
        username={username}
        onSaved={async (updatedUser) => {
          setAvatar(updatedUser?.avatar ?? null);
          await refreshAuth();
        }}
      />

      {/* Top Cinema Strip Banner */}
      <div className="relative h-36 w-full overflow-hidden border-b border-white/10 bg-gradient-to-r from-zinc-950 via-zinc-900 to-zinc-950 sm:h-44">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(251,191,36,0.14),transparent_55%),radial-gradient(circle_at_80%_70%,rgba(245,158,11,0.08),transparent_50%)]" />
        <div className="mx-auto flex h-full max-w-[1280px] items-start justify-between px-4 pt-6 sm:px-6 lg:px-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-zinc-950/70 px-3 py-1 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase backdrop-blur-md">
            Member Profile
          </span>

          {/* Account Sub-Navigation Pills */}
          <nav className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950/80 p-1 backdrop-blur-md">
            <span className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-zinc-950">
              Profile
            </span>
            <Link
              href="/security"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-white/5 hover:text-white"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
              Security
            </Link>
          </nav>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="relative z-10 mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
          {/* LEFT RAIL: Live Identity Card & Quick Shortcuts */}
          <aside className="relative z-10 -mt-14 space-y-5 lg:col-span-4">
            <div className="rounded-3xl border border-white/10 bg-zinc-900/90 p-6 shadow-2xl backdrop-blur-xl">
              {/* Interactive Avatar + Visibility Pill */}
              <div className="flex items-start justify-between gap-4">
                <button
                  type="button"
                  onClick={() => setAvatarModalOpen(true)}
                  title="Change or customize avatar"
                  className="group relative shrink-0 cursor-pointer rounded-2xl focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                >
                  <UserAvatar
                    avatar={avatar}
                    name={displayName}
                    username={username}
                    size="lg"
                    className="h-20 w-20 rounded-2xl border-2 border-amber-400/40 shadow-xl transition group-hover:border-amber-400"
                  />
                  <span className="absolute -right-1.5 -bottom-1.5 flex h-7 w-7 items-center justify-center rounded-full border border-zinc-900 bg-amber-400 text-zinc-950 shadow-md transition group-hover:scale-110">
                    <Camera className="h-3.5 w-3.5" />
                  </span>
                </button>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    isProfilePublic
                      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                      : "border-zinc-700 bg-zinc-800/80 text-zinc-300"
                  }`}
                >
                  {isProfilePublic ? (
                    <>
                      <Globe className="h-3 w-3 text-emerald-400" />
                      Public
                    </>
                  ) : (
                    <>
                      <Lock className="h-3 w-3 text-zinc-400" />
                      Private
                    </>
                  )}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setAvatarModalOpen(true)}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-amber-400 transition hover:text-amber-300"
              >
                <Camera className="h-3.5 w-3.5" />
                {avatar ? "Customize Avatar" : "Choose an Avatar"}
              </button>

              {/* Live Preview Metadata + Verification Status */}
              <div className="mt-4 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-xl font-bold tracking-tight text-white">
                    {displayName}
                  </h1>
                  {emailVerified ? (
                    <span
                      title="Email address verified"
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300"
                    >
                      <BadgeCheck className="h-3.5 w-3.5 text-emerald-400" />
                      Verified
                    </span>
                  ) : (
                    <span
                      title="Email address not verified yet"
                      className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300"
                    >
                      <AlertCircle className="h-3 w-3 text-amber-400" />
                      Unverified
                    </span>
                  )}
                </div>

                {username && (
                  <p className="text-xs font-medium text-amber-400">
                    @{username}
                  </p>
                )}
              </div>

              {bio ? (
                <p className="mt-3 line-clamp-4 text-xs leading-relaxed text-zinc-400">
                  {bio}
                </p>
              ) : (
                <p className="mt-3 text-xs italic text-zinc-500">
                  No bio added yet. Share your favorite genres or directors on
                  the right.
                </p>
              )}

              <div className="mt-5 space-y-2 border-t border-white/10 pt-4 text-xs text-zinc-400">
                {email && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <span className="truncate">{email}</span>
                    </div>
                    {emailVerified && (
                      <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                    )}
                  </div>
                )}
                {selectedCountryName && (
                  <div className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-400/80" />
                    <span>{selectedCountryName}</span>
                  </div>
                )}
              </div>

              {user.username && (
                <div className="mt-4 border-t border-white/10 pt-4">
                  <Link
                    href={`/users/${encodeURIComponent(user.username)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-amber-400/40 hover:bg-amber-400/10 hover:text-amber-300"
                  >
                    <span>View Public Profile</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>

            {/* Quick Cinema Library Links */}
            <div className="rounded-3xl border border-white/10 bg-zinc-900/40 p-4">
              <p className="px-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
                Your Cinema Activity
              </p>
              <div className="mt-2 space-y-1">
                <Link
                  href="/bookmarks"
                  className="flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.04] hover:text-white"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Bookmark className="h-4 w-4 text-amber-400" />
                    Watchlist &amp; Bookmarks
                  </span>
                  <span className="text-zinc-500">→</span>
                </Link>
              </div>
            </div>
          </aside>

          {/* RIGHT COLUMN: Modular Form Cards */}
          <form
            onSubmit={handleSubmit}
            className="relative z-10 space-y-6 lg:-mt-14 lg:col-span-8"
          >
            {/* Card 1: Public Identity & Bio */}
            <section className="rounded-3xl border border-white/10 bg-zinc-900/90 p-5 shadow-2xl backdrop-blur-xl sm:p-7">
              <div className="mb-5 flex items-center gap-2.5 border-b border-white/10 pb-4">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/10 text-amber-400">
                  <UserIcon className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Public Identity
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Your handle, bio, and visibility across public reviews and
                    lists.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <ProfileField
                  id="firstName"
                  label="First name"
                  value={firstName}
                  autoComplete="given-name"
                  onChange={(e) => setFirstName(e.target.value)}
                />

                <ProfileField
                  id="lastName"
                  label="Last name"
                  value={lastName}
                  autoComplete="family-name"
                  onChange={(e) => setLastName(e.target.value)}
                />

                <div className="sm:col-span-2">
                  <ProfileField
                    id="username"
                    label="Username"
                    value={username}
                    autoComplete="username"
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>

                {/* Bio */}
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="bio"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300"
                    >
                      <FileText className="h-3.5 w-3.5 text-zinc-500" />
                      About &amp; Taste
                    </label>
                    <span
                      className={`text-xs font-medium ${
                        bio.length > MAX_BIO_LENGTH
                          ? "text-red-400"
                          : "text-zinc-500"
                      }`}
                    >
                      {bio.length}/{MAX_BIO_LENGTH}
                    </span>
                  </div>

                  <textarea
                    id="bio"
                    name="bio"
                    rows={3}
                    maxLength={MAX_BIO_LENGTH}
                    value={bio}
                    placeholder="Sci-fi junkie, A24 fan, rewatching Breaking Bad every winter..."
                    onChange={(e) => setBio(e.target.value)}
                    className="rounded-xl border border-white/10 bg-zinc-950/90 px-4 py-3 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition hover:border-white/20 focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/20"
                  />
                </div>

                {/* Public Profile Visibility Toggle */}
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-zinc-950/70 p-4">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/10 text-amber-400">
                        {isProfilePublic ? (
                          <Globe className="h-4 w-4" />
                        ) : (
                          <EyeOff className="h-4 w-4 text-zinc-400" />
                        )}
                      </div>
                      <div>
                        <label
                          htmlFor="isProfilePublic"
                          className="cursor-pointer text-xs font-semibold text-white"
                        >
                          Public Profile Visibility
                        </label>
                        <p className="mt-0.5 text-xs leading-relaxed text-zinc-400">
                          {isProfilePublic
                            ? "Anyone can view your bio, stats, reviews, and bookmarks on your profile page."
                            : "Your profile is hidden from others. Only your username will appear on reviews you write."}
                        </p>
                      </div>
                    </div>

                    <button
                      id="isProfilePublic"
                      type="button"
                      role="switch"
                      aria-checked={isProfilePublic}
                      onClick={() => setIsProfilePublic((prev) => !prev)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-amber-400/40 ${
                        isProfilePublic
                          ? "border-amber-400 bg-amber-400"
                          : "border-white/15 bg-zinc-800"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                          isProfilePublic
                            ? "translate-x-6 bg-zinc-950"
                            : "translate-x-1 bg-zinc-400"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Card 2: Contact & Region */}
            <section className="rounded-3xl border border-white/10 bg-zinc-900/50 p-5 sm:p-7">
              <div className="mb-5 flex items-center gap-2.5 border-b border-white/10 pb-4">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/10 text-amber-400">
                  <Globe className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Contact &amp; Regional Preferences
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Private account details and default discovery region.
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {/* Email Field + Verification Status / Action */}
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="email"
                      className="text-xs font-semibold text-zinc-300"
                    >
                      Email address
                    </label>

                    <div className="flex items-center gap-2">
                      {isGoogleAccount && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/30 bg-sky-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                          <Lock className="h-3 w-3 text-sky-400" />
                          Managed by Google
                        </span>
                      )}

                      {emailVerified && !hasUnsavedEmailChange ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <BadgeCheck className="h-3.5 w-3.5 text-emerald-400" />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                          <AlertCircle className="h-3 w-3 text-amber-400" />
                          Not Verified
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2">
                      <Mail className="h-4 w-4 text-zinc-500" />
                    </span>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      value={email}
                      autoComplete="email"
                      inputMode="email"
                      readOnly={isGoogleAccount}
                      disabled={isGoogleAccount}
                      onChange={(e) => {
                        if (!isGoogleAccount) setEmail(e.target.value);
                      }}
                      className={`h-11 w-full rounded-xl border border-white/10 pr-4 pl-10 text-sm outline-none transition [color-scheme:dark] ${
                        isGoogleAccount
                          ? "cursor-not-allowed bg-zinc-950/50 text-zinc-400"
                          : "bg-zinc-950/90 text-zinc-100 placeholder-zinc-500 hover:border-white/20 focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/20"
                      }`}
                    />
                  </div>

                  {isGoogleAccount && (
                    <p className="text-xs text-zinc-400">
                      This email address is linked to your Google account and
                      cannot be changed.
                    </p>
                  )}

                  {!isGoogleAccount && !emailVerified && (
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-3.5 py-2.5">
                      <p className="text-xs text-zinc-300">
                        {hasUnsavedEmailChange ? (
                          <>
                            Save your profile first to send a verification link
                            to{" "}
                            <span className="font-semibold text-white">
                              {email.trim()}
                            </span>
                            .
                          </>
                        ) : verificationSent ? (
                          <>
                            Verification link sent to{" "}
                            <span className="font-semibold text-white">
                              {savedEmail}
                            </span>
                            . Check your inbox or spam folder.
                          </>
                        ) : (
                          <>
                            Verify your email to secure password resets and
                            account recovery.
                          </>
                        )}
                      </p>

                      <button
                        type="button"
                        onClick={handleSendVerificationEmail}
                        disabled={
                          sendingVerification ||
                          resendCooldown > 0 ||
                          hasUnsavedEmailChange ||
                          !savedEmail
                        }
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/15 px-3 text-xs font-semibold text-amber-300 transition hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {sendingVerification ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Sending...</span>
                          </>
                        ) : resendCooldown > 0 ? (
                          <span>Resend in {resendCooldown}s</span>
                        ) : (
                          <>
                            <Send className="h-3 w-3" />
                            <span>
                              {verificationSent
                                ? "Resend Verification Email"
                                : "Send Verification Email"}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <ProfileField
                  id="phone"
                  label="Phone number"
                  type="tel"
                  value={phone}
                  autoComplete="tel"
                  inputMode="tel"
                  icon={<Phone className="h-4 w-4 text-zinc-500" />}
                  onChange={(e) => setPhone(e.target.value)}
                />

                <ProfileField
                  id="dateOfBirth"
                  label="Date of birth"
                  type="date"
                  value={dateOfBirth}
                  icon={<Calendar className="h-4 w-4 text-zinc-500" />}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                />

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="gender"
                    className="text-xs font-semibold text-zinc-300"
                  >
                    Gender
                  </label>
                  <select
                    id="gender"
                    name="gender"
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="h-11 w-full rounded-xl border border-white/10 bg-zinc-950/90 px-4 text-sm text-zinc-100 outline-none transition hover:border-white/20 focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/20"
                  >
                    {GENDER_OPTIONS.map((opt) => (
                      <option key={opt.value || "unset"} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="country"
                    className="text-xs font-semibold text-zinc-300"
                  >
                    Country / Region
                  </label>
                  <div className="relative">
                    <Globe className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <select
                      id="country"
                      name="country"
                      value={country}
                      disabled={countriesLoading}
                      onChange={(e) => setCountry(e.target.value)}
                      className="h-11 w-full rounded-xl border border-white/10 bg-zinc-950/90 pr-4 pl-10 text-sm text-zinc-100 outline-none transition hover:border-white/20 focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/20 disabled:opacity-60"
                    >
                      <option value="">
                        {countriesLoading
                          ? "Loading countries..."
                          : "Select a country"}
                      </option>
                      {countries.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.name} ({item.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </section>

            {/* Bottom Action Strip */}
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-zinc-900/70 px-5 py-4 backdrop-blur-md">
              <p className="text-xs text-zinc-400">
                Changes apply immediately to your profile.
              </p>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-amber-400 px-5 text-xs font-semibold text-zinc-950 shadow-lg shadow-amber-500/15 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Save Profile
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}

type ProfileFieldProps = {
  id: string;
  label: string;
  type?: string;
  value: string;
  icon?: React.ReactNode;
  autoComplete?: string;
  inputMode?:
    | "none"
    | "text"
    | "tel"
    | "url"
    | "email"
    | "numeric"
    | "decimal"
    | "search";
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
};

function ProfileField({
  id,
  label,
  type = "text",
  value,
  icon,
  autoComplete,
  inputMode,
  onChange,
}: ProfileFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-zinc-300">
        {label}
      </label>

      <div className="relative">
        {icon && (
          <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2">
            {icon}
          </span>
        )}
        <input
          id={id}
          name={id}
          type={type}
          value={value}
          autoComplete={autoComplete}
          inputMode={inputMode}
          onChange={onChange}
          className={`h-11 w-full rounded-xl border border-white/10 bg-zinc-950/90 pr-4 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition hover:border-white/20 focus:border-amber-400/60 focus:ring-2 focus:ring-amber-400/20 [color-scheme:dark] ${
            icon ? "pl-10" : "pl-4"
          }`}
        />
      </div>
    </div>
  );
}