/** Tipos para el script de generación de voz (se importa desde los tests). */

export interface CatalogEntry {
  key: string;
  text: string;
  base: string;
  params: Record<string, number>;
  style: 'narrator' | 'celebrate' | 'gentle';
  file: string;
}

export interface VoiceManifestJson {
  version: number;
  voice: string;
  clips: Record<string, { file: string; text: string }>;
}

export const VOICE_MANIFEST_VERSION: number;
export const DEFAULT_VOICE: string;
export const DEFAULT_DEPLOYMENT: string;
export const SAMPLE_VOICES: string[];
export const VOICE_INSTRUCTIONS: Record<'narrator' | 'celebrate' | 'gentle', string>;

export function buildCatalog(options?: { allTables?: boolean }): CatalogEntry[];

export function synthesizeSpeech(options: {
  text: string;
  voice?: string;
  instructions?: string;
  base?: string;
  apiKey?: string;
  apiVersion?: string;
  deployment?: string;
  fetchImpl?: typeof fetch;
  maxAttempts?: number;
  onRetry?: (info: { attempt: number; waitMs: number; error: unknown }) => void;
}): Promise<Buffer>;

export function generateClips(options?: Record<string, unknown>): Promise<{
  manifest: VoiceManifestJson;
  totalBytes: number;
  generated: number;
  skipped: number;
}>;

export function generateSamples(options?: Record<string, unknown>): Promise<{ totalBytes: number }>;

export function checkVoice(options?: {
  allTables?: boolean;
  outDir?: string;
  log?: (message: string) => void;
}): Promise<{ ok: boolean; problems: string[]; totalBytes?: number }>;
