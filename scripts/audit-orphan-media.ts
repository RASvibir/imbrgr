/**
 * READ-ONLY audit: DB references to storage keys that no longer exist in Vercel Blob.
 * Never writes or deletes anything.
 *
 * Usage (from ~/imbrgr):
 *   vercel env run -e production -- npx tsx scripts/audit-orphan-media.ts
 * Needs DATABASE_URL and BLOB_READ_WRITE_TOKEN in the environment.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { list } from "@vercel/blob";
import { PrismaClient } from "../src/generated/prisma/client";

const FILE_PATH = "/api/media/file/";

function keysFromJson(value: unknown, out: Set<string>) {
  if (typeof value === "string") {
    const i = value.indexOf(FILE_PATH);
    if (i >= 0) {
      const raw = value.slice(i + FILE_PATH.length).split("?")[0];
      out.add(raw.split("/").map(decodeURIComponent).join("/"));
    }
  } else if (Array.isArray(value)) {
    value.forEach((v) => keysFromJson(v, out));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach((v) => keysFromJson(v, out));
  }
}

async function listAllBlobKeys(token: string) {
  const keys = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await list({ token, cursor, limit: 1000 });
    page.blobs.forEach((b) => keys.add(b.pathname));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

async function main() {
  const url = process.env.DATABASE_URL;
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!url || !token) throw new Error("DATABASE_URL and BLOB_READ_WRITE_TOKEN are required");
  const host = new URL(url).hostname;
  console.log("DB host:", host);
  if (["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("DATABASE_URL is local; export the PRODUCTION connection string before running this audit.");
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: url })) });
  const blobKeys = await listAllBlobKeys(token);
  console.log("Blobs in store:", blobKeys.size);

  const media = await prisma.media.findMany({
    select: { id: true, shortId: true, postId: true, storageKey: true, thumbSmKey: true, thumbMdKey: true, mimeType: true, post: { select: { createdAt: true } } },
  });
  const rows: { kind: string; shortId: string; postId: string | null; key: string; mime: string; created: string }[] = [];
  for (const m of media) {
    for (const [kind, key] of [["storage", m.storageKey], ["thumbSm", m.thumbSmKey], ["thumbMd", m.thumbMdKey]] as const) {
      if (key && !blobKeys.has(key)) {
        rows.push({ kind, shortId: m.shortId, postId: m.postId, key, mime: m.mimeType, created: m.post?.createdAt.toISOString().slice(0, 10) ?? "no-post" });
      }
    }
  }
  const mediaWithDeadOriginal = new Set(rows.filter((r) => r.kind === "storage").map((r) => r.shortId));
  console.log(`\nMedia rows: ${media.length}`);
  console.log(`Rows whose ORIGINAL file is missing: ${mediaWithDeadOriginal.size}`);
  console.log(`Missing thumbs only (original OK): ${new Set(rows.filter((r) => r.kind !== "storage" && !mediaWithDeadOriginal.has(r.shortId)).map((r) => r.shortId)).size}`);
  const byDay = new Map<string, number>();
  rows.filter((r) => r.kind === "storage").forEach((r) => byDay.set(r.created, (byDay.get(r.created) ?? 0) + 1));
  console.log("Missing originals by post created date:", Object.fromEntries([...byDay].sort()));
  const byMime = new Map<string, number>();
  rows.filter((r) => r.kind === "storage").forEach((r) => byMime.set(r.mime, (byMime.get(r.mime) ?? 0) + 1));
  console.log("Missing originals by mime:", Object.fromEntries(byMime));
  console.log("Sample missing originals:", rows.filter((r) => r.kind === "storage").slice(0, 10));

  const jobs = await prisma.videoJob.findMany({ select: { id: true, status: true, shots: true, createdAt: true } });
  let jobsWithDead = 0;
  let deadShotKeys = 0;
  const jobDays = new Map<string, number>();
  for (const j of jobs) {
    const ks = new Set<string>();
    keysFromJson(j.shots, ks);
    const dead = [...ks].filter((k) => !blobKeys.has(k));
    if (dead.length) {
      jobsWithDead++;
      deadShotKeys += dead.length;
      const d = j.createdAt.toISOString().slice(0, 10);
      jobDays.set(d, (jobDays.get(d) ?? 0) + 1);
    }
  }
  console.log(`\nVideoJobs: ${jobs.length}; with dead shot keys: ${jobsWithDead} (${deadShotKeys} keys)`);
  console.log("VideoJobs with dead keys by created date:", Object.fromEntries([...jobDays].sort()));

  // Blobs nobody references (informational only)
  const referenced = new Set<string>();
  media.forEach((m) => [m.storageKey, m.thumbSmKey, m.thumbMdKey].forEach((k) => k && referenced.add(k)));
  jobs.forEach((j) => keysFromJson(j.shots, referenced));
  console.log(`\nBlobs with no DB reference (info only): ${[...blobKeys].filter((k) => !referenced.has(k)).length}`);

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
