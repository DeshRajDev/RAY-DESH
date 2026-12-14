import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { User } from '../models/User';
import { Message } from '../models/Message';
import { redisService } from '../services/redis.service';

interface ParsedWhatsAppMessage {
  sender: string;
  content: string;
  isEdited: boolean;
  createdAt: Date;
}

/**
 * Extracts the first .txt file from a ZIP archive via its Central Directory
 * (supports streaming data descriptors used by WhatsApp Android exports).
 */
function extractTxtFromZip(zipPath: string): string {
  const buf = fs.readFileSync(zipPath);

  // Locate End of Central Directory record (0x06054b50) from the end of the file
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error(`Invalid ZIP archive (EOCD not found): ${zipPath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let cdOffset = buf.readUInt32LE(eocdOffset + 16);

  for (let idx = 0; idx < totalEntries && cdOffset + 46 <= buf.length; idx++) {
    if (buf.readUInt32LE(cdOffset) !== 0x02014b50) break;

    const compressionMethod = buf.readUInt16LE(cdOffset + 10);
    const compressedSize = buf.readUInt32LE(cdOffset + 20);
    const fileNameLen = buf.readUInt16LE(cdOffset + 28);
    const extraLen = buf.readUInt16LE(cdOffset + 30);
    const commentLen = buf.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = buf.readUInt32LE(cdOffset + 42);

    const fileName = buf.toString('utf8', cdOffset + 46, cdOffset + 46 + fileNameLen);
    cdOffset += 46 + fileNameLen + extraLen + commentLen;

    if (fileName.toLowerCase().endsWith('.txt')) {
      const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const slice = buf.subarray(dataStart, dataStart + compressedSize);

      if (compressionMethod === 0) return slice.toString('utf8');
      if (compressionMethod === 8) return zlib.inflateRawSync(slice).toString('utf8');
      throw new Error(`Unsupported ZIP compression method: ${compressionMethod}`);
    }
  }

  throw new Error(`No .txt chat export found inside ${zipPath}`);
}

function parseWhatsAppDate(dateStr: string, timeStr: string): Date {
  const [dd, mm, yy] = dateStr.split('/').map(Number);
  const fullYear = yy < 100 ? 2000 + yy : yy;
  const cleanedTime = timeStr.replace(/\u202f|\u00a0/g, ' ').trim().toLowerCase();
  const match = cleanedTime.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (!match) return new Date();

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const period = match[3].toLowerCase();
  if (period === 'pm' && hours !== 12) hours += 12;
  if (period === 'am' && hours === 12) hours = 0;

  const iso = `${fullYear}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00+05:30`;
  return new Date(iso);
}

function parseWhatsAppText(raw: string): ParsedWhatsAppMessage[] {
  const lines = raw.split(/\r?\n/);
  const headerRe = /^(\d{2}\/\d{2}\/\d{2}),\s+(\d{1,2}:\d{2}[\s\u202f\u00a0]*(?:am|pm))\s+-\s+(.*)$/i;
  const parsed: ParsedWhatsAppMessage[] = [];
  let current: ParsedWhatsAppMessage | null = null;

  for (const line of lines) {
    const match = line.match(headerRe);
    if (match) {
      if (current) parsed.push(current);
      current = null;

      const [, dateStr, timeStr, rest] = match;
      const colonIdx = rest.indexOf(': ');
      if (colonIdx === -1) {
        // System notice (e.g., encryption banner)
        continue;
      }

      const sender = rest.slice(0, colonIdx).trim();
      let content = rest.slice(colonIdx + 2);
      const isEdited = content.includes('<This message was edited>');
      if (isEdited) {
        content = content.replace(/\s*<This message was edited>/g, '').trim();
      }
      const createdAt = parseWhatsAppDate(dateStr, timeStr);
      current = { sender, content, isEdited, createdAt };
    } else if (current) {
      let extra = line;
      if (extra.includes('<This message was edited>')) {
        current.isEdited = true;
        extra = extra.replace(/\s*<This message was edited>/g, '').trimEnd();
      }
      current.content = current.content ? `${current.content}\n${extra}` : extra;
    }
  }

  if (current) parsed.push(current);
  return parsed;
}

export async function seedChatMessages(zipRelativePath = 'Sansein/ray-desh.zip') {
  const possibleZipPaths = [
    path.resolve(process.cwd(), zipRelativePath),
    path.resolve(process.cwd(), '..', zipRelativePath),
    path.resolve(__dirname, '../../..', zipRelativePath),
  ];
  const zipPath = possibleZipPaths.find((p) => fs.existsSync(p));
  if (!zipPath) {
    throw new Error(`Chat export ZIP not found. Checked: ${possibleZipPaths.join(', ')}`);
  }

  const rawText = extractTxtFromZip(zipPath);
  const parsed = parseWhatsAppText(rawText);

  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });

  try {
    const users = await User.find({}).select('_id role coupleId name').lean();
    const desh = users.find((u: any) => u.role === 'partner1');
    const ray = users.find((u: any) => u.role === 'partner2');
    if (!desh || !ray) {
      throw new Error('Could not find partner1 (Desh) and partner2 (Ray) users in database.');
    }

    const coupleId = desh.coupleId || ray.coupleId;
    if (!coupleId) {
      throw new Error('Couple ID not found on users.');
    }

    let deshCount = 0;
    let rayCount = 0;
    let skippedUnknown = 0;
    const docs: any[] = [];

    for (let i = 0; i < parsed.length; i++) {
      const item = parsed[i];
      const sLower = item.sender.toLowerCase();
      const isDesh = sLower === 'desh' || sLower.includes('desh');
      const isRay = sLower.includes('90150') || sLower === 'ray' || sLower === 'rey';

      if (!isDesh && !isRay) {
        skippedUnknown++;
        continue;
      }

      if (isDesh) deshCount++;
      else rayCount++;

      // Keep sub-second chronological ordering for messages within the same minute
      const ts = new Date(item.createdAt.getTime() + (i % 60000));

      docs.push({
        coupleId,
        senderId: isDesh ? desh._id : ray._id,
        receiverId: isDesh ? ray._id : desh._id,
        senderRole: isDesh ? 'partner1' : 'partner2',
        content: item.content,
        type: 'text',
        attachments: [],
        reactions: [],
        isPinned: false,
        isFavorite: false,
        isRead: true,
        isDelivered: true,
        status: 'read',
        deliveredAt: ts,
        readAt: ts,
        isEdited: item.isEdited,
        createdAt: ts,
        updatedAt: ts,
      });
    }

    // Strictly clear and seed ONLY the messages collection for this couple
    const delRes = await Message.deleteMany({ coupleId });

    const BATCH_SIZE = 2000;
    let inserted = 0;
    for (let i = 0; i < docs.length; i += BATCH_SIZE) {
      const batch = docs.slice(i, i + BATCH_SIZE);
      await Message.collection.insertMany(batch, { ordered: false });
      inserted += batch.length;
    }

    // Invalidate Redis latest-chat cache for both users if configured
    await redisService.delMany([
      redisService.userKey(desh._id.toString(), 'chat', 'latest'),
      redisService.userKey(ray._id.toString(), 'chat', 'latest'),
    ]);

    const finalCount = await Message.countDocuments({ coupleId });

    return {
      clearedCount: delRes.deletedCount || 0,
      parsedTotal: parsed.length,
      inserted,
      finalCount,
      deshCount,
      rayCount,
      skippedUnknown,
      earliest: docs[0]?.createdAt,
      latest: docs[docs.length - 1]?.createdAt,
    };
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  seedChatMessages()
    .then((summary) => {
      console.log('✅ Chat messages seeded successfully (messages collection only):');
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Chat seed failed:', err?.message || err);
      process.exit(1);
    });
}
