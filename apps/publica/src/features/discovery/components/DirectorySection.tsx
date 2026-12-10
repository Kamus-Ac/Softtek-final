import { ChevronRight } from 'lucide-react';
import type { Restaurant } from '@/types/domain';
import { Rail } from './Rail';
import { RestaurantCard } from './RestaurantCard';

export function DirectorySection({
  title,
  restaurants,
}: {
  title: string;
  restaurants: Restaurant[];
}) {
  if (!restaurants.length) return null;
  return (
    <section className="go-section">
      <h2>
        {title} <ChevronRight size={16} aria-hidden />
      </h2>
      <Rail label={title}>
        {restaurants.map((r) => (
          <RestaurantCard key={r.id} restaurant={r} />
        ))}
      </Rail>
    </section>
  );
}
