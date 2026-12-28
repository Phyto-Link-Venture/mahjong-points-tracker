// Additive, idempotent schema changes, run on every container start.
const prisma = require('./db');

const STATEMENTS = [
  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerified" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerifyToken" TEXT`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "User_emailVerifyToken_key" ON "User"("emailVerifyToken")`,
  // Session list: WHERE userId = ? ORDER BY startedAt DESC
  `CREATE INDEX IF NOT EXISTS "GameSession_userId_startedAt_idx" ON "GameSession"("userId", "startedAt")`,
  `ALTER TABLE "GameSession" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3)`,
  `ALTER TABLE "GameSession" ADD COLUMN IF NOT EXISTS "place" JSONB`,

  `CREATE TABLE IF NOT EXISTS "Photo" (
    "id" TEXT PRIMARY KEY,
    "sessionId" TEXT NOT NULL REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "roundId" TEXT NOT NULL, "userId" TEXT NOT NULL, "image" BYTEA NOT NULL, "thumb" BYTEA NOT NULL, "caption" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE INDEX IF NOT EXISTS "Photo_sessionId_roundId_idx" ON "Photo"("sessionId", "roundId")`,
  `CREATE INDEX IF NOT EXISTS "Photo_userId_idx" ON "Photo"("userId")`,

  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "look" JSONB`,
  `CREATE TABLE IF NOT EXISTS "Group" (
    "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "icon" TEXT NOT NULL, "ownerId" TEXT NOT NULL, "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "deletedAt" TIMESTAMP(3))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Group_code_key" ON "Group"("code")`,
  `CREATE TABLE IF NOT EXISTS "GroupMember" (
    "id" TEXT PRIMARY KEY,
    "groupId" TEXT NOT NULL REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "team" INTEGER, "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "GroupMember_groupId_userId_key" ON "GroupMember"("groupId", "userId")`,
  `CREATE INDEX IF NOT EXISTS "GroupMember_userId_idx" ON "GroupMember"("userId")`,
  `CREATE TABLE IF NOT EXISTS "GroupTitle" (
    "id" TEXT PRIMARY KEY,
    "groupId" TEXT NOT NULL REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "userId" TEXT NOT NULL, "byId" TEXT NOT NULL, "text" TEXT NOT NULL, "votes" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE INDEX IF NOT EXISTS "GroupTitle_groupId_idx" ON "GroupTitle"("groupId")`,
  `CREATE TABLE IF NOT EXISTS "XpAward" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "kind" TEXT NOT NULL, "key" TEXT NOT NULL, "points" INTEGER NOT NULL, "year" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "XpAward_userId_kind_key_key" ON "XpAward"("userId", "kind", "key")`,
  `CREATE TABLE IF NOT EXISTS "Shout" (
    "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE, "sound" BYTEA NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS "Tournament" (
    "id" TEXT PRIMARY KEY, "ownerId" TEXT NOT NULL, "name" TEXT NOT NULL, "players" JSONB NOT NULL, "sittings" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "deletedAt" TIMESTAMP(3))`,
  `ALTER TABLE "Tournament" ADD COLUMN IF NOT EXISTS "cup" JSONB, ADD COLUMN IF NOT EXISTS "code" TEXT`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Tournament_code_key" ON "Tournament"("code")`,
  `CREATE INDEX IF NOT EXISTS "Tournament_ownerId_idx" ON "Tournament"("ownerId")`,

  `CREATE TABLE IF NOT EXISTS "PlayerLink" (
    "id" TEXT PRIMARY KEY,
    "ownerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "nameKey" TEXT NOT NULL, "name" TEXT NOT NULL,
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "PlayerLink_ownerId_nameKey_key" ON "PlayerLink"("ownerId", "nameKey")`,
  `CREATE INDEX IF NOT EXISTS "PlayerLink_userId_idx" ON "PlayerLink"("userId")`,

  `CREATE TABLE IF NOT EXISTS "PlayerInvite" (
    "id" TEXT PRIMARY KEY, "token" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "nameKey" TEXT NOT NULL, "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "claimedById" TEXT, "claimedAt" TIMESTAMP(3), "revokedAt" TIMESTAMP(3))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "PlayerInvite_token_key" ON "PlayerInvite"("token")`,
  `CREATE INDEX IF NOT EXISTS "PlayerInvite_ownerId_nameKey_idx" ON "PlayerInvite"("ownerId", "nameKey")`,

  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isAdmin" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "friendCode" TEXT`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "User_friendCode_key" ON "User"("friendCode")`,
  `CREATE TABLE IF NOT EXISTS "Friendship" (
    "id" TEXT PRIMARY KEY, "pairKey" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "addresseeId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "acceptedAt" TIMESTAMP(3))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Friendship_pairKey_key" ON "Friendship"("pairKey")`,
  `CREATE INDEX IF NOT EXISTS "Friendship_requesterId_idx" ON "Friendship"("requesterId")`,
  `CREATE INDEX IF NOT EXISTS "Friendship_addresseeId_idx" ON "Friendship"("addresseeId")`,

  `CREATE TABLE IF NOT EXISTS "SessionVersion" (
    "id" TEXT PRIMARY KEY,
    "sessionId" TEXT NOT NULL REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "versionNumber" INTEGER NOT NULL, "snapshot" JSONB NOT NULL,
    "changedById" TEXT NOT NULL, "changeNote" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "SessionVersion_sessionId_versionNumber_key" ON "SessionVersion"("sessionId", "versionNumber")`,

  `CREATE TABLE IF NOT EXISTS "ActivityLog" (
    "id" TEXT PRIMARY KEY,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorType" TEXT NOT NULL, "actorId" TEXT, "ownerId" TEXT,
    "action" TEXT NOT NULL, "resourceType" TEXT NOT NULL, "resourceId" TEXT,
    "summary" TEXT NOT NULL, "changes" JSONB, "ipAddress" TEXT, "userAgent" TEXT)`,
  `CREATE INDEX IF NOT EXISTS "ActivityLog_actorId_createdAt_idx" ON "ActivityLog"("actorId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "ActivityLog_ownerId_createdAt_idx" ON "ActivityLog"("ownerId", "createdAt")`,
  `CREATE OR REPLACE FUNCTION activity_log_append_only() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'ActivityLog is append-only'; END; $$ LANGUAGE plpgsql`,
  `CREATE OR REPLACE TRIGGER activity_log_append_only BEFORE UPDATE OR DELETE ON "ActivityLog"
    FOR EACH ROW EXECUTE FUNCTION activity_log_append_only()`,

  `CREATE TABLE IF NOT EXISTS "ApiKey" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "name" TEXT NOT NULL, "keyHash" TEXT NOT NULL, "prefix" TEXT NOT NULL, "scopes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3), "lastUsedAt" TIMESTAMP(3), "revokedAt" TIMESTAMP(3))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ApiKey_keyHash_key" ON "ApiKey"("keyHash")`,
  `CREATE INDEX IF NOT EXISTS "ApiKey_userId_idx" ON "ApiKey"("userId")`,

  `CREATE TABLE IF NOT EXISTS "AiMessage" (
    "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "role" TEXT NOT NULL, "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  `CREATE INDEX IF NOT EXISTS "AiMessage_userId_createdAt_idx" ON "AiMessage"("userId", "createdAt")`,
];

async function migrate() {
  for (const sql of STATEMENTS) await prisma.$executeRawUnsafe(sql);
}

module.exports = migrate;

if (require.main === module) {
  migrate()
    .then(() => { console.log('[startup] migrations done'); return prisma.$disconnect(); })
    .catch(e => { console.error('[startup] migration failed:', e.message); process.exit(1); });
}
