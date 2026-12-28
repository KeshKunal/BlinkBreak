/** @vitest-environment jsdom */
// @vitest-environment-options {"url":"https://www.youtube.com/watch?v=test"}

import { afterEach, describe, expect, it, vi } from "vitest";
import { hasPlayingMedia, pauseForBreak, playbackTarget } from "./playback";
import { isPlaybackPage, isHighPriorityUrl } from "../shared/high-priority-sites";

function player() {
  const video = document.createElement("video");
  let paused = false;
  Object.defineProperties(video, {
    paused: { get: () => paused },
    duration: { value: 500, configurable: true },
    checkVisibility: { value: () => true },
    getBoundingClientRect: { value: () => ({ left: 0, top: 0, right: 420, bottom: 300 }) },
  });
  video.pause = vi.fn(() => {
    paused = true;
  });
  video.play = vi.fn(async () => {
    paused = false;
  });
  document.body.append(video);
  return video;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("playback rules", () => {
  it.each([
    "www.youtube.com/shorts/1",
    "www.netflix.com/watch/3",
    "www.amazon.in/gp/video/detail/a",
    "www.hotstar.com/in/shows/a",
    "www.instagram.com/reel/1",
    "www.coursera.org/learn/x",
  ])("supports %s", (path) => {
    expect(isPlaybackPage(new URL("https://" + path))).toBe(true);
  });
  it.each([
    "music.youtube.com/watch",
    "youtube.com.example.com/watch",
    "notnetflix.com/watch/1",
    "www.amazon.in/cart",
    "www.instagram.com/",
    "youtube.com/feed",
  ])("leaves %s alone", (path) => {
    expect(isPlaybackPage(new URL("https://" + path))).toBe(false);
  });
  it.each([
    "teams.cloud.microsoft/",
    "example.org/checkout/confirm",
    "exam.net/login",
    "university.edu/exam/attempt.php",
    "youtube.com/live/id",
  ])("protects %s", (path) => {
    expect(isHighPriorityUrl("https://" + path)).toBe(true);
  });
  it("leaves live, advertising, and ambiguous players alone", () => {
    const video = player();
    expect(playbackTarget()).toBe(video);
    video.className = "html5-video-player ytp-live";
    expect(playbackTarget()).toBeUndefined();
    video.className = "ad-showing";
    expect(playbackTarget()).toBeUndefined();
    video.className = "";
    Object.defineProperty(video, "duration", { value: Infinity });
    expect(playbackTarget()).toBeUndefined();
    Object.defineProperty(video, "duration", { value: 20 });
    player();
    expect(playbackTarget()).toBeUndefined();
    expect(hasPlayingMedia()).toBe(true);
    expect(video.pause).not.toHaveBeenCalled();
  });
  it("resumes only the player and position it paused", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const video = player();
    const resume = pauseForBreak(video);
    expect(playbackTarget()).toBeUndefined();
    resume();
    expect(video.play).toHaveBeenCalledTimes(1);
    const finish = pauseForBreak(video);
    video.currentTime = 60;
    finish();
    expect(video.play).toHaveBeenCalledTimes(1);
    video.currentTime = 0;
    video.remove();
    finish();
    expect(video.play).toHaveBeenCalledTimes(1);
  });
});
