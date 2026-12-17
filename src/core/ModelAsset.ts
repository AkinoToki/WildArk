// Vite supplies a normal URL. scripts/offline.mjs substitutes a lazy loader
// so each embedded GLB is decompressed only when the game requests its URL.
export async function modelUrl(asset: string | (() => Promise<string>)): Promise<string> {
  return typeof asset === 'string' ? asset : asset();
}
