import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { InstallHint } from './components/InstallHint';
import { ShareCardSheet } from './components/ShareCardSheet';
import { TreeFormSheet } from './components/TreeFormSheet';
import { TabBar, type TabId } from './components/ui';
import { UpdateBanner } from './components/UpdateBanner';
import { WhatsNew } from './components/WhatsNew';
import { backupReminderDue, backUp, snoozeReminder } from './data/backup';
import { saveWeatherBatch } from './data/repo';
import type { ShareCardKind } from './data/shareCards';
import { locationCacheKey, runAutoWeatherSync } from './data/weather';
import { releaseToShow } from './data/whatsNew';
import { todayIso } from './engine/dates';
import { useOrchardData } from './hooks/useOrchardData';
import { CuttingsScreen } from './screens/CuttingsScreen';
import { HarvestScreen } from './screens/HarvestScreen';
import { OrchardScreen } from './screens/OrchardScreen';
import { RecordsScreen } from './screens/RecordsScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StatsScreen } from './screens/StatsScreen';
import { DEFAULT_STATS_VIEW_STATE, type StatsViewState } from './screens/statsViewState';
import { TreeDetailScreen } from './screens/TreeDetailScreen';
import { blockZoom, trackAppHeight } from './viewport';

export function App() {
  const data = useOrchardData();
  const [tab, setTab] = useState<TabId>('harvest');
  const [selectedDate, setSelectedDate] = useState<string>(() => todayIso());
  const [openTreeId, setOpenTreeId] = useState<string | null>(null);
  const [showRecords, setShowRecords] = useState(false);
  const [statsViewState, setStatsViewState] = useState<StatsViewState>(DEFAULT_STATS_VIEW_STATE);
  const [addingTree, setAddingTree] = useState(false);
  const [shareCard, setShareCard] = useState<ShareCardKind | null>(null);
  const [reminderDismissed, setReminderDismissed] = useState(false);
  const [whatsNewDismissed, setWhatsNewDismissed] = useState(false);
  const autoSyncInFlightRef = useRef(false);
  const pendingScrollRef = useRef<number | null>(null);
  const treeReturnScrollRef = useRef(0);
  const recordsReturnScrollRef = useRef(0);

  const currentScrollY = () =>
    typeof window !== 'undefined'
      ? window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0
      : 0;

  const openTreeProfile = (id: string) => {
    treeReturnScrollRef.current = currentScrollY();
    pendingScrollRef.current = 0;
    setOpenTreeId(id);
  };

  const closeTreeProfile = () => {
    pendingScrollRef.current = treeReturnScrollRef.current;
    setOpenTreeId(null);
  };

  const openRecordsScreen = () => {
    recordsReturnScrollRef.current = currentScrollY();
    pendingScrollRef.current = 0;
    setShowRecords(true);
  };

  const closeRecordsScreen = () => {
    pendingScrollRef.current = recordsReturnScrollRef.current;
    setShowRecords(false);
  };

  useEffect(() => {
    const stopHeight = trackAppHeight();
    const stopZoom = blockZoom();
    return () => {
      stopHeight();
      stopZoom();
    };
  }, []);

  // Scroll to top when opening a new screen or switching tabs; restore prior scroll position on Back.
  useLayoutEffect(() => {
    if (pendingScrollRef.current === null) return;
    const targetY = pendingScrollRef.current;
    pendingScrollRef.current = null;
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try {
        window.scrollTo(0, targetY);
      } catch {
        // Ignore unimplemented scrollTo in test environments
      }
    }
    document.documentElement.scrollTop = targetY;
    document.body.scrollTop = targetY;
  }, [tab, showRecords, openTreeId]);

  // Quietly auto-sync orchard weather on launch, location/source change, or returning to the app.
  const locationSyncKey = data.location ? locationCacheKey(data.location) : '';
  useEffect(() => {
    if (!data.loaded || !data.location) return;
    const loc = data.location;
    const triggerSync = () => {
      if (autoSyncInFlightRef.current) return;
      autoSyncInFlightRef.current = true;
      void runAutoWeatherSync(loc, data.harvests, data.weather, saveWeatherBatch).finally(() => {
        autoSyncInFlightRef.current = false;
      });
    };
    triggerSync();

    const onVisible = () => {
      if (document.visibilityState === 'visible') triggerSync();
    };
    const onOnline = () => triggerSync();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.loaded, locationSyncKey, data.harvests.length]);

  const whatsNew = !whatsNewDismissed && data.loaded ? releaseToShow(data.trees.length > 0) : null;

  const openTree = openTreeId ? data.trees.find((t) => t.id === openTreeId) ?? null : null;
  const showBackupReminder = !reminderDismissed && data.loaded && backupReminderDue(data.trees.length > 0);

  return (
    <div className="app-root">
      <UpdateBanner />
      <InstallHint />

      {showBackupReminder && (
        <aside className="callout" role="status">
          <div className="row-between">
            <span>
              <strong>Time for a quick backup?</strong> Save a plain-text copy of your orchard to Files or iCloud.
            </span>
          </div>
          <div className="row-wrap" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await backUp();
                setReminderDismissed(true);
              }}
            >
              Back Up Now
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => {
                snoozeReminder();
                setReminderDismissed(true);
              }}
            >
              Remind in 7 Days
            </button>
          </div>
        </aside>
      )}

      <main>
        {openTree ? (
          <TreeDetailScreen
            tree={openTree}
            data={data}
            onBack={closeTreeProfile}
            onShareTreeCard={(treeId, creditPerson) => setShareCard({ type: 'tree', treeId, creditPerson })}
          />
        ) : showRecords ? (
          <RecordsScreen
            data={data}
            onBack={closeRecordsScreen}
            onOpenTree={openTreeProfile}
          />
        ) : tab === 'harvest' ? (
          <HarvestScreen
            data={data}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onAddTree={() => setAddingTree(true)}
            onOpenTree={openTreeProfile}
            onShareDaily={(date) => setShareCard({ type: 'daily', date })}
          />
        ) : tab === 'orchard' ? (
          <OrchardScreen
            data={data}
            onAddTree={() => setAddingTree(true)}
            onOpenTree={openTreeProfile}
          />
        ) : tab === 'cuttings' ? (
          <CuttingsScreen
            data={data}
            onOpenTree={openTreeProfile}
            onShareTreeCard={(treeId, creditPerson) => setShareCard({ type: 'tree', treeId, creditPerson })}
            onShareCuttingsCard={() => setShareCard({ type: 'cuttings' })}
          />
        ) : tab === 'stats' ? (
          <StatsScreen
            data={data}
            onOpenTree={openTreeProfile}
            onShareSeason={(year) => setShareCard({ type: 'season', year })}
            onOpenRecords={openRecordsScreen}
            viewState={statsViewState}
            onChangeViewState={setStatsViewState}
          />
        ) : (
          <SettingsScreen data={data} />
        )}
      </main>

      <TabBar
        active={tab}
        onChange={(next) => {
          pendingScrollRef.current = 0;
          setOpenTreeId(null);
          setShowRecords(false);
          setTab(next);
        }}
      />

      {addingTree && <TreeFormSheet homeLocation={data.location} onClose={() => setAddingTree(false)} />}
      {shareCard && <ShareCardSheet kind={shareCard} data={data} onClose={() => setShareCard(null)} />}
      {whatsNew && <WhatsNew release={whatsNew} onClose={() => setWhatsNewDismissed(true)} />}
    </div>
  );
}

export default App;
