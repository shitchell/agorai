import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { MessageManager } from "../../src/core/messages.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

describe("MessageManager", () => {
  let dir: string;
  let mgr: MessageManager;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "agorai-test-"));
    mgr = new MessageManager(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true });
  });

  it("sends a message", async () => {
    const msg = await mgr.send("room-1", "alice", "Hello world");
    expect(msg.content).toBe("Hello world");
    expect(msg.senderId).toBe("alice");
    expect(msg.roomId).toBe("room-1");
    expect(msg.id).toBeTruthy();
  });

  it("retrieves messages for a room", async () => {
    await mgr.send("room-1", "alice", "First");
    await mgr.send("room-1", "bob", "Second");
    const messages = await mgr.get("room-1");
    expect(messages).toHaveLength(2);
    expect(messages[0].content).toBe("First");
    expect(messages[1].content).toBe("Second");
  });

  it("retrieves messages since a timestamp", async () => {
    const m1 = await mgr.send("room-1", "alice", "Old message");
    await new Promise((r) => setTimeout(r, 10));
    const m2 = await mgr.send("room-1", "bob", "New message");
    const messages = await mgr.get("room-1", { since: m1.timestamp });
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toBe("New message");
  });

  it("supports reply_to for threading", async () => {
    const original = await mgr.send("room-1", "alice", "Original");
    const reply = await mgr.send("room-1", "bob", "Reply", {
      replyTo: original.id,
    });
    expect(reply.replyTo).toBe(original.id);
  });

  it("supports metadata", async () => {
    const msg = await mgr.send("room-1", "alice", "Check this code", {
      metadata: { type: "code", language: "typescript", snippet: "const x = 1;" },
    });
    expect(msg.metadata).toEqual({
      type: "code",
      language: "typescript",
      snippet: "const x = 1;",
    });
  });

  it("limits results", async () => {
    for (let i = 0; i < 10; i++) {
      await mgr.send("room-1", "alice", `Message ${i}`);
    }
    const messages = await mgr.get("room-1", { limit: 3 });
    expect(messages).toHaveLength(3);
  });

  it("returns empty for room with no messages", async () => {
    const messages = await mgr.get("room-1");
    expect(messages).toEqual([]);
  });

  it("blocks until a new message arrives", async () => {
    const promise = mgr.get("room-1", { since: new Date().toISOString(), block: true, blockTimeout: 2000 });

    // Send a message after a short delay
    setTimeout(async () => {
      await mgr.send("room-1", "alice", "Wake up!");
    }, 100);

    const messages = await promise;
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toBe("Wake up!");
  });
});
