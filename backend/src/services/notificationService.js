function requireSetting(settings, key, label) {
  const value = settings?.[key] || process.env[key];
  if (!value) throw new Error(`Configura ${label} antes de enviar`);
  return value;
}

function normalizePhone(phone) {
  if (!phone) return "";
  return String(phone).replace(/[^\d+]/g, "");
}

function normalizeWhatsappAddress(value) {
  if (!value) return "";
  const cleaned = String(value).trim();
  return cleaned.startsWith("whatsapp:") ? cleaned : `whatsapp:${normalizePhone(cleaned)}`;
}

async function readProviderError(response) {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text);
    return parsed.errors?.[0]?.message || parsed.error?.message || parsed.message || text;
  } catch {
    return text || response.statusText;
  }
}

async function assertJsonOk(response, provider) {
  if (response.ok) return response.json().catch(() => ({}));
  const detail = await readProviderError(response);
  throw new Error(`${provider} respondio ${response.status}: ${detail}`);
}

async function assertAccepted(response, provider) {
  if (response.ok) return {};
  const detail = await readProviderError(response);
  throw new Error(`${provider} respondio ${response.status}: ${detail}`);
}

async function createTwilioMessage({ to, body, settings, from, messagingServiceSid }) {
  const sid = requireSetting(settings, "twilioAccountSid", "Twilio Account SID");
  const token = requireSetting(settings, "twilioAuthToken", "Twilio Auth Token");
  if (!from && !messagingServiceSid) throw new Error("Configura un remitente Twilio o Messaging Service SID");

  const params = new URLSearchParams({ To: to, Body: body });
  if (messagingServiceSid) params.set("MessagingServiceSid", messagingServiceSid);
  else params.set("From", from);

  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params,
  });

  return assertJsonOk(response, "Twilio Programmable Messaging");
}

async function sendWhatsApp({ phone, message, settings }) {
  const to = normalizeWhatsappAddress(phone);
  if (!to || to === "whatsapp:") throw new Error("Telefono faltante para WhatsApp");

  const from = settings.twilioWhatsappFrom ? normalizeWhatsappAddress(settings.twilioWhatsappFrom) : "";
  const data = await createTwilioMessage({
    to,
    body: message,
    settings,
    from,
    messagingServiceSid: settings.twilioMessagingServiceSid,
  });

  return { provider: "twilio-whatsapp", status: data.status || "queued", to, providerId: data.sid };
}

async function sendSMS({ phone, message, settings }) {
  const to = normalizePhone(phone);
  if (!to) throw new Error("Telefono faltante para SMS");

  const from = settings.twilioFromNumber || "";
  const data = await createTwilioMessage({
    to,
    body: message,
    settings,
    from,
    messagingServiceSid: settings.twilioMessagingServiceSid,
  });

  return { provider: "twilio-sms", status: data.status || "queued", to, providerId: data.sid };
}

async function sendEmail({ email, message, settings }) {
  if (!email) throw new Error("Email faltante");
  const apiKey = requireSetting(settings, "sendgridApiKey", "Twilio SendGrid API Key");
  const from = requireSetting(settings, "emailFrom", "Email From verificado en SendGrid");

  const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email }] }],
      from: { email: from },
      subject: settings.emailSubject || "Notificacion Motoclick",
      content: [{ type: "text/plain", value: message }],
    }),
  });

  await assertAccepted(response, "Twilio SendGrid");
  return { provider: "twilio-sendgrid", status: "accepted", to: email };
}

module.exports = { sendWhatsApp, sendSMS, sendEmail };
