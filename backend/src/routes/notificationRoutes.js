const express = require("express");
const { initDb, createId } = require("../models/db");
const { notificationQueue } = require("../queues/notificationQueue");
const { interpolateMessage } = require("../services/templateService");

const router = express.Router();

router.post("/send-notifications", async (req, res) => {
  try {
    const { drivers, message, channels } = req.body;
    if (!Array.isArray(drivers) || drivers.length === 0) return res.status(400).json({ error: "drivers invalido" });
    if (!message || typeof message !== "string") return res.status(400).json({ error: "message requerido" });
    if (!Array.isArray(channels) || channels.length === 0) return res.status(400).json({ error: "channels requerido" });

    const db = await initDb();
    const campaignRepo = db.getRepository("Campaign");
    const jobRepo = db.getRepository("NotificationJob");

    const campaignId = createId("cmp");
    const campaign = await campaignRepo.save({
      id: campaignId,
      message,
      channels: JSON.stringify(channels),
      total: drivers.length * channels.length,
      status: "queued",
      completed: 0,
      failed: 0,
    });

    for (const driver of drivers) {
      const personalizedMessage = interpolateMessage(message, driver);
      for (const channel of channels) {
        const dbJobId = createId("job");
        await jobRepo.save({
          id: dbJobId,
          campaignId,
          driverName: driver.nombre || "Sin nombre",
          phone: driver.telefono || null,
          email: driver.email || null,
          pushToken: driver.pushToken || null,
          channel,
          message: personalizedMessage,
          status: "pending",
          attempts: 0,
        });

        await notificationQueue.add("sendNotification", { campaignId, dbJobId, channel, driver, message: personalizedMessage });
      }
    }

    return res.status(202).json({ ok: true, campaignId: campaign.id, totalJobs: campaign.total });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error interno" });
  }
});

module.exports = router;
