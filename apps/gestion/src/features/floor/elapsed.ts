export function elapsed(value: string | null | undefined, now: number): string {
  if (!value || !Number.isFinite(now)) return 'Sin fecha';
  const start = Date.parse(value);
  if (!Number.isFinite(start)) return 'Sin fecha';
  if (start > now + 1000) return 'Fecha por verificar';
  const seconds = Math.max(0, Math.floor((now - start) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return (
    (hours ? hours + ':' : '') +
    String(minutes).padStart(2, '0') +
    ':' +
    String(seconds % 60).padStart(2, '0')
  );
}
