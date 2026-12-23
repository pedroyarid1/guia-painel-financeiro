import { categoryTone } from '../color.ts';
import { Icon } from '../components/Icon.tsx';
import { useTheme } from '../providers/ThemeProvider.tsx';

export function CategoryIcon({
  color,
  icon,
  size = 36,
}: {
  color: string;
  icon?: string | null;
  size?: number;
}) {
  const { theme } = useTheme();
  const tone = categoryTone(color, theme);
  return (
    <span
      className="fin-cat-icon"
      style={{
        width: size,
        height: size,
        background: tone.container,
        color: tone.onContainer,
      }}
      aria-hidden
    >
      <Icon name={icon || 'category'} size={Math.round(size * 0.54)} />
    </span>
  );
}

export function CategoryDot({ color, size = 10 }: { color: string; size?: number }) {
  const { theme } = useTheme();
  const tone = categoryTone(color, theme);
  return (
    <span
      className="fin-cat-dot"
      style={{ width: size, height: size, background: tone.color }}
      aria-hidden
    />
  );
}

export function CategoryChip({
  name,
  color,
  icon,
  selected = false,
  onClick,
}: {
  name: string;
  color: string;
  icon?: string | null;
  selected?: boolean;
  onClick?: () => void;
}) {
  const { theme } = useTheme();
  const tone = categoryTone(color, theme);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`fin-cat-chip md-state-layer ${selected ? 'is-selected' : ''}`}
      style={{
        background: selected ? tone.color : tone.container,
        color: selected ? (theme === 'dark' ? '#0B0B0F' : '#FFFFFF') : tone.onContainer,
        borderColor: selected ? 'transparent' : 'transparent',
      }}
    >
      <Icon name={selected ? 'check' : icon || 'category'} size={16} />
      <span>{name}</span>
    </button>
  );
}
