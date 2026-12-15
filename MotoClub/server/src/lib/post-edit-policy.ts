export const POST_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;
export function postEditUntil(createdAt: Date): Date {
  return new Date(createdAt.getTime() + POST_EDIT_WINDOW_MS);
}
export function canEditPostAt(createdAt: Date, now = new Date()): boolean {
  const elapsed = now.getTime() - createdAt.getTime();
  return Number.isFinite(elapsed) && elapsed >= 0 && elapsed < POST_EDIT_WINDOW_MS;
}
