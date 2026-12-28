import { sendRequest } from "./messages";

// Decode locally in the surface that owns the break. No public extension resource,
// webpage audio element or persistent background audio process is needed.
export function playMusic(end: number, blocked: () => void) {
  const context = new AudioContext();
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    void context.close().catch(() => undefined);
  };
  const failed = () => {
    if (stopped) return;
    stop();
    blocked();
  };
  // Some sites need a click before Web Audio may run. Never let a pending
  // resume start playing later, after the user has left the break.
  void context.resume().catch(failed);
  void (async () => {
    const result = await sendRequest({ type: "GET_MUSIC" });
    if (stopped) return;
    if (!result.ok || !result.music) return failed();
    const bytes = Uint8Array.from(atob(result.music), (char) => char.charCodeAt(0));
    const buffer = await context.decodeAudioData(bytes.buffer);
    if (stopped) return;
    if (context.state !== "running") return failed();
    const seconds = (end - Date.now()) / 1000;
    if (seconds <= 0) return stop();
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = context.createGain();
    source.connect(gain).connect(context.destination);
    const start = context.currentTime;
    gain.gain.setValueAtTime(0.55, start);
    gain.gain.setValueAtTime(0.55, start + Math.max(0, seconds - 1.2));
    gain.gain.linearRampToValueAtTime(0, start + seconds);
    source.onended = stop;
    source.start(start);
    source.stop(start + seconds);
  })().catch(failed);
  return stop;
}
