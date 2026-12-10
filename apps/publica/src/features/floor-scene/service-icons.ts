import {
  Armchair,
  Bell,
  BellRing,
  CalendarClock,
  CircleCheck,
  CircleHelp,
  ClipboardPenLine,
  ConciergeBell,
  Hourglass,
  Layers,
  LockKeyhole,
  PackageSearch,
  ReceiptText,
  SprayCan,
  Utensils,
  UtensilsCrossed,
} from 'lucide';

const icons: Readonly<Record<string, typeof Armchair>> = {
  attention: Bell,
  blocked: LockKeyhole,
  bill: ReceiptText,
  cleaning: SprayCan,
  clearing: Layers,
  dining: Utensils,
  finishing: CircleCheck,
  free: Armchair,
  missing: PackageSearch,
  pending: Hourglass,
  ready: ConciergeBell,
  reserved: CalendarClock,
  served: UtensilsCrossed,
  unknown: CircleHelp,
  urgent: BellRing,
  welcome: ClipboardPenLine,
};

export function serviceIconNode(kind: string) {
  return icons[kind] ?? CircleHelp;
}
