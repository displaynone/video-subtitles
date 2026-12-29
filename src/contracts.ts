export interface StyleConfig {
  fontFamily: string;
  fontSize: number;
  alignment: number;
  primaryColor: string;
  secondaryColor: string;
  outlineColor: string;
  backColor: string;
  borderStyle: number;
  outline: number;
  shadow: number;
  marginL: number;
  marginR: number;
  marginV: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeOut: boolean;
  scaleX: number;
  scaleY: number;
  spacing: number;
  angle: number;
}

export interface PipelineConfig {
  videoPath: string;
  outputDir: string;
  assPath: string;
  whisperBin: string;
  whisperModel: string;
  language: string;
  whisperModelDir: string;
  ffmpegBin: string;
  style: StyleConfig;
}

export interface PipelineSuccess {
  ok: true;
  outputVideoPath: string;
  assPath: string;
}

export interface PipelineFailure {
  ok: false;
  error: string;
}

export type PipelineResult = PipelineSuccess | PipelineFailure;

export interface SubtitleSuccess {
  ok: true;
  assPath: string;
}

export type SubtitleResult = SubtitleSuccess | PipelineFailure;
export type SubtitleTextUpdate = {
  dialogueIndex: number;
  text: string;
  wordTokens?: Array<{
    text: string;
    durationCs: number;
    bg?: string | null;
  }>;
};
export type SplitSubtitleResult = {
  backupPath: string | null;
  splitApplied: boolean;
};

export interface ElectronAPI {
  openVideoDialog: () => Promise<string | null>;
  openOutputDirDialog: () => Promise<string | null>;
  openAssDialog: () => Promise<string | null>;
  listSystemFonts: () => Promise<string[]>;
  readAssFile: (filePath: string) => Promise<string>;
  updateAssSubtitles: (filePath: string, updates: SubtitleTextUpdate[]) => Promise<{ backupPath: string | null }>;
  splitAssSubtitleAtWord: (filePath: string, dialogueIndex: number, splitWordIndex: number) => Promise<SplitSubtitleResult>;
  runPipeline: (config: PipelineConfig) => Promise<PipelineResult>;
  generateKaraokeAss: (config: PipelineConfig) => Promise<SubtitleResult>;
  onLog: (handler: (line: string) => void) => () => void;
}
