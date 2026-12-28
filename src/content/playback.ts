import { isPlaybackPage } from "../shared/high-priority-sites";

export function hasPlayingMedia() {
  if (document.pictureInPictureElement) return true;
  const feed =
    /(^|\.)(instagram|facebook|linkedin|reddit|x|twitter)\.com$/.test(location.hostname) &&
    !document.fullscreenElement &&
    !isPlaybackPage(location);
  for (const video of document.querySelectorAll("video")) {
    if (video.paused || video.ended) continue;
    if (video.srcObject || !video.muted || (!feed && (!video.loop || isPlaybackPage(location))))
      return true;
  }
  return false;
}

// Only pause a single visible, finite player. Live broadcasts can have finite DVR windows.
export function playbackTarget(): HTMLVideoElement | undefined {
  if (
    !isPlaybackPage(location) ||
    document.pictureInPictureElement ||
    /\/(?:live|sports\/live)(?:\/|$)/i.test(location.pathname) ||
    document.querySelector(
      ".ad-showing, .html5-video-player.ytp-live, .ytp-live-badge[aria-pressed='true']",
    )
  )
    return;
  if (document.querySelector<HTMLElement>(".ytp-live-badge")?.offsetWidth) return;
  let target: HTMLVideoElement | undefined;
  for (const video of document.querySelectorAll("video")) {
    if (video.paused || video.ended) continue;
    if (
      target ||
      video.srcObject ||
      !Number.isFinite(video.duration) ||
      video.duration <= 0 ||
      (document.fullscreenElement && !document.fullscreenElement.contains(video))
    )
      return;
    const rect = video.getBoundingClientRect();
    if (
      Math.min(rect.right, innerWidth) - Math.max(rect.left, 0) < 120 ||
      Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0) < 68 ||
      !video.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    )
      return;
    target = video;
  }
  return target;
}

export function pauseForBreak(video: HTMLVideoElement) {
  const url = location.href;
  const source = video.currentSrc;
  video.pause();
  const position = video.currentTime;
  return () => {
    if (
      !document.hidden &&
      document.hasFocus() &&
      location.href === url &&
      video.isConnected &&
      video.currentSrc === source &&
      !video.srcObject &&
      video.paused &&
      !video.ended &&
      Math.abs(video.currentTime - position) < 0.25
    )
      void video.play().catch(() => {
        /* Browser or player requires a fresh gesture. */
      });
  };
}
