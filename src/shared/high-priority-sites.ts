/**
 * Protection list for high-priority sites where break popups/overlays must NEVER appear.
 * Includes video calls, meetings, live streams, and presentation modes.
 */

const HIGH_PRIORITY_HOSTNAMES: ReadonlySet<string> = new Set([
  "meet.google.com",
  "zoom.us",
  "app.zoom.us",
  "teams.microsoft.com",
  "teams.live.com",
  "teams.cloud.microsoft",
  "zoom.com",
  "meet.goto.com",
  "meetings.ringcentral.com",
  "app.gather.town",
  "app.hackerrank.com",
  "www.proctoru.com",
  "app.codility.com",
  "interviewing.io",
  "tests.mettl.com",
  "exam.net",
  "checkout.stripe.com",
  "checkout.razorpay.com",
  "webex.com",
  "whereby.com",
  "around.co",
  "chime.aws",
  "meet.jit.si",
  "bluejeans.com",
  "gotomeeting.com",
  "loom.com",
  "twitch.tv",
]);

const HIGH_PRIORITY_URL_PATTERNS: readonly RegExp[] = [
  /(?:^|\.)(?:discord|slack)\.com\/(?:calls?|huddle|meet)(?:\/|$)/i,
  /(?:^|\.)youtube\.com\/live\/.+/i,
  /^docs\.google\.com\/presentation\/.*\/present(?:\/|$)/i,
  /(?:^|\.)canva\.com\/design\/.*\/present(?:\/|$)/i,
];

export function isSensitiveRoute(path: string) {
  return /\/(?:checkout|payments?|pay|secure-payment|3d-secure|exams?|proctor|assessments?|attempt|interview|take-test)(?:[/.]|$)/i.test(
    path,
  );
}

// Only match actual playback routes on mixed-use sites. Never match by substring.
export function isPlaybackPage({ hostname, pathname }: Pick<Location, "hostname" | "pathname">) {
  if (/(^|\.)music\.youtube\.com$/.test(hostname)) return false;
  if (/(^|\.)youtube(?:-nocookie)?\.com$/.test(hostname))
    return /^\/(watch|shorts|embed)(\/|$)/.test(pathname);
  if (/(^|\.)(instagram|facebook)\.com$/.test(hostname))
    return /^\/(reels?|watch|videos)(\/|$)/.test(pathname);
  if (/(^|\.)netflix\.com$/.test(hostname)) return pathname.startsWith("/watch/");
  if (/(^|\.)amazon\.(com|in|co\.uk|de|co\.jp|ca|com\.au)$/.test(hostname))
    return /^\/(?:gp\/)?video\//.test(pathname);
  return /(^|\.)(primevideo\.com|hotstar\.com|jiocinema\.com|disneyplus\.com|hulu\.com|sonyliv\.com|zee5\.com|tv\.apple\.com|max\.com|hbomax\.com|peacocktv\.com|paramountplus\.com|crunchyroll\.com|vimeo\.com|udemy\.com|coursera\.org)$/.test(
    hostname,
  );
}

export function isHighPriorityDomain(hostname: string): boolean {
  const clean = hostname.toLowerCase().trim();
  if (HIGH_PRIORITY_HOSTNAMES.has(clean)) return true;
  for (const domain of HIGH_PRIORITY_HOSTNAMES) {
    if (clean.endsWith(`.${domain}`)) return true;
  }
  return false;
}

export function isHighPriorityUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (isHighPriorityDomain(parsed.hostname)) return true;
    const route = parsed.hostname + parsed.pathname;
    if (isSensitiveRoute(parsed.pathname)) return true;
    return HIGH_PRIORITY_URL_PATTERNS.some((pattern) => pattern.test(route));
  } catch {
    return false;
  }
}
