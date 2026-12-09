import { describe, expect, it } from 'vitest';
import {
  buildEquipmentGroupPdfHtml,
  buildSingleEquipmentPdfHtml,
} from '../src/lib/equipmentExport';

describe('equipmentExport', () => {
  it('renders single equipment PDF HTML with escaped specs and notes', () => {
    const html = buildSingleEquipmentPdfHtml(
      {
        name: 'Fender Jazz Bass <1978>',
        category: 'instruments',
        ownershipLabel: 'Personal gear',
        color: '3-tone sunburst',
        quantity: 1,
        condition: 'excellent',
        weightKg: 4.3,
        serialNumber: 'S812345',
        estimatedValue: 2400,
        currency: 'EUR',
        notes: 'Hardcase & strap included',
      },
      '2026-12-09'
    );

    expect(html).toContain('BandTime • Equipment Sheet');
    expect(html).toContain('Fender Jazz Bass &lt;1978&gt;');
    expect(html).toContain('S812345');
    expect(html).toContain('4.3 kg');
    expect(html).toContain('EUR 2,400');
    expect(html).toContain('Hardcase &amp; strap included');
    expect(html).toContain('2026-12-09');
  });

  it('renders equipment group manifest HTML with totals and all items', () => {
    const html = buildEquipmentGroupPdfHtml(
      {
        name: 'Festival Touring Rig',
        bandName: 'Velvet Groove',
        eventTitle: 'Exit Main Stage',
        notes: 'Load-in gate B',
      },
      [
        {
          name: 'Nord Stage 4',
          category: 'instruments',
          quantity: 1,
          weightKg: 19.6,
          serialNumber: 'NS4-991',
          estimatedValue: 4500,
          currency: 'EUR',
        },
        {
          name: 'Radial J48 DI',
          category: 'audio_equipment',
          quantity: 2,
          weightKg: 0.7,
          estimatedValue: 400,
          currency: 'EUR',
        },
      ],
      '2026-12-09'
    );

    expect(html).toContain('BandTime • Equipment Group Manifest');
    expect(html).toContain('Festival Touring Rig');
    expect(html).toContain('Band: Velvet Groove');
    expect(html).toContain('Event: Exit Main Stage');
    expect(html).toContain('2 (3 units)');
    expect(html).toContain('21.0 kg');
    expect(html).toContain('EUR 4,900');
    expect(html).toContain('Nord Stage 4');
    expect(html).toContain('Radial J48 DI');
    expect(html).toContain('Load-in gate B');
  });
});
