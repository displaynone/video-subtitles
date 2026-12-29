import { contextBridge, ipcRenderer } from 'electron';
import type { ElectronAPI } from './contracts';

const electronAPI: ElectronAPI = {
  openVideoDialog: () => ipcRenderer.invoke('dialog:openVideo'),
  openOutputDirDialog: () => ipcRenderer.invoke('dialog:openOutputDir'),
  openAssDialog: () => ipcRenderer.invoke('dialog:openAss'),
  listSystemFonts: () => ipcRenderer.invoke('system:listFonts'),
  readAssFile: (filePath) => ipcRenderer.invoke('file:readAss', filePath),
  updateAssSubtitles: (filePath, updates) => ipcRenderer.invoke('file:updateAssSubtitles', filePath, updates),
  splitAssSubtitleAtWord: (filePath, dialogueIndex, splitWordIndex) =>
    ipcRenderer.invoke('file:splitAssSubtitleAtWord', filePath, dialogueIndex, splitWordIndex),
  runPipeline: (config) => ipcRenderer.invoke('pipeline:run', config),
  generateKaraokeAss: (config) => ipcRenderer.invoke('pipeline:karaokeAss', config),
  onLog: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, line: string) => handler(line);
    ipcRenderer.on('pipeline:log', listener);
    return () => ipcRenderer.removeListener('pipeline:log', listener);
  }
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
