import {
  ArrowLeft,
  ArrowUp,
  ArrowUpFromLine,
  Bold,
  CalendarCheck,
  CalendarDays,
  ChevronDown,
  Clock3,
  CodeXml,
  Columns2,
  Columns3,
  Copy,
  createElement,
  Eye,
  EyeOff,
  GalleryHorizontal,
  Grid2X2,
  Heading,
  History,
  Image,
  Italic,
  Layers,
  Mail,
  MapPin,
  Minus,
  Monitor,
  MousePointer2,
  Move,
  MoveVertical,
  PanelTop,
  Plus,
  RectangleHorizontal,
  Redo2,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Square,
  Strikethrough,
  Tablet,
  TextAlignStart,
  Trash2,
  Underline,
  Undo2,
  Utensils,
  X,
} from 'lucide';
import { Icon as LucideIcon } from 'lucide-react';

const icons = {
  back: ArrowLeft,
  blocks: Grid2X2,
  layers: Layers,
  history: History,
  search: Search,
  desktop: Monitor,
  tablet: Tablet,
  mobile: Smartphone,
  preview: Eye,
  save: Save,
  publish: ArrowUpFromLine,
  code: CodeXml,
  undo: Undo2,
  redo: Redo2,
  minus: Minus,
  plus: Plus,
  cursor: MousePointer2,
  heading: Heading,
  text: TextAlignStart,
  image: Image,
  button: RectangleHorizontal,
  section: PanelTop,
  container: Square,
  columns: Columns2,
  columnsThree: Columns3,
  divider: Minus,
  spacer: MoveVertical,
  gallery: GalleryHorizontal,
  cover: PanelTop,
  contact: Mail,
  menu: Utensils,
  hours: Clock3,
  location: MapPin,
  availability: CalendarDays,
  reservation: CalendarCheck,
  ai: Sparkles,
  close: X,
  delete: Trash2,
  copy: Copy,
  move: Move,
  arrowUp: ArrowUp,
  chevron: ChevronDown,
  eyeOff: EyeOff,
  bold: Bold,
  italic: Italic,
  underline: Underline,
  strikethrough: Strikethrough,
} as const;

export type IconName = keyof typeof icons;

export function editorIconMarkup(name: IconName, size = 20) {
  return createElement(icons[name], {
    width: size,
    height: size,
    'stroke-width': 1.6,
    'aria-hidden': 'true',
  }).outerHTML;
}

export function Icon({ name }: { name: IconName }) {
  return (
    <LucideIcon
      iconNode={icons[name].map(([tag, attributes], index) => [
        tag,
        { ...attributes, key: index },
      ])}
      size={16}
      strokeWidth={1.6}
      aria-hidden
    />
  );
}
