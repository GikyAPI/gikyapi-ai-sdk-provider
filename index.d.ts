export const DEFAULT_BASE_URL: string;

export interface GikyProviderSettings {
  apiKey?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  pollIntervalMs?: number;
  timeoutMs?: number;
}

export interface GikyModelSettings {
  operation?: string;
  defaultInput?: Record<string, unknown>;
}

export interface GikyImageModel {
  readonly specificationVersion: "v1";
  readonly provider: "gikyapi.image";
  readonly modelId: string;
  readonly maxImagesPerCall: number;
  doGenerate(options: {
    prompt: string;
    aspectRatio?: string;
    size?: string;
    seed?: number;
    providerOptions?: { gikyapi?: Record<string, unknown> };
    abortSignal?: AbortSignal;
  }): Promise<{
    images: Uint8Array[];
    warnings: unknown[];
    response: { timestamp: Date; modelId: string; headers: Record<string, string> };
    providerMetadata: { gikyapi: { taskId?: string; urls: string[]; task: Record<string, unknown> } };
  }>;
}

export interface GikyVideoModel {
  readonly provider: "gikyapi.video";
  readonly modelId: string;
  doGenerate(options: {
    prompt?: string;
    operation?: string;
    input?: Record<string, unknown>;
    abortSignal?: AbortSignal;
  }): Promise<{ urls: string[]; task: Record<string, unknown> }>;
}

export interface GikyProvider {
  readonly provider: "gikyapi";
  image(modelId: string, settings?: GikyModelSettings): GikyImageModel;
  imageModel(modelId: string, settings?: GikyModelSettings): GikyImageModel;
  video(modelId: string, settings?: GikyModelSettings): GikyVideoModel;
  videoModel(modelId: string, settings?: GikyModelSettings): GikyVideoModel;
}

export function createGikyApi(settings?: GikyProviderSettings): GikyProvider;
export const gikyapi: GikyProvider;
export default createGikyApi;
