import { addDays, addMonths, dateRange, daysInMonth, monthSequence, todayBrasilia } from '../domain/dates.ts';
import type {
  DataSource,
  ItemBundle,
  SourceAccountLike,
  SourceBillLike,
  SourceInvestmentLike,
  SourceInvestmentTxLike,
  SourceTransactionLike,
} from './types.ts';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class MockDataSource implements DataSource {
  readonly kind = 'mock' as const;
  private today: string;
  private seed: number;

  constructor(today: string = todayBrasilia(), seed = 20261110) {
    this.today = today;
    this.seed = seed;
  }

  listItemIds(): string[] {
    return ['mock-aurora', 'mock-horizonte', 'mock-vertice'];
  }

  private buildMonths(): string[] {
    const current = this.today.slice(0, 7);
    return monthSequence(current, 15);
  }

  async fetchItemBundle(itemId: string): Promise<ItemBundle> {
    const rng = mulberry32(this.seed + itemId.length * 13);
    const months = this.buildMonths();
    const currentMonth = this.today.slice(0, 7);
    const consentExpiresAt = addDays(this.today, 240);
    const updatedIso = `${this.today}T11:00:00.000Z`;

    if (itemId === 'mock-aurora') {
      return this.buildAurora(months, currentMonth, updatedIso, consentExpiresAt, rng);
    }
    if (itemId === 'mock-horizonte') {
      return this.buildHorizonte(months, currentMonth, updatedIso, consentExpiresAt, rng);
    }
    return this.buildVertice(months, updatedIso, consentExpiresAt);
  }

  private buildAurora(
    months: string[],
    currentMonth: string,
    updatedIso: string,
    consentExpiresAt: string,
    rng: () => number,
  ): ItemBundle {
    const accChecking: SourceAccountLike = {
      id: 'aurora-cc',
      itemId: 'mock-aurora',
      type: 'BANK',
      subtype: 'CHECKING_ACCOUNT',
      name: 'Banco Aurora Conta Corrente',
      number: '0001-44219-0',
      owner: 'Carlos Eduardo Teste',
      taxNumber: '12345678901',
      currencyCode: 'BRL',
      balance: 24850.4,
    };
    const accCard: SourceAccountLike = {
      id: 'aurora-card',
      itemId: 'mock-aurora',
      type: 'CREDIT',
      subtype: 'CREDIT_CARD',
      name: 'Aurora Black',
      number: '4812',
      currencyCode: 'BRL',
      balance: 4820.35,
      creditData: {
        creditLimit: 25000,
        availableCreditLimit: 20179.65,
        balanceCloseDate: null,
        balanceDueDate: `${currentMonth}-10`,
        brand: 'MASTERCARD',
        level: 'BLACK',
      },
    };

    const bills: SourceBillLike[] = [];
    const bankTxs: SourceTransactionLike[] = [];
    const cardTxs: SourceTransactionLike[] = [];
    let seq = 1;
    const id = (prefix: string) => `${prefix}-${seq++}`;

    for (let mi = 0; mi < months.length; mi++) {
      const m = months[mi];
      const isCurrent = m === currentMonth;
      const maxDay = isCurrent ? Number(this.today.slice(8, 10)) : daysInMonth(m);
      const billId = `bill-aurora-${m}`;

      // Salary (day 5)
      if (5 <= maxDay) {
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-05`,
          description: 'Salario Mensal Tech LTDA',
          amount: 14500.0,
          type: 'CREDIT',
          status: 'POSTED',
          categoryId: '01010000',
        });
      }

      // Rent & Condo
      if (8 <= maxDay) {
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-08`,
          description: 'Aluguel Apartamento Centro',
          amount: -3200.0,
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: '17010000',
          paymentData: { receiver: { name: 'Imobiliaria Central LTDA' } },
        });
      }
      if (10 <= maxDay) {
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-10`,
          description: 'Condominio Edificio Sol',
          amount: -780.0,
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: '17070000',
        });
      }
      if (12 <= maxDay) {
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-12`,
          description: 'Enel Energia Eletrica',
          amount: -(210 + Math.round(rng() * 55)),
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: '17050000',
        });
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-12`,
          description: 'Vivo Fibra Internet',
          amount: -149.9,
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: '07010000',
        });
      }

      // Own transfer to Horizonte (day 6)
      if (6 <= maxDay) {
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-06`,
          description: 'Pix enviado Carlos Eduardo Teste',
          amount: -2500.0,
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: '04020000',
          paymentData: { receiver: { name: 'Carlos Eduardo Teste' } },
        });
      }

      // JCP misclassified by bank as loans (02020000)
      if (18 <= maxDay) {
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-18`,
          description: 'JCP PETR4 Dividendos Credito',
          amount: 185.4 + (mi % 3) * 20,
          type: 'CREDIT',
          status: 'POSTED',
          categoryId: '02020000',
        });
      }

      // Third-party Pix received
      if (20 <= maxDay && mi % 2 === 0) {
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-20`,
          description: 'Pix recebido Joao Silva',
          amount: 320.0,
          type: 'CREDIT',
          status: 'POSTED',
          categoryId: '05070000',
          paymentData: { payer: { name: 'Joao Silva' } },
        });
      }

      // Debit purchase via wallet misclassified by bank as bill payment (05100000)
      if (14 <= maxDay && mi >= months.length - 3) {
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-14`,
          description: 'Compra no debito via Carteira iFood',
          amount: -74.5,
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: '05100000',
        });
      }

      // Card purchases
      const billMonthStart = addMonths(m, -1);
      const purchases: Array<{
        day: number;
        desc: string;
        amt: number;
        cat: string;
        inst?: [number, number];
      }> = [
        { day: 3, desc: 'Netflix Assinatura', amt: mi >= months.length - 2 ? 59.9 : 49.9, cat: '09020000' },
        { day: 7, desc: 'Spotify Premium', amt: 21.9, cat: '16010000' }, // bank errs as bank fee; brand rule fixes!
        { day: 9, desc: 'Supermercado Pao de Acucar', amt: 640 + Math.round(rng() * 190), cat: '10010000' },
        { day: 11, desc: 'IFD*Hamburgueria Artesanal', amt: 98.5 + Math.round(rng() * 35), cat: '11020000' },
        { day: 13, desc: 'Uber *Trip', amt: 42.3 + Math.round(rng() * 20), cat: '19010000' }, // brand rule fixes to ride apps
        { day: 15, desc: 'Drogasil Farmacia', amt: 115 + Math.round(rng() * 60), cat: '18020000' },
        { day: 17, desc: 'Restaurante Sabor da Vila', amt: 165 + Math.round(rng() * 80), cat: '11010000' },
        { day: 21, desc: 'Supermercado Carrefour', amt: 480 + Math.round(rng() * 140), cat: '10010000' },
        { day: 23, desc: 'Posto Shell Combustivel', amt: 235 + Math.round(rng() * 45), cat: '19060000' },
        { day: 25, desc: 'Amazon Marketplace', amt: 189.9, cat: '08010000' },
      ];

      // New subscription in the last 2 months
      if (mi >= months.length - 2) {
        purchases.push({ day: 4, desc: 'Cursor Pro Software', amt: 112.0, cat: '09040000' });
      }

      // Outlier spending in current month (Restaurant spike)
      if (isCurrent) {
        purchases.push({
          day: Math.min(6, maxDay),
          desc: 'Restaurante Jantar Comemorativo',
          amt: 980.0,
          cat: '11010000',
        });
      }

      let billTotal = 0;
      for (const p of purchases) {
        const txDate = isCurrent
          ? `${m}-${String(Math.min(p.day, maxDay)).padStart(2, '0')}`
          : `${billMonthStart}-${String(Math.min(p.day, daysInMonth(billMonthStart))).padStart(2, '0')}`;
        if (isCurrent && txDate > this.today) continue;
        billTotal += p.amt;
        cardTxs.push({
          id: id('ctx'),
          accountId: accCard.id,
          date: txDate,
          description: p.desc,
          amount: p.amt,
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: p.cat,
          creditCardMetadata: {
            billId: isCurrent ? null : billId,
            billForecastDate: m,
          },
        });
      }

      // Refund on card 2 months ago
      if (mi === months.length - 3) {
        cardTxs.push({
          id: id('ctx'),
          accountId: accCard.id,
          date: `${billMonthStart}-27`,
          description: 'Estorno Amazon Marketplace',
          amount: -189.9,
          type: 'CREDIT',
          status: 'POSTED',
          categoryId: '08010000',
          creditCardMetadata: { billId },
        });
        billTotal -= 189.9;
      }

      // Duplicate charge in current month
      if (isCurrent) {
        const dupDate = addDays(this.today, -3);
        const dupDate2 = addDays(this.today, -2);
        if (dupDate.slice(0, 7) === currentMonth) {
          cardTxs.push(
            {
              id: id('ctx'),
              accountId: accCard.id,
              date: dupDate,
              description: 'Padaria Bella Vista',
              amount: 64.9,
              type: 'DEBIT',
              status: 'POSTED',
              categoryId: '10020000',
              creditCardMetadata: { billForecastDate: m },
            },
            {
              id: id('ctx'),
              accountId: accCard.id,
              date: dupDate2,
              description: 'Padaria Bella Vista',
              amount: 64.9,
              type: 'DEBIT',
              status: 'POSTED',
              categoryId: '10020000',
              creditCardMetadata: { billForecastDate: m },
            },
          );
          billTotal += 129.8;
        }
      }

      if (!isCurrent) {
        bills.push({
          id: billId,
          accountId: accCard.id,
          dueDate: `${m}-10`,
          closingDate: `${m}-03`,
          totalAmount: Math.round(billTotal * 100) / 100,
        });
        // Bill payment on checking & card
        bankTxs.push({
          id: id('tx'),
          accountId: accChecking.id,
          date: `${m}-10`,
          description: 'Pagamento fatura cartao Aurora Black',
          amount: -Math.round(billTotal * 100) / 100,
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: '05100000',
        });
        cardTxs.push({
          id: id('ctx'),
          accountId: accCard.id,
          date: `${m}-10`,
          description: 'Pagamento recebido',
          amount: -Math.round(billTotal * 100) / 100,
          type: 'CREDIT',
          status: 'POSTED',
          operationType: 'PAGAMENTO_FATURA',
        });
      }
    }

    // Add 3 uncategorized items in current month for review queue demo
    bankTxs.push({
      id: id('tx'),
      accountId: accChecking.id,
      date: addDays(this.today, -4),
      description: 'Pix enviado Maria Oliveira',
      amount: -280.0,
      type: 'DEBIT',
      status: 'POSTED',
      paymentData: { receiver: { name: 'Maria Oliveira' } },
    });

    // Future installment (Nubank style)
    const nextMonth = addMonths(currentMonth, 1);
    cardTxs.push({
      id: id('ctx'),
      accountId: accCard.id,
      date: `${nextMonth}-10`,
      description: 'Loja Eletronicos PARC 03/06',
      amount: 450.0,
      type: 'DEBIT',
      status: 'PENDING',
      categoryId: '08020000',
      creditCardMetadata: {
        billForecastDate: nextMonth,
        installmentNumber: 3,
        totalInstallments: 6,
        purchaseDate: addMonths(this.today, -2),
      },
    });

    return {
      item: {
        id: 'mock-aurora',
        connector: { name: 'Banco Aurora' },
        status: 'UPDATED',
        executionStatus: 'SUCCESS',
        lastUpdatedAt: updatedIso,
        consentExpiresAt,
      },
      accounts: [accChecking, accCard],
      bills,
      transactionsByAccount: new Map([
        [accChecking.id, bankTxs],
        [accCard.id, cardTxs],
      ]),
      investments: [],
      investmentTxsById: new Map(),
    };
  }

  private buildHorizonte(
    months: string[],
    currentMonth: string,
    updatedIso: string,
    consentExpiresAt: string,
    _rng: () => number,
  ): ItemBundle {
    const accChecking: SourceAccountLike = {
      id: 'horizonte-cc',
      itemId: 'mock-horizonte',
      type: 'BANK',
      subtype: 'CHECKING_ACCOUNT',
      name: 'Banco Horizonte Conta',
      number: '0021-88123-4',
      owner: 'Carlos Eduardo Teste',
      taxNumber: '12345678901',
      currencyCode: 'BRL',
      balance: 9120.75,
    };
    const accCard: SourceAccountLike = {
      id: 'horizonte-card',
      itemId: 'mock-horizonte',
      type: 'CREDIT',
      subtype: 'CREDIT_CARD',
      name: 'Horizonte Infinite',
      number: '9934',
      currencyCode: 'BRL',
      balance: 2150.0,
      creditData: {
        creditLimit: 18000,
        availableCreditLimit: 15850,
        balanceCloseDate: null,
        balanceDueDate: `${currentMonth}-15`,
        brand: 'VISA',
        level: 'INFINITE',
      },
    };

    const bankTxs: SourceTransactionLike[] = [];
    const cardTxs: SourceTransactionLike[] = [];
    const bills: SourceBillLike[] = [];
    let seq = 1;
    const id = (p: string) => `${p}-${seq++}`;

    for (let mi = 0; mi < months.length; mi++) {
      const m = months[mi];
      const isCurrent = m === currentMonth;
      const maxDay = isCurrent ? Number(this.today.slice(8, 10)) : daysInMonth(m);
      if (7 <= maxDay) {
        bankTxs.push({
          id: id('htx'),
          accountId: accChecking.id,
          date: `${m}-07`,
          description: 'Pix recebido Carlos Eduardo Teste',
          amount: 2500.0,
          type: 'CREDIT',
          status: 'POSTED',
          categoryId: '04020000',
          paymentData: { payer: { name: 'Carlos Eduardo Teste' } },
        });
      }
      if (15 <= maxDay) {
        bankTxs.push({
          id: id('htx'),
          accountId: accChecking.id,
          date: `${m}-15`,
          description: 'Aplicacao CDB Banco Horizonte',
          amount: -1500.0,
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: '03020000',
        });
      }

      if (!isCurrent) {
        bills.push({
          id: `bill-hor-${m}`,
          accountId: accCard.id,
          dueDate: `${m}-15`,
          closingDate: `${m}-08`,
          totalAmount: 920.0,
        });
        cardTxs.push({
          id: id('hctx'),
          accountId: accCard.id,
          date: `${addMonths(m, -1)}-22`,
          description: 'Smart Fit Academia',
          amount: 149.9,
          type: 'DEBIT',
          status: 'POSTED',
          categoryId: '07030000',
          creditCardMetadata: { billId: `bill-hor-${m}` },
        });
      }
    }

    // Horizonte full-purchase duplicate alongside installments
    const purchaseDate = addMonths(this.today, -1);
    cardTxs.push(
      {
        id: id('hctx'),
        accountId: accCard.id,
        date: purchaseDate,
        description: 'Notebook Store Pro',
        amount: 4000.0,
        type: 'DEBIT',
        status: 'POSTED',
        categoryId: '08020000',
      },
      {
        id: id('hctx'),
        accountId: accCard.id,
        date: purchaseDate,
        description: 'Notebook Store Pro PARC 01/04',
        amount: 1000.0,
        type: 'DEBIT',
        status: 'POSTED',
        categoryId: '08020000',
        creditCardMetadata: {
          billForecastDate: currentMonth,
          installmentNumber: 1,
          totalInstallments: 4,
          purchaseDate,
        },
      },
      {
        id: id('hctx'),
        accountId: accCard.id,
        date: addMonths(purchaseDate, 1),
        description: 'Notebook Store Pro PARC 02/04',
        amount: 1000.0,
        type: 'DEBIT',
        status: 'POSTED',
        categoryId: '08020000',
        creditCardMetadata: {
          billForecastDate: addMonths(currentMonth, 1),
          installmentNumber: 2,
          totalInstallments: 4,
          purchaseDate,
        },
      },
    );

    return {
      item: {
        id: 'mock-horizonte',
        connector: { name: 'Banco Horizonte' },
        status: 'UPDATED',
        executionStatus: 'SUCCESS',
        lastUpdatedAt: updatedIso,
        consentExpiresAt,
      },
      accounts: [accChecking, accCard],
      bills,
      transactionsByAccount: new Map([
        [accChecking.id, bankTxs],
        [accCard.id, cardTxs],
      ]),
      investments: [],
      investmentTxsById: new Map(),
    };
  }

  private buildVertice(months: string[], updatedIso: string, consentExpiresAt: string): ItemBundle {
    const baseInvestments: SourceInvestmentLike[] = [
      {
        id: 'inv-tesouro-selic',
        itemId: 'mock-vertice',
        name: 'Tesouro Selic 2029',
        type: 'FIXED_INCOME',
        subtype: 'TREASURY',
        issuer: 'Tesouro Nacional',
        balance: 52400.0,
        rate: 0.12,
        rateType: 'SELIC',
        dueDate: '2029-03-01',
        status: 'ACTIVE',
      },
      {
        id: 'inv-tesouro-ipca',
        itemId: 'mock-vertice',
        name: 'Tesouro IPCA+ 2035',
        type: 'FIXED_INCOME',
        subtype: 'TREASURY',
        issuer: 'Tesouro Nacional',
        balance: 31800.0,
        rate: 1,
        rateType: 'IPCA',
        fixedAnnualRate: 6.4,
        dueDate: '2035-05-15',
        status: 'ACTIVE',
      },
      {
        id: 'inv-cdb-1',
        itemId: 'mock-vertice',
        name: 'CDB Banco Horizonte 112% CDI',
        type: 'FIXED_INCOME',
        subtype: 'CDB',
        issuer: 'Banco Horizonte',
        balance: 28500.0,
        rate: 112,
        rateType: 'CDI',
        dueDate: addDays(this.today, 20), // maturity_soon insight!
        status: 'ACTIVE',
      },
      {
        id: 'inv-lci-1',
        itemId: 'mock-vertice',
        name: 'LCI Banco Aurora 94% CDI',
        type: 'FIXED_INCOME',
        subtype: 'LCI',
        issuer: 'Banco Aurora',
        balance: 19200.0,
        rate: 94,
        rateType: 'CDI',
        dueDate: addDays(this.today, 180),
        taxExempt: true,
        status: 'ACTIVE',
      },
      {
        id: 'inv-caixinha-1',
        itemId: 'mock-vertice',
        name: 'RDB Caixinha Reserva',
        type: 'FIXED_INCOME',
        subtype: 'RDB',
        issuer: 'Nu Financeira',
        balance: 8000.0,
        rate: 100,
        rateType: 'CDI',
        dueDate: addDays(this.today, 12),
        status: 'ACTIVE',
      },
      {
        id: 'inv-caixinha-2',
        itemId: 'mock-vertice',
        name: 'RDB Caixinha Reserva',
        type: 'FIXED_INCOME',
        subtype: 'RDB',
        issuer: 'Nu Financeira',
        balance: 6500.0,
        rate: 100,
        rateType: 'CDI',
        dueDate: addDays(this.today, 45),
        status: 'ACTIVE',
      },
      {
        id: 'inv-caixinha-3',
        itemId: 'mock-vertice',
        name: 'RDB Caixinha Reserva',
        type: 'FIXED_INCOME',
        subtype: 'RDB',
        issuer: 'Nu Financeira',
        balance: 4200.0,
        rate: 100,
        rateType: 'CDI',
        dueDate: addDays(this.today, 90),
        status: 'ACTIVE',
      },
      {
        id: 'inv-fund-multi',
        itemId: 'mock-vertice',
        name: 'Vértice Macro FIM',
        type: 'MUTUAL_FUND',
        subtype: 'MULTIMARKET_FUND',
        issuer: 'Vértice Asset',
        balance: 14600.0,
        status: 'ACTIVE',
      },
      {
        id: 'inv-eq-itub4',
        itemId: 'mock-vertice',
        name: 'ITUB4 - Itaú Unibanco',
        type: 'EQUITY',
        subtype: 'STOCK',
        code: 'ITUB4',
        issuer: 'Itaú',
        quantity: 320,
        value: 36.25,
        balance: 11600.0,
        status: 'ACTIVE',
      },
      {
        id: 'inv-eq-wege3',
        itemId: 'mock-vertice',
        name: 'WEGE3 - WEG S.A.',
        type: 'EQUITY',
        subtype: 'STOCK',
        code: 'WEGE3',
        issuer: 'WEG',
        quantity: 180,
        value: 52.0,
        balance: 9360.0,
        status: 'ACTIVE',
      },
      {
        id: 'inv-etf-bova11',
        itemId: 'mock-vertice',
        name: 'BOVA11 ETF Ibovespa',
        type: 'ETF',
        subtype: 'ETF',
        code: 'BOVA11',
        issuer: 'BlackRock',
        quantity: 85,
        value: 128.0,
        balance: 10880.0,
        status: 'ACTIVE',
      },
      {
        id: 'inv-fii-hglg11',
        itemId: 'mock-vertice',
        name: 'HGLG11 - CSHG Logística',
        type: 'REAL_ESTATE_FUND',
        subtype: 'REAL_ESTATE_FUND',
        code: 'HGLG11',
        issuer: 'Pátria',
        quantity: 62,
        value: 158.0,
        balance: 9796.0,
        status: 'ACTIVE',
      },
      {
        id: 'inv-prev-pgbl',
        itemId: 'mock-vertice',
        name: 'Vértice Prev PGBL Renda Fixa',
        type: 'SECURITY',
        subtype: 'RETIREMENT',
        issuer: 'Vértice Prev',
        balance: 16400.0,
        status: 'ACTIVE',
      },
      {
        id: 'inv-withdrawn-old',
        itemId: 'mock-vertice',
        name: 'CDB Antigo Resgatado',
        type: 'FIXED_INCOME',
        subtype: 'CDB',
        issuer: 'Banco Aurora',
        balance: 0,
        status: 'TOTAL_WITHDRAWAL',
      },
    ];

    const txMap = new Map<string, SourceInvestmentTxLike[]>();
    const recentMonth = months[months.length - 2];
    txMap.set('inv-cdb-1', [
      {
        id: 'itx-1',
        investmentId: 'inv-cdb-1',
        date: `${recentMonth}-15`,
        type: 'BUY',
        movementType: 'CREDIT',
        amount: 1500,
        netAmount: 1500,
        description: 'Aporte CDB Horizonte',
      },
    ]);
    txMap.set('inv-fii-hglg11', [
      {
        id: 'itx-2',
        investmentId: 'inv-fii-hglg11',
        date: `${recentMonth}-14`,
        type: 'INTEREST',
        movementType: 'CREDIT',
        amount: 68.2,
        netAmount: 68.2,
        description: 'Rendimento Mensal HGLG11',
      },
    ]);

    return {
      item: {
        id: 'mock-vertice',
        connector: { name: 'Vértice Investimentos' },
        status: 'UPDATED',
        executionStatus: 'SUCCESS',
        lastUpdatedAt: updatedIso,
        consentExpiresAt,
      },
      accounts: [],
      bills: [],
      transactionsByAccount: new Map(),
      investments: baseInvestments,
      investmentTxsById: txMap,
    };
  }

  seedInitialSnapshots() {
    const start = addDays(this.today, -120);
    const days = dateRange(start, this.today);
    const accountSnapshots: Array<{
      accountId: string;
      date: string;
      balanceCents: number;
      liabilityCents: number | null;
    }> = [];
    const investmentSnapshots: Array<{
      investmentId: string;
      date: string;
      balanceCents: number;
      amountCents: number | null;
      quantity: number | null;
    }> = [];

    for (let i = 0; i < days.length; i++) {
      const d = days[i];
      const frac = days.length > 1 ? i / (days.length - 1) : 1;
      accountSnapshots.push(
        {
          accountId: 'aurora-cc',
          date: d,
          balanceCents: Math.round((21000 + frac * 3850 + Math.sin(i / 5) * 900) * 100),
          liabilityCents: null,
        },
        {
          accountId: 'horizonte-cc',
          date: d,
          balanceCents: Math.round((7800 + frac * 1320 + Math.cos(i / 6) * 450) * 100),
          liabilityCents: null,
        },
        {
          accountId: 'aurora-card',
          date: d,
          balanceCents: Math.round((4100 + Math.sin(i / 8) * 650) * 100),
          liabilityCents: Math.round((4100 + Math.sin(i / 8) * 650) * 100),
        },
        {
          accountId: 'horizonte-card',
          date: d,
          balanceCents: Math.round((2400 - frac * 250) * 100),
          liabilityCents: Math.round((2400 - frac * 250) * 100),
        },
      );

      // Daily compounding growth ~0.04% per day so TWR curve beats IPCA and tracks near CDI
      const invFactor = 0.945 + frac * 0.055 + Math.sin(i / 11) * 0.004;
      const baseInvList: Array<[string, number]> = [
        ['inv-tesouro-selic', 52400],
        ['inv-tesouro-ipca', 31800],
        ['inv-cdb-1', 28500],
        ['inv-lci-1', 19200],
        ['inv-caixinha-1', 8000],
        ['inv-caixinha-2', 6500],
        ['inv-caixinha-3', 4200],
        ['inv-fund-multi', 14600],
        ['inv-eq-itub4', 11600],
        ['inv-eq-wege3', 9360],
        ['inv-etf-bova11', 10880],
        ['inv-fii-hglg11', 9796],
        ['inv-prev-pgbl', 16400],
      ];
      for (const [invId, bal] of baseInvList) {
        const cents = Math.round(bal * invFactor * 100);
        investmentSnapshots.push({
          investmentId: invId,
          date: d,
          balanceCents: cents,
          amountCents: cents,
          quantity: null,
        });
      }
    }

    return { accountSnapshots, investmentSnapshots };
  }
}
