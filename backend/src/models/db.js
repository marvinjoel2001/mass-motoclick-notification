const path = require("path");
const fs = require("fs");
const { DataSource, EntitySchema } = require("typeorm");

const dbDir = path.resolve(__dirname, "../../data");
const dbPath = path.join(dbDir, "notifdrive.sqlite");
fs.mkdirSync(dbDir, { recursive: true });

const CampaignSchema = new EntitySchema({
  name: "Campaign",
  columns: {
    id: { type: String, primary: true },
    message: { type: "text" },
    channels: { type: "text" },
    total: { type: Number },
    status: { type: String, default: "queued" },
    completed: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    createdAt: { type: "datetime", createDate: true },
    updatedAt: { type: "datetime", updateDate: true },
  },
});

const NotificationJobSchema = new EntitySchema({
  name: "NotificationJob",
  columns: {
    id: { type: String, primary: true },
    campaignId: { type: String },
    driverName: { type: String },
    phone: { type: String, nullable: true },
    email: { type: String, nullable: true },
    pushToken: { type: String, nullable: true },
    channel: { type: String },
    message: { type: "text" },
    status: { type: String, default: "pending" },
    attempts: { type: Number, default: 0 },
    error: { type: "text", nullable: true },
    createdAt: { type: "datetime", createDate: true },
    updatedAt: { type: "datetime", updateDate: true },
  },
});

const AppSettingSchema = new EntitySchema({
  name: "AppSetting",
  columns: {
    key: { type: String, primary: true },
    value: { type: "text" },
    createdAt: { type: "datetime", createDate: true },
    updatedAt: { type: "datetime", updateDate: true },
  },
});

const UserSchema = new EntitySchema({
  name: "User",
  columns: {
    id: { type: String, primary: true },
    username: { type: String, unique: true },
    passwordHash: { type: String },
    passwordSalt: { type: String },
    role: { type: String, default: "admin" },
    createdAt: { type: "datetime", createDate: true },
    updatedAt: { type: "datetime", updateDate: true },
  },
});

const AppDataSource = new DataSource({
  type: "sqljs",
  location: dbPath,
  autoSave: true,
  synchronize: true,
  entities: [CampaignSchema, NotificationJobSchema, AppSettingSchema, UserSchema],
  logging: false,
});

function createId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function initDb() {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
    await ensureDefaultAdmin();
  }
  return AppDataSource;
}

async function ensureDefaultAdmin() {
  const crypto = require("crypto");
  const repo = AppDataSource.getRepository("User");
  const existing = await repo.findOneBy({ username: "admin" });
  if (existing) return;

  const salt = crypto.randomBytes(16).toString("hex");
  const passwordHash = crypto.pbkdf2Sync("admin", salt, 100000, 64, "sha512").toString("hex");
  await repo.save({
    id: createId("usr"),
    username: "admin",
    passwordHash,
    passwordSalt: salt,
    role: "admin",
  });
}

module.exports = {
  AppDataSource,
  CampaignSchema,
  NotificationJobSchema,
  AppSettingSchema,
  UserSchema,
  createId,
  initDb,
};
