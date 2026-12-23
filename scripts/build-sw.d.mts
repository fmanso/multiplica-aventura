/** Tipos para el generador del service worker (se importa desde vite.config.ts). */

export interface BuildServiceWorkerOptions {
  outDir: string;
  base?: string;
  version?: string;
  templatePath?: string;
}

export interface BuildServiceWorkerResult {
  buildId: string;
  outFile: string;
  precache: string[];
}

export function buildServiceWorker(options: BuildServiceWorkerOptions): BuildServiceWorkerResult;
