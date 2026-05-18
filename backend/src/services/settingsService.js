const { initDb } = require("../models/db");

const defaultSettings = {
  twilioAccountSid: "",
  twilioAuthToken: "",
  twilioFromNumber: "",
  twilioWhatsappFrom: "",
  twilioMessagingServiceSid: "",
  sendgridApiKey: "",
  emailFrom: "",
  emailSubject: "Notificacion Motoclick",
};

const allowedSettingKeys = Object.keys(defaultSettings);

function settingsKey(userId) {
  return `api_keys:${userId}`;
}

async function getUserSettings(userId) {
  const db = await initDb();
  const repo = db.getRepository("AppSetting");
  const item = await repo.findOneBy({ key: settingsKey(userId) });
  if (!item) return { ...defaultSettings };

  const parsed = JSON.parse(item.value);
  return { ...defaultSettings, ...parsed };
}

async function saveUserSettings(userId, body) {
  const payload = { ...defaultSettings };
  for (const key of allowedSettingKeys) {
    if (body && Object.prototype.hasOwnProperty.call(body, key)) {
      payload[key] = body[key];
    }
  }
  const db = await initDb();
  const repo = db.getRepository("AppSetting");
  const key = settingsKey(userId);
  const existing = await repo.findOneBy({ key });

  if (existing) {
    existing.value = JSON.stringify(payload);
    await repo.save(existing);
  } else {
    await repo.save({ key, value: JSON.stringify(payload) });
  }

  return payload;
}

module.exports = { defaultSettings, getUserSettings, saveUserSettings };
