const { Worker } = require("bullmq");
require("dotenv").config();

const { redis } = require("../config/redis");
const { initDb } = require("../models/db");
const { sendWhatsApp, sendSMS, sendPush, sendEmail } = require("../services/notificationService");

const worker = new Worker(
  "notificationQueue",
  async (job) => {
    const { channel, driver, message, dbJobId } = job.data;
    const db = await initDb();
    const repo = db.getRepository("NotificationJob");

    await repo.update({ id: dbJobId }, { status: "processing", attempts: job.attemptsMade + 1 });

    if (Math.random() < 0.08) throw new Error("Fallo simulado para reintentos");

    if (channel === "whatsapp") await sendWhatsApp({ phone: driver.telefono, message });
    else if (channel === "sms") await sendSMS({ phone: driver.telefono, message });
    else if (channel === "push") await sendPush({ pushToken: driver.pushToken, message });
    else if (channel === "email") await sendEmail({ email: driver.email, message });
    else throw new Error(`Canal no soportado: ${channel}`);

    await repo.update({ id: dbJobId }, { status: "completed" });
    return { ok: true, campaignId: job.data.campaignId };
  },
  { connection: redis, concurrency: 10 }
);

worker.on("failed", async (job, err) => {
  if (!job?.data?.dbJobId) return;
  const db = await initDb();
  const repo = db.getRepository("NotificationJob");
  await repo.update({ id: job.data.dbJobId }, { status: "failed", error: err.message });
});

console.log("Worker de notificaciones iniciado...");
