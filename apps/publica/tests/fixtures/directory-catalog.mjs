// Twenty-five restaurants match the criteria Monterrey + Mexicana, yielding three pages.
export const directoryCatalog = Array.from({ length: 31 }, (_, index) => {
  const number = index + 1;
  const suffix = String(number).padStart(2, "0");
  return {
    id: `test-${suffix}`,
    slug: `restaurante-prueba-${suffix}`,
    name: `Restaurante de prueba ${suffix}`,
    cuisines: [number >= 26 && number <= 28 ? "Japonesa" : "Mexicana"],
    location: { address: "Dirección de prueba", city: number <= 28 ? "Monterrey" : "Saltillo", state: "", country: "México" },
    gallery: [],
    timeZone: "America/Mexico_City",
  };
});
