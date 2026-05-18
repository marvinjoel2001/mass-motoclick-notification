const express = require("express");
const { initDb } = require("../models/db");

const router = express.Router();

const CONFIG_KEY = "api_keys";

const defaultSettings = {
  twilioAccountSid: "",
  twilioAuthToken: "",
  twilioFromNumber: "",
  metaWhatsappToken: "",
  metaWhatsappPhoneId: "",
  fcmServerKey: "",
  resendApiKey: "",
  emailFrom: "",
};

router.get("/keys", async (_, res) => {
  try {
    const db = await initDb();
    const repo = db.getRepository("AppSetting");
    const item = await repo.findOneBy({ key: CONFIG_KEY });

    if (!item) return res.json({ ...defaultSettings });

    const parsed = JSON.parse(item.value);
    return res.json({ ...defaultSettings, ...parsed });
  } catch (error) {
    console.error("settings get error:", error);
    return res.status(500).json({ error: "No se pudo obtener configuracion" });
  }
});

router.put("/keys", async (req, res) => {
  try {
    const payload = { ...defaultSettings, ...(req.body || {}) };

    const db = await initDb();
    const repo = db.getRepository("AppSetting");

    const existing = await repo.findOneBy({ key: CONFIG_KEY });
    if (existing) {
      existing.value = JSON.stringify(payload);
      await repo.save(existing);
    } else {
      await repo.save({ key: CONFIG_KEY, value: JSON.stringify(payload) });
    }

    return res.json({ ok: true, message: "Configuracion guardada" });
  } catch (error) {
    console.error("settings save error:", error);
    return res.status(500).json({ error: "No se pudo guardar configuracion" });
  }
});

module.exports = router;
