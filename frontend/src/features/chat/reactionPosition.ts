/** Keep the reaction row between the selection toolbar and the visible composer. */
export function reactionPosition(
  x: number, y: number, width: number, visibleHeight: number, safeTop: number,
) {
  const margin = 8;
  const barWidth = Math.min(312, Math.max(0, width - margin * 2));
  const minTop = safeTop + 74;
  const maxTop = Math.max(minTop, visibleHeight - 64 - 56);
  const above = y - 56 - 38;
  return {
    width: barWidth,
    left: Math.max(margin, Math.min(x - barWidth / 2, width - barWidth - margin)),
    top: Math.min(maxTop, Math.max(minTop, above >= minTop ? above : y + 28)),
  };
}
