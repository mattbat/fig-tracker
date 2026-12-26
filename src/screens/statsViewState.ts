import type { Placement } from '../engine/types';

export interface StatsViewState {
  selectedYear: number | 'all' | null;
  placement: 'all' | Placement;
  variety: string;
  treeId: string;
  timelinePeriod: 'monthly' | 'daily';
  timelineGroup: 'summary' | 'by-tree';
  cumulativeGroup: 'by-year' | 'by-tree';
  ripeningGroup: 'by-variety' | 'by-tree';
  showWeather: boolean;
  rankMode: 'tree' | 'variety';
}

export const DEFAULT_STATS_VIEW_STATE: StatsViewState = {
  selectedYear: null,
  placement: 'all',
  variety: 'all',
  treeId: 'all',
  timelinePeriod: 'monthly',
  timelineGroup: 'summary',
  cumulativeGroup: 'by-year',
  ripeningGroup: 'by-variety',
  showWeather: true,
  rankMode: 'tree',
};
