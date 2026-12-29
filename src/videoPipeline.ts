import fs from 'node:fs';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import type { PipelineConfig, PipelineResult, StyleConfig, SubtitleResult } from './contracts';

const fsp = fs.promises;

function runCommand(bin: string, args: string[], onLog: (line: string) => void, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { shell: false });
    const tail: string[] = [];

    function pushTail(text: string) {
      tail.push(text);
      if (tail.length > 60) {
        tail.shift();
      }
    }

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString().trim();
      if (text) {
        pushTail(`[stdout] ${text}`);
        onLog(`[${label}] ${text}`);
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString().trim();
      if (text) {
        pushTail(`[stderr] ${text}`);
        onLog(`[${label}] ${text}`);
      }
    });

    child.on('error', (err) => {
      reject(new Error(`No se pudo ejecutar ${label}: ${err.message}`));
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        const details = tail.length > 0 ? `\n${tail.join('\n')}` : '';
        reject(new Error(`${label} termino con codigo ${code}${details}`));
      }
    });
  });
}

function shellEscapeArg(arg: string): string {
  if (arg.length === 0) {
    return "''";
  }

  if (/^[a-zA-Z0-9_./:=+-]+$/.test(arg)) {
    return arg;
  }

  return `'${arg.replace(/'/g, `'\"'\"'`)}'`;
}

function formatShellCommand(bin: string, args: string[]): string {
  return [bin, ...args].map(shellEscapeArg).join(' ');
}

type CommandInvocation = {
  bin: string;
  args: string[];
};

function parseCommandLine(commandLine: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < commandLine.length; i += 1) {
    const ch = commandLine[i];

    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }

    if (ch === '\\' && quote !== "'") {
      escaped = true;
      continue;
    }

    if ((ch === '"' || ch === "'")) {
      if (quote === ch) {
        quote = null;
        continue;
      }
      if (!quote) {
        quote = ch;
        continue;
      }
    }

    if (!quote && /\s/.test(ch)) {
      if (current) {
        parts.push(current);
        current = '';
      }
      continue;
    }

    current += ch;
  }

  if (current) {
    parts.push(current);
  }

  return parts;
}

function isMissingExecutableError(message: string): boolean {
  return /ENOENT|not found|no such file or directory/i.test(message);
}

function dedupeInvocations(items: CommandInvocation[]): CommandInvocation[] {
  const seen = new Set<string>();
  const output: CommandInvocation[] = [];

  items.forEach((item) => {
    const key = `${item.bin}\u0000${item.args.join('\u0001')}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    output.push(item);
  });

  return output;
}

function buildWhisperInvocations(whisperBin: string, whisperArgs: string[]): CommandInvocation[] {
  const configured = parseCommandLine((whisperBin || '').trim()).filter(Boolean);
  const configuredBin = configured[0];
  const configuredPrefix = configured.slice(1);

  const candidates: CommandInvocation[] = [];
  if (configuredBin) {
    candidates.push({
      bin: configuredBin,
      args: [...configuredPrefix, ...whisperArgs]
    });
  }

  candidates.push(
    { bin: 'whisper', args: whisperArgs },
    { bin: 'python3', args: ['-m', 'whisper', ...whisperArgs] },
    { bin: 'python', args: ['-m', 'whisper', ...whisperArgs] }
  );

  return dedupeInvocations(candidates);
}

async function runWhisperWithFallback(
  whisperBin: string,
  whisperArgs: string[],
  onLog: (line: string) => void,
  label: string
): Promise<void> {
  const attempts = buildWhisperInvocations(whisperBin, whisperArgs);
  const failures: string[] = [];

  for (const attempt of attempts) {
    onLog(`[whisper-cmd] ${formatShellCommand(attempt.bin, attempt.args)}`);
    try {
      await runCommand(attempt.bin, attempt.args, onLog, label);
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      failures.push(`${attempt.bin}: ${message}`);
      if (!isMissingExecutableError(message)) {
        throw err;
      }
    }
  }

  throw new Error(
    [
      'No se encontro una invocacion valida de Whisper.',
      ...failures
    ].join('\n')
  );
}

function buildWhisperFailureHint(errorText: string, whisperModel: string, whisperModelDir: string): string {
  const networkIssue = /Network is unreachable|Temporary failure in name resolution|Connection refused|urlopen error/i.test(errorText);
  if (!networkIssue) {
    return '';
  }

  const modelDirPart = whisperModelDir
    ? `\n- Estas usando --model_dir ${whisperModelDir}`
    : '\n- No hay --model_dir configurado. Whisper usa su cache por defecto.';

  return [
    '',
    'Sugerencia: Whisper no pudo descargar el modelo por falta de red.',
    `- Modelo solicitado: ${whisperModel}`,
    modelDirPart,
    '- Solucion: descarga el modelo en una maquina con Internet y copia los archivos al directorio de modelos.',
    '- Luego completa "Carpeta modelos Whisper" en la app para ejecutar offline.'
  ].join('\n');
}

function runCommandCapture(bin: string, args: string[], label: string): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { shell: false });
    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      reject(new Error(`No se pudo ejecutar ${label}: ${err.message}`));
    });

    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${label} termino con codigo ${code}\n${stderr.trim()}`.trim()));
      }
    });
  });
}

async function getVideoDimensions(
  videoPath: string,
  ffmpegBin: string,
  onLog: (line: string) => void
): Promise<{ width: number; height: number } | null> {
  const ffmpegBase = path.basename(ffmpegBin || '').toLowerCase();
  const ffprobeBin = ffmpegBase === 'ffmpeg' || ffmpegBase === 'ffmpeg.exe'
    ? path.join(path.dirname(ffmpegBin), ffmpegBase === 'ffmpeg.exe' ? 'ffprobe.exe' : 'ffprobe')
    : 'ffprobe';

  const args = [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height',
    '-of',
    'csv=s=x:p=0',
    videoPath
  ];

  try {
    onLog(`[ffprobe-cmd] ${formatShellCommand(ffprobeBin, args)}`);
    const { stdout } = await runCommandCapture(ffprobeBin, args, 'ffprobe');
    const match = stdout.trim().match(/^(\d+)x(\d+)$/);
    if (!match) {
      throw new Error(`Salida no reconocida: ${stdout.trim()}`);
    }

    return {
      width: Number(match[1]),
      height: Number(match[2])
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onLog(`[ffprobe] Aviso: no se pudo leer resolucion del video (${message}).`);
    return null;
  }
}

function hexToAssColor(hex: string): string {
  const clean = hex.replace('#', '').padStart(6, '0').slice(0, 6);
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H00${b}${g}${r}`.toUpperCase();
}

function hexToAssOverrideColor(hex: string): string {
  const clean = hex.replace('#', '').padStart(6, '0').slice(0, 6);
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H${b}${g}${r}&`.toUpperCase();
}

function upsertScriptInfoValue(assContent: string, key: string, value: string | number): string {
  const lines = assContent.split(/\r?\n/);
  const scriptInfoIdx = lines.findIndex((line) => line.trim() === '[Script Info]');
  const nextSectionIdx = lines.findIndex((line, idx) => idx > scriptInfoIdx && line.trim().startsWith('['));

  if (scriptInfoIdx === -1) {
    return assContent;
  }

  const sectionEnd = nextSectionIdx === -1 ? lines.length : nextSectionIdx;

  function setOrInsert(field: string, fieldValue: string | number) {
    const idx = lines.findIndex(
      (line, i) => i > scriptInfoIdx && i < sectionEnd && line.trim().toLowerCase().startsWith(`${field.toLowerCase()}:`)
    );

    if (idx !== -1) {
      lines[idx] = `${field}: ${fieldValue}`;
      return;
    }

    lines.splice(sectionEnd, 0, `${field}: ${fieldValue}`);
  }

  setOrInsert(key, value);

  return lines.join('\n');
}

function upsertPlayRes(assContent: string, width: number, height: number): string {
  let output = upsertScriptInfoValue(assContent, 'PlayResX', width);
  output = upsertScriptInfoValue(output, 'PlayResY', height);
  return output;
}

function assHasInlineBackColorOverrides(assContent: string): boolean {
  return /\\4c&H[0-9A-Fa-f]{6}&/.test(assContent);
}

function normalizeAssForRender(
  assContent: string,
  styleConfig: StyleConfig,
  videoDimensions: { width: number; height: number } | null,
  onLog: (line: string) => void
): string {
  let output = assContent;
  const effectiveStyle =
    assHasInlineBackColorOverrides(assContent) && styleConfig.borderStyle !== 3
      ? { ...styleConfig, borderStyle: 3 }
      : styleConfig;

  if (effectiveStyle !== styleConfig) {
    onLog('[ass] Detectado override \\4c en eventos. Se fuerza BorderStyle=3 para que FFmpeg/libass respete el fondo.');
  }

  try {
    output = replaceDefaultAssStyle(output, effectiveStyle);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onLog(`[ass] Aviso: no se pudo aplicar estilo "Default" (${message}).`);
  }

  if (videoDimensions) {
    output = upsertPlayRes(output, videoDimensions.width, videoDimensions.height);
  }

  output = upsertScriptInfoValue(output, 'WrapStyle', 0);
  return output;
}

function replaceDefaultAssStyle(assContent: string, styleConfig: StyleConfig): string {
  const lines = assContent.split(/\r?\n/);
  const formatIdx = lines.findIndex((line) => line.trim().startsWith('Format:'));
  if (formatIdx === -1) {
    throw new Error('No se encontro la linea Format en el ASS.');
  }

  const styleLineIdx = lines.findIndex((line, idx) => idx > formatIdx && line.trim().startsWith('Style:'));
  if (styleLineIdx === -1) {
    throw new Error('No se encontro la linea Style en el ASS.');
  }

  const fields = lines[formatIdx]
    .slice(lines[formatIdx].indexOf(':') + 1)
    .split(',')
    .map((f) => f.trim());

  const values = lines[styleLineIdx]
    .slice(lines[styleLineIdx].indexOf(':') + 1)
    .split(',');

  const patch: Record<string, string> = {
    Name: 'Default',
    Fontname: styleConfig.fontFamily,
    Fontsize: String(styleConfig.fontSize),
    PrimaryColour: hexToAssColor(styleConfig.primaryColor),
    SecondaryColour: hexToAssColor(styleConfig.secondaryColor),
    OutlineColour: hexToAssColor(styleConfig.outlineColor),
    BackColour: hexToAssColor(styleConfig.backColor),
    Bold: styleConfig.bold ? '-1' : '0',
    Italic: styleConfig.italic ? '-1' : '0',
    Underline: styleConfig.underline ? '-1' : '0',
    StrikeOut: styleConfig.strikeOut ? '-1' : '0',
    ScaleX: String(styleConfig.scaleX),
    ScaleY: String(styleConfig.scaleY),
    Spacing: String(styleConfig.spacing),
    Angle: String(styleConfig.angle),
    BorderStyle: String(styleConfig.borderStyle),
    Outline: String(styleConfig.outline),
    Shadow: String(styleConfig.shadow),
    Alignment: String(styleConfig.alignment),
    MarginL: String(styleConfig.marginL),
    MarginR: String(styleConfig.marginR),
    MarginV: String(styleConfig.marginV)
  };

  fields.forEach((field, idx) => {
    if (Object.prototype.hasOwnProperty.call(patch, field)) {
      values[idx] = patch[field];
    }
  });

  lines[styleLineIdx] = `Style: ${values.map((v) => v.trim()).join(',')}`;
  return lines.join('\n');
}

function escapeFilterPath(p: string): string {
  return p
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/,/g, '\\,')
    .replace(/'/g, "\\'");
}

type WhisperWord = {
  start: number;
  end: number;
  word: string;
};

type WhisperSegment = {
  start: number;
  end: number;
  text: string;
  words?: WhisperWord[];
};

type WhisperJson = {
  segments?: WhisperSegment[];
};

function secondsToAssTimestamp(value: number): string {
  const safe = Math.max(0, value);
  const centiseconds = Math.round(safe * 100);
  const hours = Math.floor(centiseconds / 360000);
  const minutes = Math.floor((centiseconds % 360000) / 6000);
  const seconds = Math.floor((centiseconds % 6000) / 100);
  const cs = centiseconds % 100;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\r?\n/g, '\\N')
    .trim();
}

function buildKaraokeLine(segment: WhisperSegment, bgOverrideAss: string): string {
  const words = Array.isArray(segment.words) ? segment.words : [];
  if (words.length === 0) {
    const rawText = escapeAssText(segment.text || '');
    if (!rawText) {
      return '';
    }
    const duration = Math.max(1, Math.round((segment.end - segment.start) * 100));
    return `{\\k${duration}\\4c${bgOverrideAss}}${rawText}`;
  }

  return words
    .map((word) => {
      const clean = escapeAssText(word.word || '');
      if (!clean) {
        return '';
      }
      const duration = Math.max(1, Math.round((word.end - word.start) * 100));
      return `{\\k${duration}\\4c${bgOverrideAss}}${clean}`;
    })
    .filter(Boolean)
    .join(' ');
}

function buildAssStyleLine(style: StyleConfig): string {
  return [
    'Style: Default',
    style.fontFamily,
    String(style.fontSize),
    hexToAssColor(style.primaryColor),
    hexToAssColor(style.secondaryColor),
    hexToAssColor(style.outlineColor),
    hexToAssColor(style.backColor),
    style.bold ? '-1' : '0',
    style.italic ? '-1' : '0',
    style.underline ? '-1' : '0',
    style.strikeOut ? '-1' : '0',
    String(style.scaleX),
    String(style.scaleY),
    String(style.spacing),
    String(style.angle),
    String(style.borderStyle),
    String(style.outline),
    String(style.shadow),
    String(style.alignment),
    String(style.marginL),
    String(style.marginR),
    String(style.marginV),
    '1'
  ].join(',');
}

function buildAssHeader(style: StyleConfig, videoDimensions: { width: number; height: number } | null): string[] {
  const playResX = videoDimensions?.width ?? 1920;
  const playResY = videoDimensions?.height ?? 1080;
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    'Collisions: Normal',
    'WrapStyle: 0',
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    '',
    '[V4+ Styles]',
    'Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding',
    buildAssStyleLine(style),
    '',
    '[Events]',
    'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text'
  ];
}

function buildKaraokeAss(segments: WhisperSegment[], style: StyleConfig, videoDimensions: { width: number; height: number } | null): string {
  const bgOverrideAss = hexToAssOverrideColor(style.backColor);
  const dialogueLines = segments
    .map((segment) => {
      const text = buildKaraokeLine(segment, bgOverrideAss);
      if (!text) {
        return '';
      }
      const start = secondsToAssTimestamp(segment.start);
      const end = secondsToAssTimestamp(Math.max(segment.start + 0.01, segment.end));
      return `Dialogue: 0,${start},${end},Default,,0,0,0,,${text}`;
    })
    .filter(Boolean);

  return [
    ...buildAssHeader(style, videoDimensions),
    ...dialogueLines,
    ''
  ].join('\n');
}

function buildWordLevelAss(segments: WhisperSegment[], style: StyleConfig, videoDimensions: { width: number; height: number } | null): string {
  const dialogueLines = segments
    .flatMap((segment, segmentIndex) => {
      const segmentName = `segment-${segmentIndex}`;
      const words = Array.isArray(segment.words) ? segment.words : [];
      if (words.length === 0) {
        const clean = escapeAssText(segment.text || '');
        if (!clean) {
          return [];
        }
        const start = secondsToAssTimestamp(segment.start);
        const end = secondsToAssTimestamp(Math.max(segment.start + 0.01, segment.end));
        return [`Dialogue: 0,${start},${end},Default,${segmentName},0,0,0,,${clean}`];
      }

      return words
        .map((word) => {
          const clean = escapeAssText(word.word || '');
          if (!clean) {
            return '';
          }
          const startSeconds = Number.isFinite(word.start) ? word.start : segment.start;
          const endSeconds = Number.isFinite(word.end) ? Math.max(word.start + 0.01, word.end) : segment.end;
          const start = secondsToAssTimestamp(startSeconds);
          const end = secondsToAssTimestamp(Math.max(startSeconds + 0.01, endSeconds));
          return `Dialogue: 0,${start},${end},Default,${segmentName},0,0,0,,${clean}`;
        })
        .filter(Boolean);
    });

  return [
    ...buildAssHeader(style, videoDimensions),
    ...dialogueLines,
    ''
  ].join('\n');
}

async function runWhisperToJson(
  config: PipelineConfig,
  whisperBin: string,
  videoPath: string,
  outputDir: string,
  onLog: (line: string) => void
): Promise<string> {
  const whisperArgs = [
    videoPath,
    '--model', config.whisperModel,
    '--output_format', 'json',
    '--word_timestamps', 'True',
    '--output_dir', outputDir
  ];

  if (config.language && config.language.trim()) {
    whisperArgs.push('--language', config.language.trim());
  }

  if (config.whisperModelDir && config.whisperModelDir.trim()) {
    whisperArgs.push('--model_dir', path.resolve(config.whisperModelDir.trim()));
  }

  await runWhisperWithFallback(whisperBin, whisperArgs, onLog, 'whisper');

  const baseName = path.parse(videoPath).name;
  const jsonPath = path.join(outputDir, `${baseName}.json`);
  if (!fs.existsSync(jsonPath)) {
    throw new Error(`Whisper no genero el archivo esperado: ${jsonPath}`);
  }

  return jsonPath;
}

async function saveWhisperDebugJson(sourceJsonPath: string, outputDir: string, baseName: string, onLog: (line: string) => void): Promise<string> {
  const target = path.join(outputDir, `${baseName}.whisper.json`);
  await fsp.copyFile(sourceJsonPath, target);
  onLog(`JSON debug de Whisper guardado en: ${target}`);
  return target;
}

export async function generateKaraokeAss(config: PipelineConfig, onLog: (line: string) => void): Promise<SubtitleResult> {
  const whisperBin = (config.whisperBin || 'whisper').trim();
  const ffmpegBin = (config.ffmpegBin || 'ffmpeg').trim();
  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'video-subtitles-karaoke-'));

  try {
    const videoPath = path.resolve(config.videoPath);
    const outputDir = path.resolve(config.outputDir);
    const baseName = path.parse(videoPath).name;
    const videoDimensions = await getVideoDimensions(videoPath, ffmpegBin, onLog);
    await fsp.mkdir(outputDir, { recursive: true });

    onLog(`Directorio temporal: ${workDir}`);
    onLog('Paso 1/2: transcribiendo con Whisper (word_timestamps)...');
    const jsonPath = await runWhisperToJson(config, whisperBin, videoPath, workDir, onLog);
    await saveWhisperDebugJson(jsonPath, outputDir, baseName, onLog);

    onLog('Paso 2/2: generando ASS karaoke palabra por palabra...');
    const jsonRaw = await fsp.readFile(jsonPath, 'utf-8');
    const parsed = JSON.parse(jsonRaw) as WhisperJson;
    const segments = Array.isArray(parsed.segments) ? parsed.segments : [];
    if (segments.length === 0) {
      throw new Error('Whisper no devolvio segmentos en el JSON.');
    }

    const assPath = path.join(outputDir, `${baseName}.karaoke.ass`);
    const assContent = buildKaraokeAss(segments, config.style, videoDimensions);
    await fsp.writeFile(assPath, assContent, 'utf-8');

    onLog(`ASS karaoke generado en: ${assPath}`);
    return {
      ok: true,
      assPath
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const hint = buildWhisperFailureHint(
      message,
      config.whisperModel || 'small',
      config.whisperModelDir || ''
    );
    const finalMessage = `${message}${hint}`;
    onLog(`ERROR: ${finalMessage}`);
    return {
      ok: false,
      error: finalMessage
    };
  }
}

export async function processVideo(config: PipelineConfig, onLog: (line: string) => void): Promise<PipelineResult> {
  const whisperBin = (config.whisperBin || 'whisper').trim();
  const ffmpegBin = (config.ffmpegBin || 'ffmpeg').trim();
  const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'video-subtitles-'));

  try {
    const videoPath = path.resolve(config.videoPath);
    const outputDir = path.resolve(config.outputDir);
    const providedAssPath = config.assPath && config.assPath.trim() ? path.resolve(config.assPath.trim()) : '';
    const baseName = path.parse(videoPath).name;
    const videoDimensions = await getVideoDimensions(videoPath, ffmpegBin, onLog);

    await fsp.mkdir(outputDir, { recursive: true });
    let assPath = '';

    onLog(`Directorio temporal: ${workDir}`);
    if (providedAssPath) {
      if (!fs.existsSync(providedAssPath)) {
        throw new Error(`El ASS indicado no existe: ${providedAssPath}`);
      }

      assPath = path.join(workDir, `${baseName}.provided.normalized.ass`);
      const providedAss = await fsp.readFile(providedAssPath, 'utf-8');
      const normalizedProvidedAss = normalizeAssForRender(providedAss, config.style, videoDimensions, onLog);
      await fsp.writeFile(assPath, normalizedProvidedAss, 'utf-8');
      onLog('Paso 1/4 omitido: usando archivo ASS proporcionado por el usuario.');
      onLog(`ASS cargado: ${providedAssPath}`);
      onLog(`ASS normalizado para render: ${assPath}`);
    } else {
      onLog('Paso 1/4: transcribiendo con Whisper (word_timestamps)...');

      const whisperArgs = [
        videoPath,
        '--model', config.whisperModel,
        '--output_format', 'json',
        '--word_timestamps', 'True',
        '--output_dir', workDir
      ];

      if (config.language && config.language.trim()) {
        whisperArgs.push('--language', config.language.trim());
      }

      if (config.whisperModelDir && config.whisperModelDir.trim()) {
        whisperArgs.push('--model_dir', path.resolve(config.whisperModelDir.trim()));
      }

      await runWhisperWithFallback(whisperBin, whisperArgs, onLog, 'whisper');

      const whisperJsonPath = path.join(workDir, `${baseName}.json`);
      assPath = path.join(workDir, `${baseName}.ass`);

      if (!fs.existsSync(whisperJsonPath)) {
        throw new Error(`Whisper no genero el archivo esperado: ${whisperJsonPath}`);
      }
      await saveWhisperDebugJson(whisperJsonPath, outputDir, baseName, onLog);

      onLog('Paso 2/4: generando ASS con un evento por palabra...');
      const whisperRaw = await fsp.readFile(whisperJsonPath, 'utf-8');
      const parsed = JSON.parse(whisperRaw) as WhisperJson;
      const segments = Array.isArray(parsed.segments) ? parsed.segments : [];
      if (segments.length === 0) {
        throw new Error('Whisper no devolvio segmentos en el JSON.');
      }
      const wordLevelAss = buildWordLevelAss(segments, config.style, videoDimensions);
      await fsp.writeFile(assPath, wordLevelAss, 'utf-8');

      onLog('Paso 3/4: aplicando formato ASS...');
      const currentAss = await fsp.readFile(assPath, 'utf-8');
      const formattedAss = normalizeAssForRender(currentAss, config.style, videoDimensions, onLog);
      await fsp.writeFile(assPath, formattedAss, 'utf-8');
    }

    onLog('Paso 4/4: burn-in de subtitulos en el video...');
    const outputVideoPath = path.join(outputDir, `${baseName}.subtitulado.mp4`);

    const escapedAss = escapeFilterPath(assPath);
    const vf = `subtitles='${escapedAss}'`;

    const burnArgs = [
      '-y',
      '-i',
      videoPath,
      '-vf',
      vf,
      '-c:a',
      'copy',
      outputVideoPath
    ];

    onLog(`[ffmpeg-cmd] ${formatShellCommand(ffmpegBin, burnArgs)}`);
    await runCommand(ffmpegBin, burnArgs, onLog, 'ffmpeg-burn');

    onLog(`Proceso completado. Video generado en: ${outputVideoPath}`);
    return {
      ok: true,
      outputVideoPath,
      assPath
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const hint = buildWhisperFailureHint(
      message,
      config.whisperModel || 'small',
      config.whisperModelDir || ''
    );
    const finalMessage = `${message}${hint}`;

    onLog(`ERROR: ${finalMessage}`);
    return {
      ok: false,
      error: finalMessage
    };
  }
}
