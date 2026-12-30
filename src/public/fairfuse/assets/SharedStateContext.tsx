import {
  createContext, useContext, useEffect, useMemo, useState,
} from 'react';
import { TrrackedProvenance } from '../../../store/types';
import useProvenance from './useProvenance';
import type { ColFairness, GeneratedRanking, ProvenanceStateModel } from './types';

interface SharedState {
  searchQuery: string;
  setSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  hoveredGroup: string | null;
  setHoveredGroup: React.Dispatch<React.SetStateAction<string | null>>
  hoveredGroupRankingView: string | null;
  setHoveredGroupRankingView: React.Dispatch<React.SetStateAction<string | null>>
  hoveredId: number | null;
  setHoveredId: React.Dispatch<React.SetStateAction<number | null>>;
  hoveredCol: string | null;
  setHoveredCol: React.Dispatch<React.SetStateAction<string | null>>;
  arpThreshold: number;
  setArpThreshold: React.Dispatch<React.SetStateAction<number>>;
  generatedRankings: GeneratedRanking[];
  setGeneratedRankings: React.Dispatch<React.SetStateAction<GeneratedRanking[]>>;
  similarityMatrix: number[][] | null;
  setSimilarityMatrix: React.Dispatch<React.SetStateAction<number[][] | null>>;
  colFairnessMap: Record<string, ColFairness>;
  setColFairnessMap: React.Dispatch<React.SetStateAction<Record<string, ColFairness>>>;
  displayedCols: string[];
  setDisplayedCols: React.Dispatch<React.SetStateAction<string[]>>;
  hoveredHeatmapCols: [string, string] | null;
  setHoveredHeatmapCols: React.Dispatch<React.SetStateAction<[string, string] | null>>;
  hoveredGroupFairnessView: string | null;
  setHoveredGroupFairnessView: React.Dispatch<React.SetStateAction<string | null>>;
  hoveredArpBand: string | null;
  setHoveredArpBand: React.Dispatch<React.SetStateAction<string | null>>;
  compressed: boolean;
  setCompressed: React.Dispatch<React.SetStateAction<boolean>>;
}

const SharedStateContext = createContext<SharedState | null>(null);

export function useSharedState() {
  const ctx = useContext(SharedStateContext);
  if (!ctx) throw new Error('useSharedState must be used within SharedStateProvider');
  return ctx;
}

/**
 * @param provenanceState Analysis-mode replay. Populated only when a researcher scrubs the
 *   Trrack timeline (`state.analysisProvState`), never during a live run.
 * @param initialState Seeds the view with state carried over from an earlier component. Applied
 *   once at mount via lazy initialisers, so it cannot fight live edits the way the replay effect
 *   below would. `displayedCols` is deliberately not seeded here — RankingView prunes it against
 *   the ranking columns, which are not loaded yet at mount; FairFuseApp restores it once the CSV
 *   has arrived.
 */
export function SharedStateProvider({
  provenanceState, initialState, setProvenance, children,
}: { provenanceState?: ProvenanceStateModel, initialState?: Partial<ProvenanceStateModel>, setProvenance: (provenanceGraph: TrrackedProvenance) => void, children: React.ReactNode }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);
  const [hoveredGroupRankingView, setHoveredGroupRankingView] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [hoveredCol, setHoveredCol] = useState<string | null>(null);
  const [arpThreshold, setArpThreshold] = useState<number>(() => initialState?.arpThreshold ?? 0.5);
  const [generatedRankings, setGeneratedRankings] = useState<GeneratedRanking[]>(() => initialState?.generatedRankings ?? []);
  const [similarityMatrix, setSimilarityMatrix] = useState<number[][] | null>(null);
  const [colFairnessMap, setColFairnessMap] = useState<Record<string, ColFairness>>({});
  const [displayedCols, setDisplayedCols] = useState<string[]>([]);
  const [hoveredHeatmapCols, setHoveredHeatmapCols] = useState<[string, string] | null>(null);
  const [hoveredGroupFairnessView, setHoveredGroupFairnessView] = useState<string | null>(null);
  const [hoveredArpBand, setHoveredArpBand] = useState<string | null>(null);
  const [compressed, setCompressed] = useState<boolean>(() => initialState?.compressed ?? false);

  const provenance = useProvenance();

  useEffect(() => {
    if (provenanceState) {
      setSearchQuery(provenanceState.searchQuery ?? '');
      setHoveredGroup(provenanceState.hoveredGroup ?? null);
      setHoveredGroupRankingView(provenanceState.hoveredGroupRankingView ?? null);
      setHoveredId(provenanceState.hoveredId ?? null);
      setHoveredCol(provenanceState.hoveredCol ?? null);
      setArpThreshold(provenanceState.arpThreshold ?? 0.5);
      setGeneratedRankings(provenanceState.generatedRankings ?? []);
      setSimilarityMatrix(provenanceState.similarityMatrix ?? null);
      setColFairnessMap(provenanceState.colFairnessMap ?? {});
      setDisplayedCols(provenanceState.displayedCols ?? []);
      setHoveredHeatmapCols(provenanceState.hoveredHeatmapCols ?? null);
      setHoveredGroupFairnessView(provenanceState.hoveredGroupFairnessView ?? null);
      setHoveredArpBand(provenanceState.hoveredArpBand ?? null);
      setCompressed(provenanceState.compressed ?? false);
    }
  }, [provenanceState]);

  useEffect(() => {
    provenance.trrack.apply('SearchText', provenance.actions.trrackSearchQuery(searchQuery));
    setProvenance(provenance.trrack.graph.backend);
  }, [searchQuery, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('HoveredGroup', provenance.actions.trrackHoveredGroup(hoveredGroup));
    setProvenance(provenance.trrack.graph.backend);
  }, [hoveredGroup, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('HoveredGroupView', provenance.actions.trrackHoveredGroupRankingView(hoveredGroupRankingView));
    setProvenance(provenance.trrack.graph.backend);
  }, [hoveredGroupRankingView, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('HoveredId', provenance.actions.trrackHoveredId(hoveredId));
    setProvenance(provenance.trrack.graph.backend);
  }, [hoveredId, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('HoveredCol', provenance.actions.trrackHoveredCol(hoveredCol));
    setProvenance(provenance.trrack.graph.backend);
  }, [hoveredCol, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('ArpThreshold', provenance.actions.trrackArpThreshold(arpThreshold));
    setProvenance(provenance.trrack.graph.backend);
  }, [arpThreshold, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('GeneratedRankings', provenance.actions.trrackGeneratedRankings(generatedRankings));
    setProvenance(provenance.trrack.graph.backend);
  }, [generatedRankings, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('SimilarityMatrix', provenance.actions.trrackSimilarityMatrix(similarityMatrix));
    setProvenance(provenance.trrack.graph.backend);
  }, [similarityMatrix, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('ColFairnessMap', provenance.actions.trrackColFairnessMap(colFairnessMap));
    setProvenance(provenance.trrack.graph.backend);
  }, [colFairnessMap, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('DisplayedCols', provenance.actions.trrackDisplayedCols(displayedCols));
    setProvenance(provenance.trrack.graph.backend);
  }, [displayedCols, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('HoveredHeatmapCols', provenance.actions.trrackHoveredHeatmapCols(hoveredHeatmapCols));
    setProvenance(provenance.trrack.graph.backend);
  }, [hoveredHeatmapCols, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('HoveredGroupFairnessView', provenance.actions.trrackHoveredGroupFairnessView(hoveredGroupFairnessView));
    setProvenance(provenance.trrack.graph.backend);
  }, [hoveredGroupFairnessView, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('HoveredArpBand', provenance.actions.trrackHoveredArpBand(hoveredArpBand));
    setProvenance(provenance.trrack.graph.backend);
  }, [hoveredArpBand, provenance, setProvenance]);

  useEffect(() => {
    provenance.trrack.apply('Compressed', provenance.actions.trrackCompressed(compressed));
    setProvenance(provenance.trrack.graph.backend);
  }, [compressed, provenance, setProvenance]);

  const value = useMemo(
    () => ({
      searchQuery,
      setSearchQuery,
      hoveredGroup,
      setHoveredGroup,
      hoveredGroupRankingView,
      setHoveredGroupRankingView,
      hoveredId,
      setHoveredId,
      hoveredCol,
      setHoveredCol,
      arpThreshold,
      setArpThreshold,
      generatedRankings,
      setGeneratedRankings,
      similarityMatrix,
      setSimilarityMatrix,
      colFairnessMap,
      setColFairnessMap,
      displayedCols,
      setDisplayedCols,
      hoveredHeatmapCols,
      setHoveredHeatmapCols,
      hoveredGroupFairnessView,
      setHoveredGroupFairnessView,
      hoveredArpBand,
      setHoveredArpBand,
      compressed,
      setCompressed,
    }),
    [searchQuery, hoveredGroup, hoveredGroupRankingView, hoveredId, hoveredCol, arpThreshold, generatedRankings, similarityMatrix, colFairnessMap, displayedCols, hoveredHeatmapCols, hoveredGroupFairnessView, hoveredArpBand, compressed],
  );

  return (
    <SharedStateContext.Provider value={value}>
      {children}
    </SharedStateContext.Provider>
  );
}
