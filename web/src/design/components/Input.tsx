import type { InputHTMLAttributes, ReactNode, RefObject, SelectHTMLAttributes } from 'react';
import { Icon } from './Icon.tsx';

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> {
  label?: string;
  helper?: string;
  error?: string | null;
  prefix?: ReactNode;
  suffix?: ReactNode;
}

export function TextField({
  label,
  helper,
  error,
  prefix,
  suffix,
  className = '',
  id,
  ...rest
}: TextFieldProps) {
  const inputId = id ?? (label ? `f_${label.toLowerCase().replace(/[^a-z0-9]/g, '_')}` : undefined);
  return (
    <div className={`md-field ${error ? 'has-error' : ''} ${className}`}>
      {label && (
        <label htmlFor={inputId} className="md-field-label">
          {label}
        </label>
      )}
      <div className="md-field-box">
        {prefix && <span className="md-field-affix">{prefix}</span>}
        <input id={inputId} className="md-field-input" {...rest} />
        {suffix && <span className="md-field-affix">{suffix}</span>}
      </div>
      {(error || helper) && <span className="md-field-help">{error || helper}</span>}
    </div>
  );
}

export function SearchBar({
  value,
  onChange,
  placeholder = 'Buscar…',
  inputRef,
  className = '',
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  return (
    <div className={`md-search ${className}`}>
      <Icon name="search" size={20} className="md-search-icon" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onChange('');
        }}
        placeholder={placeholder}
        className="md-search-input"
      />
      {value && (
        <button
          type="button"
          className="md-search-clear"
          aria-label="Limpar busca"
          onClick={() => onChange('')}
        >
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: Array<{ value: string; label: string }>;
}

export function Select({ label, options, className = '', id, ...rest }: SelectProps) {
  const selId = id ?? (label ? `s_${label.toLowerCase().replace(/[^a-z0-9]/g, '_')}` : undefined);
  return (
    <div className={`md-field ${className}`}>
      {label && (
        <label htmlFor={selId} className="md-field-label">
          {label}
        </label>
      )}
      <div className="md-field-box">
        <select id={selId} className="md-field-input" {...rest}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
