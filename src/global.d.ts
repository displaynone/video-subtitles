import type { ElectronAPI } from './contracts';

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

export {};
