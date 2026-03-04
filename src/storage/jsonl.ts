import { appendFile, readFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

export async function appendJsonl(
  filePath: string,
  data: Record<string, unknown>,
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await appendFile(filePath, JSON.stringify(data) + "\n", "utf-8");
}

export async function readJsonl<T = Record<string, unknown>>(
  filePath: string,
): Promise<T[]> {
  let content: string;
  try {
    content = await readFile(filePath, "utf-8");
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  return content
    .trim()
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as T);
}

export async function readJsonlSince<T extends { timestamp: string }>(
  filePath: string,
  since: string,
): Promise<T[]> {
  const all = await readJsonl<T>(filePath);
  return all.filter((entry) => entry.timestamp > since);
}
