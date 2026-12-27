export function chime() {
  try {
    const context = new AudioContext();
    const gain = context.createGain();
    const tone = context.createOscillator();
    const t = context.currentTime;
    tone.frequency.setValueAtTime(660, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.06, t + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    tone.connect(gain).connect(context.destination);
    tone.onended = () => void context.close();
    tone.start();
    tone.stop(t + 1.12);
    if (context.state === "suspended")
      window.setTimeout(() => {
        if (context.state === "suspended") void context.close();
      }, 1500);
  } catch {
    /* Browser playback policies can silence the optional cue. */
  }
}
