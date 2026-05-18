"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { io } from "socket.io-client";
import { DriverRow, replaceTemplate, requiredColumns } from "../lib/template";

const channelOptions = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "sms", label: "SMS" },
  { key: "push", label: "Push" },
  { key: "email", label: "Email" },
] as const;

const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:4000";

type ProgressState = {
  total: number;
  completed: number;
  failed: number;
  pending: number;
  percent: number;
};

type SettingsForm = {
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioFromNumber: string;
  metaWhatsappToken: string;
  metaWhatsappPhoneId: string;
  fcmServerKey: string;
  resendApiKey: string;
  emailFrom: string;
};

const initialProgress: ProgressState = {
  total: 0,
  completed: 0,
  failed: 0,
  pending: 0,
  percent: 0,
};

const emptySettings: SettingsForm = {
  twilioAccountSid: "",
  twilioAuthToken: "",
  twilioFromNumber: "",
  metaWhatsappToken: "",
  metaWhatsappPhoneId: "",
  fcmServerKey: "",
  resendApiKey: "",
  emailFrom: "",
};

export default function Page() {
  const [activeTab, setActiveTab] = useState<"overview" | "configuracion">("overview");
  const [fileName, setFileName] = useState<string>("");
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [detectedColumns, setDetectedColumns] = useState<string[]>([]);
  const [validationError, setValidationError] = useState<string>("");
  const [channels, setChannels] = useState<string[]>(["whatsapp"]);
  const [message, setMessage] = useState<string>("Hola {{nombre}}, tienes una notificacion nueva.");
  const [campaignId, setCampaignId] = useState<string>("");
  const [progress, setProgress] = useState<ProgressState>(initialProgress);
  const [settings, setSettings] = useState<SettingsForm>(emptySettings);
  const [settingsMessage, setSettingsMessage] = useState<string>("");

  const preview = useMemo(() => replaceTemplate(message, drivers[0]), [message, drivers]);

  useEffect(() => {
    if (activeTab === "configuracion") {
      void loadSettings();
    }
  }, [activeTab]);

  function toggleChannel(channel: string) {
    setChannels((prev) => {
      if (prev.includes(channel)) return prev.filter((c) => c !== channel);
      return [...prev, channel];
    });
  }

  function normalizeKey(key: string) {
    return key.trim().toLowerCase();
  }

  function handleFile(file: File) {
    setValidationError("");

    const reader = new FileReader();
    reader.onload = (evt) => {
      const data = evt.target?.result;
      if (!data) return;

      const workbook = XLSX.read(data, { type: "binary" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });

      if (!json.length) {
        setValidationError("El archivo no contiene filas");
        return;
      }

      const first = Object.keys(json[0]);
      const normalizedMap = new Map<string, string>();
      for (const key of first) normalizedMap.set(normalizeKey(key), key);

      const missing = requiredColumns.filter((col) => !normalizedMap.has(normalizeKey(col)));
      if (missing.length) {
        setValidationError(`Faltan columnas requeridas: ${missing.join(", ")}`);
        return;
      }

      const mappedRows: DriverRow[] = json.map((row) => ({
        telefono: String(row[normalizedMap.get("telefono") as string] || ""),
        email: String(row[normalizedMap.get("email") as string] || ""),
        pushToken: String(row[normalizedMap.get("pushtoken") as string] || ""),
        nombre: String(row[normalizedMap.get("nombre") as string] || ""),
      }));

      setDrivers(mappedRows);
      setDetectedColumns(requiredColumns);
      setFileName(file.name);
      setProgress(initialProgress);
      setCampaignId("");
    };

    reader.readAsBinaryString(file);
  }

  async function handleSend() {
    if (!drivers.length || !channels.length || !message.trim()) return;

    const response = await fetch(`${apiUrl}/api/send-notifications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ drivers, channels, message }),
    });

    if (!response.ok) {
      setValidationError("No se pudo encolar la campaña");
      return;
    }

    const data = await response.json();
    setCampaignId(data.campaignId);

    const socket = io(socketUrl, { transports: ["websocket"] });
    socket.on("connect", () => {
      socket.emit("joinCampaign", { campaignId: data.campaignId });
    });

    socket.on("campaignProgress", (payload: ProgressState) => {
      setProgress(payload);
    });
  }

  async function loadSettings() {
    setSettingsMessage("");
    try {
      const response = await fetch(`${apiUrl}/api/settings/keys`);
      if (!response.ok) throw new Error();
      const data = (await response.json()) as SettingsForm;
      setSettings(data);
    } catch {
      setSettingsMessage("No se pudo cargar la configuracion");
    }
  }

  async function saveSettings() {
    setSettingsMessage("");
    try {
      const response = await fetch(`${apiUrl}/api/settings/keys`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });

      if (!response.ok) throw new Error();
      setSettingsMessage("Configuracion guardada correctamente");
    } catch {
      setSettingsMessage("Error al guardar configuracion");
    }
  }

  return (
    <main className="min-h-screen bg-[#eef0ff]">
      <header className="sticky top-0 z-20 border-b border-border bg-white px-8 py-4">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between">
          <h1 className="font-heading text-3xl font-bold text-primary">NotifDrive</h1>
          <nav className="flex gap-3">
            <button
              onClick={() => setActiveTab("overview")}
              className={`rounded-lg px-4 py-2 text-sm font-semibold ${activeTab === "overview" ? "bg-primary text-white" : "bg-[#eef0ff] text-subtle"}`}
            >
              Overview
            </button>
            <button
              onClick={() => setActiveTab("configuracion")}
              className={`rounded-lg px-4 py-2 text-sm font-semibold ${activeTab === "configuracion" ? "bg-primary text-white" : "bg-[#eef0ff] text-subtle"}`}
            >
              Configuracion
            </button>
          </nav>
        </div>
      </header>

      {activeTab === "overview" ? (
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-6 py-8 lg:grid-cols-12">
          <section className="lg:col-span-3 space-y-4">
            <h2 className="font-heading text-4xl md:text-3xl font-semibold">Carga de Datos</h2>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-white p-8 text-center">
              <input
                type="file"
                className="hidden"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              />
              <p className="text-lg font-semibold">Arrastrar Excel aqui</p>
              <p className="text-sm text-subtle">Soporta .xlsx, .csv</p>
            </label>

            <div className="rounded-xl border border-border bg-white p-4">
              <p className="font-semibold">{fileName || "Sin archivo"}</p>
              <p className="text-sm text-subtle">{drivers.length} conductores</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {detectedColumns.map((col) => (
                  <span key={col} className="rounded-full bg-muted px-3 py-1 text-sm text-primary">
                    {col}
                  </span>
                ))}
              </div>
            </div>

            {validationError ? <p className="rounded-xl bg-red-50 p-3 text-sm text-danger">{validationError}</p> : null}
          </section>

          <section className="lg:col-span-6 space-y-4">
            <h2 className="font-heading text-3xl font-semibold">Composicion del Mensaje</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {channelOptions.map((c) => {
                const active = channels.includes(c.key);
                return (
                  <button
                    key={c.key}
                    onClick={() => toggleChannel(c.key)}
                    className={`rounded-xl border p-4 text-center ${active ? "border-primary bg-primary text-white" : "border-border bg-white"}`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>

            <div className="overflow-hidden rounded-xl border border-border bg-white">
              <div className="border-b border-border bg-[#f4f6ff] p-3">
                <button
                  className="rounded-md border border-border bg-white px-2 py-1 text-sm"
                  onClick={() => setMessage((m) => `${m} {{nombre}}`)}
                >
                  {"{{nombre}}"}
                </button>
              </div>
              <textarea
                className="min-h-44 w-full resize-none p-4 outline-none"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>

            <div className="rounded-xl border border-border bg-white p-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-subtle">Vista previa</p>
              <p>{preview}</p>
            </div>
          </section>

          <section className="lg:col-span-3 space-y-4">
            <h2 className="font-heading text-3xl font-semibold">Estado y Envio</h2>
            <div className="rounded-xl border border-border bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span>Destinatarios</span>
                <strong>{drivers.length}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span>Canales</span>
                <strong>{channels.join(", ") || "-"}</strong>
              </div>
              <button className="w-full rounded-xl bg-primary py-3 font-semibold text-white" onClick={handleSend}>
                Enviar Notificaciones Ahora
              </button>
              {campaignId ? <p className="text-xs text-subtle">Campaign ID: {campaignId}</p> : null}
            </div>

            <div className="rounded-xl border border-border bg-white p-4">
              <p className="mb-2 font-semibold">Monitor de Progreso</p>
              <div className="mb-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary" style={{ width: `${progress.percent}%` }} />
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>Total: {progress.total}</div>
                <div>Completado: {progress.completed}</div>
                <div>Fallidos: {progress.failed}</div>
                <div>Pendientes: {progress.pending}</div>
              </div>
            </div>
          </section>
        </div>
      ) : (
        <section className="mx-auto max-w-[980px] px-6 py-8">
          <div className="rounded-2xl border border-border bg-white p-6">
            <h2 className="font-heading text-3xl font-semibold">Configuracion de API Keys</h2>
            <p className="mt-2 text-sm text-subtle">Guarda las credenciales para que cada canal funcione desde la plataforma.</p>

            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
              <input className="rounded-lg border border-border p-3" placeholder="Twilio Account SID" value={settings.twilioAccountSid} onChange={(e) => setSettings((s) => ({ ...s, twilioAccountSid: e.target.value }))} />
              <input className="rounded-lg border border-border p-3" placeholder="Twilio Auth Token" value={settings.twilioAuthToken} onChange={(e) => setSettings((s) => ({ ...s, twilioAuthToken: e.target.value }))} />
              <input className="rounded-lg border border-border p-3" placeholder="Twilio From Number" value={settings.twilioFromNumber} onChange={(e) => setSettings((s) => ({ ...s, twilioFromNumber: e.target.value }))} />
              <input className="rounded-lg border border-border p-3" placeholder="Meta WhatsApp Token" value={settings.metaWhatsappToken} onChange={(e) => setSettings((s) => ({ ...s, metaWhatsappToken: e.target.value }))} />
              <input className="rounded-lg border border-border p-3" placeholder="Meta WhatsApp Phone ID" value={settings.metaWhatsappPhoneId} onChange={(e) => setSettings((s) => ({ ...s, metaWhatsappPhoneId: e.target.value }))} />
              <input className="rounded-lg border border-border p-3" placeholder="FCM Server Key" value={settings.fcmServerKey} onChange={(e) => setSettings((s) => ({ ...s, fcmServerKey: e.target.value }))} />
              <input className="rounded-lg border border-border p-3" placeholder="Resend API Key" value={settings.resendApiKey} onChange={(e) => setSettings((s) => ({ ...s, resendApiKey: e.target.value }))} />
              <input className="rounded-lg border border-border p-3" placeholder="Email From" value={settings.emailFrom} onChange={(e) => setSettings((s) => ({ ...s, emailFrom: e.target.value }))} />
            </div>

            <div className="mt-6 flex gap-3">
              <button onClick={loadSettings} className="rounded-lg border border-border bg-[#eef0ff] px-4 py-2 font-semibold">Recargar</button>
              <button onClick={saveSettings} className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Guardar Configuracion</button>
            </div>

            {settingsMessage ? <p className="mt-4 text-sm text-subtle">{settingsMessage}</p> : null}
          </div>
        </section>
      )}
    </main>
  );
}

