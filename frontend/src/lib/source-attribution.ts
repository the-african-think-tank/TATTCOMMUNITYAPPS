export const SOURCE_COOKIE_NAME = "tatt_source";
const SOURCE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export type SourceAttribution = {
  utmSource?: string | undefined;
  utmMedium?: string | undefined;
  utmCampaign?: string | undefined;
  utmContent?: string | undefined;
  ref?: string | undefined;
};

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

export function readStoredSource(): SourceAttribution | null {
  const raw = readCookie(SOURCE_COOKIE_NAME);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SourceAttribution;
  } catch {
    return null;
  }
}

export function captureSourceFromLocation(search: string = typeof window === "undefined" ? "" : window.location.search): SourceAttribution | null {
  const existing = readStoredSource();
  if (existing) return existing;

  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const captured: SourceAttribution = {
    utmSource: params.get("utm_source") || undefined,
    utmMedium: params.get("utm_medium") || undefined,
    utmCampaign: params.get("utm_campaign") || undefined,
    utmContent: params.get("utm_content") || undefined,
    ref: params.get("ref") || undefined,
  };

  if (!captured.utmSource && !captured.utmMedium && !captured.utmCampaign && !captured.utmContent && !captured.ref) {
    return null;
  }

  if (typeof document !== "undefined") {
    document.cookie = `${SOURCE_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(captured))}; Max-Age=${SOURCE_COOKIE_MAX_AGE_SECONDS}; Path=/; SameSite=Lax`;
  }
  return captured;
}
