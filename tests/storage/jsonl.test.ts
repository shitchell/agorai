import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { appendJsonl, readJsonl, readJsonlSince } from "../../src/storage/jsonl.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("JSONL storage", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-test-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true });
  });

  it("appends a line and reads it back", async () => {
    const file = join(dir, "test.jsonl");
    await appendJsonl(file, { id: "1", text: "hello" });
    const lines = await readJsonl(file);
    expect(lines).toEqual([{ id: "1", text: "hello" }]);
  });

  it("appends multiple lines", async () => {
    const file = join(dir, "test.jsonl");
    await appendJsonl(file, { id: "1" });
    await appendJsonl(file, { id: "2" });
    await appendJsonl(file, { id: "3" });
    const lines = await readJsonl(file);
    expect(lines).toHaveLength(3);
  });

  it("reads empty file as empty array", async () => {
    const file = join(dir, "empty.jsonl");
    const lines = await readJsonl(file);
    expect(lines).toEqual([]);
  });

  it("reads lines since a timestamp", async () => {
    const file = join(dir, "test.jsonl");
    const t1 = "2026-01-01T00:00:00Z";
    const t2 = "2026-01-01T01:00:00Z";
    const t3 = "2026-01-01T02:00:00Z";
    await appendJsonl(file, { id: "1", timestamp: t1 });
    await appendJsonl(file, { id: "2", timestamp: t2 });
    await appendJsonl(file, { id: "3", timestamp: t3 });
    const lines = await readJsonlSince(file, t2);
    expect(lines).toEqual([{ id: "3", timestamp: t3 }]);
  });
});
