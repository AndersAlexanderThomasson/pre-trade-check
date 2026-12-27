import { localApi, localExport } from "./local-store";
import { shareExportFile } from "./native";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await localApi<T>(path, init);
  } catch (error) {
    throw error instanceof Error ? error : new Error("Lokale Anfrage fehlgeschlagen");
  }
}

export async function exportJournal(format: "csv" | "json"): Promise<void> {
  const file = await localExport(format);
  await shareExportFile(file.filename, file.mime, file.content);
}
