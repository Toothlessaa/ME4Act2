import fs from 'node:fs';
import path from 'node:path';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  ''
).trim();
const DB_FILE = process.env.FILEFLOW_DB_FILE || 'db.json';
const CHUNK_SIZE = Math.max(1, Number(process.env.SUPABASE_SEED_CHUNK_SIZE || 300));

const COLLECTION_TABLE_MAP = {
  users: 'users',
  items: 'items',
  activityLogs: 'activity_logs',
  shareLinks: 'share_links',
  notifications: 'notifications',
  qrInvites: 'qr_invites',
  departmentAssignmentRequests: 'department_assignment_requests',
  departmentOptions: 'department_options',
  passwordResetTokens: 'password_reset_tokens',
};

if (!SUPABASE_URL) {
  throw new Error('Missing SUPABASE_URL (or EXPO_PUBLIC_SUPABASE_URL).');
}

if (!SUPABASE_KEY) {
  throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY (or EXPO_PUBLIC_SUPABASE_ANON_KEY).');
}

const dbPath = path.resolve(process.cwd(), DB_FILE);
if (!fs.existsSync(dbPath)) {
  throw new Error(`Database file not found: ${dbPath}`);
}

const rawDb = fs.readFileSync(dbPath, 'utf8');
const db = JSON.parse(rawDb);

function chunkArray(values, chunkSize) {
  const chunks = [];
  for (let index = 0; index < values.length; index += chunkSize) {
    chunks.push(values.slice(index, index + chunkSize));
  }
  return chunks;
}

function normalizeRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return record;
  }

  const next = { ...record };
  if ('id' in next && next.id !== undefined && next.id !== null) {
    next.id = String(next.id);
  }

  return next;
}

async function upsertChunk(tableName, rows) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${encodeURIComponent(tableName)}?on_conflict=id`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(rows),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Upsert failed for ${tableName} (${response.status}): ${errorText}`);
  }
}

async function seedCollection(collectionName, tableName) {
  const sourceRows = Array.isArray(db[collectionName]) ? db[collectionName] : [];

  if (sourceRows.length === 0) {
    console.log(`- ${collectionName}: skipped (empty)`);
    return;
  }

  const normalizedRows = sourceRows.map(normalizeRecord);
  const chunks = chunkArray(normalizedRows, CHUNK_SIZE);

  for (let index = 0; index < chunks.length; index += 1) {
    await upsertChunk(tableName, chunks[index]);
    process.stdout.write(`\r- ${collectionName}: ${index + 1}/${chunks.length} chunks`);
  }

  process.stdout.write('\n');
}

async function main() {
  console.log(`Seeding Supabase from ${dbPath}`);
  console.log(`Target: ${SUPABASE_URL}`);

  for (const [collectionName, tableName] of Object.entries(COLLECTION_TABLE_MAP)) {
    await seedCollection(collectionName, tableName);
  }

  console.log('Seed completed.');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
