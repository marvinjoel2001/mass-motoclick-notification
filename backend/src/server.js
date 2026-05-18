require("dotenv").config();
const express = require("express");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");
const { QueueEvents, Queue } = require("bullmq");

const { redis } = require("./config/redis");
const { initDb } = require("./models/db");
const notificationRoutes = require("./routes/notificationRoutes");
const settingsRoutes = require("./routes/settingsRoutes");
const authRoutes = require("./routes/authRoutes");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: process.env.FRONTEND_URL || "http://localhost:3000", methods: ["GET", "POST"] },
});

app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:3000" }));
app.use(express.json({ limit: "10mb" }));
app.get("/health", (_, res) => res.json({ ok: true }));
app.use("/api/auth", authRoutes);
app.use("/api", notificationRoutes);
app.use("/api/settings", settingsRoutes);

io.on("connection", (socket) => {
  socket.on("joinCampaign", async ({ campaignId }) => {
    const db = await initDb();
    const repo = db.getRepository("Campaign");
    const campaign = await repo.findOneBy({ id: campaignId });
    if (!campaign) return;
    socket.join(campaignId);
    const done = campaign.completed + campaign.failed;
    socket.emit("campaignProgress", {
      campaignId,
      total: campaign.total,
      completed: campaign.completed,
      failed: campaign.failed,
      pending: Math.max(campaign.total - done, 0),
      percent: campaign.total === 0 ? 0 : Math.round((done / campaign.total) * 100),
    });
  });
});

const queue = new Queue("notificationQueue", { connection: redis });
const queueEvents = new QueueEvents("notificationQueue", { connection: redis });

async function broadcastProgress(campaignId, eventType) {
  if (!campaignId) return;
  const db = await initDb();
  const repo = db.getRepository("Campaign");
  const campaign = await repo.findOneBy({ id: campaignId });
  if (!campaign) return;

  if (eventType === "completed") campaign.completed += 1;
  if (eventType === "failed") campaign.failed += 1;
  await repo.save(campaign);

  const done = campaign.completed + campaign.failed;
  io.to(campaignId).emit("campaignProgress", {
    campaignId,
    total: campaign.total,
    completed: campaign.completed,
    failed: campaign.failed,
    pending: Math.max(campaign.total - done, 0),
    percent: campaign.total === 0 ? 0 : Math.round((done / campaign.total) * 100),
  });
}

queueEvents.on("completed", async ({ jobId }) => {
  const job = await queue.getJob(jobId);
  await broadcastProgress(job?.data?.campaignId, "completed");
});

queueEvents.on("failed", async ({ jobId }) => {
  const job = await queue.getJob(jobId);
  await broadcastProgress(job?.data?.campaignId, "failed");
});

(async () => {
  try {
    await initDb();
    const port = Number(process.env.PORT || 4000);
    server.listen(port, '0.0.0.0', () => console.log(`Backend en http://0.0.0.0:${port}`));
  } catch (error) {
    console.error("No se pudo iniciar backend:", error);
    process.exit(1);
  }
})();
