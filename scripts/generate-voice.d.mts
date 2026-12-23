/** Tipos para el script de generación de voz (se importa desde los tests). */

export interface CatalogEntry {
  key: string;
  text: string;
  base: string;
  params: Record<string, number>;
  style: 'narrator' | 'story' | 'celebrate' | 'gentle' | 'dragon' | 'dragonSoft' | 'dragonParty';
  file: string;
}

export interface VoiceManifestJson {
  version: number;
  voice: string;
  clips: Record<string, { file: string; text: string }>;
}

export interface EdgeStyleSettings {
  voice: string;
  rate: string;
  pitch: string;
  volume: string;
}

export const VOICE_MANIFEST_VERSION: number;
export const DEFAULT_PROVIDER: 'edge' | 'azure';
export const DEFAULT_VOICE: string;
export const EDGE_DRAGON_VOICE: string;
export const DEFAULT_AZURE_VOICE: string;
export const DEFAULT_DEPLOYMENT: string;
export const EDGE_TTS_VERSION: string;
export const EDGE_MP3_BITRATE: string;
export const SAMPLE_VOICES: string[];
export const EDGE_STYLES: Record<'narrator' | 'story' | 'celebrate' | 'gentle' | 'dragon' | 'dragonSoft' | 'dragonParty', EdgeStyleSettings>;
export const VOICE_INSTRUCTIONS: Record<'narrator' | 'story' | 'celebrate' | 'gentle' | 'dragon' | 'dragonSoft' | 'dragonParty', string>;

export function buildCatalog(options?: { allTables?: boolean }): CatalogEntry[];
export function transcodeMp3(input: Buffer, bitrate?: string): Promise<Buffer>;
export function hasFfmpeg(): boolean;

export function resolveEdgeLauncher(options?: { python?: string }): {
  cmd: string;
  args: string[];
  kind: string;
};
export function edgeHelperEnv(baseEnv?: Record<string, string | undefined>): Record<string, string | undefined>;

export function createEdgeWorker(options?: Record<string, unknown>): Promise<{
  synthesize(options: {
    text: string;
    voice: string;
    rate?: string;
    pitch?: string;
    volume?: string;
  }): Promise<Buffer>;
  echo(text: string): Promise<{ text: string; stdinEncoding: string }>;
  ready(): Promise<void>;
  close(): Promise<void>;
  getVersion(): string | null;
}>;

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
