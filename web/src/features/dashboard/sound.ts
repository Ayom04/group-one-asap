"use client";

let ctx: AudioContext | null = null;

/** Two-tone chime via WebAudio (no audio files to download on slow links). */
export function chime(urgent = false) {
  try {
    ctx ??= new AudioContext();
    const tones = urgent ? [880, 660, 880, 660] : [660, 880];
    tones.forEach((f, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, ctx!.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx!.currentTime + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx!.currentTime + i * 0.18 + 0.16);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(ctx!.currentTime + i * 0.18);
      osc.stop(ctx!.currentTime + i * 0.18 + 0.17);
    });
  } catch {
    /* audio blocked until first interaction */
  }
}
