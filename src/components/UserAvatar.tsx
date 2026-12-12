import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";

interface UserAvatarProps {
  displayName: string;
  avatarUrl?: string | null;
  avatarColor?: string;
  sizeClass?: string;
  textClass?: string;
}

export function UserAvatar({
  displayName,
  avatarUrl,
  avatarColor = "#e11d48",
  sizeClass = "h-9 w-9",
  textClass = "text-xs",
}: UserAvatarProps) {
  const initial = (displayName || "N").trim().slice(0, 1).toUpperCase();

  if (avatarUrl) {
    return (
      <div
        className={`relative overflow-hidden rounded-full border border-white/20 bg-slate-900 shrink-0 ${sizeClass}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={toProxiedImageUrl(avatarUrl, detectImageRef(avatarUrl))}
          alt={displayName}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center rounded-full font-display font-extrabold text-white border border-white/15 shrink-0 ${sizeClass} ${textClass}`}
      style={{ backgroundColor: avatarColor }}
    >
      {initial}
    </div>
  );
}
