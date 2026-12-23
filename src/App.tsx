import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import bannerDay from './assets/images/banner_day_1797998451364.jpg';
import bannerNight from './assets/images/banner_night_1797998450355.jpg';
import bannerMusic from './assets/images/banner_music_1797998451810.jpg';
import bannerVideo from './assets/images/banner_video_1797998453768.jpg';
import { BladeTileIcon, FavoriteHeart, VinylDisc } from './components/BladeIcons';
import { useGamepad } from './lib/gamepad';
import { ingestLocalFiles } from './lib/library';
import {
  beginOrder,
  emptyOrder,
  mapButton,
  mixOrder,
  movement,
  navigateHomeGrid,
  profilePage,
  readFlag,
  readProfile,
  saveProfile,
  stepOrder,
  toggleProfileItem,
  writeFlag,
} from './lib/profile';
import { currentLyricIndex, emptyTrack, formatTime, loadTrackMeta } from './lib/track';
import type { MediaItem, OrderState, ProfileData, TrackMeta, View } from './lib/types';
import {
  APP_VERSION,
  checkForUpdate,
  readUpdateConfig,
  saveUpdateConfig,
  type UpdateCheckResult,
  type UpdateConfig,
} from './lib/updater';

const TILES = [
  'Músicas',
  'Vídeos',
  'Favoritos',
  'Fila',
  'Biblioteca',
  'Retomar',
  'Opções',
  'Controles',
] as const;

const BANNERS = [bannerDay, bannerNight, bannerMusic, bannerVideo];

interface BatteryLike {
  level: number;
  addEventListener: (event: string, cb: () => void) => void;
  removeEventListener: (event: string, cb: () => void) => void;
}

function getClockInfo(): { hour: number; clock: string; morning: string } {
  const now = new Date();
  const hour = now.getHours();
  const min = now.getMinutes();
  const morning =
    hour >= 5 && hour <= 11
      ? 'Bom dia'
      : hour >= 12 && hour <= 17
        ? 'Boa tarde'
        : 'Boa noite';
  return {
    hour,
    clock: `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
    morning,
  };
}

export default function App() {
  const initialProfile = useMemo(() => readProfile(), []);
  const [files, setFiles] = useState<MediaItem[]>([]);
  const [profile, setProfile] = useState<ProfileData>(initialProfile.profile);
  const [locked] = useState<boolean>(initialProfile.locked);
  const [view, setView] = useState<View>('Home');
  const [focus, setFocus] = useState<number>(0);
  const [scope, setScope] = useState<number>(0);
  const [tab, setTab] = useState<number>(0);
  const [cursor, setCursor] = useState<number>(0);
  const [swap, setSwap] = useState<boolean>(() => readFlag('swap'));
  const [rotate, setRotate] = useState<boolean>(() => !readFlag('staticBanner'));
  const [slide, setSlide] = useState<number>(0);
  const [slideAt, setSlideAt] = useState<number>(() => Date.now());
  const [clockInfo, setClockInfo] = useState(() => getClockInfo());
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : false
  );
  const [batteryPct, setBatteryPct] = useState<number | null>(null);

  const [order, setOrder] = useState<OrderState>(() => emptyOrder());
  const [original, setOriginal] = useState<number[]>([]);
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [paused, setPaused] = useState<boolean>(true);
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [peak, setPeak] = useState<number>(0);
  const [track, setTrack] = useState<TrackMeta>(() => emptyTrack());
  const [msg, setMsg] = useState<string>(() =>
    initialProfile.locked ? 'Perfil inválido. Alterações temporárias.' : ''
  );
  const [dragging, setDragging] = useState<boolean>(false);
  const [scale, setScale] = useState<number>(1);
  const [updateCfg, setUpdateCfg] = useState<UpdateConfig>(() => readUpdateConfig());
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult>({ status: 'idle' });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const updateAbortRef = useRef<AbortController | null>(null);
  const autoCheckedRef = useRef<boolean>(false);
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceAttachedRef = useRef<boolean>(false);
  const lastSavedSecRef = useRef<number>(-1);
  const msgTimerRef = useRef<number | null>(null);
  const loadSeqRef = useRef<number>(0);
  const activeArtUrlRef = useRef<string | null>(null);
  const pendingSeekRef = useRef<{ offset: number; paused: boolean } | null>(null);
  const filesRef = useRef<MediaItem[]>(files);
  filesRef.current = files;

  const fileKeys = useMemo(() => files.map((f) => f.key), [files]);

  const computePage = useCallback(
    (targetProfile: ProfileData, targetKeys: string[], targetTab: number, targetScope: number) => {
      const base = profilePage(targetProfile, targetKeys, targetTab);
      if (targetTab === 0 && targetScope !== 0) {
        const ext = targetScope === 1 ? 'mp3' : 'mp4';
        return base.filter((i) => filesRef.current[i]?.ext === ext);
      }
      return base;
    },
    []
  );

  const visible = useMemo(
    () => computePage(profile, fileKeys, tab, scope),
    [computePage, profile, fileKeys, tab, scope]
  );

  const clampedCursor = visible.length === 0 ? 0 : Math.min(cursor, visible.length - 1);
  const selectedId = visible[clampedCursor] ?? null;
  const playingItem = playingId !== null ? files[playingId] ?? null : null;
  const isVideoPlaying = playingItem?.ext === 'mp4';

  const say = useCallback((text: string) => {
    setMsg(text);
    if (msgTimerRef.current !== null) {
      window.clearTimeout(msgTimerRef.current);
    }
    msgTimerRef.current = window.setTimeout(() => {
      setMsg('');
      msgTimerRef.current = null;
    }, 3000);
  }, []);

  const runUpdateCheck = useCallback(
    async (cfgOverride?: UpdateConfig, silent = false) => {
      updateAbortRef.current?.abort();
      const controller = new AbortController();
      updateAbortRef.current = controller;
      const targetCfg = cfgOverride ?? updateCfg;
      if (!silent) {
        setUpdateResult({ status: 'checking' });
      }
      const res = await checkForUpdate(targetCfg, controller.signal);
      if (controller.signal.aborted) return;
      setUpdateResult(res);
      if (res.status === 'available') {
        say(`Nova versão disponível: ${res.latest}`);
      } else if (!silent && res.status === 'up-to-date') {
        say('K Player já está atualizado');
      }
    },
    [say, updateCfg]
  );

  const persistProfile = useCallback(
    (next: ProfileData) => {
      setProfile(next);
      if (locked || !saveProfile(next)) {
        say('Não foi possível salvar o perfil');
      }
    },
    [locked, say]
  );

  const checkpoint = useCallback(
    (secOverride?: number) => {
      if (playingId === null) return;
      const item = filesRef.current[playingId];
      if (!item) return;
      const rawSec = secOverride ?? mediaRef.current?.currentTime ?? 0;
      const sec = Math.floor(rawSec);
      if (sec <= 0) return;
      setProfile((prev) => {
        if (prev.resume && prev.resume[0] === item.key && prev.resume[1] === sec) {
          return prev;
        }
        const next: ProfileData = { ...prev, resume: [item.key, sec] };
        if (!locked) {
          saveProfile(next);
        }
        return next;
      });
    },
    [locked, playingId]
  );

  const ensureAudioMeter = useCallback(() => {
    const el = mediaRef.current;
    if (!el) return;
    try {
      if (!audioCtxRef.current) {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) return;
        audioCtxRef.current = new AudioCtor();
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume();
      }
      if (!sourceAttachedRef.current) {
        const source = audioCtxRef.current.createMediaElementSource(el);
        const analyser = audioCtxRef.current.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        analyser.connect(audioCtxRef.current.destination);
        analyserRef.current = analyser;
        sourceAttachedRef.current = true;
      }
    } catch {
      // Audio meter falls back gracefully if browser blocks AudioContext
    }
  }, []);

  const stopPlayback = useCallback(
    (returnHome: boolean, notice?: string) => {
      if (playingId !== null) {
        checkpoint();
      }
      const el = mediaRef.current;
      if (el) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
      if (activeArtUrlRef.current) {
        URL.revokeObjectURL(activeArtUrlRef.current);
        activeArtUrlRef.current = null;
      }
      loadSeqRef.current += 1;
      setPlayingId(null);
      setPaused(true);
      setCurrentTimeSec(0);
      setPeak(0);
      setTrack(emptyTrack());
      if (returnHome) {
        setView('Home');
      }
      if (notice) {
        say(notice);
      }
    },
    [checkpoint, playingId, say]
  );

  const playItem = useCallback(
    (id: number, offsetSec: number, startPaused: boolean, showPlayer: boolean) => {
      const item = filesRef.current[id];
      if (!item || !item.objectUrl) {
        say('Arquivo indisponível');
        return;
      }
      ensureAudioMeter();
      if (playingId !== null && playingId !== id) {
        checkpoint();
      }
      const el = mediaRef.current;
      if (!el) return;

      pendingSeekRef.current = { offset: Math.max(0, offsetSec), paused: startPaused };
      el.src = item.objectUrl;
      el.currentTime = Math.max(0, offsetSec);
      setPlayingId(id);
      setCurrentTimeSec(Math.max(0, offsetSec));
      setPaused(startPaused);
      lastSavedSecRef.current = -1;
      if (showPlayer) {
        setView('Player');
      }

      if (activeArtUrlRef.current) {
        URL.revokeObjectURL(activeArtUrlRef.current);
        activeArtUrlRef.current = null;
      }
      setTrack(emptyTrack(item.stem));
      const seq = ++loadSeqRef.current;
      void loadTrackMeta(item).then((meta) => {
        if (loadSeqRef.current !== seq) {
          if (meta.revokeArt && meta.artUrl) {
            URL.revokeObjectURL(meta.artUrl);
          }
          return;
        }
        if (meta.revokeArt && meta.artUrl) {
          activeArtUrlRef.current = meta.artUrl;
        }
        setTrack(meta);
      });

      if (!startPaused) {
        void el.play().catch(() => {
          setPaused(true);
          say('Clique em Retomar para iniciar');
        });
      }
    },
    [checkpoint, ensureAudioMeter, playingId, say]
  );

  const togglePlayPause = useCallback(() => {
    const el = mediaRef.current;
    if (!el || playingId === null) return;
    ensureAudioMeter();
    if (el.paused) {
      void el.play().catch(() => {
        say('Não foi possível reproduzir');
      });
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
      checkpoint(el.currentTime);
    }
  }, [checkpoint, ensureAudioMeter, playingId, say]);

  const startFromSelection = useCallback(
    (resume: boolean) => {
      if (visible.length === 0) return;
      const idx = clampedCursor;
      const id = visible[idx];
      const item = filesRef.current[id];
      if (!item) return;
      setOriginal([...visible]);
      setOrder(beginOrder(visible, idx));
      const offset =
        resume && profile.resume && profile.resume[0] === item.key ? profile.resume[1] : 0;
      playItem(id, offset, false, true);
    },
    [clampedCursor, playItem, profile.resume, visible]
  );

  const browse = useCallback(
    (nextTab: number, nextScope: number) => {
      setScope(nextScope);
      setTab(nextTab);
      const nextVisible = computePage(profile, fileKeys, nextTab, nextScope);
      const resumeIdx = profile.resume
        ? nextVisible.findIndex((i) => filesRef.current[i]?.key === profile.resume?.[0])
        : -1;
      setCursor(resumeIdx >= 0 ? resumeIdx : 0);
      setView('Library');
    },
    [computePage, fileKeys, profile]
  );

  const activateHomeFocus = useCallback(
    (targetFocus: number) => {
      switch (targetFocus) {
        case 0:
          browse(0, 1);
          break;
        case 1:
          browse(0, 2);
          break;
        case 2:
          browse(1, 0);
          break;
        case 3:
          browse(2, 0);
          break;
        case 4:
          browse(0, 0);
          break;
        case 5:
        case 9:
          if (playingId !== null) {
            setView('Player');
          } else if (profile.resume) {
            const idx = fileKeys.indexOf(profile.resume[0]);
            if (idx >= 0) {
              browse(0, 0);
              setCursor(idx);
              setOriginal(filesRef.current.map((_, i) => i));
              setOrder(
                beginOrder(
                  filesRef.current.map((_, i) => i),
                  idx
                )
              );
              playItem(idx, profile.resume[1], false, true);
              return;
            }
            browse(0, 0);
          } else {
            browse(0, 0);
          }
          break;
        case 6:
          setView('Settings');
          break;
        case 7:
          setView('Help');
          break;
        case 8:
          setSlide((s) => (s + 1) % 3);
          setSlideAt(Date.now());
          break;
        default:
          break;
      }
    },
    [browse, fileKeys, playItem, playingId, profile.resume]
  );

  const markItem = useCallback(
    (queue: boolean) => {
      const targetId = view === 'Player' ? playingId : selectedId;
      if (targetId === null) return;
      const item = filesRef.current[targetId];
      if (!item) return;
      const { next, added } = toggleProfileItem(profile, item.key, queue);
      persistProfile(next);
      if (queue) {
        say(added ? 'Adicionada à fila' : 'Retirada da fila');
      } else {
        say(added ? 'Favorita salva' : 'Removida dos favoritos');
      }
    },
    [persistProfile, playingId, profile, say, selectedId, view]
  );

  const invertButtons = useCallback(() => {
    setSwap((prev) => {
      const next = !prev;
      if (!writeFlag('swap', next)) {
        say('Inversão temporária');
      }
      return next;
    });
  }, [say]);

  const toggleBannerRotate = useCallback(() => {
    setRotate((prev) => {
      const next = !prev;
      setSlideAt(Date.now());
      if (!writeFlag('staticBanner', !next)) {
        say('Alteração temporária');
      }
      return next;
    });
  }, [say]);

  const handleStepTrack = useCallback(
    (delta: number, showPlayer: boolean) => {
      const { next, id } = stepOrder(order, delta, false);
      if (id !== null) {
        setOrder(next);
        playItem(id, 0, false, showPlayer);
      }
    },
    [order, playItem]
  );

  const handleSeek = useCallback(
    (deltaSec: number) => {
      const el = mediaRef.current;
      if (!el || playingId === null) return;
      const nextTime = Math.max(0, el.currentTime + deltaSec);
      el.currentTime = Number.isFinite(el.duration)
        ? Math.min(el.duration, nextTime)
        : nextTime;
      setCurrentTimeSec(el.currentTime);
    },
    [playingId]
  );

  const handleShuffle = useCallback(() => {
    setOrder((prev) => mixOrder(prev, original, Date.now()));
  }, [original]);

  const handleRepeat = useCallback(() => {
    setOrder((prev) => ({
      ...prev,
      repeat: ((prev.repeat + 1) % 3) as 0 | 1 | 2,
    }));
  }, []);

  const handleIncomingFiles = useCallback(
    (fileList: FileList | File[]) => {
      const list = Array.from(fileList);
      if (list.length === 0) return;
      const prevItems = filesRef.current;
      const prevPlayingKey = playingId !== null ? prevItems[playingId]?.key ?? null : null;
      const prevOrderKeys = order.items.map((i) => prevItems[i]?.key).filter((k): k is string => Boolean(k));
      const prevOriginalKeys = original.map((i) => prevItems[i]?.key).filter((k): k is string => Boolean(k));

      const { items, added, attached } = ingestLocalFiles(prevItems, list);
      filesRef.current = items;
      setFiles(items);

      // Keep active track and playback queue pinned to their file keys after sorting
      const indexByKey = new Map<string, number>();
      items.forEach((it, idx) => indexByKey.set(it.key, idx));
      const remappedPlaying = prevPlayingKey ? indexByKey.get(prevPlayingKey) ?? null : null;
      if (remappedPlaying !== null && remappedPlaying !== playingId) {
        setPlayingId(remappedPlaying);
      }
      if (prevOrderKeys.length > 0) {
        const remappedOrder = prevOrderKeys
          .map((k) => indexByKey.get(k))
          .filter((idx): idx is number => idx !== undefined);
        if (remappedOrder.length > 0) {
          const nextPos = prevPlayingKey
            ? Math.max(0, remappedOrder.indexOf(remappedPlaying ?? -1))
            : Math.min(order.pos, remappedOrder.length - 1);
          setOrder((prev) => ({ ...prev, items: remappedOrder, pos: nextPos }));
        }
      }
      if (prevOriginalKeys.length > 0) {
        const remappedOriginal = prevOriginalKeys
          .map((k) => indexByKey.get(k))
          .filter((idx): idx is number => idx !== undefined);
        setOriginal(remappedOriginal);
      }

      if (added > 0) {
        say(
          added === 1
            ? '1 arquivo adicionado à biblioteca'
            : `${added} arquivos adicionados à biblioteca`
        );
        if (view === 'Home') {
          setScope(0);
          setTab(0);
          setCursor(0);
          setView('Library');
        }
      } else if (attached > 0) {
        say('Capa ou letra vinculada à biblioteca');
        if (remappedPlaying !== null) {
          const updated = items[remappedPlaying];
          if (updated) {
            const seq = ++loadSeqRef.current;
            void loadTrackMeta(updated).then((meta) => {
              if (loadSeqRef.current !== seq) {
                if (meta.revokeArt && meta.artUrl) URL.revokeObjectURL(meta.artUrl);
                return;
              }
              if (activeArtUrlRef.current) URL.revokeObjectURL(activeArtUrlRef.current);
              activeArtUrlRef.current = meta.revokeArt ? meta.artUrl : null;
              setTrack(meta);
            });
          }
        }
      } else {
        say('Use arquivos MP3, MP4, LRC, JPG ou PNG');
      }
    },
    [order.items, order.pos, original, playingId, say, view]
  );

  const dispatchButton = useCallback(
    (rawKey: number) => {
      const key = mapButton(rawKey, swap);
      if (key === 0) return;

      if (key === 11) {
        if (view === 'Exit') {
          stopPlayback(true, 'Posição salva. Reprodução encerrada.');
        } else {
          setView('Exit');
        }
        return;
      }

      if (view === 'Exit' && key === 5) {
        stopPlayback(true, 'Posição salva. Reprodução encerrada.');
        return;
      }

      if (key === 6) {
        if (view === 'Home') {
          setView('Exit');
        } else {
          if (view === 'Player') {
            setFocus(9);
            checkpoint();
          }
          setView('Home');
        }
        return;
      }

      if (view === 'Home') {
        if (key >= 1 && key <= 4) {
          setFocus((prev) => navigateHomeGrid(prev, key));
        } else if (key === 5) {
          activateHomeFocus(focus);
        } else if (key === 8) {
          setView('Settings');
        } else if (key === 13 && playingId !== null) {
          stopPlayback(true, 'Reprodução encerrada');
        } else if (key === 7 && playingId !== null) {
          togglePlayPause();
        } else if ((key === 9 || key === 10) && playingId !== null) {
          handleStepTrack(key === 9 ? -1 : 1, false);
        }
        return;
      }

      if (view === 'Help' || view === 'Exit') {
        if (key === 8 || (view === 'Help' && key === 5)) {
          setView('Home');
        }
        return;
      }

      if (view === 'Settings') {
        if (key === 8) {
          setView('Home');
        } else if (key === 5) {
          invertButtons();
        } else if (key === 3 || key === 4) {
          toggleBannerRotate();
        } else if (key === 13) {
          setView('Updates');
          if (updateResult.status === 'idle') {
            void runUpdateCheck(updateCfg, false);
          }
        }
        return;
      }

      if (view === 'Updates') {
        if (key === 8) {
          setView('Settings');
        } else if (key === 5) {
          void runUpdateCheck(updateCfg, false);
        } else if (key === 3 || key === 4) {
          setUpdateCfg((prev) => {
            const next = { ...prev, autoCheck: !prev.autoCheck };
            saveUpdateConfig(next);
            return next;
          });
        }
        return;
      }

      if (view === 'Player') {
        if (key === 13 && playingId !== null) {
          stopPlayback(true, 'Reprodução encerrada');
        } else if (key === 12) {
          markItem(false);
        } else if ((key === 5 || key === 7) && playingId !== null) {
          togglePlayPause();
        } else if (key === 3 || key === 4) {
          handleSeek(key === 3 ? -10 : 10);
        } else if (key === 1) {
          handleShuffle();
        } else if (key === 2) {
          handleRepeat();
        } else if ((key === 9 || key === 10) && playingId !== null) {
          handleStepTrack(key === 9 ? -1 : 1, true);
        } else if (key === 8) {
          invertButtons();
        }
        return;
      }

      if (view === 'Library') {
        if (key === 8) {
          invertButtons();
        } else if (key === 12) {
          markItem(false);
        } else if (key === 13) {
          markItem(true);
        } else if (key === 5 || key === 7) {
          startFromSelection(key === 7);
        } else if (key === 3 || key === 4) {
          setTab((prev) => movement(prev, key === 3 ? -1 : 1, 3));
          setCursor(0);
        } else if (key === 1 || key === 2 || key === 9 || key === 10) {
          if (visible.length === 0) return;
          setCursor((prev) => {
            if (key === 9) return Math.max(0, prev - 5);
            if (key === 10) return Math.min(visible.length - 1, prev + 5);
            return movement(prev, key === 1 ? -1 : 1, visible.length);
          });
        }
      }
    },
    [
      activateHomeFocus,
      checkpoint,
      focus,
      handleRepeat,
      handleSeek,
      handleShuffle,
      handleStepTrack,
      invertButtons,
      markItem,
      playingId,
      runUpdateCheck,
      startFromSelection,
      stopPlayback,
      swap,
      toggleBannerRotate,
      togglePlayPause,
      updateCfg,
      updateResult.status,
      view,
      visible.length,
    ]
  );

  // Viewport logical 640x480 scaling
  useEffect(() => {
    const updateScale = () => {
      const s = Math.min(window.innerWidth / 640, window.innerHeight / 480);
      setScale(Math.max(0.4, s));
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  // Clock, 5-minute banner rotation, online & battery status
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockInfo(getClockInfo());
      if (rotate && Date.now() - slideAt >= 300_000) {
        setSlide((s) => (s + 1) % 3);
        setSlideAt(Date.now());
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [rotate, slideAt]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let battery: BatteryLike | null = null;
    const onLevel = () => {
      if (battery) setBatteryPct(Math.round(battery.level * 100));
    };
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> };
    if (typeof nav.getBattery === 'function') {
      void nav
        .getBattery()
        .then((b) => {
          battery = b;
          setBatteryPct(Math.round(b.level * 100));
          b.addEventListener('levelchange', onLevel);
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (battery) battery.removeEventListener('levelchange', onLevel);
    };
  }, []);

  // Keyboard mapping matching README.md
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      let raw = 0;
      switch (e.key) {
        case 'ArrowUp':
          raw = 1;
          break;
        case 'ArrowDown':
          raw = 2;
          break;
        case 'ArrowLeft':
          raw = 3;
          break;
        case 'ArrowRight':
          raw = 4;
          break;
        case 'Enter':
          raw = 5;
          break;
        case 'Backspace':
          raw = 6;
          break;
        case 'Tab':
          raw = 7;
          break;
        case 'F1':
          raw = 8;
          break;
        case 'q':
        case 'Q':
          raw = 9;
          break;
        case 'e':
        case 'E':
          raw = 10;
          break;
        case 'Escape':
          raw = 11;
          break;
        case 'x':
        case 'X':
          raw = 12;
          break;
        case 'y':
        case 'Y':
          raw = 13;
          break;
        default:
          return;
      }
      e.preventDefault();
      dispatchButton(raw);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatchButton]);

  // Web Gamepad API for physical R36S controls (D-pad, A/B, X/Y, L1/R1, START/SELECT, L3+R3)
  useGamepad(
    dispatchButton,
    useCallback(
      (connected: boolean) => {
        say(connected ? 'Controle conectado' : 'Controle desconectado');
      },
      [say]
    )
  );

  // Silent non-blocking auto-update check on startup (separate Alpha channel only)
  useEffect(() => {
    if (autoCheckedRef.current || !updateCfg.autoCheck || !online) return;
    autoCheckedRef.current = true;
    const timer = window.setTimeout(() => {
      void runUpdateCheck(updateCfg, true);
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      updateAbortRef.current?.abort();
    };
  }, [online, runUpdateCheck, updateCfg]);

  // Smooth audio peak meter + lyric timestamp polling (~20 fps to spare R36S CPU)
  useEffect(() => {
    if (playingId === null || paused) {
      setPeak(0);
      return;
    }
    let raf = 0;
    let lastDraw = 0;
    let lastSecSent = -1;
    const freq = new Uint8Array(64);
    const loop = (now: number) => {
      if (now - lastDraw >= 50) {
        lastDraw = now;
        const el = mediaRef.current;
        if (el) {
          const t = el.currentTime;
          if (Math.abs(t - lastSecSent) >= 0.25 || Math.floor(t) !== Math.floor(lastSecSent)) {
            lastSecSent = t;
            setCurrentTimeSec(t);
          }
          const sec = Math.floor(t);
          if (sec > 0 && sec % 15 === 0 && sec !== lastSavedSecRef.current) {
            lastSavedSecRef.current = sec;
            checkpoint(t);
          }
        }
        const analyser = analyserRef.current;
        if (analyser) {
          analyser.getByteTimeDomainData(freq);
          let maxDev = 0;
          for (let i = 0; i < freq.length; i++) {
            const dev = Math.abs(freq[i] - 128);
            if (dev > maxDev) maxDev = dev;
          }
          setPeak(Math.min(1, maxDev / 100));
        } else {
          setPeak(0);
        }
      }
      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, [checkpoint, paused, playingId]);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      for (const item of filesRef.current) {
        if (item.objectUrl) URL.revokeObjectURL(item.objectUrl);
      }
      if (activeArtUrlRef.current) {
        URL.revokeObjectURL(activeArtUrlRef.current);
      }
      if (msgTimerRef.current !== null) {
        window.clearTimeout(msgTimerRef.current);
      }
    };
  }, []);

  const handleEnded = useCallback(() => {
    setProfile((prev) => {
      const next: ProfileData = { ...prev, resume: null };
      if (!locked) saveProfile(next);
      return next;
    });
    const { next, id } = stepOrder(order, 1, true);
    if (id !== null) {
      setOrder(next);
      playItem(id, 0, false, view === 'Player');
    } else {
      stopPlayback(view === 'Player', 'Fim da lista');
    }
  }, [locked, order, playItem, stopPlayback, view]);

  const handleLoadedMetadata = useCallback(() => {
    const el = mediaRef.current;
    const pending = pendingSeekRef.current;
    if (!el || !pending) return;
    pendingSeekRef.current = null;
    if (pending.offset > 0 && Number.isFinite(el.duration)) {
      el.currentTime = Math.min(pending.offset, Math.max(0, el.duration - 0.5));
      setCurrentTimeSec(el.currentTime);
    }
    if (!pending.paused) {
      void el.play().catch(() => {
        setPaused(true);
      });
    }
  }, []);

  const musicCount = useMemo(() => files.filter((f) => f.ext === 'mp3').length, [files]);
  const videoCount = files.length - musicCount;
  const okLabel = swap ? 'A' : 'B';
  const backLabel = swap ? 'B' : 'A';
  const statusText = `${online ? 'Wi-Fi' : 'Local'}${
    batteryPct !== null ? `   •   ${batteryPct}%` : ''
  }`;

  const bannerArtIdx =
    slide === 0 ? (clockInfo.hour >= 6 && clockInfo.hour < 18 ? 0 : 1) : slide + 1;
  const bannerTitle =
    slide === 0 ? clockInfo.morning : slide === 1 ? 'Sua música' : 'Sessão de vídeo';
  const bannerSub =
    slide === 0
      ? 'Seu som. Sua tela.'
      : slide === 1
        ? 'Organize a fila com Y'
        : 'Escolha um MP4 do cartão';

  const resumeInfo =
    profile.resume && fileKeys.includes(profile.resume[0]) ? profile.resume : null;
  const miniPathKey = playingItem?.key ?? resumeInfo?.[0] ?? null;
  const miniItem = miniPathKey ? files.find((f) => f.key === miniPathKey) ?? null : null;
  const miniLabel =
    playingItem !== null
      ? paused
        ? 'EM PAUSA'
        : 'TOCANDO'
      : resumeInfo
        ? 'RETOMAR'
        : 'MINIPLAYER';
  const miniName =
    playingItem !== null && track.title
      ? track.title
      : miniItem?.stem ?? 'Nada tocando';
  const miniSeconds =
    playingItem !== null ? currentTimeSec : resumeInfo ? resumeInfo[1] : 0;

  const tileDetails = [
    musicCount === 1 ? '1 faixa' : `${musicCount} faixas`,
    videoCount === 1 ? '1 vídeo' : `${videoCount} vídeos`,
    profile.favorites.length === 1 ? '1 salvo' : `${profile.favorites.length} salvos`,
    `${profile.queue.length} na fila`,
    'Todos os itens',
    playingItem ? 'Abrir player' : 'Última faixa',
    'Painel e botões',
    'Ver atalhos',
  ];

  const isBladeView = view !== 'Library' && view !== 'Player';
  const timeMs = Math.floor(currentTimeSec * 1000);
  const activeLyricIdx = currentLyricIndex(track.lyrics, timeMs);
  const nextTrackId =
    order.items.length === 0
      ? null
      : order.repeat === 1
        ? playingId
        : order.items[order.pos + 1] ?? (order.repeat === 2 ? order.items[0] : null);
  const nextTrackName =
    nextTrackId !== null ? files[nextTrackId]?.stem ?? 'Fim da lista' : 'Fim da lista';
  const meterSegments = paused ? 0 : Math.round(Math.sqrt(peak) * 46);

  const selectedResume =
    selectedId !== null &&
    profile.resume &&
    profile.resume[1] > 0 &&
    files[selectedId]?.key === profile.resume[0]
      ? profile.resume[1]
      : null;

  const pageStart = Math.floor(clampedCursor / 5) * 5;
  const pageItems = visible.slice(pageStart, pageStart + 5);

  const openFilePicker = () => fileInputRef.current?.click();

  // Dynamic position for the persistent <video> element so playback never interrupts
  const videoStyle: React.CSSProperties =
    playingId !== null && isVideoPlaying
      ? view === 'Player'
        ? {
            position: 'absolute',
            left: 80,
            top: 56,
            width: 480,
            height: 270,
            objectFit: 'contain',
            backgroundColor: '#000',
            zIndex: 10,
            opacity: 1,
          }
        : view === 'Home'
          ? {
              position: 'absolute',
              left: 407,
              top: 70,
              width: 204,
              height: 115,
              objectFit: 'cover',
              backgroundColor: '#000',
              zIndex: 12,
              borderRadius: 4,
              opacity: 1,
              cursor: 'pointer',
            }
          : {
              position: 'absolute',
              left: 0,
              top: 0,
              width: 1,
              height: 1,
              opacity: 0,
              pointerEvents: 'none',
            }
      : {
          position: 'absolute',
          left: 0,
          top: 0,
          width: 1,
          height: 1,
          opacity: 0,
          pointerEvents: 'none',
        };

  return (
    <div
      className="w-full h-full flex items-center justify-center bg-[#070a0e] overflow-hidden relative"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (e.dataTransfer.files?.length) {
          handleIncomingFiles(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".mp3,.mp4,.lrc,.jpg,.jpeg,.png,audio/mpeg,video/mp4,image/jpeg,image/png"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            handleIncomingFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      <div
        className="blade-stage shrink-0"
        style={{ transform: `scale(${scale})` }}
      >
        {/* Persistent real media element (keeps playing seamlessly across Home <-> Player) */}
        <video
          ref={mediaRef}
          playsInline
          onLoadedMetadata={handleLoadedMetadata}
          onEnded={handleEnded}
          onPlay={() => setPaused(false)}
          onPause={() => setPaused(true)}
          onError={() => {
            if (playingId !== null) {
              say('Não foi possível abrir esta mídia');
            }
          }}
          onClick={() => {
            if (view === 'Home' && isVideoPlaying) {
              setFocus(9);
              setView('Player');
            } else if (view === 'Player' && isVideoPlaying) {
              togglePlayPause();
            }
          }}
          style={videoStyle}
        />

        {/* Top header bar */}
        <header className="absolute inset-x-0 top-0 h-[49px]">
          <button
            type="button"
            onClick={() => {
              if (view === 'Player') {
                setFocus(9);
                checkpoint();
              }
              setView('Home');
            }}
            className="absolute left-[17px] top-[10px] w-[30px] h-[30px] rounded-full bg-[#28e08b] flex items-center justify-center text-[#070a0e] font-semibold text-[18px] leading-none cursor-pointer"
            title="Voltar ao início"
          >
            K
          </button>
          <span className="absolute left-[57px] top-[12px] text-[20px] font-medium tracking-[0.02em] text-[#f3f7f9] leading-none">
            K PLAYER
          </span>
          <span className="absolute left-[174px] top-[18px] text-[13px] font-medium tracking-[0.03em] text-[#28e08b] leading-none">
            RUST
          </span>
          <span className="absolute left-[227px] top-[18px] text-[13px] font-normal tracking-[0.03em] text-[#9eadb5] leading-none">
            ALPHA 3
          </span>
          <span className="absolute right-[96px] top-[18px] text-[13px] text-[#9eadb5] leading-none whitespace-nowrap">
            {statusText}
          </span>
          <span className="absolute right-[18px] top-[16px] text-[16px] font-normal text-[#f3f7f9] leading-none tabular-nums">
            {clockInfo.clock}
          </span>
          <div className="absolute left-[18px] top-[49px] w-[604px] h-px bg-[#2a323a]" />
        </header>

        {/* HOME / CONSOLE BLADE */}
        {isBladeView && (
          <>
            {/* Banner card */}
            <button
              type="button"
              onClick={() => {
                setFocus(8);
                setSlide((s) => (s + 1) % 3);
                setSlideAt(Date.now());
              }}
              className="absolute left-[14px] top-[58px] w-[372px] h-[170px] rounded-[11px] p-[3px] text-left cursor-pointer"
              style={{ backgroundColor: focus === 8 ? '#28e08b' : 'transparent' }}
            >
              <div className="relative w-[366px] h-[164px] rounded-[9px] overflow-hidden bg-[#151b21]">
                <img
                  src={BANNERS[bannerArtIdx]}
                  alt=""
                  className="w-full h-full object-cover"
                  draggable={false}
                />
                <div className="absolute inset-0 blade-banner-mask" />
                <div className="absolute left-[17px] top-[20px] text-[12px] tracking-[0.06em] text-[#28e08b] font-medium">
                  K PLAYER&nbsp;&nbsp;&nbsp;/&nbsp;&nbsp;&nbsp;RUST
                </div>
                <div className="absolute left-[15px] top-[46px] text-[31px] font-normal text-[#f3f7f9] leading-tight">
                  {bannerTitle}
                </div>
                <div className="absolute left-[16px] top-[92px] text-[17px] text-[#f3f7f9]/95">
                  {bannerSub}
                </div>
                <div className="absolute left-[17px] top-[140px] flex gap-[6px]">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="block w-[18px] h-[4px] rounded-[1px]"
                      style={{ backgroundColor: slide === i ? '#28e08b' : '#9eadb5' }}
                    />
                  ))}
                </div>
              </div>
            </button>

            {/* Miniplayer card */}
            <button
              type="button"
              onClick={() => {
                setFocus(9);
                activateHomeFocus(9);
              }}
              className="absolute left-[392px] top-[58px] w-[234px] h-[170px] rounded-[11px] p-[3px] text-left cursor-pointer"
              style={{ backgroundColor: focus === 9 ? '#28e08b' : 'transparent' }}
            >
              <div className="relative w-[228px] h-[164px] rounded-[9px] bg-[#151b21] overflow-hidden">
                {playingItem && isVideoPlaying ? (
                  <>
                    <div className="absolute left-[12px] top-[9px] w-[204px] h-[115px] rounded-[4px] bg-black" />
                    <div className="absolute left-[10px] top-[131px] w-[134px] truncate text-[14px] text-[#f3f7f9]">
                      {miniName}
                    </div>
                    <div className="absolute right-[12px] top-[131px] text-[14px] text-[#28e08b] tabular-nums">
                      {formatTime(miniSeconds)}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="absolute left-[13px] top-[18px] w-[65px] h-[65px] rounded-[4px] overflow-hidden flex items-center justify-center">
                      {playingItem && track.artUrl ? (
                        <img
                          src={track.artUrl}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <VinylDisc size="mini" />
                      )}
                    </div>
                    <div className="absolute left-[89px] top-[24px] text-[12px] font-medium tracking-[0.04em] text-[#28e08b]">
                      {miniLabel}
                    </div>
                    <div className="absolute left-[89px] top-[50px] text-[15px] text-[#9eadb5] tabular-nums">
                      {formatTime(miniSeconds)}
                    </div>
                    <div className="absolute left-[13px] top-[94px] w-[202px] truncate text-[18px] text-[#f3f7f9]">
                      {miniName}
                    </div>
                    <div className="absolute left-[13px] top-[128px] w-[202px] truncate text-[13px] text-[#9eadb5]">
                      {playingItem ? 'START   Pausar / tocar' : 'Abrir com o direcional'}
                    </div>
                  </>
                )}
              </div>
            </button>

            {/* 8 Shortcut Tiles */}
            <div className="absolute left-[16px] top-[238px] w-[608px] grid grid-cols-4 gap-x-[8px] gap-y-[8px]">
              {TILES.map((label, i) => {
                const selected = focus === i;
                const bg = selected ? '#28e08b' : '#151b21';
                const fg = selected ? '#070a0e' : '#f3f7f9';
                const sub = selected ? '#070a0e' : '#9eadb5';
                const iconColor = selected ? '#070a0e' : '#28e08b';
                return (
                  <button
                    key={label}
                    type="button"
                    onMouseEnter={() => setFocus(i)}
                    onClick={() => {
                      setFocus(i);
                      activateHomeFocus(i);
                    }}
                    className="relative w-[146px] h-[91px] rounded-[9px] text-left cursor-pointer transition-colors"
                    style={{ backgroundColor: bg }}
                  >
                    <div className="absolute left-[13px] top-[10px]">
                      <BladeTileIcon index={i} color={iconColor} bg={bg} />
                    </div>
                    <div
                      className="absolute left-[12px] top-[44px] w-[124px] truncate text-[18px] font-normal leading-tight"
                      style={{ color: fg }}
                    >
                      {label}
                    </div>
                    <div
                      className="absolute left-[12px] top-[68px] w-[124px] truncate text-[13px] leading-tight"
                      style={{ color: sub }}
                    >
                      {tileDetails[i]}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Home footer */}
            <footer className="absolute left-[18px] right-[18px] top-[441px] flex items-center justify-between text-[15px] text-[#9eadb5]">
              <span className="truncate">
                {msg
                  ? msg
                  : updateResult.status === 'available'
                    ? `Nova versão disponível: ${updateResult.latest}`
                    : playingItem
                      ? 'START   Pausa       Y   Parar       L1 / R1   Trocar faixa'
                      : 'Direcional   Navegar       SELECT   Opções'}
              </span>
              {!msg && updateResult.status === 'available' ? (
                <button
                  type="button"
                  onClick={() => setView('Updates')}
                  className="text-[13px] text-[#28e08b] hover:underline cursor-pointer shrink-0 ml-3"
                >
                  Atualizar
                </button>
              ) : (
                !msg &&
                !playingItem && (
                  <button
                    type="button"
                    onClick={openFilePicker}
                    className="text-[13px] text-[#28e08b] hover:underline cursor-pointer shrink-0 ml-3"
                  >
                    Adicionar mídia
                  </button>
                )
              )}
            </footer>
          </>
        )}

        {/* MODAL OVERLAYS: Exit / Settings / Help / Updates */}
        {(view === 'Exit' || view === 'Settings' || view === 'Help' || view === 'Updates') && (
          <div className="absolute left-[53px] top-[93px] w-[534px] h-[278px] rounded-[10px] border-2 border-[#28e08b] bg-[#070a0e] z-30">
            <div className="px-[30px] pt-[24px]">
              <h2 className="text-[24px] font-normal text-[#28e08b] leading-none">
                {view === 'Exit'
                  ? 'Sair do K Player?'
                  : view === 'Settings'
                    ? 'Opções'
                    : view === 'Updates'
                      ? 'Atualizações'
                      : 'Controles'}
              </h2>

              {view === 'Exit' && (
                <div className="mt-[28px] space-y-[16px] text-[16px] text-[#f3f7f9]">
                  <p>A reprodução será encerrada.</p>
                  <p>A posição atual será salva no navegador.</p>
                  <div className="pt-[12px] flex gap-[36px]">
                    <button
                      type="button"
                      onClick={() => stopPlayback(true, 'Posição salva. Reprodução encerrada.')}
                      className="text-[#28e08b] hover:underline cursor-pointer"
                    >
                      {okLabel}&nbsp;&nbsp;&nbsp;Sair
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('Home')}
                      className="text-[#f3f7f9] hover:underline cursor-pointer"
                    >
                      {backLabel}&nbsp;&nbsp;&nbsp;Cancelar
                    </button>
                  </div>
                </div>
              )}

              {view === 'Settings' && (
                <div className="mt-[20px] space-y-[12px] text-[15px] text-[#f3f7f9]">
                  <button
                    type="button"
                    onClick={invertButtons}
                    className="block text-left hover:text-[#28e08b] cursor-pointer"
                  >
                    {okLabel}&nbsp;&nbsp;&nbsp;Inverter A/B&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Confirmar com {okLabel}
                  </button>
                  <button
                    type="button"
                    onClick={toggleBannerRotate}
                    className="block text-left hover:text-[#28e08b] cursor-pointer"
                  >
                    ← →&nbsp;&nbsp;&nbsp;Banner: {rotate ? 'troca a cada 5 minutos' : 'fixo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setView('Updates');
                      if (updateResult.status === 'idle') {
                        void runUpdateCheck(updateCfg, false);
                      }
                    }}
                    className="block text-left text-[#28e08b] hover:underline cursor-pointer"
                  >
                    Y&nbsp;&nbsp;&nbsp;Atualizações (GitHub)&nbsp;&nbsp;
                    <span className="text-[#9eadb5] text-[13px]">
                      {updateResult.status === 'available'
                        ? `• nova ${updateResult.latest}`
                        : `• v${APP_VERSION}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={openFilePicker}
                    className="block text-left text-[#f3f7f9] hover:text-[#28e08b] cursor-pointer"
                  >
                    +&nbsp;&nbsp;&nbsp;Adicionar arquivos locais (MP3, MP4, LRC, capa)
                  </button>
                  <p className="text-[#9eadb5] text-[14px]">Imagem e som&nbsp;&nbsp;&nbsp;HTML5 • Web Audio • Gamepad API</p>
                  <button
                    type="button"
                    onClick={() => setView('Home')}
                    className="block text-left pt-[2px] hover:text-[#28e08b] cursor-pointer"
                  >
                    {backLabel}&nbsp;&nbsp;&nbsp;Voltar
                  </button>
                </div>
              )}

              {view === 'Updates' && (
                <div className="mt-[18px] space-y-[11px] text-[14px] text-[#f3f7f9]">
                  <p className="text-[#9eadb5]">
                    Versão atual: <span className="text-[#f3f7f9]">{APP_VERSION}</span>
                    &nbsp;&nbsp;•&nbsp;&nbsp;Canal Alpha (separado da versão C)
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setUpdateCfg((prev) => {
                        const next = { ...prev, autoCheck: !prev.autoCheck };
                        saveUpdateConfig(next);
                        return next;
                      });
                    }}
                    className="block text-left hover:text-[#28e08b] cursor-pointer"
                  >
                    ← →&nbsp;&nbsp;Verificação automática ao abrir:{' '}
                    <span className="text-[#28e08b]">
                      {updateCfg.autoCheck ? 'Ativada' : 'Desativada'}
                    </span>
                  </button>
                  <label className="block">
                    <span className="text-[#9eadb5] text-[12px] block mb-1">
                      Manifesto HTTPS (opcional — vazio usa releases públicas de {updateCfg.repo})
                    </span>
                    <input
                      type="url"
                      value={updateCfg.manifestUrl}
                      placeholder="https://github.com/kaiaum01/KPlayer-Rust/releases/download/alpha-latest/alpha-manifest.json"
                      onChange={(e) => {
                        const next = { ...updateCfg, manifestUrl: e.target.value };
                        setUpdateCfg(next);
                        saveUpdateConfig(next);
                      }}
                      className="w-full h-[30px] rounded-[6px] bg-[#151b21] border border-[#2a323a] px-[10px] text-[13px] text-[#f3f7f9] focus:outline-none focus:border-[#28e08b]"
                    />
                  </label>
                  <div className="min-h-[38px] text-[14px] flex flex-col justify-center">
                    {updateResult.status === 'idle' && (
                      <span className="text-[#9eadb5]">Pronto para verificar atualizações no GitHub.</span>
                    )}
                    {updateResult.status === 'checking' && (
                      <span className="text-[#28e08b]">Verificando canal Alpha...</span>
                    )}
                    {updateResult.status === 'up-to-date' && (
                      <span className="text-[#28e08b]">
                        Você já está na versão mais recente ({updateResult.latest}).
                      </span>
                    )}
                    {updateResult.status === 'unavailable' && (
                      <span className="text-[#9eadb5]">{updateResult.reason}</span>
                    )}
                    {updateResult.status === 'available' && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#28e08b] truncate">
                          Nova versão: {updateResult.latest}
                          {updateResult.sha256 ? ` (SHA ${updateResult.sha256.slice(0, 8)}...)` : ''}
                        </span>
                        <a
                          href={updateResult.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#070a0e] bg-[#28e08b] px-[10px] py-[4px] rounded-[6px] text-[12px] font-medium shrink-0"
                        >
                          Baixar ZIP
                        </a>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-[26px] pt-[2px]">
                    <button
                      type="button"
                      onClick={() => void runUpdateCheck(updateCfg, false)}
                      className="text-[#28e08b] hover:underline cursor-pointer"
                    >
                      {okLabel}&nbsp;&nbsp;Verificar agora
                    </button>
                    <button
                      type="button"
                      onClick={() => setView('Settings')}
                      className="text-[#f3f7f9] hover:text-[#28e08b] cursor-pointer"
                    >
                      {backLabel}&nbsp;&nbsp;Opções
                    </button>
                  </div>
                </div>
              )}

              {view === 'Help' && (
                <div className="mt-[26px] space-y-[14px] text-[15px] text-[#f3f7f9]">
                  <p>
                    {okLabel}&nbsp;&nbsp;Abrir (Enter)&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                    {backLabel}&nbsp;&nbsp;Voltar (Backspace)&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                    START&nbsp;&nbsp;Pausar (Tab)
                  </p>
                  <p>X&nbsp;&nbsp;Favoritar&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Y&nbsp;&nbsp;Editar fila na biblioteca</p>
                  <p>↑&nbsp;&nbsp;Aleatório&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;↓&nbsp;&nbsp;Repetir no player&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;Q/E&nbsp;&nbsp;L1 / R1</p>
                  <p>Y&nbsp;&nbsp;Parar&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;F1&nbsp;&nbsp;SELECT&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;L3 + R3&nbsp;&nbsp;Sair (controle)</p>
                  <button
                    type="button"
                    onClick={() => setView('Home')}
                    className="block pt-[8px] text-[#28e08b] hover:underline cursor-pointer"
                  >
                    {backLabel}&nbsp;&nbsp;&nbsp;Voltar
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* LIBRARY VIEW */}
        {view === 'Library' && (
          <>
            {/* 3 Tabs */}
            {[
              ['Biblioteca', 'Músicas', 'Vídeos'][scope],
              'Favoritos',
              'Fila',
            ].map((label, i) => {
              const sel = i === tab;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setTab(i);
                    setCursor(0);
                  }}
                  className="absolute top-[65px] w-[127px] h-[38px] rounded-[8px] px-[14px] text-left text-[16px] cursor-pointer transition-colors"
                  style={{
                    left: 18 + i * 138,
                    backgroundColor: sel ? '#28e08b' : '#151b21',
                    color: sel ? '#070a0e' : '#f3f7f9',
                  }}
                >
                  {label}
                </button>
              );
            })}

            <div className="absolute right-[18px] top-[73px] flex items-center gap-[10px] text-[14px] text-[#9eadb5]">
              <button
                type="button"
                onClick={openFilePicker}
                className="text-[#28e08b] hover:underline cursor-pointer text-[13px]"
                title="Adicionar MP3, MP4, LRC ou capa"
              >
                + Mídia
              </button>
              <span>
                ← →&nbsp;&nbsp;{visible.length} {visible.length === 1 ? 'item' : 'itens'}
              </span>
            </div>

            {/* 5 Visible Rows */}
            {pageItems.map((id, row) => {
              const item = files[id];
              if (!item) return null;
              const active = row === clampedCursor % 5;
              const isFav = profile.favorites.includes(item.key);
              const isQueued = profile.queue.includes(item.key);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    const nextCursor = pageStart + row;
                    setCursor(nextCursor);
                    setOriginal([...visible]);
                    setOrder(beginOrder(visible, nextCursor));
                    playItem(id, 0, false, true);
                  }}
                  className="absolute left-[18px] w-[604px] h-[45px] rounded-[8px] flex items-center text-left cursor-pointer"
                  style={{
                    top: 117 + row * 51,
                    backgroundColor: active ? '#1b4436' : '#151b21',
                  }}
                >
                  {active && (
                    <span className="absolute left-[4px] top-[9px] w-[4px] h-[27px] rounded-[1px] bg-[#28e08b]" />
                  )}
                  <span className="w-[68px] pl-[18px] text-[14px] text-[#9eadb5] tabular-nums shrink-0">
                    {String(pageStart + row + 1).padStart(2, '0')}
                  </span>
                  <span
                    className="flex-1 truncate text-[18px] pr-[12px]"
                    style={{ color: active ? '#28e08b' : '#f3f7f9' }}
                  >
                    {item.stem}
                  </span>
                  <span className="w-[26px] flex justify-center shrink-0">
                    {isFav && <FavoriteHeart size={15} />}
                  </span>
                  <span className="w-[46px] text-right pr-[10px] text-[14px] text-[#9eadb5] shrink-0">
                    {isQueued ? 'Fila' : ''}
                  </span>
                  <span className="w-[56px] text-right pr-[14px] text-[14px] text-[#28e08b] font-medium uppercase shrink-0">
                    {item.ext}
                  </span>
                </button>
              );
            })}

            {/* Empty State */}
            {visible.length === 0 && (
              <div className="absolute left-[26px] top-[186px] right-[26px]">
                <h2 className="text-[21px] text-[#f3f7f9] font-normal">
                  {['Sem arquivos', 'Sem favoritos', 'Fila vazia'][tab]}
                </h2>
                <p className="mt-[12px] text-[16px] text-[#9eadb5]">
                  {[
                    'Selecione ou arraste arquivos MP3, MP4, LRC e capas para a tela.',
                    'Na biblioteca, pressione X para favoritar.',
                    'Na biblioteca, pressione Y para adicionar uma faixa.',
                  ][tab]}
                </p>
                {tab === 0 && (
                  <button
                    type="button"
                    onClick={openFilePicker}
                    className="mt-[22px] px-[18px] py-[10px] rounded-[8px] bg-[#28e08b] text-[#070a0e] text-[15px] font-medium cursor-pointer"
                  >
                    Adicionar arquivos locais
                  </button>
                )}
              </div>
            )}

            {/* Status line */}
            <div
              className="absolute left-[21px] top-[389px] w-[602px] truncate text-[15px]"
              style={{ color: selectedResume && !msg ? '#28e08b' : '#9eadb5' }}
            >
              {msg
                ? msg
                : selectedResume !== null
                  ? `START   Retomar em ${formatTime(selectedResume)}`
                  : 'L1 / R1   Mudar página        SELECT   Inverter A/B'}
            </div>

            <div className="absolute left-[18px] top-[427px] w-[604px] h-px bg-[#2a323a]" />

            {/* Library footer */}
            <footer className="absolute left-[20px] top-[441px] w-[600px] flex gap-[28px] text-[15px] text-[#f3f7f9]">
              <button
                type="button"
                onClick={() => startFromSelection(false)}
                className="hover:text-[#28e08b] cursor-pointer"
              >
                {okLabel}&nbsp;&nbsp;Tocar
              </button>
              <button
                type="button"
                onClick={() => setView('Home')}
                className="hover:text-[#28e08b] cursor-pointer"
              >
                {backLabel}&nbsp;&nbsp;Início
              </button>
              <button
                type="button"
                onClick={() => markItem(false)}
                className="hover:text-[#28e08b] cursor-pointer"
              >
                X&nbsp;&nbsp;Favoritar
              </button>
              <button
                type="button"
                onClick={() => markItem(true)}
                className="hover:text-[#28e08b] cursor-pointer"
              >
                Y&nbsp;&nbsp;{tab === 2 ? 'Tirar da' : 'Editar'} fila
              </button>
            </footer>
          </>
        )}

        {/* PLAYER VIEW */}
        {view === 'Player' && playingItem && (
          <>
            {!isVideoPlaying && (
              <>
                <div className="absolute left-[16px] top-[65px] w-[608px] h-[223px] rounded-[10px] bg-[#151b21]">
                  {/* Cover art / Vinyl fallback */}
                  <div className="absolute left-[8px] top-[7px] w-[208px] h-[208px] rounded-[10px] overflow-hidden">
                    {track.artUrl ? (
                      <img
                        src={track.artUrl}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <VinylDisc size="full" />
                    )}
                  </div>

                  {/* Status + Favorite */}
                  <span className="absolute left-[233px] top-[15px] text-[13px] font-medium tracking-[0.04em] text-[#28e08b]">
                    {paused ? 'EM PAUSA' : 'TOCANDO AGORA'}
                  </span>
                  {profile.favorites.includes(playingItem.key) && (
                    <span className="absolute right-[16px] top-[14px] flex items-center gap-[7px] text-[14px] text-[#28e08b]">
                      <FavoriteHeart size={15} />
                      Favorita
                    </span>
                  )}

                  {/* Title & Artist */}
                  <div className="absolute left-[233px] top-[41px] w-[358px] truncate text-[23px] font-normal text-[#f3f7f9] leading-tight">
                    {track.title || playingItem.stem}
                  </div>
                  <div className="absolute left-[233px] top-[74px] w-[358px] truncate text-[16px] text-[#9eadb5] leading-tight">
                    {track.artist || 'Áudio local'}
                  </div>

                  <div className="absolute left-[233px] top-[106px] w-[352px] h-px bg-[#333d46]" />

                  {/* Lyrics */}
                  {track.lyrics.length === 0 ? (
                    <>
                      <div className="absolute left-[233px] top-[128px] w-[350px] truncate text-[16px] text-[#f3f7f9]">
                        Letras sincronizadas
                      </div>
                      <div className="absolute left-[233px] top-[156px] w-[354px] truncate text-[14px] text-[#9eadb5]">
                        Use um .lrc com o nome da faixa.
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="absolute left-[233px] top-[126px] w-[359px] truncate text-[18px] text-[#28e08b]">
                        {activeLyricIdx !== null ? track.lyrics[activeLyricIdx].text : ''}
                      </div>
                      <div className="absolute left-[233px] top-[160px] w-[359px] truncate text-[15px] text-[#9eadb5]">
                        {track.lyrics[activeLyricIdx !== null ? activeLyricIdx + 1 : 0]?.text ?? ''}
                      </div>
                    </>
                  )}

                  {/* 46-segment audio peak meter */}
                  <div className="absolute left-[233px] top-[198px] flex gap-[2px]">
                    {Array.from({ length: 46 }).map((_, i) => (
                      <span
                        key={i}
                        className="block w-[5px] h-[5px]"
                        style={{
                          backgroundColor: i < meterSegments ? '#28e08b' : '#344048',
                        }}
                      />
                    ))}
                  </div>
                </div>

                {/* Next up */}
                <div className="absolute left-[20px] top-[298px] text-[13px] text-[#9eadb5] tracking-[0.03em]">
                  A SEGUIR
                </div>
                <div className="absolute left-[117px] top-[295px] w-[500px] truncate text-[16px] text-[#f3f7f9]">
                  {nextTrackName}
                </div>
              </>
            )}

            {/* Transport row */}
            <div className="absolute left-[19px] top-[337px] text-[22px] text-[#28e08b] tabular-nums leading-none">
              {formatTime(currentTimeSec)}
            </div>
            <div className="absolute left-[150px] top-[342px] text-[15px] text-[#f3f7f9] tabular-nums leading-none">
              {order.items.length > 0 ? `${order.pos + 1} / ${order.items.length}` : '1 / 1'}
            </div>
            <button
              type="button"
              onClick={handleShuffle}
              className="absolute left-[275px] top-[342px] text-[14px] leading-none cursor-pointer"
              style={{ color: order.mixed ? '#28e08b' : '#9eadb5' }}
            >
              {order.mixed ? '↑ Aleatório' : '↑ Em ordem'}
            </button>
            <button
              type="button"
              onClick={handleRepeat}
              className="absolute left-[421px] top-[342px] text-[14px] leading-none cursor-pointer"
              style={{ color: order.repeat > 0 ? '#28e08b' : '#9eadb5' }}
            >
              {['↓ Repetir: não', '↓ Repetir: faixa', '↓ Repetir: lista'][order.repeat]}
            </button>

            {/* Control hint */}
            <div className="absolute left-[20px] top-[389px] w-[604px] truncate text-[16px] text-[#f3f7f9]">
              {msg
                ? msg
                : isVideoPlaying && paused
                  ? 'Pausado'
                  : '← →  10 s         L1 / R1  Trocar faixa          X  Favoritar'}
            </div>

            <div className="absolute left-[18px] top-[427px] w-[604px] h-px bg-[#2a323a]" />

            {/* Player footer */}
            <footer className="absolute left-[20px] top-[443px] flex gap-[34px] text-[16px] text-[#9eadb5]">
              <button
                type="button"
                onClick={togglePlayPause}
                className="hover:text-[#28e08b] cursor-pointer"
              >
                {okLabel}&nbsp;&nbsp;{paused ? 'Retomar' : 'Pausar'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFocus(9);
                  checkpoint();
                  setView('Home');
                }}
                className="hover:text-[#28e08b] cursor-pointer"
              >
                {backLabel}&nbsp;&nbsp;Início
              </button>
              <button
                type="button"
                onClick={() => stopPlayback(true, 'Reprodução encerrada')}
                className="hover:text-[#28e08b] cursor-pointer"
              >
                Y&nbsp;&nbsp;Parar
              </button>
              <button
                type="button"
                onClick={() => handleSeek(-10)}
                className="hover:text-[#28e08b] cursor-pointer"
              >
                ←&nbsp;&nbsp;-10 s
              </button>
              <button
                type="button"
                onClick={() => handleSeek(10)}
                className="hover:text-[#28e08b] cursor-pointer"
              >
                →&nbsp;&nbsp;+10 s
              </button>
            </footer>
          </>
        )}

        {/* Drag-and-drop overlay */}
        {dragging && (
          <div className="absolute inset-0 bg-[#070a0e]/85 border-2 border-[#28e08b] z-50 flex flex-col items-center justify-center">
            <div className="text-[24px] text-[#28e08b] font-normal">
              Solte os arquivos aqui
            </div>
            <div className="mt-2 text-[15px] text-[#9eadb5]">
              MP3, MP4, LRC, JPG ou PNG
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
