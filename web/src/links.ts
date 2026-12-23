import { useSearchParams } from 'react-router';

export { links, ROUTE, type PaymentsLink, type TransactionsLink, type TxPeriod, type TxType } from '../../shared/links.ts';

export function useParam(name: string): string | null {
  const [params] = useSearchParams();
  return params.get(name);
}
