/* eslint-disable @next/next/no-img-element -- V1 uses a local SVG with editor-defined dimensions. */
import { Fragment } from "react";
import type { InlineContent, PageBlock } from "../types/page-document";
import { restaurantWidgetClass, type RestaurantPageContext } from "../types/restaurant-widgets";
import { MenuWidget, RestaurantWidget } from "./RestaurantWidget";

const inlineTags = { bold: "strong", italic: "em", underline: "u", strike: "s" } as const;

function InlineText({ parts }: { parts: InlineContent[] }) {
  return parts.map((part, index) => {
    if (part.type === "text") return <Fragment key={index}>{part.value}</Fragment>;
    if (part.type === "break") return <br key={index} />;
    const Tag = inlineTags[part.type];
    return <Tag key={index}><InlineText parts={part.children} /></Tag>;
  });
}

export function BlockRenderer({ block, context }: { block: PageBlock; context: RestaurantPageContext | null }) {
  const props = { "data-page-block": block.id, title: block.title };
  const children = "children" in block
    ? block.children.map((child) => <BlockRenderer key={child.id} block={child} context={context} />)
    : undefined;

  switch (block.type) {
    case "heading": {
      const Heading = `h${block.level}` as const;
      return <Heading {...props}><InlineText parts={block.content} /></Heading>;
    }
    case "text": return <p {...props}><InlineText parts={block.content} /></p>;
    case "button": return <button {...props} type="button" disabled><InlineText parts={block.content} /></button>;
    case "image": return <img {...props} src={block.resource} alt={block.alt} />;
    case "section": return <section {...props} className={block.variant === "intro" ? "demo-hero" : "builder-section"}>{children}</section>;
    case "container": return <div {...props} className={block.variant === "intro" ? "demo-container" : "builder-container"}>{children}</div>;
    case "columns": return <div {...props} className={`builder-columns builder-columns--${block.count}`}>{children}</div>;
    case "column": return <div {...props} className="builder-column">{children}</div>;
    case "gallery": return <div {...props} className="builder-gallery">{children}</div>;
    case "cover": return <header {...props} className="builder-cover">{children}</header>;
    case "divider": return <hr {...props} className="builder-divider" />;
    case "spacer": return <div {...props} className="builder-spacer" aria-hidden="true" />;
    case "restaurant-menu":
      return <section {...props} className="builder-menu"><MenuWidget options={block.options} context={context} /></section>;
    case "restaurant-hours": case "restaurant-location": case "restaurant-contact":
    case "restaurant-availability": case "restaurant-reservation":
      return <section {...props} className={restaurantWidgetClass}><RestaurantWidget block={block} context={context} /></section>;
    default: {
      const unknown: never = block;
      throw new Error(`Bloque V1 no admitido: ${unknown}`);
    }
  }
}
