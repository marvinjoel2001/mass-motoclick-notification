const express = require("express");
const { initDb, createId } = require("../models/db");
const { requireAuth } = require("../middleware/auth");
const { notificationQueue } = require("../queues/notificationQueue");
const { interpolateMessage } = require("../services/templateService");

const router = express.Router();

router.post("/send-notifications", requireAuth, async (req, res) => {
  try {
    const { drivers, message, channels } = req.body;
    if (!Array.isArray(drivers) || drivers.length === 0) return res.status(400).json({ error: "drivers invalido" });
    if (!message || typeof message !== "string") return res.status(400).json({ error: "message requerido" });
    if (!Array.isArray(channels) || channels.length === 0) return res.status(400).json({ error: "channels requerido" });
    const allowedChannels = new Set(["whatsapp", "sms", "email"]);
    const unsupported = channels.filter((channel) => !allowedChannels.has(channel));
    if (unsupported.length) return res.status(400).json({ error: `Canales no soportados con Twilio: ${unsupported.join(", ")}` });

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
          channel,
          message: personalizedMessage,
          status: "pending",
          attempts: 0,
        });

        await notificationQueue.add("sendNotification", { campaignId, dbJobId, channel, driver, message: personalizedMessage, userId: req.user.id });
      }
    }

    return res.status(202).json({ ok: true, campaignId: campaign.id, totalJobs: campaign.total });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error interno" });
  }
});

router.get("/campaigns", requireAuth, async (req, res) => {
  try {
    const db = await initDb();
    const campaignRepo = db.getRepository("Campaign");
    const campaigns = await campaignRepo.find({ order: { createdAt: "DESC" } });
    return res.json(campaigns.map(c => ({
      ...c,
      channels: JSON.parse(c.channels || "[]"),
    })));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error interno" });
  }
});

router.get("/campaigns/:id", requireAuth, async (req, res) => {
  try {
    const db = await initDb();
    const campaignRepo = db.getRepository("Campaign");
    const jobRepo = db.getRepository("NotificationJob");
    const campaign = await campaignRepo.findOneBy({ id: req.params.id });
    if (!campaign) return res.status(404).json({ error: "Campaña no encontrada" });
    const jobs = await jobRepo.find({ where: { campaignId: req.params.id }, order: { createdAt: "DESC" } });
    return res.json({
      ...campaign,
      channels: JSON.parse(campaign.channels || "[]"),
      jobs,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error interno" });
  }
});

router.get("/stats", requireAuth, async (req, res) => {
  try {
    const db = await initDb();
    const campaignRepo = db.getRepository("Campaign");
    const jobRepo = db.getRepository("NotificationJob");
    const campaigns = await campaignRepo.find();
    const jobs = await jobRepo.find();
    const totalDrivers = new Set(jobs.map(j => j.driverName)).size;
    const totalSent = jobs.filter(j => j.status === "completed").length;
    const totalFailed = jobs.filter(j => j.status === "failed").length;
    const totalJobs = jobs.length;
    const successRate = totalJobs > 0 ? ((totalSent / totalJobs) * 100).toFixed(1) : 0;
    return res.json({
      totalDrivers,
      totalSent,
      totalFailed,
      totalJobs,
      successRate: parseFloat(successRate),
      totalCampaigns: campaigns.length,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error interno" });
  }
});

router.get("/drivers", requireAuth, async (req, res) => {
  try {
    const db = await initDb();
    const jobRepo = db.getRepository("NotificationJob");
    const jobs = await jobRepo.find({ order: { createdAt: "DESC" } });
    const driversMap = new Map();
    for (const job of jobs) {
      if (!driversMap.has(job.driverName)) {
        driversMap.set(job.driverName, {
          name: job.driverName,
          phone: job.phone,
          email: job.email,
          lastMessage: job.message,
          lastChannel: job.channel,
          lastStatus: job.status,
          messagesCount: 1,
        });
      } else {
        const driver = driversMap.get(job.driverName);
        driver.messagesCount += 1;
      }
    }
    return res.json(Array.from(driversMap.values()));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error interno" });
  }
});

module.exports = router;
