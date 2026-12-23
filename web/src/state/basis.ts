import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import type { SpendingBasis } from '../../../shared/types.ts';

export function useBasis(): [SpendingBasis, (next: SpendingBasis) => void] {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('basis');
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('pf_basis') : null;
  const basis: SpendingBasis =
    fromUrl === 'purchase' || fromUrl === 'bill' ? fromUrl : saved === 'purchase' ? 'purchase' : 'bill';

  const setBasis = useCallback(
    (next: SpendingBasis) => {
      try {
        localStorage.setItem('pf_basis', next);
      } catch {}
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next === 'purchase') p.set('basis', 'purchase');
          else p.delete('basis');
          return p;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  return [basis, setBasis];
}
