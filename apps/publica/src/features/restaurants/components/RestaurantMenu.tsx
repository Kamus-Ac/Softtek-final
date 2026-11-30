import Image from "next/image";
import type { Menu } from "../types/menu";
import { formatMenuPrice, isPublicRestaurantImage } from "../utils/restaurant-display";

function byDisplayOrder(left: { displayOrder?: number }, right: { displayOrder?: number }) {
  return (left.displayOrder ?? Number.MAX_SAFE_INTEGER) - (right.displayOrder ?? Number.MAX_SAFE_INTEGER);
}

export function RestaurantMenu({ menu }: { menu: Menu | null }) {
  const categories = menu?.categories.toSorted(byDisplayOrder) ?? [];

  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-semibold">{menu?.name || "Menú"}</h2>
      {menu?.description && <p className="text-neutral-700">{menu.description}</p>}
      {!categories.length && <p>Sin platillos publicados.</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {categories.map(({ id, name, description, items }) => (
          <section key={id} className="min-w-0 space-y-2 rounded-lg border border-neutral-200 p-4">
            <h3 className="text-lg font-semibold">{name}</h3>
            {description && <p className="text-neutral-700">{description}</p>}
            {items.length > 0 ? (
              <ul className="divide-y divide-neutral-200">
                {items.toSorted(byDisplayOrder).map((item) => {
                  const image = item.images?.find(({ url }) => isPublicRestaurantImage(url));
                  return (
                    <li key={item.id} className="flex flex-wrap gap-3 py-3">
                      {image && (
                        <Image src={image.url} alt={image.alt} width={80} height={64}
                          className="h-16 w-20 rounded object-cover" />
                      )}
                      <div className="min-w-0 flex-1 basis-40 space-y-1">
                        <h4 className="font-medium">{item.name}</h4>
                        {item.description && <p className="text-sm text-neutral-700">{item.description}</p>}
                        <p>
                          {formatMenuPrice(item.price)}{" "}
                          <span className="text-sm text-neutral-700">· {item.isAvailable ? "Disponible" : "No disponible"}</span>
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : <p>Sin platillos publicados.</p>}
          </section>
        ))}
      </div>
    </section>
  );
}
