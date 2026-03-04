import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { readState, writeState } from "../../src/storage/state.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("State storage", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-test-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true });
  });

  it("writes and reads state", async () => {
    const file = join(dir, "state.json");
    await writeState(file, { foo: "bar" });
    const state = await readState(file);
    expect(state).toEqual({ foo: "bar" });
  });

  it("returns default for missing file", async () => {
    const file = join(dir, "missing.json");
    const state = await readState(file, { default: true });
    expect(state).toEqual({ default: true });
  });

  it("atomic write does not corrupt on overwrite", async () => {
    const file = join(dir, "state.json");
    await writeState(file, { version: 1 });
    await writeState(file, { version: 2 });
    const state = await readState(file);
    expect(state).toEqual({ version: 2 });
  });
});
