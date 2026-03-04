import { randomUUID } from "node:crypto";
import { appendJsonl, readJsonl, readJsonlSince } from "../storage/jsonl.js";
import { join } from "node:path";
import type { Message } from "./types.js";

interface SendOptions {
  replyTo?: string;
  metadata?: Record<string, unknown>;
}

interface GetOptions {
  since?: string;
  limit?: number;
  block?: boolean;
  blockTimeout?: number;
}

export class MessageManager {
  constructor(private dataDir: string) {}

  private messagesPath(roomId: string): string {
    return join(this.dataDir, "rooms", roomId, "messages.jsonl");
  }

  async send(
    roomId: string,
    senderId: string,
    content: string,
    options: SendOptions = {},
  ): Promise<Message> {
    const message: Message = {
      id: randomUUID(),
      roomId,
      senderId,
      content,
      replyTo: options.replyTo,
      metadata: options.metadata,
      timestamp: new Date().toISOString(),
    };
    await appendJsonl(this.messagesPath(roomId), message as unknown as Record<string, unknown>);
    return message;
  }

  async get(roomId: string, options: GetOptions = {}): Promise<Message[]> {
    let messages: Message[];
    if (options.since) {
      messages = await readJsonlSince<Message>(this.messagesPath(roomId), options.since);
    } else {
      messages = await readJsonl<Message>(this.messagesPath(roomId));
    }

    if (options.block && messages.length === 0 && options.since) {
      const timeout = options.blockTimeout ?? 30000;
      const pollInterval = 500;
      const deadline = Date.now() + timeout;

      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, pollInterval));
        messages = await readJsonlSince<Message>(this.messagesPath(roomId), options.since);
        if (messages.length > 0) break;
      }
    }

    if (options.limit) {
      messages = messages.slice(-options.limit);
    }
    return messages;
  }
}
