import crypto from "crypto";
import fs from "fs";
import path from "path";

const TEXT_PREFIX = "POTENC1:";
const FILE_MAGIC = Buffer.from("POTENC1\0", "ascii"); // 8 bytes
const IV_LEN = 12;
const TAG_LEN = 16;
const FILE_HEADER_LEN = FILE_MAGIC.length + IV_LEN + TAG_LEN; // 36 bytes
const ALGO = "aes-256-gcm";

/**
 * Loads the 32-byte AES-256 key from VAULT_ENCRYPTION_KEY (64 hex chars).
 * Returns null if unset so the app stays operational until configured.
 * Throws loudly if set to an invalid format so typos never fail silently.
 */
export function getVaultKey(): Buffer | null {
  const raw = process.env.VAULT_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  if (!/^[a-f0-9]{64}$/i.test(raw)) {
    throw new Error(
      "VAULT_ENCRYPTION_KEY must be exactly 64 hexadecimal characters (256-bit key). Generate one with: openssl rand -hex 32"
    );
  }
  return Buffer.from(raw, "hex");
}

export function isVaultEncryptionEnabled(): boolean {
  return getVaultKey() !== null;
}

export function isEncryptedText(value?: string | null): boolean {
  return Boolean(value && value.startsWith(TEXT_PREFIX));
}

export function encryptVaultText(plain: string): string {
  if (!plain || plain.startsWith(TEXT_PREFIX)) return plain;
  const key = getVaultKey();
  if (!key) return plain;

  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${TEXT_PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

export function decryptVaultText(stored: string): string {
  if (!stored || !stored.startsWith(TEXT_PREFIX)) return stored;
  const key = getVaultKey();
  if (!key) {
    throw new Error(
      "Encrypted vault text found, but VAULT_ENCRYPTION_KEY is not configured."
    );
  }

  const body = stored.slice(TEXT_PREFIX.length);
  const parts = body.split(":");
  if (parts.length !== 3) {
    throw new Error("Corrupted encrypted vault text envelope.");
  }

  const [ivB64, tagB64, ctB64] = parts;
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ct = Buffer.from(ctB64, "base64");

  if (iv.length !== IV_LEN || tag.length !== TAG_LEN) {
    throw new Error("Invalid encrypted vault text parameters.");
  }

  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

export function isEncryptedBuffer(buf: Buffer): boolean {
  return buf.length >= FILE_HEADER_LEN && buf.subarray(0, FILE_MAGIC.length).equals(FILE_MAGIC);
}

export function encryptVaultBuffer(plain: Buffer): Buffer {
  if (isEncryptedBuffer(plain)) return plain;
  const key = getVaultKey();
  if (!key) return plain;

  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([FILE_MAGIC, iv, tag, ct]);
}

export function decryptVaultBuffer(data: Buffer): Buffer {
  if (!isEncryptedBuffer(data)) return data;
  const key = getVaultKey();
  if (!key) {
    throw new Error(
      "Encrypted vault file found, but VAULT_ENCRYPTION_KEY is not configured."
    );
  }

  const ivStart = FILE_MAGIC.length;
  const tagStart = ivStart + IV_LEN;
  const ctStart = tagStart + TAG_LEN;

  const iv = data.subarray(ivStart, tagStart);
  const tag = data.subarray(tagStart, ctStart);
  const ct = data.subarray(ctStart);

  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

export function writeVaultFile(fullPath: string, data: Buffer): void {
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, encryptVaultBuffer(data));
}

export function readVaultFile(fullPath: string): Buffer {
  return decryptVaultBuffer(fs.readFileSync(fullPath));
}

function waitForDrain(stream: fs.WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      stream.off("drain", onDrain);
      stream.off("close", onClose);
      stream.off("error", onError);
    };
    const onDrain = () => {
      cleanup();
      resolve();
    };
    const onClose = () => {
      cleanup();
      resolve();
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    stream.once("drain", onDrain);
    stream.once("close", onClose);
    stream.once("error", onError);
  });
}

export interface VaultFileWriter {
  write(chunk: Buffer): Promise<void>;
  finish(): Promise<void>;
  abort(): void;
}

/**
 * Streams bytes directly to disk, encrypting on-the-fly with AES-256-GCM
 * when VAULT_ENCRYPTION_KEY is configured. On finish(), patches the real
 * 16-byte GCM authentication tag into the header at offset 20.
 */
export function createVaultFileWriter(fullPath: string): VaultFileWriter {
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  const key = getVaultKey();
  const stream = fs.createWriteStream(fullPath);

  if (!key) {
    return {
      async write(chunk: Buffer) {
        if (!stream.write(chunk)) {
          await waitForDrain(stream);
        }
      },
      async finish() {
        await new Promise<void>((resolve, reject) => {
          stream.once("finish", () => resolve());
          stream.once("error", (err) => reject(err));
          stream.end();
        });
      },
      abort() {
        stream.destroy();
        try {
          if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
        } catch {}
      },
    };
  }

  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const placeholderTag = Buffer.alloc(TAG_LEN, 0);
  stream.write(Buffer.concat([FILE_MAGIC, iv, placeholderTag]));

  return {
    async write(chunk: Buffer) {
      const enc = cipher.update(chunk);
      if (enc.length > 0 && !stream.write(enc)) {
        await waitForDrain(stream);
      }
    },
    async finish() {
      const tail = cipher.final();
      if (tail.length > 0 && !stream.write(tail)) {
        await waitForDrain(stream);
      }
      await new Promise<void>((resolve, reject) => {
        stream.once("finish", () => resolve());
        stream.once("error", (err) => reject(err));
        stream.end();
      });
      const tag = cipher.getAuthTag();
      const fd = fs.openSync(fullPath, "r+");
      try {
        fs.writeSync(fd, tag, 0, TAG_LEN, FILE_MAGIC.length + IV_LEN);
      } finally {
        fs.closeSync(fd);
      }
    },
    abort() {
      stream.destroy();
      try {
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      } catch {}
    },
  };
}
