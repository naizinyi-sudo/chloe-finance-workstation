import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Encrypted backup file format (.cfwbak). No third-party code.
 *
 *   header (55 bytes) = "CFWBAK01" | log2(N) | r | p | salt(16) | iv(12) | check(16)
 *   body              = AES-256-GCM( gzip( entries ) ), header used as additional authenticated data
 *   trailer           = GCM auth tag (16)
 *   entries           = ( "E" | u32 metaLen | {"p":path,"s":size} | data | sha256(data) )* "Z"
 *
 * key = scrypt(password, salt, N, r, p). check = HMAC-SHA256(key, "cfw-backup-check")[0..16] → instant "wrong password".
 * Any change to any byte makes the auth tag fail, so a damaged or altered file is never restored.
 */

export const MAGIC = Buffer.from("CFWBAK01", "ascii");
export const HEADER_LEN = 8 + 3 + 16 + 12 + 16;
const TAG_LEN = 16;
const KDF = { logN: 15, r: 8, p: 1 };

export class BackupError extends Error {
  constructor(public code: "wrong_password" | "not_a_backup" | "damaged" | "unexpected_file", message: string) {
    super(message);
  }
}

function deriveKey(password: string, salt: Buffer, logN: number, r: number, p: number): Buffer {
  if (logN < 14 || logN > 20 || r < 1 || r > 32 || p < 1 || p > 4) throw new BackupError("not_a_backup", "Backup file header is not valid.");
  return crypto.scryptSync(password.normalize("NFC"), salt, 32, { N: 2 ** logN, r, p, maxmem: 512 * 1024 * 1024 });
}
const checkValue = (key: Buffer) => crypto.createHmac("sha256", key).update("cfw-backup-check").digest().subarray(0, 16);

export type Entry = { path: string; file: string } | { path: string; data: Buffer };

/** Writes an encrypted backup to `out` (via a temporary .part file, so a half-written backup never looks complete). */
export async function writeArchive(out: string, password: string, entries: Entry[]): Promise<{ bytes: number; files: number }> {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(password, salt, KDF.logN, KDF.r, KDF.p);
  const header = Buffer.concat([MAGIC, Buffer.from([KDF.logN, KDF.r, KDF.p]), salt, iv, checkValue(key)]);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(header);

  async function* gen() {
    for (const e of entries) {
      const size = "data" in e ? e.data.length : (await fs.promises.stat(e.file)).size;
      const meta = Buffer.from(JSON.stringify({ p: e.path, s: size }), "utf8");
      const len = Buffer.alloc(4);
      len.writeUInt32BE(meta.length);
      yield Buffer.concat([Buffer.from("E"), len, meta]);
      const h = crypto.createHash("sha256");
      if ("data" in e) {
        h.update(e.data);
        yield e.data;
      } else {
        let n = 0;
        for await (const c of fs.createReadStream(e.file)) {
          const b = c as Buffer;
          if (n + b.length > size) throw new Error(`File changed while backing up: ${e.path}`);
          h.update(b);
          n += b.length;
          yield b;
        }
        if (n !== size) throw new Error(`File changed while backing up: ${e.path}`);
      }
      yield h.digest();
    }
    yield Buffer.from("Z");
  }

  const part = `${out}.part`;
  const ws = fs.createWriteStream(part, { flags: "wx" });
  try {
    ws.write(header);
    await pipeline(Readable.from(gen()), zlib.createGzip({ level: 6 }), cipher, ws, { end: false });
    await new Promise<void>((res, rej) => ws.end(cipher.getAuthTag(), (e?: Error | null) => (e ? rej(e) : res())));
    fs.renameSync(part, out);
  } catch (e) {
    ws.destroy();
    fs.rmSync(part, { force: true });
    throw e;
  }
  return { bytes: fs.statSync(out).size, files: entries.length };
}

function readHeader(file: string): { header: Buffer; logN: number; r: number; p: number; salt: Buffer; iv: Buffer; check: Buffer; size: number } {
  const size = fs.statSync(file).size;
  if (size < HEADER_LEN + TAG_LEN + 1) throw new BackupError("not_a_backup", "This is not a Chloe Finance Workstation backup file.");
  const fd = fs.openSync(file, "r");
  try {
    const header = Buffer.alloc(HEADER_LEN);
    fs.readSync(fd, header, 0, HEADER_LEN, 0);
    if (!header.subarray(0, 8).equals(MAGIC)) throw new BackupError("not_a_backup", "This is not a Chloe Finance Workstation backup file.");
    return {
      header, size,
      logN: header[8], r: header[9], p: header[10],
      salt: header.subarray(11, 27), iv: header.subarray(27, 39), check: header.subarray(39, 55),
    };
  } finally {
    fs.closeSync(fd);
  }
}

/** Fast password check (no decryption). */
export function passwordMatches(file: string, password: string): boolean {
  const h = readHeader(file);
  return crypto.timingSafeEqual(checkValue(deriveKey(password, h.salt, h.logN, h.r, h.p)), h.check);
}

const SAFE = /^(chloe-finance\.db|manifest\.json|(documents|reports)\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*)$/;

/** True if an archive path may be written to disk (no "..", only known folders). */
export function safeArchivePath(p: string): boolean {
  return typeof p === "string" && p.length < 300 && SAFE.test(p) && !p.split("/").some((s) => s === "." || s === "..");
}

/**
 * Decrypts and unpacks into `dest` (which must be empty). Every file's hash and the whole file's auth tag are checked;
 * if anything fails, an error is thrown and the caller must discard `dest`.
 */
export async function extractArchive(file: string, password: string, dest: string): Promise<{ path: string; size: number }[]> {
  const h = readHeader(file);
  const key = deriveKey(password, h.salt, h.logN, h.r, h.p);
  if (!crypto.timingSafeEqual(checkValue(key), h.check)) throw new BackupError("wrong_password", "Wrong backup password.");
  const tag = Buffer.alloc(TAG_LEN);
  const fd = fs.openSync(file, "r");
  fs.readSync(fd, tag, 0, TAG_LEN, h.size - TAG_LEN);
  fs.closeSync(fd);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, h.iv);
  decipher.setAAD(h.header);
  decipher.setAuthTag(tag);
  fs.mkdirSync(dest, { recursive: true });
  const root = path.resolve(dest);
  const out: { path: string; size: number }[] = [];

  try {
    await pipeline(
      fs.createReadStream(file, { start: HEADER_LEN, end: h.size - TAG_LEN - 1 }),
      decipher,
      zlib.createGunzip(),
      async (source: AsyncIterable<Buffer>) => {
        const it = source[Symbol.asyncIterator]();
        let buf: Buffer = Buffer.alloc(0);
        const more = async () => {
          const r = await it.next();
          if (r.done) throw new BackupError("damaged", "The backup file is incomplete or damaged.");
          buf = buf.length ? Buffer.concat([buf, r.value]) : r.value;
        };
        const need = async (n: number) => {
          while (buf.length < n) await more();
          const b = buf.subarray(0, n);
          buf = buf.subarray(n);
          return b;
        };
        for (;;) {
          const t = (await need(1)).toString("ascii");
          if (t === "Z") break;
          if (t !== "E") throw new BackupError("damaged", "The backup file is damaged.");
          const len = (await need(4)).readUInt32BE(0);
          if (len > 4096) throw new BackupError("damaged", "The backup file is damaged.");
          const meta = JSON.parse((await need(len)).toString("utf8")) as { p: string; s: number };
          if (!safeArchivePath(meta.p) || !Number.isSafeInteger(meta.s) || meta.s < 0)
            throw new BackupError("unexpected_file", `Unexpected item in backup: ${String(meta.p).slice(0, 80)}`);
          const target = path.resolve(root, ...meta.p.split("/"));
          if (!target.startsWith(root + path.sep)) throw new BackupError("unexpected_file", "Unexpected item in backup.");
          fs.mkdirSync(path.dirname(target), { recursive: true });
          const fh = await fs.promises.open(target, "wx");
          const hash = crypto.createHash("sha256");
          let left = meta.s;
          try {
            while (left > 0) {
              if (!buf.length) await more();
              const take = buf.subarray(0, Math.min(left, buf.length));
              await fh.write(take);
              hash.update(take);
              buf = buf.subarray(take.length);
              left -= take.length;
            }
          } finally {
            await fh.close();
          }
          if (!(await need(32)).equals(hash.digest())) throw new BackupError("damaged", `The backup file is damaged (${meta.p}).`);
          out.push({ path: meta.p, size: meta.s });
        }
        // Read to the very end: this is what makes the decryption verify the auth tag.
        if (buf.length) throw new BackupError("damaged", "The backup file is damaged.");
        for (;;) {
          const r = await it.next();
          if (r.done) break;
          if (r.value.length) throw new BackupError("damaged", "The backup file is damaged.");
        }
      },
    );
  } catch (e) {
    if (e instanceof BackupError) throw e;
    throw new BackupError("damaged", "The backup file is damaged or was changed after it was made.");
  }
  return out;
}
