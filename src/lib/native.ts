import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type PreTradeNativePlugin = {
  ensurePermissions: () => Promise<{ camera: boolean; microphone: boolean }>;
  setTorch: (opts: { enabled: boolean }) => Promise<{ enabled: boolean }>;
  startPpg: () => Promise<void>;
  stopPpg: () => Promise<void>;
  startSpeech: () => Promise<void>;
  stopSpeech: () => Promise<void>;
  shareFile: (opts: { filename: string; mime: string; content: string }) => Promise<void>;
  addListener: {
    (event: "ppgSample", cb: (sample: { t: number; v: number }) => void): Promise<PluginListenerHandle>;
    (event: "speechResult", cb: (event: { text: string; final: boolean }) => void): Promise<PluginListenerHandle>;
  };
};

const PreTradeNative = registerPlugin<PreTradeNativePlugin>("PreTradeNative");

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
    };
  }
}

export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(window.Capacitor?.isNativePlatform?.());
}

export function nativePlugin(): PreTradeNativePlugin | null {
  if (typeof window === "undefined") return null;
  if (!window.Capacitor?.isNativePlatform?.()) return null;
  return PreTradeNative;
}

export async function ensureNativePermissions(): Promise<void> {
  const plugin = nativePlugin();
  if (!plugin) return;
  await plugin.ensurePermissions();
}

export async function shareExportFile(filename: string, mime: string, content: string): Promise<void> {
  const plugin = nativePlugin();
  if (plugin) {
    await plugin.shareFile({ filename, mime, content });
    return;
  }
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const file = new File([blob], filename, { type: mime });
  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: filename });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
