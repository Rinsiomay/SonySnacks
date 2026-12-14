// State ringan yang diisi listener scroll di DOM dan dibaca render loop Three.js tiap frame.
// Sengaja bukan state React supaya scroll tidak memicu render ulang.
export const scrollState = {
  hero: 0, // 0..1 progres scroll di section hero (fase pecah)
  cta: 0, // 0..1 progres masuk ke section penutup (fase menyatu lagi)
  after: 0, // 0..1 seberapa jauh sudah lewat hero (pecahan menjauh dari konten)
  mouseX: 0,
  mouseY: 0,
};

export const BASRENG_BREAK_START = 0.28;

export function smoothstep(start: number, end: number, progress: number) {
  const t = Math.min(1, Math.max(0, (progress - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function basrengRejoinProgress(closing: number) {
  return smoothstep(0.15, 0.85, closing);
}
