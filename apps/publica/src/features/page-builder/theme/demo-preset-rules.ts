interface PresetRule {
  selectors: readonly string[];
  selectorsAdd?: string;
  style: Readonly<Record<string, string>>;
  mediaText?: string;
  atRuleType?: "media";
}

// Canonical restaurant-demo-v1 rules captured from GrapesJS 0.23.9.
// Their serialized form is part of draft compatibility. Both rendering surfaces use these rules.
export const demoPresetRules: readonly PresetRule[] = [
  {
    selectors: [],
    selectorsAdd: "body",
    style: {
      "font-family": "system-ui, sans-serif",
      "color": "rgb(41, 37, 36)",
    },
  },
  {
    selectors: ["demo-hero"],
    style: {
      "padding-top": "2rem",
      "padding-right": "2rem",
      "padding-bottom": "2rem",
      "padding-left": "2rem",
      "background-color": "rgb(250, 250, 249)",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".demo-hero h1",
    style: {
      "margin-top": "0px",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".demo-hero button",
    style: {
      "padding-top": "0.5rem",
      "padding-right": "1rem",
      "padding-bottom": "0.5rem",
      "padding-left": "1rem",
    },
  },
  {
    selectors: ["demo-container"],
    style: {
      "padding-top": "1.5rem",
      "padding-right": "2rem",
      "padding-bottom": "1.5rem",
      "padding-left": "2rem",
      "min-height": "8rem",
    },
  },
  {
    selectors: [],
    selectorsAdd: "img",
    style: {
      "max-width": "100%",
    },
  },
  {
    selectors: ["builder-section"],
    style: {
      "padding-top": "1.5rem",
      "padding-right": "1.5rem",
      "padding-bottom": "1.5rem",
      "padding-left": "1.5rem",
    },
  },
  {
    selectors: ["builder-cover"],
    style: {
      "padding-top": "1.5rem",
      "padding-right": "1.5rem",
      "padding-bottom": "1.5rem",
      "padding-left": "1.5rem",
    },
  },
  {
    selectors: ["builder-menu"],
    style: {
      "padding-top": "1.5rem",
      "padding-right": "1.5rem",
      "padding-bottom": "1.5rem",
      "padding-left": "1.5rem",
    },
  },
  {
    selectors: ["builder-container"],
    style: {
      "min-width": "0px",
      "min-height": "5rem",
      "padding-top": "0.75rem",
      "padding-right": "0.75rem",
      "padding-bottom": "0.75rem",
      "padding-left": "0.75rem",
    },
  },
  {
    selectors: ["builder-column"],
    style: {
      "min-width": "0px",
      "min-height": "5rem",
      "padding-top": "0.75rem",
      "padding-right": "0.75rem",
      "padding-bottom": "0.75rem",
      "padding-left": "0.75rem",
    },
  },
  { selectors: ["builder-spacer"], style: { "height": "2rem" } },
  {
    selectors: ["builder-divider"],
    style: {
      "height": "4px",
      "border-top-width": "0px",
      "border-right-width": "0px",
      "border-bottom-width": "0px",
      "border-left-width": "0px",
      "border-top-style": "none",
      "border-right-style": "none",
      "border-bottom-style": "none",
      "border-left-style": "none",
      "border-top-color": "currentcolor",
      "border-right-color": "currentcolor",
      "border-bottom-color": "currentcolor",
      "border-left-color": "currentcolor",
      "border-image-source": "none",
      "border-image-slice": "100%",
      "border-image-width": "1",
      "border-image-outset": "0",
      "border-image-repeat": "stretch",
      "background-color": "rgb(214, 211, 209)",
    },
  },
  {
    selectors: ["builder-columns"],
    style: {
      "display": "grid",
      "row-gap": "1rem",
      "column-gap": "1rem",
      "padding-top": "0.75rem",
      "padding-right": "0.75rem",
      "padding-bottom": "0.75rem",
      "padding-left": "0.75rem",
    },
  },
  {
    selectors: ["builder-gallery"],
    style: {
      "display": "grid",
      "row-gap": "1rem",
      "column-gap": "1rem",
      "padding-top": "0.75rem",
      "padding-right": "0.75rem",
      "padding-bottom": "0.75rem",
      "padding-left": "0.75rem",
    },
  },
  { selectors: ["builder-columns--2"], style: { "grid-template-columns": "repeat(2, minmax(0px, 1fr))" } },
  { selectors: ["builder-columns--3"], style: { "grid-template-columns": "repeat(3, minmax(0px, 1fr))" } },
  { selectors: ["builder-gallery"], style: { "grid-template-columns": "repeat(3, minmax(0px, 1fr))" } },
  {
    selectors: [],
    selectorsAdd: ".builder-gallery img, .builder-cover img",
    style: {
      "display": "block",
      "width": "100%",
      "height": "auto",
    },
  },
  { selectors: ["builder-cover"], style: { "background-color": "rgb(250, 250, 249)" } },
  {
    selectors: ["builder-menu"],
    style: {
      "overflow-wrap": "anywhere",
      "background-color": "rgb(250, 250, 249)",
    },
  },
  {
    selectors: ["builder-menu-preview"],
    style: {
      "pointer-events": "none",
      "user-select": "none",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".builder-menu-preview h2",
    style: {
      "margin-top": "0px",
      "margin-right": "0px",
      "margin-bottom": "1rem",
      "margin-left": "0px",
      "font-size": "1.5em",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".builder-menu-preview h3",
    style: {
      "margin-top": "1rem",
      "margin-right": "0px",
      "margin-bottom": "0.5rem",
      "margin-left": "0px",
      "font-size": "1.15em",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".builder-menu-preview ul",
    style: {
      "display": "grid",
      "row-gap": "0.75rem",
      "column-gap": "0.75rem",
      "margin-top": "0px",
      "margin-right": "0px",
      "margin-bottom": "0px",
      "margin-left": "0px",
      "padding-top": "0px",
      "padding-right": "0px",
      "padding-bottom": "0px",
      "padding-left": "0px",
      "list-style-position": "initial",
      "list-style-image": "initial",
      "list-style-type": "none",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".builder-menu-preview[data-layout=\"grid\"] ul",
    style: {
      "grid-template-columns": "repeat(2, minmax(0px, 1fr))",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".builder-menu-preview li",
    style: {
      "min-width": "0px",
      "padding-top": "0.75rem",
      "padding-right": "0.75rem",
      "padding-bottom": "0.75rem",
      "padding-left": "0.75rem",
      "border-top-width": "1px",
      "border-right-width": "1px",
      "border-bottom-width": "1px",
      "border-left-width": "1px",
      "border-top-style": "solid",
      "border-right-style": "solid",
      "border-bottom-style": "solid",
      "border-left-style": "solid",
      "border-top-color": "rgb(214, 211, 209)",
      "border-right-color": "rgb(214, 211, 209)",
      "border-bottom-color": "rgb(214, 211, 209)",
      "border-left-color": "rgb(214, 211, 209)",
      "border-image-source": "none",
      "border-image-slice": "100%",
      "border-image-width": "1",
      "border-image-outset": "0",
      "border-image-repeat": "stretch",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".builder-menu-preview h4",
    style: {
      "margin-top": "0px",
      "margin-right": "0px",
      "margin-bottom": "0px",
      "margin-left": "0px",
      "font-size": "1em",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".builder-menu-preview p",
    style: {
      "margin-top": "0.375rem",
      "margin-right": "0px",
      "margin-bottom": "0.375rem",
      "margin-left": "0px",
    },
  },
  {
    selectors: [],
    selectorsAdd: ".builder-menu-preview span, .builder-menu-preview small",
    style: {
      "display": "block",
    },
  },
  {
    selectors: ["builder-columns--3"],
    style: {
      "grid-template-columns": "repeat(2, minmax(0px, 1fr))",
    },
    mediaText: "(width > 480px) and (max-width: 768px)",
    atRuleType: "media",
  },
  {
    selectors: ["builder-gallery"],
    style: {
      "grid-template-columns": "repeat(2, minmax(0px, 1fr))",
    },
    mediaText: "(width > 480px) and (max-width: 768px)",
    atRuleType: "media",
  },
  {
    selectors: ["builder-columns--2"],
    style: {
      "grid-template-columns": "minmax(0px, 1fr)",
    },
    mediaText: "(max-width: 480px)",
    atRuleType: "media",
  },
  {
    selectors: ["builder-columns--3"],
    style: {
      "grid-template-columns": "minmax(0px, 1fr)",
    },
    mediaText: "(max-width: 480px)",
    atRuleType: "media",
  },
  {
    selectors: ["builder-gallery"],
    selectorsAdd: ".builder-menu-preview[data-layout=\"grid\"] ul",
    style: {
      "grid-template-columns": "minmax(0px, 1fr)",
    },
    mediaText: "(max-width: 480px)",
    atRuleType: "media",
  },
];
