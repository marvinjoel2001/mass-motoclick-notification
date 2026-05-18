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

const AppDataSource = new DataSource({
  type: "sqljs",
  location: dbPath,
  autoSave: true,
  synchronize: true,
  entities: [CampaignSchema, NotificationJobSchema, AppSettingSchema],
  logging: false,
});

function createId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function initDb() {
  if (!AppDataSource.isInitialized) {
    await AppDataSource.initialize();
  }
  return AppDataSource;
}

module.exports = {
  AppDataSource,
  CampaignSchema,
  NotificationJobSchema,
  AppSettingSchema,
  createId,
  initDb,
};
