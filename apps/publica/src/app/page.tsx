import { DirectoryScreen } from '@/features/discovery/components/DirectoryScreen';
export const dynamic = 'force-dynamic';
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filters: Record<string, string> = {};
  for (const key of ['q', 'city', 'cuisine', 'guests'])
    if (typeof params[key] === 'string' && params[key])
      filters[key] = params[key] as string;
  return <DirectoryScreen filters={filters} />;
}
