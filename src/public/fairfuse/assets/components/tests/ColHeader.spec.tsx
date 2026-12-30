import { createRequire } from 'node:module';
import { cleanup, fireEvent, render } from '@testing-library/react';
import {
  afterEach, describe, expect, test, vi,
} from 'vitest';
import type { TrrackedProvenance } from '../../../../../store/types';
import { SharedStateProvider, useSharedState } from '../../SharedStateContext';
import type { Candidate, ProvenanceStateModel } from '../../types';
import ColHeader from '../ColHeader';

// Vitest cannot load Trrack's ESM build (named imports from a CommonJS dependency), so use the real library's CommonJS build.
vi.mock('@trrack/core', () => createRequire(import.meta.url)('@trrack/core'));

afterEach(() => cleanup());

const COL = '#math';
const candidates: Candidate[] = [
  {
    id: 0, name: 'Ada', region: 'A', rankings: { [COL]: 1 },
  },
  {
    id: 1, name: 'Ben', region: 'B', rankings: { [COL]: 2 },
  },
];

function Harness({ withFairness }: { withFairness: boolean }) {
  const { setHoveredGroupFairnessView, hoveredArpBand, setHoveredArpBand } = useSharedState();
  return (
    <ColHeader
      col={COL}
      colW={160}
      compressed={false}
      colFairness={withFairness ? { arp: 1, fpr: [1, 0] } : undefined}
      candidates={candidates}
      groupLabels={['A', 'B']}
      groupColors={{ A: '#111111', B: '#222222' }}
      hoveredGroup={null}
      hoveredFpr={null}
      onDotHover={vi.fn()}
      onViewHover={setHoveredGroupFairnessView}
      arpHovered={hoveredArpBand === COL}
      onArpHover={setHoveredArpBand}
    />
  );
}

function renderHeader(withFairness = true, provenanceState?: ProvenanceStateModel) {
  const setProvenance = vi.fn<(graph: TrrackedProvenance) => void>();
  const { container } = render(
    <SharedStateProvider setProvenance={setProvenance} provenanceState={provenanceState}>
      <Harness withFairness={withFairness} />
    </SharedStateProvider>,
  );
  const labels = () => Object.values(setProvenance.mock.lastCall![0].nodes).map((node) => node.label);
  const count = (label: string) => labels().filter((l) => l === label).length;
  // The view is the block below the label row; the band is the first shape inside its chart.
  const view = container.firstElementChild!.lastElementChild!;
  const band = () => view.querySelector('svg > rect')!;
  return { count, view, band };
}

describe('ColHeader provenance', () => {
  test('logs entering and leaving the Group Fairness View', () => {
    const { count, view } = renderHeader();
    const before = count('HoveredGroupFairnessView');

    fireEvent.mouseEnter(view);
    expect(count('HoveredGroupFairnessView')).toBe(before + 1);

    fireEvent.mouseLeave(view);
    expect(count('HoveredGroupFairnessView')).toBe(before + 2);
  });

  test('logs the view even when no fairness metrics are drawn', () => {
    const { count, view } = renderHeader(false);
    const before = count('HoveredGroupFairnessView');

    fireEvent.mouseEnter(view);
    expect(count('HoveredGroupFairnessView')).toBe(before + 1);
  });

  test('logs the ARP band and highlights it while hovered', () => {
    const { count, band } = renderHeader();
    const before = count('HoveredArpBand');
    expect(band().getAttribute('fill')).toBe('#d0d0d0');

    fireEvent.mouseEnter(band());
    expect(count('HoveredArpBand')).toBe(before + 1);
    expect(band().getAttribute('fill')).toBe('#aaa');

    fireEvent.mouseLeave(band());
    expect(count('HoveredArpBand')).toBe(before + 2);
    expect(band().getAttribute('fill')).toBe('#d0d0d0');
  });

  test('restores the band highlight when replaying provenance', () => {
    const { band } = renderHeader(true, { hoveredArpBand: COL } as ProvenanceStateModel);
    expect(band().getAttribute('fill')).toBe('#aaa');
  });
});
