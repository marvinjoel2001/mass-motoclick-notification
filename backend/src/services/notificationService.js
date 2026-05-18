const randomDelay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

async function sendWhatsApp({ phone, message }) {
  await randomDelay();
  if (!phone) throw new Error("Telefono faltante para WhatsApp");
  return { provider: "meta/twilio", status: "sent", to: phone, message };
}

async function sendSMS({ phone, message }) {
  await randomDelay();
  if (!phone) throw new Error("Telefono faltante para SMS");
  return { provider: "twilio", status: "sent", to: phone, message };
}

async function sendPush({ pushToken, message }) {
  await randomDelay();
  if (!pushToken) throw new Error("Push token faltante");
  return { provider: "fcm", status: "sent", to: pushToken, message };
}

async function sendEmail({ email, message }) {
  await randomDelay();
  if (!email) throw new Error("Email faltante");
  return { provider: "resend", status: "sent", to: email, message };
}

module.exports = { sendWhatsApp, sendSMS, sendPush, sendEmail };
