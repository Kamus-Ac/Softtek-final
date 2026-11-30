import { RestaurantDirectoryScreen } from "@/features/discovery/components/RestaurantDirectoryScreen";
import { getRestaurantDirectory } from "@/features/discovery/services/get-restaurant-directory";
import { dataServices } from "@/lib/data-services";

export default async function RestaurantsPage({ searchParams }: PageProps<"/restaurantes">) {
  const directory = await getRestaurantDirectory(dataServices.restaurants, await searchParams);
  return <RestaurantDirectoryScreen {...directory} />;
}
