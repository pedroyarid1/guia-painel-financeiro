import { useSearchParams } from 'react-router';

export {
  links,
  type PaymentsLink,
  ROUTE,
  type TransactionsLink,
  type TxPeriod,
  type TxType,
} from '../../shared/links.ts';

export function useParam(name: string): string | null {
  const [params] = useSearchParams();
  return params.get(name);
}
