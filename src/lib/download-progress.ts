export function downloadPercent(loaded: number, total: number | null, completed = false): number | null {
  if (completed) return 100;
  if (!total || total <= 0) return null;
  return Math.max(0, Math.min(99, Math.floor((loaded / total) * 100)));
}