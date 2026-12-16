// Respons publik tidak memuat kategori (kontrak §2), jadi jenis camilan untuk gambar pengganti dibaca dari nama.
const kinds = [
  ["basreng", /\b(basreng|bakso goreng)\b/i],
  ["kacang", /\bkacang\b/i],
  ["keripik", /\b(keripik|kripik)\b/i],
  ["kerupuk", /\b(kerupuk|krupuk)\b/i],
  ["makaroni", /\b(makaroni|macaroni)\b/i],
] as const;

export type SnackKind = (typeof kinds)[number][0] | "camilan";

/** Bila nama memuat dua jenis, jenis yang disebut lebih dulu yang dipakai: "Keripik Kacang" adalah keripik. */
export function snackKind(name: string): SnackKind {
  let found: SnackKind = "camilan";
  let first = Infinity;
  for (const [kind, pattern] of kinds) {
    const at = name.search(pattern);
    if (at >= 0 && at < first) {
      found = kind;
      first = at;
    }
  }
  return found;
}
