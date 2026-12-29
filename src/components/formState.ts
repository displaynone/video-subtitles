export type FormState = {
  videoPath: string;
  outputDir: string;
  assPath: string;
  whisperBin: string;
  whisperModel: string;
  language: string;
  whisperModelDir: string;
  ffmpegBin: string;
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
};

export const initialState: FormState = {
  videoPath: '',
  outputDir: '',
  assPath: '',
  whisperBin: 'whisper',
  whisperModel: 'small',
  language: '',
  whisperModelDir: '',
  ffmpegBin: 'ffmpeg',
  fontFamily: 'Roboto',
  fontSize: 48,
  alignment: 2,
  primaryColor: '#ffffff',
  secondaryColor: '#ffff00',
  outlineColor: '#000000',
  backColor: '#000000',
  borderStyle: 1,
  outline: 2,
  shadow: 0,
  marginL: 30,
  marginR: 30,
  marginV: 35,
  bold: true,
  italic: false,
  underline: false,
  strikeOut: false,
  scaleX: 100,
  scaleY: 100,
  spacing: 0,
  angle: 0
};

export type SetField = <K extends keyof FormState>(key: K, value: FormState[K]) => void;
