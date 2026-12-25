import type { SVGProps } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Calendar,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  ClipboardList,
  Copy,
  Ellipsis,
  EllipsisVertical,
  Filter,
  FlaskConical,
  Folder,
  Hand,
  Layers,
  Lightbulb,
  Link2,
  ListPlus,
  LoaderCircle,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share2,
  Sparkles,
  StickyNote,
  Target,
  Trash2,
  TriangleAlert,
  User,
  WandSparkles,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/**
 * Single icon component for the whole app, backed by Lucide — one stroke
 * family, one grid, one visual language. Keeps the historical `name` keys
 * so existing call sites stay stable.
 */
export type IconName =
  | 'check'
  | 'circle-half'
  | 'bolt'
  | 'edit'
  | 'link'
  | 'chart'
  | 'bell'
  | 'search'
  | 'share'
  | 'trash'
  | 'close'
  | 'folder'
  | 'package'
  | 'clipboard'
  | 'running'
  | 'note'
  | 'user'
  | 'hand'
  | 'filter'
  | 'plus'
  | 'calendar'
  | 'sync'
  | 'settings'
  | 'ellipsis'
  | 'ellipsisV'
  | 'sparkles'
  | 'flask'
  | 'list-plus'
  | 'wand'
  | 'chevron-down'
  | 'chevron-right'
  | 'rotate-ccw'
  | 'copy'
  | 'lightbulb'
  | 'layers'
  | 'target'
  | 'loader'
  | 'circle-check'
  | 'triangle-alert'
  | 'arrow-up-right'
  | 'arrow-down-left';

const ICONS: Record<IconName, LucideIcon> = {
  check: Check,
  'circle-half': CircleDashed,
  bolt: Zap,
  edit: Pencil,
  link: Link2,
  chart: ChartColumn,
  bell: Bell,
  search: Search,
  share: Share2,
  trash: Trash2,
  close: X,
  folder: Folder,
  package: Package,
  clipboard: ClipboardList,
  running: Activity,
  note: StickyNote,
  user: User,
  hand: Hand,
  filter: Filter,
  plus: Plus,
  calendar: Calendar,
  sync: RefreshCw,
  settings: Settings,
  ellipsis: Ellipsis,
  ellipsisV: EllipsisVertical,
  sparkles: Sparkles,
  flask: FlaskConical,
  'list-plus': ListPlus,
  wand: WandSparkles,
  'chevron-down': ChevronDown,
  'chevron-right': ChevronRight,
  'rotate-ccw': RotateCcw,
  copy: Copy,
  lightbulb: Lightbulb,
  layers: Layers,
  target: Target,
  loader: LoaderCircle,
  'circle-check': CircleCheck,
  'triangle-alert': TriangleAlert,
  'arrow-up-right': ArrowUpRight,
  'arrow-down-left': ArrowDownLeft,
};

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  strokeWidth?: number;
}

export function Icon({ name, strokeWidth = 2, className, ...props }: IconProps) {
  const Component = ICONS[name];
  return (
    <Component
      className={className ?? 'w-4 h-4'}
      strokeWidth={strokeWidth}
      aria-hidden="true"
      {...(props as Record<string, unknown>)}
    />
  );
}
