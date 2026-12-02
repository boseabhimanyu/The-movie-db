"use client";

import React, { useMemo } from "react";
import { renderAvatarDataUri } from "@/lib/avatars";
import type { UserAvatar as UserAvatarConfig } from "@/lib/types";

type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<AvatarSize, { box: string; text: string; px: number }> = {
  xs: { box: "h-7 w-7", text: "text-xs", px: 56 },
  sm: { box: "h-8 w-8", text: "text-xs", px: 64 },
  md: { box: "h-10 w-10", text: "text-sm", px: 80 },
  lg: { box: "h-16 w-16", text: "text-lg", px: 128 },
  xl: { box: "h-24 w-24", text: "text-2xl", px: 192 },
};

function getInitials(name?: string, username?: string): string {
  const cleanName = (name ?? "").trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const cleanUser = (username ?? "").replace(/^@/, "").trim();
  return cleanUser ? cleanUser.slice(0, 2).toUpperCase() : "U";
}

interface UserAvatarProps {
  avatar?: UserAvatarConfig | null;
  name?: string;
  username?: string;
  size?: AvatarSize;
  className?: string;
}

export default function UserAvatar({
  avatar,
  name,
  username,
  size = "md",
  className = "",
}: UserAvatarProps) {
  const spec = SIZE_CLASSES[size];

  const dataUri = useMemo(
    () => renderAvatarDataUri(avatar, spec.px),
    [avatar, spec.px]
  );

  const initials = useMemo(
    () => getInitials(name, username),
    [name, username]
  );

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-gradient-to-br from-amber-500/20 to-zinc-800 font-semibold text-amber-300 select-none ${spec.box} ${spec.text} ${className}`}
    >
      {dataUri ? (
        <img
          src={dataUri}
          alt={name || username || "User avatar"}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
}