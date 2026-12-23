import { useEffect, useState } from 'react';
import { BottomSheet } from './components/BottomSheet';
import { BoothScreen } from './components/BoothScreen';
import { LayoutsScreen } from './components/LayoutsScreen';
import { ResultScreen } from './components/ResultScreen';
import { WelcomeScreen } from './components/WelcomeScreen';
import { defaultPaperForLayout, LAYOUT_PRESETS } from './lib/layouts';
import { getCachedLogoDataUrl, loadSnapletLogo } from './lib/stripRenderer';
import { LayoutId, PageRoute, PhotoLayout } from './lib/types';

export default function App() {
  const [route, setRoute] = useState<PageRoute>('welcome');
  const [selectedLayoutId, setSelectedLayoutId] = useState<LayoutId>('vintage');
  const [customConfig, setCustomConfig] = useState<PhotoLayout>({ ...LAYOUT_PRESETS.custom });

  const [photos, setPhotos] = useState<HTMLCanvasElement[]>([]);
  const [filterIndex, setFilterIndex] = useState(0);
  const [timerSeconds, setTimerSeconds] = useState(3);
  const [mirrored, setMirrored] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [curtainId, setCurtainId] = useState('taupe');

  const [paperColor, setPaperColor] = useState(defaultPaperForLayout('vintage'));
  const [enhance, setEnhance] = useState(true);
  const [softGlowChoices, setSoftGlowChoices] = useState<Record<number, boolean>>({});
  const [grunge, setGrunge] = useState(0);
  const [vignette, setVignette] = useState(0);
  const [showDate, setShowDate] = useState(false);
  const [showLogo, setShowLogo] = useState(true);
  const [sessionDate, setSessionDate] = useState<Date>(() => new Date());

  const [logoCanvas, setLogoCanvas] = useState<HTMLCanvasElement | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(() => getCachedLogoDataUrl());

  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [newSessionConfirmOpen, setNewSessionConfirmOpen] = useState(false);
  const [flashDialogOpen, setFlashDialogOpen] = useState(false);

  // Extract the authentic Snaplet! wordmark once from booth.png
  useEffect(() => {
    let alive = true;
    void loadSnapletLogo().then((canvas) => {
      if (!alive || !canvas) return;
      setLogoCanvas(canvas);
      setLogoUrl(getCachedLogoDataUrl());
    });
    return () => {
      alive = false;
    };
  }, []);

  const activeLayout: PhotoLayout =
    selectedLayoutId === 'custom' ? customConfig : LAYOUT_PRESETS[selectedLayoutId];

  const enterBoothWithLayout = (id: LayoutId) => {
    setSelectedLayoutId(id);
    setPaperColor(defaultPaperForLayout(id));
    setPhotos([]);
    setSessionDate(new Date());
    setFilterIndex(0);
    setRoute('booth');
  };

  const handleDevelop = () => {
    if (selectedLayoutId === 'vintage' && filterIndex === 0) {
      // Snaplet v0.1.14: Vintage automatically opens on Sepia Booth with Warm Black paper
      setFilterIndex(1);
    }
    setPaperColor(defaultPaperForLayout(selectedLayoutId));
    setRoute('result');
  };

  const handleLeaveBooth = () => {
    if (photos.some(Boolean)) {
      setLeaveConfirmOpen(true);
    } else {
      setRoute('layouts');
    }
  };

  const handleConfirmLeave = () => {
    setLeaveConfirmOpen(false);
    setPhotos([]);
    setRoute('layouts');
  };

  const handleConfirmNewSession = () => {
    setNewSessionConfirmOpen(false);
    setPhotos([]);
    setFilterIndex(0);
    setGrunge(0);
    setVignette(0);
    setSoftGlowChoices({});
    setSessionDate(new Date());
    setRoute('welcome');
  };

  const handleChangeResultLayout = (id: LayoutId) => {
    setSelectedLayoutId(id);
    if (id === 'vintage') {
      setPaperColor(defaultPaperForLayout('vintage'));
    }
  };

  return (
    <div className="min-h-[100dvh] w-full flex flex-col">
      {route === 'welcome' && (
        <WelcomeScreen
          selectedLayoutId={selectedLayoutId}
          logoUrl={logoUrl}
          onSelectAndEnter={enterBoothWithLayout}
          onOpenAllLayouts={() => setRoute('layouts')}
        />
      )}

      {route === 'layouts' && (
        <LayoutsScreen
          selectedId={selectedLayoutId}
          customConfig={customConfig}
          logoUrl={logoUrl}
          onSelectId={setSelectedLayoutId}
          onUpdateCustom={(patch) => setCustomConfig((prev) => ({ ...prev, ...patch }))}
          onBack={() => setRoute('welcome')}
          onEnter={() => enterBoothWithLayout(selectedLayoutId)}
        />
      )}

      {route === 'booth' && (
        <BoothScreen
          layout={activeLayout}
          photos={photos}
          filterIndex={filterIndex}
          timerSeconds={timerSeconds}
          mirrored={mirrored}
          soundEnabled={soundEnabled}
          flashEnabled={flashEnabled}
          curtainId={curtainId}
          onChangePhotos={setPhotos}
          onChangeFilter={setFilterIndex}
          onChangeTimer={setTimerSeconds}
          onToggleMirror={() => setMirrored((m) => !m)}
          onToggleSound={() => setSoundEnabled((s) => !s)}
          onRequestFlashEnable={() => setFlashDialogOpen(true)}
          onDisableFlash={() => setFlashEnabled(false)}
          onChangeCurtain={setCurtainId}
          onLeave={handleLeaveBooth}
          onDevelop={handleDevelop}
        />
      )}

      {route === 'result' && (
        <ResultScreen
          photos={photos}
          layout={activeLayout}
          filterIndex={filterIndex}
          paperColor={paperColor}
          enhance={enhance}
          softGlowChoices={softGlowChoices}
          grunge={grunge}
          vignette={vignette}
          showDate={showDate}
          showLogo={showLogo}
          sessionDate={sessionDate}
          logoCanvas={logoCanvas}
          logoUrl={logoUrl}
          onChangeFilter={setFilterIndex}
          onChangePaperColor={setPaperColor}
          onChangeEnhance={setEnhance}
          onToggleSoftGlow={(idx, val) =>
            setSoftGlowChoices((prev) => ({ ...prev, [idx]: val }))
          }
          onChangeGrunge={setGrunge}
          onChangeVignette={setVignette}
          onChangeShowDate={setShowDate}
          onChangeShowLogo={setShowLogo}
          onChangeLayout={handleChangeResultLayout}
          onBackToBooth={() => setRoute('booth')}
          onRequestNewSession={() => setNewSessionConfirmOpen(true)}
        />
      )}

      {/* Leave Booth Confirmation Sheet */}
      <BottomSheet
        open={leaveConfirmOpen}
        onClose={() => setLeaveConfirmOpen(false)}
        title="Leave the booth?"
        compact
      >
        <p className="text-[14px] text-[#5e574c] leading-relaxed mb-5">
          Changing layout clears the photos from this session. Develop and save them first if you want to keep them.
        </p>
        <div className="grid grid-cols-2 gap-2.5 pb-1">
          <button
            type="button"
            onClick={() => setLeaveConfirmOpen(false)}
            className="min-h-[48px] rounded-full bg-[#e9e0cf] text-[#2c2822] font-semibold text-[14px]"
          >
            Stay
          </button>
          <button
            type="button"
            onClick={handleConfirmLeave}
            className="min-h-[48px] rounded-full bg-[#24221f] text-[#fffdf5] font-semibold text-[14px]"
          >
            Change layout
          </button>
        </div>
      </BottomSheet>

      {/* New Session Confirmation Sheet */}
      <BottomSheet
        open={newSessionConfirmOpen}
        onClose={() => setNewSessionConfirmOpen(false)}
        title="Start a new session?"
        compact
      >
        <p className="text-[14px] text-[#5e574c] leading-relaxed mb-5">
          This clears your current photos and scrapbook edits. Save them first if you want to keep them.
        </p>
        <div className="grid grid-cols-2 gap-2.5 pb-1">
          <button
            type="button"
            onClick={() => setNewSessionConfirmOpen(false)}
            className="min-h-[48px] rounded-full bg-[#e9e0cf] text-[#2c2822] font-semibold text-[14px]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmNewSession}
            className="min-h-[48px] rounded-full bg-[#24221f] text-[#fffdf5] font-semibold text-[14px]"
          >
            Start new
          </button>
        </div>
      </BottomSheet>

      {/* Screen Flash Opt-in Sheet */}
      <BottomSheet
        open={flashDialogOpen}
        onClose={() => setFlashDialogOpen(false)}
        title="Screen flash"
        compact
      >
        <div className="space-y-3 mb-5 text-[14px] text-[#554e43] leading-relaxed">
          <p>
            Lights your screen warm white just before each shot. For a brighter fill, turn up your phone brightness if comfortable.
          </p>
          <p className="text-[12px] text-[#865136] bg-[#f7e7dc] rounded-[12px] p-3">
            A bright flash is optional. Leave it off if flashing light bothers you.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 pb-1">
          <button
            type="button"
            onClick={() => setFlashDialogOpen(false)}
            className="min-h-[48px] rounded-full bg-[#e9e0cf] text-[#2c2822] font-semibold text-[14px]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              setFlashEnabled(true);
              setFlashDialogOpen(false);
            }}
            className="min-h-[48px] rounded-full bg-[#24221f] text-[#fffdf5] font-semibold text-[14px]"
          >
            Enable flash
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
