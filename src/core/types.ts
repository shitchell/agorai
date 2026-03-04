export interface Identity {
  id: string;
  displayName: string;
  publicKey: string;
  registeredAt: string;
}

export interface Room {
  id: string;
  name: string;
  visibility: "public" | "hidden";
  reserved: boolean;
  creatorId: string;
  createdAt: string;
}

export interface Membership {
  identityId: string;
  roomId: string;
  status: "connected" | "disconnected";
  joinedAt: string;
  disconnectedAt?: string;
}

export interface Knock {
  id: string;
  roomId: string;
  identityId: string;
  message?: string;
  status: "pending" | "approved" | "denied";
  deniedReason?: string;
  createdAt: string;
}

export interface Message {
  id: string;
  roomId: string;
  senderId: string;
  content: string;
  replyTo?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface ServerConfig {
  port: number;
  dataDir: string;
  defaultRoomVisibility: "public" | "hidden";
  allowReservedRooms: boolean;
  membershipTTL: number; // milliseconds
}

export class AgoraiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "AgoraiError";
  }
}
