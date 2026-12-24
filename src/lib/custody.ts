import fs from "fs";
import path from "path";
import { config } from "@/lib/config";
import { writeVaultFile } from "@/lib/vaultCrypto";

function ensureDir(p: string) {
  fs.mkdirSync(p, { recursive: true });
}

/* Canonical custody text (encrypted at rest when VAULT_ENCRYPTION_KEY is set) */
export function writeCustodyText(certId: string, canonicalText: string) {
  const dir = path.join(config.dataDir, "custody");
  ensureDir(dir);

  const full = path.join(dir, `${certId}.txt`);
  writeVaultFile(full, Buffer.from(canonicalText, "utf8"));
}

/* Certificate PDF (encrypted at rest when VAULT_ENCRYPTION_KEY is set) */
export function writePdf(certId: string, pdfBytes: Buffer) {
  const dir = path.join(config.dataDir, "pdf");
  ensureDir(dir);

  const key = `pdf/${certId}.pdf`;
  const full = path.join(config.dataDir, key);
  writeVaultFile(full, pdfBytes);

  return key;
}

/* Engraved seal PNG */
export function writeSealPng(certId: string, pngBytes: Buffer) {
  const dir = path.join(config.dataDir, "seals");
  ensureDir(dir);

  const key = `seals/${certId}.png`;
  const full = path.join(config.dataDir, key);
  fs.writeFileSync(full, pngBytes);

  return key;
}