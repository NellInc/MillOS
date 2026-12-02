/**
 * The plant readiness index the Autonomy surfaces show: the mean of
 * efficiency, uptime and quality, clamped to 0-100. One formula, so the phone
 * sheet and the desktop Autonomy panel never read different numbers.
 */
export const plantReadinessIndex = (metrics: {
  efficiency: number;
  uptime: number;
  quality: number;
}): number => {
  const efficiency = Number.isFinite(metrics.efficiency) ? metrics.efficiency : 0;
  const uptime = Number.isFinite(metrics.uptime) ? metrics.uptime : 0;
  const quality = Number.isFinite(metrics.quality) ? metrics.quality : 0;
  return Math.min(100, Math.max(0, (efficiency + uptime + quality) / 3));
};
