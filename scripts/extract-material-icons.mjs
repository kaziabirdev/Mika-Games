import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const svgDir = resolve(root, 'node_modules/@material-symbols/svg-400/rounded');
const outFile = resolve(root, 'src/components/icons.tsx');

// Map each exported React component name to Material Symbols rounded SVG file(s)
// (without .svg extension). `fill` is optional and used when className includes
// a Tailwind `fill-*` utility or `filled` prop is true (e.g. Heart, Star).
const ICON_MAP = [
  // Audited 57 lucide-react icons across 502 files
  { name: 'ArrowDown', file: 'arrow_downward' },
  { name: 'ArrowLeft', file: 'arrow_back' },
  { name: 'ArrowRight', file: 'arrow_forward' },
  { name: 'ArrowUp', file: 'arrow_upward' },
  { name: 'Bomb', file: 'bomb-fill' },
  { name: 'Bot', file: 'smart_toy' },
  { name: 'Check', file: 'check' },
  { name: 'CheckCircle2', file: 'check_circle-fill' },
  { name: 'ChevronDown', file: 'keyboard_arrow_down' },
  { name: 'ChevronLeft', file: 'chevron_left' },
  { name: 'ChevronRight', file: 'chevron_right' },
  { name: 'Coffee', file: 'coffee-fill' },
  { name: 'Coins', file: 'paid' },
  { name: 'Crown', file: 'crown-fill' },
  { name: 'Delete', file: 'backspace' },
  { name: 'Dices', file: 'casino' },
  { name: 'Eraser', file: 'ink_eraser' },
  { name: 'Eye', file: 'visibility' },
  { name: 'FastForward', file: 'fast_forward-fill' },
  { name: 'Flag', file: 'flag-fill' },
  { name: 'Gamepad2', file: 'sports_esports-fill' },
  { name: 'Hand', file: 'pan_tool' },
  { name: 'Heart', file: 'favorite', fillFile: 'favorite-fill' },
  { name: 'Home', file: 'home-fill' },
  { name: 'Keyboard', file: 'keyboard' },
  { name: 'Layers', file: 'layers' },
  { name: 'Lightbulb', file: 'lightbulb' },
  { name: 'Loader2', file: 'progress_activity' },
  { name: 'Maximize', file: 'fullscreen' },
  { name: 'Menu', file: 'menu' },
  { name: 'Minimize', file: 'fullscreen_exit' },
  { name: 'Moon', file: 'dark_mode-fill' },
  { name: 'Paintbrush', file: 'brush' },
  { name: 'Pause', file: 'pause-fill' },
  { name: 'Pencil', file: 'edit' },
  { name: 'Play', file: 'play_arrow-fill' },
  { name: 'Plus', file: 'add' },
  { name: 'RotateCcw', file: 'restart_alt' },
  { name: 'Search', file: 'search' },
  { name: 'Share2', file: 'share' },
  { name: 'ShieldCheck', file: 'verified_user-fill' },
  { name: 'Shovel', file: 'hardware' },
  { name: 'Shuffle', file: 'shuffle' },
  { name: 'Sparkles', file: 'star_shine-fill' },
  { name: 'Star', file: 'star', fillFile: 'star-fill' },
  { name: 'Sun', file: 'light_mode-fill' },
  { name: 'Swords', file: 'swords' },
  { name: 'Timer', file: 'timer' },
  { name: 'Trophy', file: 'trophy-fill' },
  { name: 'Undo2', file: 'undo' },
  { name: 'Users', file: 'group' },
  { name: 'Volume2', file: 'volume_up-fill' },
  { name: 'VolumeX', file: 'volume_off-fill' },
  { name: 'Wand2', file: 'wand_stars' },
  { name: 'Wind', file: 'air' },
  { name: 'X', file: 'close' },
  { name: 'Zap', file: 'bolt-fill' },

  // Extra Material Symbols used in site chrome (categories, badges, contact, 404, tools)
  { name: 'Extension', file: 'extension-fill' },
  { name: 'Chess', file: 'chess-fill' },
  { name: 'Joystick', file: 'joystick-fill' },
  { name: 'SportsSoccer', file: 'sports_soccer' },
  { name: 'RocketLaunch', file: 'rocket_launch-fill' },
  { name: 'Category', file: 'category-fill' },
  { name: 'Smartphone', file: 'mobile' },
  { name: 'Wrench', file: 'build' },
  { name: 'Mail', file: 'mail' },
  { name: 'MessageCircle', file: 'chat' },
  { name: 'AtSign', file: 'alternate_email' },
  { name: 'Code2', file: 'code' },
];

function extractPaths(symbolName) {
  const fullPath = resolve(svgDir, `${symbolName}.svg`);
  if (!existsSync(fullPath)) {
    throw new Error(`Missing Material Symbol SVG: ${fullPath}`);
  }
  const svg = readFileSync(fullPath, 'utf8');
  const vbMatch = svg.match(/viewBox="([^"]+)"/);
  if (!vbMatch || vbMatch[1] !== '0 -960 960 960') {
    throw new Error(`Unexpected viewBox in ${symbolName}.svg: ${vbMatch?.[1]}`);
  }
  const paths = [...svg.matchAll(/<path\b[^>]*\bd="([^"]+)"[^>]*\/?>/g)].map((m) => m[1]);
  if (paths.length === 0) {
    throw new Error(`No <path d="..."> found in ${symbolName}.svg`);
  }
  return paths;
}

const componentLines = [];
for (const entry of ICON_MAP) {
  const paths = extractPaths(entry.file);
  if (paths.length !== 1) {
    throw new Error(`Expected 1 path in ${entry.file}.svg, got ${paths.length}`);
  }
  if (entry.fillFile) {
    const fillPaths = extractPaths(entry.fillFile);
    if (fillPaths.length !== 1) {
      throw new Error(`Expected 1 path in ${entry.fillFile}.svg, got ${fillPaths.length}`);
    }
    componentLines.push(
      `export const ${entry.name} = makeDualIcon('${paths[0]}', '${fillPaths[0]}');`
    );
  } else {
    componentLines.push(
      `export const ${entry.name} = makeIcon('${paths[0]}');`
    );
  }
}

const output = `// Generated by scripts/extract-material-icons.mjs
// Source: Google Material Symbols Rounded (@material-symbols/svg-400 v0.51.0, Apache-2.0)
// Do not hand-edit path data; re-run \`node scripts/extract-material-icons.mjs\`.

export interface IconProps {
  size?: number | string;
  className?: string;
  filled?: boolean;
  'aria-label'?: string;
  'aria-hidden'?: boolean;
}

function renderIcon(d: string, props: IconProps) {
  const {
    size = 24,
    className,
    'aria-label': ariaLabel,
    'aria-hidden': ariaHidden,
  } = props;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 -960 960 960"
      width={size}
      height={size}
      fill="currentColor"
      className={className}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : (ariaHidden ?? true)}
    >
      <path d={d} />
    </svg>
  );
}

function makeIcon(d: string) {
  return function MaterialIcon(props: IconProps) {
    return renderIcon(d, props);
  };
}

function makeDualIcon(outlineD: string, fillD: string) {
  return function MaterialDualIcon(props: IconProps) {
    const useFill = props.filled ?? (props.className ? /\\bfill-/.test(props.className) : false);
    return renderIcon(useFill ? fillD : outlineD, props);
  };
}

${componentLines.join('\n')}

const CATEGORY_ICONS: Record<string, (props: IconProps) => JSX.Element> = {
  sports_esports: Gamepad2,
  extension: Extension,
  chess: Chess,
  joystick: Joystick,
  sports_soccer: SportsSoccer,
  rocket_launch: RocketLaunch,
};

export function CategoryIcon({ name, size = 16, className }: { name: string; size?: number | string; className?: string }) {
  const Comp = CATEGORY_ICONS[name] ?? Gamepad2;
  return <Comp size={size} className={className} />;
}

export function CategoryMedallion({
  icon,
  gradient,
  size = 'md',
}: {
  icon: string;
  gradient: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const box =
    size === 'xs' ? 'h-5 w-5 rounded-md' :
    size === 'sm' ? 'h-8 w-8 rounded-lg' :
    size === 'lg' ? 'h-14 w-14 rounded-2xl' :
    'h-11 w-11 rounded-xl';
  const iconSize = size === 'xs' ? 13 : size === 'sm' ? 18 : size === 'lg' ? 30 : 24;
  return (
    <span className={\`inline-grid shrink-0 place-items-center bg-gradient-to-br \${gradient} \${box} text-white shadow-sm\`} aria-hidden>
      <CategoryIcon name={icon} size={iconSize} />
    </span>
  );
}
`;

writeFileSync(outFile, output, 'utf8');
console.log(`Extracted ${ICON_MAP.length} icons (${componentLines.length} exports) to ${outFile}`);
