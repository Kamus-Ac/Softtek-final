import { pageDeviceWidths } from './page-preset';

// Adapted from the composition rules in restaurant-demo-v1.
// GrapesJS adds these rules to the project when the corresponding block is used.
export const compositionStyles = {
  section: '.builder-section { padding: 1.5rem; }',
  container:
    '.builder-container { min-width: 0; min-height: 5rem; padding: 0.75rem; }',
  columns: `
    .builder-columns { display: grid; gap: 1rem; padding: 0.75rem; }
    .builder-column { min-width: 0; min-height: 5rem; padding: 0.75rem; }
    .builder-columns--2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .builder-columns--3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    @media (width > 480px) and (max-width: ${pageDeviceWidths.tablet}) {
      .builder-columns--3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 480px) {
      .builder-columns--2, .builder-columns--3 { grid-template-columns: minmax(0, 1fr); }
    }
  `,
  divider:
    '.builder-divider { height: 4px; border: 0; background-color: rgb(214, 211, 209); }',
  spacer: '.builder-spacer { height: 2rem; }',
  gallery: `
    .builder-gallery {
      display: grid;
      gap: 1rem;
      min-height: 5rem;
      padding: 0.75rem;
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .builder-gallery img { display: block; width: 100%; height: auto; }
    @media (width > 480px) and (max-width: ${pageDeviceWidths.tablet}) {
      .builder-gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 480px) {
      .builder-gallery { grid-template-columns: minmax(0, 1fr); }
    }
  `,
  cover:
    '.builder-cover { padding: 1.5rem; background-color: rgb(250, 250, 249); }',
};
