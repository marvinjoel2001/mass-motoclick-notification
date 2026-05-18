const { Queue } = require("bullmq");
const { redis } = require("../config/redis");

const notificationQueue = new Queue("notificationQueue", {
  connection: redis,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 1000,
    },
    removeOnComplete: true,
    removeOnFail: false,
  },
});

module.exports = { notificationQueue };
