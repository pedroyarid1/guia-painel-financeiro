import type { CSSProperties, ElementType, ReactNode } from 'react';

export type TextVariant =
  | 'displayLarge'
  | 'displayMedium'
  | 'headlineLarge'
  | 'headlineMedium'
  | 'headlineSmall'
  | 'titleLarge'
  | 'titleMedium'
  | 'titleSmall'
  | 'bodyLarge'
  | 'bodyMedium'
  | 'bodySmall'
  | 'labelLarge'
  | 'labelMedium'
  | 'labelSmall';

const DEFAULT_TAG: Record<TextVariant, ElementType> = {
  displayLarge: 'h1',
  displayMedium: 'h1',
  headlineLarge: 'h1',
  headlineMedium: 'h2',
  headlineSmall: 'h2',
  titleLarge: 'h3',
  titleMedium: 'h3',
  titleSmall: 'h4',
  bodyLarge: 'p',
  bodyMedium: 'p',
  bodySmall: 'p',
  labelLarge: 'span',
  labelMedium: 'span',
  labelSmall: 'span',
};

export interface TextProps {
  variant?: TextVariant;
  as?: ElementType;
  emphasized?: boolean;
  color?: 'default' | 'muted' | 'primary' | 'positive' | 'warning' | 'error' | 'inherit';
  tabular?: boolean;
  truncate?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

export function Text({
  variant = 'bodyMedium',
  as,
  emphasized,
  color = 'default',
  tabular,
  truncate,
  className = '',
  style,
  children,
}: TextProps) {
  const Tag = as ?? DEFAULT_TAG[variant];
  const cls = [
    'md-text',
    `md-text--${variant}`,
    emphasized ? 'is-emphasized' : '',
    color !== 'default' ? `md-text-color--${color}` : '',
    tabular ? 'tabular' : '',
    truncate ? 'md-truncate' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Tag className={cls} style={style}>
      {children}
    </Tag>
  );
}
