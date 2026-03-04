import { describe, it, expect, vi, afterEach } from "vitest";
import { ProxyToolHandler } from "../../src/proxy/index.js";

describe("ProxyToolHandler", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("forwards a tool call to the remote server", async () => {
    vi.stubGlobal("fetch", async (url: string, opts: any) => ({
      ok: true,
      json: async () => ({
        result: { rooms: [{ roomId: "r1", name: "test" }] },
      }),
    }));

    const handler = new ProxyToolHandler("http://localhost:3000", "test-token");
    const result = await handler.callRemoteTool("list_rooms", {});
    expect(result.rooms).toHaveLength(1);
  });
});
