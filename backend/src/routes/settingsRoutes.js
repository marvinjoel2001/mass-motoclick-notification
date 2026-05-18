const express = require("express");
const { requireAuth } = require("../middleware/auth");
const { defaultSettings, getUserSettings, saveUserSettings } = require("../services/settingsService");

const router = express.Router();

router.get("/keys", requireAuth, async (req, res) => {
  try {
    const settings = await getUserSettings(req.user.id);
    return res.json({ ...defaultSettings, ...settings });
  } catch (error) {
    console.error("settings get error:", error);
    return res.status(500).json({ error: "No se pudo obtener configuracion" });
  }
});

router.put("/keys", requireAuth, async (req, res) => {
  try {
    await saveUserSettings(req.user.id, req.body);
    return res.json({ ok: true, message: "Configuracion guardada" });
  } catch (error) {
    console.error("settings save error:", error);
    return res.status(500).json({ error: "No se pudo guardar configuracion" });
  }
});

module.exports = router;
