import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { AgentRole, ProviderCredentials } from "@apex/core";

interface StoredRecord extends ProviderCredentials {
  createdAt: string;
  updatedAt: string;
}

interface EncryptedRecord {
  iv: string;
  tag: string;
  payload: string;
}

type VaultFile = Record<string, EncryptedRecord>;

function encryptionKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

export function maskApiKey(apiKey: string): string {
  if (apiKey.length <= 10) return `${apiKey.slice(0, 2)}••••`;
  return `${apiKey.slice(0, 7)}••••${apiKey.slice(-4)}`;
}

export class CredentialVault {
  private readonly filePath: string;
  private readonly key: Buffer;

  constructor(filePath = ".data/credentials.json", secret = process.env.APP_KEY_SECRET ?? "dev-only-insecure-secret") {
    this.filePath = resolve(process.cwd(), filePath);
    this.key = encryptionKey(secret);
  }

  set(sessionId: string, credentials: ProviderCredentials): StoredRecord {
    const now = new Date().toISOString();
    const existing = this.get(sessionId);
    const record: StoredRecord = {
      ...credentials,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    const vault = this.readVault();
    vault[sessionId] = this.encrypt(JSON.stringify(record));
    this.writeVault(vault);
    return record;
  }

  get(sessionId: string): StoredRecord | null {
    const encrypted = this.readVault()[sessionId];
    if (!encrypted) return null;
    try {
      return JSON.parse(this.decrypt(encrypted)) as StoredRecord;
    } catch {
      return null;
    }
  }

  delete(sessionId: string): void {
    const vault = this.readVault();
    delete vault[sessionId];
    this.writeVault(vault);
  }

  updateRoles(sessionId: string, roleModelIds: Partial<Record<AgentRole, string>>): StoredRecord | null {
    const existing = this.get(sessionId);
    if (!existing) return null;
    return this.set(sessionId, { ...existing, roleModelIds });
  }

  private encrypt(value: string): EncryptedRecord {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const payload = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return {
      iv: iv.toString("base64url"),
      tag: cipher.getAuthTag().toString("base64url"),
      payload: payload.toString("base64url")
    };
  }

  private decrypt(record: EncryptedRecord): string {
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(record.iv, "base64url"));
    decipher.setAuthTag(Buffer.from(record.tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(record.payload, "base64url")),
      decipher.final()
    ]).toString("utf8");
  }

  private readVault(): VaultFile {
    if (!existsSync(this.filePath)) return {};
    try {
      return JSON.parse(readFileSync(this.filePath, "utf8")) as VaultFile;
    } catch {
      return {};
    }
  }

  private writeVault(vault: VaultFile): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(vault, null, 2), { mode: 0o600 });
  }
}

export function newSessionId(): string {
  return randomUUID();
}
