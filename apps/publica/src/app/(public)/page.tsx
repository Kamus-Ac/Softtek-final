import { HomeScreen } from "@/features/home/components/HomeScreen";
import { dataServices } from "@/lib/data-services";

export default async function HomePage() {
  const restaurants = await dataServices.restaurants.list();
  return <HomeScreen restaurants={restaurants} />;
}
