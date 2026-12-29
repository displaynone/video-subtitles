import { create } from 'zustand';
import type { PipelineConfig, PipelineResult, SubtitleResult } from '../contracts';
import type { FormState, SetField } from '../components/formState';
import { initialState } from '../components/formState';

export type ActiveTab = 'video' | 'subtitle';
export type AppAlertTone = 'info' | 'success' | 'warning' | 'error';
export type AppAlert = {
  id: number;
  tone: AppAlertTone;
  title: string;
  message: string;
};

type AppStore = {
  form: FormState;
  searchQuery: string;
  systemFonts: string[];
  logs: string[];
  alerts: AppAlert[];
  status: string;
  running: boolean;
  assReloadToken: number;
  nextAlertId: number;
  activeTab: ActiveTab;
  previewHint: string;
  aspectRatio: string;
  setSearchQuery: (query: string) => void;
  setField: SetField;
  setActiveTab: (tab: ActiveTab) => void;
  setStatus: (status: string) => void;
  setRunning: (running: boolean) => void;
  setPreviewHint: (hint: string) => void;
  setAspectRatio: (ratio: string) => void;
  enqueueAlert: (alert: Omit<AppAlert, 'id'>) => void;
  dismissAlert: (id: number) => void;
  clearLogs: () => void;
  appendLog: (line: string) => void;
  runPipeline: () => Promise<void>;
  generateKaraokeAss: () => Promise<void>;
  pickVideo: () => Promise<void>;
  pickOutputDir: () => Promise<void>;
  pickAss: () => Promise<void>;
  loadSystemFonts: () => Promise<void>;
  stopLogSubscription: () => void;
  _logUnsubscribe: (() => void) | null;
};

function buildConfig(state: FormState): PipelineConfig {
  return {
    videoPath: state.videoPath.trim(),
    outputDir: state.outputDir.trim(),
    assPath: state.assPath.trim(),
    whisperBin: state.whisperBin.trim() || 'whisper',
    whisperModel: state.whisperModel,
    language: state.language.trim(),
    whisperModelDir: state.whisperModelDir.trim(),
      ffmpegBin: state.ffmpegBin.trim() || 'ffmpeg',
      style: {
        fontFamily: state.fontFamily.trim() || 'Roboto',
        fontSize: state.fontSize,
      alignment: state.alignment,
      primaryColor: state.primaryColor,
      secondaryColor: state.secondaryColor,
      outlineColor: state.outlineColor,
      backColor: state.backColor,
      borderStyle: state.borderStyle,
      outline: state.outline,
      shadow: state.shadow,
      marginL: state.marginL,
      marginR: state.marginR,
      marginV: state.marginV,
      bold: state.bold,
      italic: state.italic,
      underline: state.underline,
      strikeOut: state.strikeOut,
      scaleX: state.scaleX,
      scaleY: state.scaleY,
      spacing: state.spacing,
      angle: state.angle,
    },
  };
}

function validateConfig(cfg: PipelineConfig) {
  if (!cfg.videoPath) {
    return 'Selecciona un archivo de video.';
  }

  if (!cfg.outputDir) {
    return 'Selecciona una carpeta de salida.';
  }

  return null;
}

function buildAlertFromStatus(status: string): Omit<AppAlert, 'id'> | null {
  const message = status.trim();
  if (!message || message === 'Procesando...' || message === 'Generando subtitulos karaoke...') {
    return null;
  }

  if (message === 'Selecciona una carpeta de salida.') {
    return {
      tone: 'warning',
      title: 'Falta la carpeta de destino',
      message
    };
  }

  if (message === 'Selecciona un archivo de video.') {
    return {
      tone: 'warning',
      title: 'Falta el video',
      message
    };
  }

  if (message.startsWith('Listo: ')) {
    return {
      tone: 'success',
      title: 'Video generado',
      message: message.slice('Listo: '.length).trim()
    };
  }

  if (message.startsWith('ASS karaoke listo: ')) {
    return {
      tone: 'success',
      title: 'ASS generado',
      message: message.slice('ASS karaoke listo: '.length).trim()
    };
  }

  if (message.startsWith('Error')) {
    return {
      tone: 'error',
      title: 'Error',
      message
    };
  }

  return {
    tone: 'info',
    title: 'Estado',
    message
  };
}

export const useAppStore = create<AppStore>((set, get) => ({
  form: initialState,
  searchQuery: '',
  systemFonts: [],
  logs: [],
  alerts: [],
  status: '',
  running: false,
  assReloadToken: 0,
  nextAlertId: 1,
  activeTab: 'video',
  previewHint: 'Selecciona un video para tomar un frame a mitad de duracion.',
  aspectRatio: '16 / 9',
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setField: (key, value) => {
    set((state) => ({
      form: {
        ...state.form,
        [key]: value,
      },
    }));
  },
  setActiveTab: (tab) => set({ activeTab: tab }),
  setStatus: (status) => set({ status }),
  setRunning: (running) => set({ running }),
  setPreviewHint: (previewHint) => set({ previewHint }),
  setAspectRatio: (aspectRatio) => set({ aspectRatio }),
  enqueueAlert: (alert) =>
    set((state) => ({
      nextAlertId: state.nextAlertId + 1,
      alerts: [...state.alerts, { ...alert, id: state.nextAlertId }]
    })),
  dismissAlert: (id) =>
    set((state) => ({
      alerts: state.alerts.filter((alert) => alert.id !== id)
    })),
  clearLogs: () => set({ logs: [] }),
  appendLog: (line) => set((state) => ({ logs: [...state.logs, line] })),
  _logUnsubscribe: null,
  stopLogSubscription: () => {
    const unsubscribe = get()._logUnsubscribe;
    if (unsubscribe) {
      unsubscribe();
      set({ _logUnsubscribe: null });
    }
  },
  runPipeline: async () => {
    const cfg = buildConfig(get().form);
    const validationError = validateConfig(cfg);
    if (validationError) {
      set({ status: validationError });
      const alert = buildAlertFromStatus(validationError);
      if (alert) {
        get().enqueueAlert(alert);
      }
      return;
    }

    get().stopLogSubscription();
    set({ logs: [], running: true, status: 'Procesando...' });

    const unsubscribe = window.electronAPI.onLog((line) => {
      set((state) => ({ logs: [...state.logs, line] }));
    });
    set({ _logUnsubscribe: unsubscribe });

    try {
      const result: PipelineResult = await window.electronAPI.runPipeline(cfg);
      if (result.ok) {
        const status = `Listo: ${result.outputVideoPath}`;
        set((state) => ({
          status,
          assReloadToken: state.assReloadToken + 1,
          form: {
            ...state.form,
            assPath: result.assPath
          }
        }));
        const alert = buildAlertFromStatus(status);
        if (alert) {
          get().enqueueAlert(alert);
        }
      } else {
        const status = `Error: ${result.error}`;
        set({ status });
        const alert = buildAlertFromStatus(status);
        if (alert) {
          get().enqueueAlert(alert);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = `Error inesperado: ${message}`;
      set({ status });
      const alert = buildAlertFromStatus(status);
      if (alert) {
        get().enqueueAlert(alert);
      }
    } finally {
      set({ running: false });
    }
  },
  generateKaraokeAss: async () => {
    const cfg = buildConfig(get().form);
    const validationError = validateConfig(cfg);
    if (validationError) {
      set({ status: validationError });
      const alert = buildAlertFromStatus(validationError);
      if (alert) {
        get().enqueueAlert(alert);
      }
      return;
    }

    get().stopLogSubscription();
    set({ logs: [], running: true, status: 'Generando subtitulos karaoke...' });

    const unsubscribe = window.electronAPI.onLog((line) => {
      set((state) => ({ logs: [...state.logs, line] }));
    });
    set({ _logUnsubscribe: unsubscribe });

    try {
      const result: SubtitleResult = await window.electronAPI.generateKaraokeAss(cfg);
      if (result.ok) {
        const status = `ASS karaoke listo: ${result.assPath}`;
        set((state) => ({
          status,
          assReloadToken: state.assReloadToken + 1,
          form: {
            ...state.form,
            assPath: result.assPath
          }
        }));
        const alert = buildAlertFromStatus(status);
        if (alert) {
          get().enqueueAlert(alert);
        }
      } else {
        const status = `Error: ${result.error}`;
        set({ status });
        const alert = buildAlertFromStatus(status);
        if (alert) {
          get().enqueueAlert(alert);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = `Error inesperado: ${message}`;
      set({ status });
      const alert = buildAlertFromStatus(status);
      if (alert) {
        get().enqueueAlert(alert);
      }
    } finally {
      set({ running: false });
    }
  },
  pickVideo: async () => {
    const file = await window.electronAPI.openVideoDialog();
    if (!file) {
      return;
    }
    set((state) => ({
      form: {
        ...state.form,
        videoPath: file,
      },
    }));
  },
  pickOutputDir: async () => {
    const dir = await window.electronAPI.openOutputDirDialog();
    if (!dir) {
      return;
    }
    set((state) => ({
      form: {
        ...state.form,
        outputDir: dir,
      },
    }));
  },
  pickAss: async () => {
    const file = await window.electronAPI.openAssDialog();
    if (!file) {
      return;
    }
    set((state) => ({
      assReloadToken: state.assReloadToken + 1,
      form: {
        ...state.form,
        assPath: file,
      },
    }));
  },
  loadSystemFonts: async () => {
    try {
      const fonts = await window.electronAPI.listSystemFonts();
      const normalized = Array.from(
        new Set(
          (fonts || [])
            .map((font) => String(font || '').trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b));
      set({ systemFonts: normalized });
    } catch {
      set({ systemFonts: [] });
    }
  },
}));
