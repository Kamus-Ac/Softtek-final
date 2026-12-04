const paths = {
  logo: 'M4 5h16L4 19h16M9 5v4m6 6v4',
  back: 'm14 5-7 7 7 7M7 12h13',
  blocks: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  layers: 'm12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5',
  history: 'M3 12a9 9 0 1 0 2.7-6.4L3 8m0-5v5h5m4-1v5l3 2',
  search: 'M15.5 15.5 20 20M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
  desktop: 'M3 4h18v13H3zM12 17v4m-4 0h8',
  tablet: 'M5 3h14v18H5zM11 18h2',
  mobile: 'M8 3h8v18H8zM11 18h2',
  preview:
    'M2 12s3-6 10-6 10 6 10 6-3 6-10 6-10-6-10-6Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  save: 'M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-7h8v7',
  publish: 'M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4',
  code: 'm8 6-6 6 6 6m8-12 6 6-6 6m-2-14-4 16',
  undo: 'M9 6 4 11l5 5m-5-5h10a5 5 0 0 1 5 5v1',
  redo: 'm15 6 5 5-5 5m5-5H10a5 5 0 0 0-5 5v1',
  minus: 'M5 12h14',
  plus: 'M5 12h14m-7-7v14',
  cursor: 'm5 3 14 10-7 1-3 7L5 3Z',
  heading: 'M5 5v14M19 5v14M5 12h14',
  text: 'M4 6h16M4 10h16M4 14h12M4 18h8',
  image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6m-5-9h.01',
  button: 'M4 8h16v8H4zM9 12h6',
  section: 'M3 4h18v16H3zM7 9h10M7 13h7',
  container: 'M3 4h18v16H3zM7 8h10v8H7z',
  columns: 'M3 5h18v14H3zM12 5v14',
  columnsThree: 'M3 5h18v14H3zM9 5v14m6-14v14',
  divider: 'M3 12h18',
  spacer: 'M5 4h14M5 20h14M12 7v10m-3-7 3-3 3 3m-6 4 3 3 3-3',
  gallery: 'M3 5h5v14H3zM9.5 5h5v14h-5zM16 5h5v14h-5z',
  cover: 'M3 4h18v16H3zM3 14h18M7 9h7',
  contact: 'M3 6h18v12H3zM3 6l9 7 9-7',
} as const;

export type IconName = keyof typeof paths;

const svgAttributes =
  'viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export function editorIconMarkup(name: IconName) {
  return `<svg ${svgAttributes}><path d="${paths[name]}"/></svg>`;
}

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
