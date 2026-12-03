import { describe, expect, it, vi } from 'vitest';
import { invoiceLines, offerLines } from './documents';

vi.mock('../i18n', () => ({ intlLocale: () => 'bg-BG' }));

describe('offerLines', () => {
  it('prices labour by the hour and parts by the piece, labour first, VAT per line', () => {
    const lines = offerLines({
      laborLines: [{ id: 'l1', mechanicId: null, description: 'Brake pads', hours: 1.5, rateCents: 6000, vatBp: 2000 }],
      partLines: [{ id: 'p1', partId: null, sku: null, name: 'Pads', qty: 2, unitPriceCents: 2550, vatBp: 2000, orderStatus: 'needed', supplierName: null, expectedOn: null }],
    });
    expect(lines).toEqual([
      { key: 'l1', description: 'Brake pads', qty: 1.5, hours: true, unitCents: 6000, netCents: 9000, vatCents: 1800, vatBp: 2000 },
      { key: 'p1', description: 'Pads', qty: 2, hours: false, unitCents: 2550, netCents: 5100, vatCents: 1020, vatBp: 2000 },
    ]);
  });
});

describe('invoiceLines', () => {
  it('keeps the issued amounts and marks labour lines', () => {
    const [line] = invoiceLines({ lines: [{ kind: 'labor', description: 'Diagnosis', qty: 1, unitPriceCents: 5000, netCents: 5000, vatBp: 2000, vatCents: 1000 }] });
    expect(line).toMatchObject({ hours: true, netCents: 5000, vatCents: 1000 });
  });
});
