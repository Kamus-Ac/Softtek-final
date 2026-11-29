/* eslint-disable @next/next/no-img-element -- Menu images are limited to validated local assets. */
import type { MenuWidgetOptions } from "../types/menu-widget";
import type { RestaurantPageContext, RestaurantWidgetBlock } from "../types/restaurant-widgets";
import {
  describeAvailability, formatOpeningHours, getAvailabilityRows, getContactRows, getLocationRows,
  getMenuHeading, getReservationPath, isLocalMenuImage,
} from "../utils/restaurant-widget-preview";

function Rows({ rows, empty }: { rows: { label: string; value: string }[]; empty: string }) {
  if (!rows.length) return <p>{empty}</p>;
  return <ul>{rows.map(({ label, value }, index) => (
    <li key={index}><strong>{label}</strong><span>{value}</span></li>
  ))}</ul>;
}

export function MenuWidget({ options, context }: { options: MenuWidgetOptions; context: RestaurantPageContext | null }) {
  const categories = context?.menu?.categories ?? [];
  return (
    <div className="builder-menu-preview" data-layout={options.menuLayout}>
      <h2>{getMenuHeading(options.menuTitle, context)}</h2>
      {categories.length === 0 && <p>El menú no está disponible en esta demostración.</p>}
      {categories.map((category, index) => (
        <section key={index}>
          <h3>{category.name}</h3>
          <ul>{category.items.map((item, index) => (
            <li key={index}>
              {options.showImages && item.image && isLocalMenuImage(item.image.url) && (
                <img src={item.image.url} alt={item.image.alt} />
              )}
              <h4>{item.name}</h4>
              {options.showDescriptions && item.description && <p>{item.description}</p>}
              <span>{item.priceLabel}</span>
              <small>{item.isAvailable ? "Disponible" : "No disponible"}</small>
            </li>
          ))}</ul>
        </section>
      ))}
    </div>
  );
}

function WidgetContent({ block, context }: { block: RestaurantWidgetBlock; context: RestaurantPageContext | null }) {
  switch (block.type) {
    case "restaurant-hours":
      return <Rows rows={formatOpeningHours(context?.hours ?? null, block.options.showClosedDays)}
        empty={context?.hours ? "No hay días abiertos para mostrar." : "Sin horarios comerciales publicados."} />;
    case "restaurant-location":
      if (!context?.location) return <p>Sin ubicación pública.</p>;
      return <>
        <address>{context.location.address}</address>
        <Rows rows={getLocationRows(context.location, block.options)} empty="Sin campos de ubicación adicionales para mostrar." />
      </>;
    case "restaurant-contact":
      return <Rows rows={getContactRows(context?.contact ?? null, block.options)} empty="Sin canales públicos para mostrar." />;
    case "restaurant-availability":
      return <>
        <Rows rows={getAvailabilityRows(context?.availability ?? [])} empty={describeAvailability(null)} />
        <small>Ejemplos fijos del servicio simulado.</small>
      </>;
    case "restaurant-reservation": {
      const { description, buttonText } = block.options;
      const href = getReservationPath(context);
      return <>
        <p>{description}</p>
        {href ? <a className="builder-reservation-link" href={href}>{buttonText}</a> : (
          <><button type="button" disabled>{buttonText}</button><small>Sin destino de reserva en esta demostración.</small></>
        )}
      </>;
    }
  }
}

export function RestaurantWidget({ block, context }: { block: RestaurantWidgetBlock; context: RestaurantPageContext | null }) {
  const { options } = block;
  return (
    <div className="builder-restaurant-widget-preview"
      data-layout={"layout" in options ? options.layout : undefined}
      data-alignment={"alignment" in options ? options.alignment : undefined}>
      <h2>{options.heading}</h2>
      <WidgetContent block={block} context={context} />
      {context && block.type !== "restaurant-availability" && block.type !== "restaurant-reservation" && (
        <small>Datos de demostración de {context.name}.</small>
      )}
    </div>
  );
}
