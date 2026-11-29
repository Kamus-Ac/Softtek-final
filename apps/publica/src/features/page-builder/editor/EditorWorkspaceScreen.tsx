import { GrapesEditor } from "./components/GrapesEditor";
import { getRestaurantPageContext } from "../services/get-restaurant-page-context";

export async function EditorWorkspaceScreen({ restaurantId }: { restaurantId: string }) {
  const context = await getRestaurantPageContext(restaurantId);

  return (
    <main className="space-y-3">
      <h1>Editor de restaurante</h1>
      <p>Restaurante de demostración <bdi className="break-all">{restaurantId}</bdi>.</p>
      <GrapesEditor key={restaurantId} restaurantId={restaurantId} context={context} />
    </main>
  );
}
