import { describe, it, expect } from "vitest";
import { ProxyToolHandler } from "../../src/proxy/index.js";

describe("ProxyToolHandler", () => {
  it("forwards a tool call to the remote server", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, opts: any) => {
      return {
        ok: true,
        json: async () => ({
          result: { rooms: [{ roomId: "r1", name: "test" }] },
        }),
      };
    }) as any;

    const handler = new ProxyToolHandler("http://localhost:3000", "test-token");
    const result = await handler.callRemoteTool("list_rooms", {});
    expect(result.rooms).toHaveLength(1);

    globalThis.fetch = originalFetch;
  });
});
