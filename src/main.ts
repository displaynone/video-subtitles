import fs from 'node:fs';
import path from 'node:path';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';
import { app, BrowserWindow, dialog, ipcMain, nativeImage } from 'electron';
import type { PipelineConfig, SplitSubtitleResult, SubtitleTextUpdate } from './contracts';
import { generateKaraokeAss, processVideo } from './videoPipeline';

const execFile = promisify(execFileCb);
const electronAppName = 'SubEmbedder';

app.setName(electronAppName);
app.setPath('userData', path.join(app.getPath('appData'), electronAppName));

async function listSystemFonts(): Promise<string[]> {
  try {
    if (process.platform === 'linux') {
      const { stdout } = await execFile('fc-list', [':', 'family']);
      const names = stdout
        .split(/\r?\n/)
        .flatMap((line) => line.split(','))
        .map((name) => name.trim())
        .filter(Boolean);
      return Array.from(new Set(names));
    }

    if (process.platform === 'darwin') {
      const { stdout } = await execFile('system_profiler', ['SPFontsDataType']);
      const names = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.endsWith(':') && !line.includes('Fonts:'))
        .map((line) => line.slice(0, -1).trim())
        .filter(Boolean);
      return Array.from(new Set(names));
    }

    if (process.platform === 'win32') {
      const { stdout } = await execFile('powershell', [
        '-NoProfile',
        '-Command',
        "(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts').PSObject.Properties | ForEach-Object {$_.Name}"
      ]);
      const names = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => line.replace(/\s*\(.+\)\s*$/, '').trim())
        .filter(Boolean);
      return Array.from(new Set(names));
    }
  } catch {
    return [];
  }

  return [];
}

function normalizeAssText(text: string): string {
  return String(text || '')
    .replace(/\r?\n/g, '\\N')
    .trim();
}

function parseAssTimestampToCentiseconds(value: string): number | null {
  const match = value.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})[.](\d{1,2})$/);
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const cs = Number(match[4]);
  if (![hours, minutes, seconds, cs].every(Number.isFinite)) {
    return null;
  }
  return ((hours * 60 + minutes) * 60 + seconds) * 100 + cs;
}

function formatAssTimestampFromCentiseconds(value: number): string {
  const safe = Math.max(0, Math.round(value));
  const hours = Math.floor(safe / 360000);
  const minutes = Math.floor((safe % 360000) / 6000);
  const seconds = Math.floor((safe % 6000) / 100);
  const cs = safe % 100;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

type KaraokeWord = {
  durationCs: number;
  text: string;
  bg?: string | null;
};

function hexToAssColor(hex: string): string | null {
  const clean = String(hex || '').trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return null;
  }
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H${b}${g}${r}&`.toUpperCase();
}

function parseKaraokeWords(text: string): KaraokeWord[] {
  const words: KaraokeWord[] = [];
  const regex = /\{([^}]*)\}([^{}]*)/gi;
  for (const match of text.matchAll(regex)) {
    const tags = String(match[1] || '');
    const durationMatch = tags.match(/\\k(\d+)/i);
    if (!durationMatch) {
      continue;
    }
    const durationCs = Number(durationMatch[1]);
    const bgMatch = tags.match(/\\4c&H([0-9A-Fa-f]{6})&/i);
    const rawText = String(match[2] || '').trim();
    if (!Number.isFinite(durationCs) || durationCs <= 0 || !rawText) {
      continue;
    }
    words.push({
      durationCs,
      text: rawText,
      bg: bgMatch ? `#${bgMatch[1].slice(4, 6)}${bgMatch[1].slice(2, 4)}${bgMatch[1].slice(0, 2)}`.toLowerCase() : null
    });
  }
  return words;
}

function buildKaraokeText(words: KaraokeWord[]): string {
  return words
    .map((word) => {
      const assColor = word.bg ? hexToAssColor(word.bg) : null;
      const colorTag = assColor ? `\\4c${assColor}` : '';
      return `{\\k${word.durationCs}${colorTag}}${word.text}`;
    })
    .join(' ');
}

async function ensureAssBackup(filePath: string): Promise<string | null> {
  const backupPath = `${filePath}.bak`;
  if (fs.existsSync(backupPath)) {
    return null;
  }
  await fs.promises.copyFile(filePath, backupPath);
  return backupPath;
}

function applySubtitleUpdatesToAss(assContent: string, updates: SubtitleTextUpdate[]): string {
  const updateMap = new Map<number, SubtitleTextUpdate>();
  updates.forEach((item) => {
    if (!Number.isInteger(item.dialogueIndex) || item.dialogueIndex < 0) {
      return;
    }
    updateMap.set(item.dialogueIndex, {
      ...item,
      text: normalizeAssText(item.text)
    });
  });

  if (updateMap.size === 0) {
    return assContent;
  }

  const lines = assContent.split(/\r?\n/);
  let inEvents = false;
  let formatFields: string[] = [];
  let dialogueIndex = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      continue;
    }

    if (line.startsWith('[')) {
      inEvents = line.toLowerCase() === '[events]';
      continue;
    }

    if (!inEvents) {
      continue;
    }

    if (line.toLowerCase().startsWith('format:')) {
      formatFields = line
        .slice(line.indexOf(':') + 1)
        .split(',')
        .map((field) => field.trim().toLowerCase());
      continue;
    }

    if (!line.toLowerCase().startsWith('dialogue:') || formatFields.length === 0) {
      continue;
    }

    dialogueIndex += 1;
    if (!updateMap.has(dialogueIndex)) {
      continue;
    }

    const textFieldIndex = formatFields.findIndex((field) => field === 'text');
    if (textFieldIndex === -1) {
      continue;
    }

    const colonIndex = rawLine.indexOf(':');
    if (colonIndex === -1) {
      continue;
    }

    const payload = rawLine.slice(colonIndex + 1);
    const values: string[] = [];
    let cursor = 0;
    for (let fieldIdx = 0; fieldIdx < formatFields.length - 1; fieldIdx += 1) {
      const commaIndex = payload.indexOf(',', cursor);
      if (commaIndex === -1) {
        break;
      }
      values.push(payload.slice(cursor, commaIndex).trim());
      cursor = commaIndex + 1;
    }
    values.push(payload.slice(cursor).trim());

    if (values.length !== formatFields.length) {
      continue;
    }

    const requestedUpdate = updateMap.get(dialogueIndex);
    if (requestedUpdate) {
      const currentKaraokeWords = parseKaraokeWords(values[textFieldIndex]);
      if (currentKaraokeWords.length > 0) {
        const requestedWords = Array.isArray(requestedUpdate.wordTokens) ? requestedUpdate.wordTokens : null;
        if (requestedWords && requestedWords.length > 0) {
          const remapped = requestedWords
            .map((word) => ({
              durationCs: Math.max(1, Math.round(word.durationCs)),
              text: String(word.text || '').trim(),
              bg: word.bg ?? null
            }))
            .filter((word) => word.text.length > 0);
          if (remapped.length > 0) {
            values[textFieldIndex] = buildKaraokeText(remapped);
          } else {
            values[textFieldIndex] = requestedUpdate.text;
          }
        } else {
          const newWords = requestedUpdate.text.split(/\s+/).map((item) => item.trim()).filter(Boolean);
          if (newWords.length === currentKaraokeWords.length) {
            const remapped = currentKaraokeWords.map((word, idx) => ({
              durationCs: word.durationCs,
              text: newWords[idx],
              bg: word.bg ?? null
            }));
            values[textFieldIndex] = buildKaraokeText(remapped);
          } else {
            values[textFieldIndex] = requestedUpdate.text;
          }
        }
      } else {
        values[textFieldIndex] = requestedUpdate.text;
      }
    }
    const prefix = rawLine.slice(0, colonIndex + 1);
    lines[i] = `${prefix} ${values.join(',')}`;
  }

  return lines.join('\n');
}

function splitSubtitleLineAtWord(assContent: string, dialogueIndexToSplit: number, splitWordIndex: number): { ass: string; splitApplied: boolean } {
  const lines = assContent.split(/\r?\n/);
  let inEvents = false;
  let formatFields: string[] = [];
  let dialogueIndex = -1;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (line.startsWith('[')) {
      inEvents = line.toLowerCase() === '[events]';
      continue;
    }

    if (!inEvents) {
      continue;
    }

    if (line.toLowerCase().startsWith('format:')) {
      formatFields = line
        .slice(line.indexOf(':') + 1)
        .split(',')
        .map((field) => field.trim().toLowerCase());
      continue;
    }

    if (!line.toLowerCase().startsWith('dialogue:') || formatFields.length === 0) {
      continue;
    }

    dialogueIndex += 1;
    if (dialogueIndex !== dialogueIndexToSplit) {
      continue;
    }

    const startIdx = formatFields.findIndex((field) => field === 'start');
    const endIdx = formatFields.findIndex((field) => field === 'end');
    const textIdx = formatFields.findIndex((field) => field === 'text');
    if (startIdx === -1 || endIdx === -1 || textIdx === -1) {
      return { ass: assContent, splitApplied: false };
    }

    const colonIndex = rawLine.indexOf(':');
    if (colonIndex === -1) {
      return { ass: assContent, splitApplied: false };
    }

    const payload = rawLine.slice(colonIndex + 1);
    const values: string[] = [];
    let cursor = 0;
    for (let fieldIdx = 0; fieldIdx < formatFields.length - 1; fieldIdx += 1) {
      const commaIndex = payload.indexOf(',', cursor);
      if (commaIndex === -1) {
        break;
      }
      values.push(payload.slice(cursor, commaIndex).trim());
      cursor = commaIndex + 1;
    }
    values.push(payload.slice(cursor).trim());
    if (values.length !== formatFields.length) {
      return { ass: assContent, splitApplied: false };
    }

    const words = parseKaraokeWords(values[textIdx]);
    if (words.length < 2 || splitWordIndex <= 0 || splitWordIndex >= words.length) {
      return { ass: assContent, splitApplied: false };
    }

    const startCs = parseAssTimestampToCentiseconds(values[startIdx]);
    if (startCs === null) {
      return { ass: assContent, splitApplied: false };
    }

    const firstWords = words.slice(0, splitWordIndex);
    const secondWords = words.slice(splitWordIndex);
    const firstDuration = firstWords.reduce((acc, item) => acc + item.durationCs, 0);
    const secondDuration = secondWords.reduce((acc, item) => acc + item.durationCs, 0);
    if (firstDuration <= 0 || secondDuration <= 0) {
      return { ass: assContent, splitApplied: false };
    }

    const splitPointCs = startCs + firstDuration;
    const secondEndCs = splitPointCs + secondDuration;

    const firstLineValues = [...values];
    firstLineValues[startIdx] = formatAssTimestampFromCentiseconds(startCs);
    firstLineValues[endIdx] = formatAssTimestampFromCentiseconds(splitPointCs);
    firstLineValues[textIdx] = buildKaraokeText(firstWords);

    const secondLineValues = [...values];
    secondLineValues[startIdx] = formatAssTimestampFromCentiseconds(splitPointCs);
    secondLineValues[endIdx] = formatAssTimestampFromCentiseconds(secondEndCs);
    secondLineValues[textIdx] = buildKaraokeText(secondWords);

    lines[i] = `Dialogue: ${firstLineValues.join(',')}`;
    lines.splice(i + 1, 0, `Dialogue: ${secondLineValues.join(',')}`);
    return { ass: lines.join('\n'), splitApplied: true };
  }

  return { ass: assContent, splitApplied: false };
}

function setupLiveReload(win: BrowserWindow) {
  if (app.isPackaged) {
    return () => {};
  }

  const watchDir = __dirname;
  const indexPath = path.join(__dirname, 'index.html');
  let reloadTimer: NodeJS.Timeout | null = null;
  const watchedExt = new Set(['.js', '.html', '.css']);

  const scheduleReload = () => {
    if (reloadTimer) {
      clearTimeout(reloadTimer);
    }

    reloadTimer = setTimeout(() => {
      if (!win.isDestroyed() && fs.existsSync(indexPath)) {
        win.webContents.reloadIgnoringCache();
      }
    }, 180);
  };

  const watcher = fs.watch(watchDir, (_eventType, fileName) => {
    if (!fileName) {
      return;
    }

    const ext = path.extname(String(fileName)).toLowerCase();
    if (!watchedExt.has(ext)) {
      return;
    }

    scheduleReload();
  });

  watcher.on('error', (err) => {
    console.error(`[live-reload] watcher error: ${err.message}`);
  });

  return () => {
    if (reloadTimer) {
      clearTimeout(reloadTimer);
      reloadTimer = null;
    }
    watcher.close();
  };
}

function loadRendererWithRetry(win: BrowserWindow, attemptsLeft = 20) {
  const indexPath = path.join(__dirname, 'index.html');
  if (!fs.existsSync(indexPath)) {
    if (attemptsLeft <= 0 || win.isDestroyed()) {
      return;
    }
    setTimeout(() => {
      loadRendererWithRetry(win, attemptsLeft - 1);
    }, 150);
    return;
  }

  void win.loadFile(indexPath).catch((err) => {
    if (attemptsLeft <= 0 || win.isDestroyed()) {
      console.error(`[live-reload] failed to load renderer: ${err.message}`);
      return;
    }
    setTimeout(() => {
      loadRendererWithRetry(win, attemptsLeft - 1);
    }, 150);
  });
}

function createWindow() {
  const appIconPath = path.join(__dirname, 'logo.svg');
  const appIcon = fs.existsSync(appIconPath) ? nativeImage.createFromPath(appIconPath) : undefined;
  const win = new BrowserWindow({
    width: 1180,
    height: 900,
    ...(appIcon && !appIcon.isEmpty() ? { icon: appIcon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame) {
      return;
    }

    if (validatedURL.startsWith('file:')) {
      console.warn(`[live-reload] main frame load failed (${errorCode} ${errorDescription}). Retrying...`);
      loadRendererWithRetry(win);
    }
  });

  loadRendererWithRetry(win);

  const stopLiveReload = setupLiveReload(win);
  win.on('closed', () => {
    stopLiveReload();
  });
}

app.whenReady().then(() => {
  const appIconPath = path.join(__dirname, 'logo.svg');
  if (process.platform === 'darwin' && app.dock && fs.existsSync(appIconPath)) {
    app.dock.setIcon(appIconPath);
  }

  ipcMain.handle('system:listFonts', async () => {
    return listSystemFonts();
  });

  ipcMain.handle('dialog:openVideo', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        {
          name: 'Videos',
          extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v']
        }
      ]
    });

    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('dialog:openOutputDir', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory']
    });

    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('dialog:openAss', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [
        {
          name: 'Subtitulos ASS',
          extensions: ['ass']
        }
      ]
    });

    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('file:readAss', async (_event, filePath: string) => {
    const target = String(filePath || '').trim();
    if (!target) {
      throw new Error('Ruta de ASS vacia.');
    }
    return fs.promises.readFile(target, 'utf8');
  });

  ipcMain.handle('file:updateAssSubtitles', async (_event, filePath: string, updates: SubtitleTextUpdate[]) => {
    const target = String(filePath || '').trim();
    if (!target) {
      throw new Error('Ruta de ASS vacia.');
    }

    const safeUpdates = Array.isArray(updates) ? updates : [];
    if (safeUpdates.length === 0) {
      return { backupPath: null as string | null };
    }

    const createdBackupPath = await ensureAssBackup(target);

    const currentAss = await fs.promises.readFile(target, 'utf8');
    const updatedAss = applySubtitleUpdatesToAss(currentAss, safeUpdates);
    await fs.promises.writeFile(target, updatedAss, 'utf8');
    return { backupPath: createdBackupPath };
  });

  ipcMain.handle('file:splitAssSubtitleAtWord', async (_event, filePath: string, dialogueIndex: number, splitWordIndex: number): Promise<SplitSubtitleResult> => {
    const target = String(filePath || '').trim();
    if (!target) {
      throw new Error('Ruta de ASS vacia.');
    }
    if (!Number.isInteger(dialogueIndex) || dialogueIndex < 0) {
      throw new Error('dialogueIndex invalido.');
    }
    if (!Number.isInteger(splitWordIndex)) {
      throw new Error('splitWordIndex invalido.');
    }

    const createdBackupPath = await ensureAssBackup(target);
    const currentAss = await fs.promises.readFile(target, 'utf8');
    const result = splitSubtitleLineAtWord(currentAss, dialogueIndex, splitWordIndex);
    if (result.splitApplied) {
      await fs.promises.writeFile(target, result.ass, 'utf8');
    }
    return {
      backupPath: createdBackupPath,
      splitApplied: result.splitApplied
    };
  });

  ipcMain.handle('pipeline:run', async (event, config: PipelineConfig) => {
    return processVideo(config, (line) => {
      event.sender.send('pipeline:log', line);
    });
  });

  ipcMain.handle('pipeline:karaokeAss', async (event, config: PipelineConfig) => {
    return generateKaraokeAss(config, (line) => {
      event.sender.send('pipeline:log', line);
    });
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
