import type { PublishedPage } from "@/features/page-builder/services/published-page-service";
import { pageImageResource, pageThemePreset } from "@/features/page-builder/theme/page-preset";
import { pageSchemaVersion } from "@/features/page-builder/types/page-document";

// The introductory section, menu and restaurant widgets are adapted from basico.json and widgets.json.
export const casaOlivaPublication: PublishedPage = {
  revision: 1,
  document: {
    schemaVersion: pageSchemaVersion,
    documentId: "casa-oliva-demo-publica",
    restaurantId: "rest-casa-oliva",
    theme: { preset: pageThemePreset, styles: { base: { "background-color": "#fffdf7" } } },
    blocks: [
      {
        id: "introduccion", type: "section", variant: "intro",
        styles: { base: { "background-color": "#e8eedf", color: "#243b20" } },
        children: [
          { id: "nombre", type: "heading", level: 1, content: [{ type: "text", value: "Casa Oliva" }] },
          { id: "bienvenida", type: "text", content: [{ type: "text", value: "Pasta fresca y recetas de sobremesa" }] },
          { id: "portada", type: "image", resource: pageImageResource, alt: "Ilustración de un plato",
            styles: { base: { width: "24rem" } } },
          {
            id: "reservar", type: "restaurant-reservation",
            options: { heading: "Reservaciones", description: "Consulta el flujo de reserva de demostración.",
              buttonText: "Reservar mesa", alignment: "left" },
          },
        ],
      },
      {
        id: "informacion", type: "container", variant: "intro",
        children: [
          { id: "menu", type: "restaurant-menu",
            options: { menuTitle: "", menuLayout: "grid", showDescriptions: true, showImages: true } },
          { id: "horarios", type: "restaurant-hours",
            options: { heading: "Horarios comerciales", layout: "compact", showClosedDays: true } },
          { id: "ubicacion", type: "restaurant-location",
            options: { heading: "Ubicación", layout: "list", showCity: true, showState: true, showCountry: true } },
          { id: "contacto", type: "restaurant-contact",
            options: { heading: "Contacto", layout: "list", showPhone: true, showEmail: true, showWebsite: true } },
        ],
      },
    ],
  },
};
