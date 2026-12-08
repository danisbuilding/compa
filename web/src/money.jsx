// Prices are stored and paid in MXN. Buyers browse in their own currency, picked by the
// server from their country (/api/money): USD, CAD, MXN, GBP, EUR, AUD or BRL, else USD.
import { createContext, useContext, useEffect, useState } from 'react';

const Ctx = createContext({ currency: 'MXN', rate: 1 });
const SIGN = { USD: '$', CAD: '$', MXN: '$', AUD: '$', GBP: '£', EUR: '€', BRL: 'R$ ' };

// One amount in one currency: "$3,000 MXN", "$165 USD", "£130", "€150", "R$ 900".
export function money(amount, currency = 'MXN') {
  const n = Math.round(Number(amount) || 0).toLocaleString('en-US');
  const s = SIGN[currency] ?? '';
  return SIGN[currency] === '$' ? `$${n} ${currency}` : `${s}${n}`;
}

export function MoneyProvider({ children }) {
  const [fx, setFx] = useState({ currency: 'MXN', rate: 1 });
  useEffect(() => {
    const cur = new URLSearchParams(location.search).get('cur');
    fetch('/api/money' + (cur ? `?cur=${encodeURIComponent(cur)}` : ''))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.currency && d.rate && setFx({ currency: d.currency, rate: d.rate }))
      .catch(() => {});
  }, []);
  return <Ctx.Provider value={fx}>{children}</Ctx.Provider>;
}

// local(mxn): the price in the visitor's currency. mxnToo(mxn): the exact MXN amount,
// or '' when the visitor already sees pesos.
export function useMoney() {
  const { currency, rate } = useContext(Ctx);
  return {
    currency,
    local: (mxn) => money((Number(mxn) || 0) * rate, currency),
    mxnToo: (mxn) => (currency === 'MXN' ? '' : money(mxn, 'MXN')),
    approx: (mxn) => (currency === 'MXN' ? '' : '≈ ' + money((Number(mxn) || 0) * rate, currency)),
  };
}
