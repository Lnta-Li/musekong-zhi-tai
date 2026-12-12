// Application version — single source of truth (CEO, 2026-12-11).
//
// Format: 大版本.小版本.月日-当天第几次构建, e.g. "0.1.1211-1" =
// major 0, minor 1, built Dec 11, 1st build that day. Every segment
// carries independently (minor 9 → 10, build -9 → -10, …).
//
// Build convention (README「版本与更新」): EVERY application build
// bumps this version — the date segment becomes the build date and
// the trailing counter becomes that day's build number; whether the
// major or minor segment advances is judged by Muse from the size
// of the change (major = breaking/large rework, minor = feature or
// notable change, neither = fixes/polish only, date+counter still
// move). Keep the APP_VERSION line exactly in this shape: the
// running app fetches this very file from the GitHub repo's main
// branch and extracts the version with a regex to detect updates.
//
// This module is pure constants + parsing (no server runtime), so
// the client imports it as values, same pattern as memberImages.ts.

export const APP_VERSION = "0.2.1212-13";

/** Public repo the update check reads (main branch, this file). */
export const APP_REPO = "Lnta-Li/musekong-zhi-tai";
export const APP_VERSION_FILE = "server/src/version.ts";

export type AppVersionParts = {
  major: number;
  minor: number;
  /** Build date as MMDD number, e.g. 1211 for Dec 11. */
  date: number;
  /** Nth build that day. */
  build: number;
};

const VERSION_RE = /^(\d+)\.(\d+)\.(\d{3,4})-(\d+)$/;

export function parseAppVersion(v: string): AppVersionParts | null {
  const m = VERSION_RE.exec(v.trim());
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    date: Number(m[3]),
    build: Number(m[4]),
  };
}

/**
 * Numeric segment-by-segment comparison: negative when a < b,
 * 0 when equal, positive when a > b. Unparseable input compares
 * as older than any parseable version (and equal to itself), so a
 * garbled remote file never triggers a phantom update.
 */
export function compareAppVersions(a: string, b: string): number {
  const pa = parseAppVersion(a);
  const pb = parseAppVersion(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (const key of ["major", "minor", "date", "build"] as const) {
    if (pa[key] !== pb[key]) return pa[key] < pb[key] ? -1 : 1;
  }
  return 0;
}

/** Extract APP_VERSION from this file's source text (remote check). */
export function extractAppVersion(sourceText: string): string | null {
  const m = /APP_VERSION\s*=\s*"([^"]+)"/.exec(sourceText);
  return m && parseAppVersion(m[1]!) ? m[1]! : null;
}
