export function DashboardIcon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    occupancy:
      'M4 7h16v10H4z M8 3v4m8-4v4M8 17v4m8-4v4M1 10h3m16 0h3M1 14h3m16 0h3',
    orders: 'M4 13a8 8 0 0 1 16 0M3 16h18M9 20h6M12 3v2',
    revenue: 'M3 6h18v14H3z M3 10h18M15 14h3M6 3v3',
    reservations: 'M4 5h16v16H4zM8 2v6m8-6v6M4 11h16M8 15h2m4 0h2',
    alerts: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
    service: 'M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    plus: 'M12 5v14M5 12h14',
    refresh: 'M20 7a9 9 0 1 0 1 8M20 2v6h-6',
    info: 'M12 11v6m0-10v.1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name] || paths.occupancy} />
    </svg>
  );
}
