"use client";

import { type DragEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { io } from "socket.io-client";
import { DriverRow, replaceTemplate, requiredColumns } from "../lib/template";
import "./animations.css";

const channelOptions = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "sms", label: "SMS" },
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
  twilioWhatsappFrom: string;
  twilioMessagingServiceSid: string;
  sendgridApiKey: string;
  emailFrom: string;
  emailSubject: string;
};

type AuthUser = {
  id: string;
  username: string;
  role: string;
};

type FieldInfo = {
  key: keyof SettingsForm;
  label: string;
  placeholder: string;
  description: string;
  use: string;
  links: Array<{ label: string; href: string }>;
  multiline?: boolean;
};

type ViewKey = "overview" | "campaigns" | "drivers" | "configuracion";
type IconName = "dashboard" | "campaigns" | "drivers" | "settings" | "truck" | "users" | "send" | "trend" | "alert" | "bell" | "phone" | "video" | "menu" | "attach" | "camera" | "mic" | "help" | "close" | "arrow-right";

type TourStep = {
  id: string;
  target: string;
  title: string;
  description: string;
  position: "top" | "bottom" | "left" | "right";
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
  twilioWhatsappFrom: "",
  twilioMessagingServiceSid: "",
  sendgridApiKey: "",
  emailFrom: "",
  emailSubject: "Notificacion Motoclick",
};

const navItems: Array<{ key: ViewKey; label: string; icon: IconName }> = [
  { key: "overview", label: "Dashboard", icon: "dashboard" },
  { key: "campaigns", label: "Campaigns", icon: "campaigns" },
  { key: "drivers", label: "Drivers", icon: "drivers" },
  { key: "configuracion", label: "Settings", icon: "settings" },
];

// Pasos del tour guiado
const tourSteps: TourStep[] = [
  {
    id: "welcome",
    target: "dashboard-header",
    title: "Bienvenido a NotifDrive",
    description: "Este es tu panel principal. Aquí podrás enviar notificaciones masivas por WhatsApp, SMS y Email a tus conductores. Te guiaré paso a paso.",
    position: "bottom",
  },
  {
    id: "stats",
    target: "stats-section",
    title: "Estadísticas en Tiempo Real",
    description: "Aquí ves el resumen de tus envíos: Total de conductores registrados, mensajes enviados exitosamente, tasa de éxito y fallidos. Se actualiza automáticamente.",
    position: "bottom",
  },
  {
    id: "upload",
    target: "upload-section",
    title: "Subir Excel con Conductores",
    description: "Este es el paso 1: Arrastra o selecciona tu archivo Excel. Debe tener columnas: telefono, email y nombre. También puedes descargar una plantilla de ejemplo.",
    position: "right",
  },
  {
    id: "channels",
    target: "channels-section",
    title: "Seleccionar Canales de Envío",
    description: "Paso 2: Elige por qué medios quieres enviar: WhatsApp, SMS o Email. Puedes seleccionar varios al mismo tiempo.",
    position: "left",
  },
  {
    id: "message",
    target: "message-section",
    title: "Componer tu Mensaje",
    description: "Paso 3: Escribe tu mensaje aquí. Usa los botones {{nombre}}, {{telefono}}, {{email}} para personalizar automáticamente con los datos de cada conductor.",
    position: "right",
  },
  {
    id: "preview",
    target: "preview-section",
    title: "Vista Previa del Mensaje",
    description: "Así verán el mensaje los conductores en sus teléfonos. Verifica que se vea bien antes de enviar.",
    position: "left",
  },
  {
    id: "send",
    target: "send-section",
    title: "Enviar Notificaciones",
    description: "Paso final: Haz clic aquí para iniciar el envío masivo. Verás el progreso en tiempo real y podrás ver el historial de cada mensaje enviado.",
    position: "top",
  },
  {
    id: "campaigns-tab",
    target: "nav-campaigns",
    title: "Historial de Campañas",
    description: "En esta pestaña puedes ver todas las campañas que has enviado, revisar el estado de cada una y cuántos mensajes se entregaron exitosamente.",
    position: "right",
  },
  {
    id: "drivers-tab",
    target: "nav-drivers",
    title: "Lista de Conductores",
    description: "Aquí ves todos los conductores que han recibido mensajes, sus datos de contacto y cuántas notificaciones les has enviado.",
    position: "right",
  },
  {
    id: "settings-tab",
    target: "nav-settings",
    title: "Configuración",
    description: "Por último, aquí configuras tus credenciales de Twilio (para WhatsApp/SMS) y SendGrid (para Email). Ya te expliqué cada campo anteriormente.",
    position: "right",
  },
];

const tokens = ["{{nombre}}", "{{telefono}}", "{{email}}"];

const settingsFields: FieldInfo[] = [
  // --- OBLIGATORIOS PARA SMS Y WHATSAPP ---
  {
    key: "twilioAccountSid",
    label: "Twilio Account SID",
    placeholder: "ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    description: "📱💬 OBLIGATORIO para SMS y WhatsApp. Identificador unico de tu cuenta Twilio.",
    use: "Lo encuentras en Twilio Console > Account Info. Es como el 'usuario' de tu cuenta Twilio. Sin esto NO puedes enviar mensajes.",
    links: [{ label: "Twilio Console", href: "https://console.twilio.com/" }],
  },
  {
    key: "twilioAuthToken",
    label: "Twilio Auth Token",
    placeholder: "Auth Token de Twilio",
    description: "📱💬 OBLIGATORIO para SMS y WhatsApp. Token secreto de autenticacion.",
    use: "Es como la 'contraseña' de tu cuenta. Junto con Account SID permite enviar mensajes. NUNCA lo compartas.",
    links: [{ label: "Twilio Console", href: "https://console.twilio.com/" }],
  },
  // --- PARA SMS (una de estas dos opciones) ---
  {
    key: "twilioFromNumber",
    label: "Numero de Telefono Twilio (SMS)",
    placeholder: "+15551234567",
    description: "📱 OBLIGATORIO para SMS si no usas Messaging Service. Numero comprado en Twilio.",
    use: "Es el numero del que saldran los SMS. Debes comprarlo en Twilio > Phone Numbers > Manage > Buy a number. Formato internacional: +[pais][numero].",
    links: [{ label: "Comprar numeros", href: "https://www.twilio.com/console/phone-numbers/search" }],
  },
  // --- PARA WHATSAPP ---
  {
    key: "twilioWhatsappFrom",
    label: "Numero de WhatsApp Sandbox/Produccion",
    placeholder: "whatsapp:+14155238886",
    description: "💬 OBLIGATORIO para WhatsApp. El numero Sandbox gratis o tu numero aprobado.",
    use: "Sandbox: es el numero de prueba que Twilio da gratis. En produccion: necesitas tu propio numero de WhatsApp Business aprobado. SIEMPRE escribir como 'whatsapp:+[numero]'.",
    links: [{ label: "Configurar WhatsApp Sandbox", href: "https://console.twilio.com/us1/develop/sandbox" }],
  },
  // --- OPCIONAL: Servicio de mensajeria (alternativa al numero SMS) ---
  {
    key: "twilioMessagingServiceSid",
    label: "Messaging Service SID (Opcional)",
    placeholder: "MGxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    description: "⚙️ OPCIONAL. Usar en lugar de 'Numero de Telefono' para SMS masivos.",
    use: "Si tienes varios numeros de telefono, un Messaging Service distribuye la carga automaticamente. Si lo configuras, NO necesitas el 'Numero de Telefono' arriba.",
    links: [{ label: "Crear Messaging Service", href: "https://console.twilio.com/us1/develop/messaging/services" }],
  },
  // --- OBLIGATORIOS PARA CORREO ---
  {
    key: "sendgridApiKey",
    label: "SendGrid API Key",
    placeholder: "SG.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
    description: "📧 OBLIGATORIO para enviar correos. API key con permiso de 'Mail Send'.",
    use: "Twilio adquirio SendGrid para enviar emails. Crea una API key en SendGrid Dashboard > Settings > API Keys. Necesita permiso 'Full Access' o 'Restricted Access' con Mail Send.",
    links: [{ label: "Crear API Key en SendGrid", href: "https://app.sendgrid.com/settings/api_keys" }],
  },
  {
    key: "emailFrom",
    label: "Correo Remitente Verificado",
    placeholder: "notificaciones@tudominio.com",
    description: "📧 OBLIGATORIO para correos. Email que aparecera como 'De:' y debe estar verificado.",
    use: "Debes verificar este correo en SendGrid primero. Puedes usar 'Single Sender Verification' para pruebas, o 'Domain Authentication' para produccion. SI no esta verificado, los correos seran rechazados.",
    links: [{ label: "Verificar remitente", href: "https://app.sendgrid.com/settings/sender_auth/senders" }],
  },
  // --- OPCIONAL: Asunto del correo ---
  {
    key: "emailSubject",
    label: "Asunto del Correo (Opcional)",
    placeholder: "Notificacion Motoclick",
    description: "📧 OPCIONAL. El titulo que vera el destinatario en su bandeja.",
    use: "Si no pones nada, usara 'Notificacion' por defecto. Te recomiendo algo como 'Actualizacion de tu pedido' o 'Notificacion importante' para que no vaya a spam.",
    links: [{ label: "Mejores practicas", href: "https://www.twilio.com/docs/sendgrid/ui/sending-email/best-practices" }],
  },
];

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function Icon({ name, className = "h-6 w-6" }: { name: IconName; className?: string }) {
  const common = {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (name === "dashboard") {
    return (
      <svg {...common}>
        <path d="M4 10.5 12 4l8 6.5" />
        <path d="M6 9.5V20h4.5v-5.2h3V20H18V9.5" />
      </svg>
    );
  }

  if (name === "campaigns") {
    return (
      <svg {...common}>
        <path d="M4 13V8.5l12-3.2v13.4L4 15.5V13Z" />
        <path d="M16 9.2h2.5a2 2 0 0 1 0 4H16" />
        <path d="m7.3 16 .7 4h3l-.9-3.2" />
      </svg>
    );
  }

  if (name === "drivers") {
    return (
      <svg {...common}>
        <path d="M16 21v-1.6a4.4 4.4 0 0 0-8.8 0V21" />
        <circle cx="11.6" cy="8.2" r="3.2" />
        <path d="M18.2 17.8a3.8 3.8 0 0 0-2.5-3.2" />
        <path d="M16.7 5.6a2.9 2.9 0 0 1 0 5.3" />
      </svg>
    );
  }

  if (name === "settings") {
    return (
      <svg {...common}>
        <path d="M12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z" />
        <path d="M19.2 13.4a7 7 0 0 0 0-2.8l2-1.5-2-3.4-2.4 1a8 8 0 0 0-2.5-1.4L14 2.8h-4l-.3 2.5a8 8 0 0 0-2.5 1.4l-2.4-1-2 3.4 2 1.5a7 7 0 0 0 0 2.8l-2 1.5 2 3.4 2.4-1a8 8 0 0 0 2.5 1.4l.3 2.5h4l.3-2.5a8 8 0 0 0 2.5-1.4l2.4 1 2-3.4-2-1.5Z" />
      </svg>
    );
  }

  if (name === "truck") {
    return (
      <svg {...common}>
        <path d="M3 8h11v8H3z" />
        <path d="M14 11h3.6L21 14.2V16h-7" />
        <circle cx="7" cy="17.5" r="1.7" />
        <circle cx="17.5" cy="17.5" r="1.7" />
        <path d="M6 5.5h6" />
        <path d="M2 11h5" />
        <path d="M1.5 14h4" />
      </svg>
    );
  }

  if (name === "users") {
    return (
      <svg {...common}>
        <path d="M16 20v-1.7a4.3 4.3 0 0 0-8.6 0V20" />
        <circle cx="11.7" cy="8" r="3.2" />
        <path d="M20.5 20v-1.2a3.6 3.6 0 0 0-2.7-3.5" />
        <path d="M17 4.9a2.8 2.8 0 0 1 0 5.4" />
      </svg>
    );
  }

  if (name === "send") {
    return (
      <svg {...common}>
        <path d="m3.8 11.7 16.4-7.4-5.4 16.4-3.1-6.4-7.9-2.6Z" />
        <path d="m11.7 14.3 3.7-4.4" />
      </svg>
    );
  }

  if (name === "trend") {
    return (
      <svg {...common}>
        <path d="M3 16c2.2-5.4 4.3-5.5 6.2-2.2 1.5 2.6 3.2 1.7 4.5-2.6 1.4-4.8 3.5-4.3 4.5.3.5 2.3 1.4 2.2 2.8.4" />
        <path d="M21 8v3.9h-3.9" />
      </svg>
    );
  }

  if (name === "alert") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.6v5.1" />
        <path d="M12 16.5h.01" />
      </svg>
    );
  }

  if (name === "bell") {
    return (
      <svg {...common}>
        <path d="M18 8.5a6 6 0 0 0-12 0c0 7-2.4 7-2.4 7h16.8S18 15.5 18 8.5Z" />
        <path d="M10 19a2.3 2.3 0 0 0 4 0" />
      </svg>
    );
  }

  if (name === "phone") {
    return (
      <svg {...common}>
        <path d="M22 16.6v3a2 2 0 0 1-2.2 2 19.4 19.4 0 0 1-8.4-3 19 19 0 0 1-5.9-5.9 19.4 19.4 0 0 1-3-8.5A2 2 0 0 1 4.5 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.4 2.1L8.5 10a16 16 0 0 0 5.5 5.5l1.3-1.3a2 2 0 0 1 2.1-.4c1 .3 1.9.6 2.9.7a2 2 0 0 1 1.7 2.1Z" />
      </svg>
    );
  }

  if (name === "video") {
    return (
      <svg {...common}>
        <path d="M4.5 7.5h9a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z" />
        <path d="m15.5 11 5-3v8l-5-3" />
      </svg>
    );
  }

  if (name === "attach") {
    return (
      <svg {...common}>
        <path d="m21 11.5-8.9 8.9a5.2 5.2 0 0 1-7.4-7.4l9-9a3.5 3.5 0 0 1 5 5l-9.2 9.1a1.9 1.9 0 0 1-2.7-2.7l8.1-8.1" />
      </svg>
    );
  }

  if (name === "camera") {
    return (
      <svg {...common}>
        <path d="M4 8h3l1.4-2h7.2L17 8h3v11H4z" />
        <circle cx="12" cy="13.5" r="3.2" />
      </svg>
    );
  }

  if (name === "mic") {
    return (
      <svg {...common}>
        <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Z" />
        <path d="M19 10.5a7 7 0 0 1-14 0" />
        <path d="M12 17.5V21" />
      </svg>
    );
  }

  if (name === "help") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 17.5v.01" />
        <path d="M12 13.5c0-2.5 3-2 3-4.2a3 3 0 0 0-6 0" />
      </svg>
    );
  }

  if (name === "close") {
    return (
      <svg {...common}>
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </svg>
    );
  }

  if (name === "arrow-right") {
    return (
      <svg {...common}>
        <path d="M5 12h14" />
        <path d="m12 5 7 7-7 7" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h16" />
    </svg>
  );
}

function LogoMark() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid h-9 w-9 place-items-center">
        <div className="absolute inset-0 rounded-full bg-orange-500/20 blur-md" />
        <svg className="relative h-8 w-8 text-orange-400 drop-shadow-[0_0_10px_rgba(255,130,38,0.9)]" viewBox="0 0 36 36" fill="none" aria-hidden>
          <path d="M5.3 15.3 28.5 5.5c1.5-.6 3 .9 2.3 2.4L20.9 30c-.7 1.6-3 1.3-3.3-.4l-1.7-9-9.3-1.9c-1.7-.3-2.1-2.7-1.3-3.4Z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="m16.1 20.3 6.5-6.8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </div>
      <div className="text-3xl font-bold tracking-tight text-white">
        Notif<span className="text-orange-400">Drive</span>
      </div>
    </div>
  );
}

function GlassPanel({ children, className = "", id }: { children?: ReactNode; className?: string; id?: string }) {
  return (
    <div id={id} className={cx("relative overflow-hidden rounded-2xl border border-sky-200/20 bg-slate-950/[0.48] shadow-[0_0_32px_rgba(56,189,248,0.12)] backdrop-blur-xl", className)}>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-cyan-200/80 shadow-[0_0_18px_rgba(125,211,252,0.95)]" />
      <div className="pointer-events-none absolute -left-24 -top-24 h-52 w-52 rounded-full bg-sky-400/[0.16] blur-3xl" />
      <div className="pointer-events-none absolute -right-20 -bottom-28 h-52 w-52 rounded-full bg-orange-500/[0.14] blur-3xl" />
      {children && <div className="relative">{children}</div>}
    </div>
  );
}

function StatCard({ label, value, icon, accent = "blue" }: { label: string; value: string; icon: IconName; accent?: "blue" | "orange" }) {
  return (
    <GlassPanel className="min-h-[96px]">
      <div className="absolute inset-0 bg-[linear-gradient(116deg,rgba(255,255,255,0.13)_0%,rgba(255,255,255,0.04)_24%,transparent_25%)]" />
      <div className="flex items-start justify-between p-5">
        <div>
          <p className="text-sm text-slate-100/90">{label}</p>
          <p className="mt-2 text-3xl font-black tracking-tight text-white">{value}</p>
        </div>
        <div className={cx("grid h-11 w-11 place-items-center rounded-full", accent === "orange" ? "text-orange-400 drop-shadow-[0_0_12px_rgba(251,146,60,0.9)]" : "text-cyan-200 drop-shadow-[0_0_12px_rgba(125,211,252,0.9)]")}>
          <Icon name={icon} className="h-8 w-8" />
        </div>
      </div>
      <div className="absolute bottom-0 right-0 h-px w-2/3 bg-orange-400/80 shadow-[0_0_18px_rgba(251,146,60,0.95)]" />
    </GlassPanel>
  );
}

function CircuitUpload() {
  return (
    <div className="absolute inset-0 opacity-[0.45]">
      <svg className="h-full w-full" viewBox="0 0 640 360" fill="none" aria-hidden>
        <defs>
          <linearGradient id="circuitLine" x1="0" x2="1" y1="0" y2="0">
            <stop stopColor="#7dd3fc" stopOpacity=".15" />
            <stop offset=".5" stopColor="#fb923c" stopOpacity=".55" />
            <stop offset="1" stopColor="#7dd3fc" stopOpacity=".15" />
          </linearGradient>
        </defs>
        {Array.from({ length: 9 }).map((_, index) => {
          const y = 54 + index * 28;
          const left = 42 + index * 12;
          const right = 598 - index * 12;
          return (
            <g key={y}>
              <path d={`M${left} ${y}h122l30 ${index % 2 ? 24 : -24}h78`} stroke="url(#circuitLine)" strokeWidth="2" />
              <path d={`M${right} ${y}H476l-30 ${index % 2 ? -24 : 24}h-78`} stroke="url(#circuitLine)" strokeWidth="2" />
              <circle cx={left} cy={y} r="5" stroke="#fb923c" strokeOpacity=".45" strokeWidth="2" />
              <circle cx={right} cy={y} r="5" stroke="#fb923c" strokeOpacity=".45" strokeWidth="2" />
            </g>
          );
        })}
        {Array.from({ length: 7 }).map((_, index) => {
          const x = 232 + index * 30;
          return (
            <path key={x} d={`M${x} 14v48l24 24v188l-24 24v48`} stroke="url(#circuitLine)" strokeWidth="2" />
          );
        })}
      </svg>
    </div>
  );
}

function PhonePreview({ preview, id }: { preview: string; id?: string }) {
  const message = preview || "Hola {{nombre}}, tu pedido para {{ruta}} esta en camino. Sigue el envio aqui.";

  return (
    <div id={id} className="relative mx-auto w-full max-w-[278px]">
      <div className="absolute -inset-8 rounded-[3rem] bg-sky-500/30 blur-3xl" />
      <div className="relative rounded-[2.7rem] border border-white/50 bg-black p-2 shadow-[0_24px_80px_rgba(0,0,0,0.65),0_0_26px_rgba(125,211,252,0.25)]">
        <div className="relative overflow-hidden rounded-[2.15rem] border border-slate-500/40 bg-[#08171a]">
          <div className="absolute left-1/2 top-2 z-20 h-7 w-24 -translate-x-1/2 rounded-full bg-black" />
          <div className="relative flex h-[488px] flex-col">
            <div className="flex h-10 items-end justify-between px-6 pb-2 text-[11px] font-semibold text-white">
              <span>9:41</span>
              <span className="tracking-widest">...</span>
            </div>
            <div className="flex h-12 items-center gap-2 bg-[#17292c] px-3 text-white shadow-lg">
              <span className="text-xl leading-none">&#8249;</span>
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#25d366] text-[15px] font-bold">W</span>
              <span className="flex-1 text-sm font-bold">NotifDrive</span>
              <Icon name="video" className="h-4 w-4" />
              <Icon name="phone" className="h-4 w-4" />
              <Icon name="menu" className="h-4 w-4" />
            </div>
            <div className="relative flex-1 overflow-hidden px-4 py-5">
              <div className="absolute inset-0 opacity-[0.075]" style={{ backgroundImage: "radial-gradient(circle at 18px 18px, #fff 1.8px, transparent 2px), radial-gradient(circle at 44px 42px, #fff 1.3px, transparent 1.8px)", backgroundSize: "52px 52px" }} />
              <div className="relative mx-auto mb-4 w-fit rounded-full bg-slate-700/60 px-3 py-1 text-[10px] text-slate-300">Today</div>
              <div className="relative w-[88%] rounded-lg bg-[#1d3038] p-3 text-[12px] leading-tight text-white shadow-lg">
                <p>{message}</p>
                <p className="mt-3 break-all text-sky-300 underline">https://www.notifdrive.com/runties7fxytttVSzz</p>
                <span className="absolute bottom-1 right-2 text-[9px] text-slate-400">13:33</span>
              </div>
            </div>
            <div className="flex h-12 items-center gap-2 bg-[#101d20] px-3">
              <div className="flex h-8 flex-1 items-center gap-2 rounded-full bg-[#26343a] px-3 text-xs text-slate-400">
                <span className="grid h-4 w-4 place-items-center rounded-full border border-slate-400 text-[9px]">+</span>
                <span className="flex-1">Mensaje</span>
                <Icon name="attach" className="h-4 w-4" />
                <Icon name="camera" className="h-4 w-4" />
              </div>
              <button className="grid h-9 w-9 place-items-center rounded-full bg-[#12a884] text-white" aria-label="Grabar audio">
                <Icon name="mic" className="h-4 w-4" />
              </button>
            </div>
            <div className="h-5 bg-black">
              <div className="mx-auto mt-2 h-1 w-28 rounded-full bg-white" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingsField({ field, value, onChange }: { field: FieldInfo; value: string; onChange: (value: string) => void }) {
  return (
    <div className="rounded-xl border border-sky-100/[0.12] bg-black/20 p-3">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <label className="text-sm font-bold text-white">{field.label}</label>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">{field.use}</p>
        </div>
        <details className="relative">
          <summary className="grid h-7 w-7 cursor-pointer list-none place-items-center rounded-full border border-orange-300/40 bg-orange-400/15 text-sm font-black text-orange-100">?</summary>
          <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-sky-100/20 bg-[#07121c] p-4 text-xs leading-relaxed text-slate-200 shadow-[0_16px_50px_rgba(0,0,0,0.65)]">
            <p>{field.description}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {field.links.map((link) => (
                <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="rounded-full border border-cyan-200/20 bg-cyan-200/10 px-3 py-1 font-semibold text-cyan-100">
                  {link.label}
                </a>
              ))}
            </div>
          </div>
        </details>
      </div>
      {field.multiline ? (
        <textarea
          className="min-h-[132px] w-full resize-y rounded-lg border border-sky-100/[0.15] bg-black/25 p-3 text-sm text-white outline-none ring-orange-400/40 placeholder:text-slate-600 focus:ring-2"
          placeholder={field.placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          className="w-full rounded-lg border border-sky-100/[0.15] bg-black/25 p-3 text-sm text-white outline-none ring-orange-400/40 placeholder:text-slate-600 focus:ring-2"
          placeholder={field.placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          type={field.key.toLowerCase().includes("token") || field.key.toLowerCase().includes("key") ? "password" : "text"}
        />
      )}
    </div>
  );
}

export default function Page() {
  const [authToken, setAuthToken] = useState<string>("");
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loginForm, setLoginForm] = useState({ username: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [activeTab, setActiveTab] = useState<ViewKey>("overview");
  const [fileName, setFileName] = useState<string>("");
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [detectedColumns, setDetectedColumns] = useState<string[]>([]);
  const [validationError, setValidationError] = useState<string>("");
  const [channels, setChannels] = useState<string[]>(["whatsapp"]);
  const [message, setMessage] = useState<string>("Hola {{nombre}}, te contactamos al {{telefono}} y al {{email}}.");
  const [campaignId, setCampaignId] = useState<string>("");
  const [progress, setProgress] = useState<ProgressState>(initialProgress);
  const [settings, setSettings] = useState<SettingsForm>(emptySettings);
  const [settingsMessage, setSettingsMessage] = useState<string>("");
  const [stats, setStats] = useState({ totalDrivers: 0, totalSent: 0, totalFailed: 0, totalJobs: 0, successRate: 0, totalCampaigns: 0 });
  const [campaigns, setCampaigns] = useState<Array<{ id: string; message: string; channels: string[]; total: number; completed: number; failed: number; status: string; createdAt: string }>>([]);
  const [savedDrivers, setSavedDrivers] = useState<Array<{ name: string; phone: string; email: string; messagesCount: number; lastStatus: string; lastChannel: string }>>([]);
  const [showTour, setShowTour] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [hasSeenTour, setHasSeenTour] = useState(false);

  const preview = useMemo(() => replaceTemplate(message, drivers[0]), [message, drivers]);
  const visibleProgress = progress.total || drivers.length ? progress.percent : 0;
  const totalDrivers = drivers.length || stats.totalDrivers || 0;
  const sentTotal = progress.completed || stats.totalSent || 0;
  const failedTotal = progress.failed || stats.totalFailed || 0;
  const successRate = progress.total ? Math.max(0, 100 - (progress.failed / progress.total) * 100) : (stats.successRate || 0);

  useEffect(() => {
    const savedToken = window.localStorage.getItem("notifdrive_token") || "";
    const savedUser = window.localStorage.getItem("notifdrive_user");
    const tourSeen = window.localStorage.getItem("notifdrive_tour_seen") === "true";
    if (savedToken) setAuthToken(savedToken);
    if (savedUser) setAuthUser(JSON.parse(savedUser) as AuthUser);
    setHasSeenTour(tourSeen);
    setAuthReady(true);
  }, []);

  // Auto-iniciar tour para usuarios nuevos
  useEffect(() => {
    if (authToken && !hasSeenTour && authReady) {
      const timer = setTimeout(() => {
        setShowTour(true);
        setTourStep(0);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [authToken, hasSeenTour, authReady]);

  useEffect(() => {
    if (authToken) {
      void loadStats();
    }
  }, [authToken]);

  useEffect(() => {
    if (activeTab === "configuracion" && authToken) {
      void loadSettings();
    }
    if (activeTab === "campaigns" && authToken) {
      void loadCampaigns();
    }
    if (activeTab === "drivers" && authToken) {
      void loadSavedDrivers();
    }
  }, [activeTab, authToken]);

  function authHeaders() {
    return { Authorization: `Bearer ${authToken}` };
  }

  function logout() {
    window.localStorage.removeItem("notifdrive_token");
    window.localStorage.removeItem("notifdrive_user");
    setAuthToken("");
    setAuthUser(null);
    setActiveTab("overview");
  }

  async function handleLogin() {
    setLoginError("");
    try {
      const response = await fetch(`${apiUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(loginForm),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Credenciales invalidas");

      setAuthToken(data.token);
      setAuthUser(data.user);
      window.localStorage.setItem("notifdrive_token", data.token);
      window.localStorage.setItem("notifdrive_user", JSON.stringify(data.user));
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "No se pudo iniciar sesion");
    }
  }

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

      const mappedRows: DriverRow[] = json.map((row) => {
        const normalizedRow: DriverRow = {};
        for (const [normalized, original] of normalizedMap.entries()) {
          normalizedRow[normalized] = row[original];
        }

        return {
          ...normalizedRow,
          telefono: String(row[normalizedMap.get("telefono") as string] || ""),
          email: String(row[normalizedMap.get("email") as string] || ""),
          nombre: String(row[normalizedMap.get("nombre") as string] || ""),
        };
      });

      setDrivers(mappedRows);
      setDetectedColumns(first);
      setFileName(file.name);
      setProgress(initialProgress);
      setCampaignId("");
    };

    reader.readAsBinaryString(file);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file) handleFile(file);
  }

  function downloadExcelTemplate() {
    const rows = [
      {
        telefono: "+59170000001",
        email: "carlos@motoclick.com",
        nombre: "Carlos Mendoza",
      },
      {
        telefono: "+59170000002",
        email: "ana@motoclick.com",
        nombre: "Ana Rojas",
      },
    ];
    const worksheet = XLSX.utils.json_to_sheet(rows, { header: ["telefono", "email", "nombre"] });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Conductores");
    XLSX.writeFile(workbook, "plantilla_notifdrive.xlsx");
  }

  async function handleSend() {
    if (!drivers.length || !channels.length || !message.trim()) {
      setValidationError("Carga conductores, selecciona canales y escribe un mensaje antes de enviar");
      return;
    }

    const response = await fetch(`${apiUrl}/api/send-notifications`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ drivers, channels, message }),
    });

    if (!response.ok) {
      if (response.status === 401) logout();
      const data = await response.json().catch(() => ({}));
      setValidationError(data.error || "No se pudo encolar la campana");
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

  async function loadStats() {
    try {
      const response = await fetch(`${apiUrl}/api/stats`, { headers: authHeaders() });
      if (response.status === 401) {
        logout();
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      setStats(data);
    } catch (error) {
      console.error("Error loading stats:", error);
    }
  }

  async function loadCampaigns() {
    try {
      const response = await fetch(`${apiUrl}/api/campaigns`, { headers: authHeaders() });
      if (response.status === 401) {
        logout();
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      setCampaigns(data);
    } catch (error) {
      console.error("Error loading campaigns:", error);
    }
  }

  async function loadSavedDrivers() {
    try {
      const response = await fetch(`${apiUrl}/api/drivers`, { headers: authHeaders() });
      if (response.status === 401) {
        logout();
        return;
      }
      if (!response.ok) throw new Error();
      const data = await response.json();
      setSavedDrivers(data);
    } catch (error) {
      console.error("Error loading drivers:", error);
    }
  }

  async function loadSettings() {
    setSettingsMessage("");
    try {
      const response = await fetch(`${apiUrl}/api/settings/keys`, { headers: authHeaders() });
      if (response.status === 401) {
        logout();
        throw new Error("Sesion expirada");
      }
      if (!response.ok) throw new Error();
      const data = (await response.json()) as SettingsForm;
      setSettings(data);
    } catch (error) {
      setSettingsMessage(error instanceof Error ? error.message : "No se pudo cargar la configuracion");
    }
  }

  async function saveSettings() {
    setSettingsMessage("");
    try {
      const response = await fetch(`${apiUrl}/api/settings/keys`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(settings),
      });

      if (response.status === 401) {
        logout();
        throw new Error("Sesion expirada");
      }
      if (!response.ok) throw new Error();
      setSettingsMessage("Configuracion guardada correctamente");
    } catch (error) {
      setSettingsMessage(error instanceof Error ? error.message : "Error al guardar configuracion");
    }
  }

  // Tour functions
  function startTour() {
    setShowTour(true);
    setTourStep(0);
    setActiveTab("overview");
  }

  function nextTourStep() {
    const currentStep = tourSteps[tourStep];
    if (currentStep?.target.startsWith("nav-")) {
      const tab = currentStep.target.replace("nav-", "") as ViewKey;
      setActiveTab(tab);
      setTimeout(() => {
        setTourStep((prev) => Math.min(prev + 1, tourSteps.length - 1));
      }, 300);
    } else {
      setTourStep((prev) => Math.min(prev + 1, tourSteps.length - 1));
    }
  }

  function prevTourStep() {
    setTourStep((prev) => Math.max(prev - 1, 0));
  }

  function skipTour() {
    setShowTour(false);
    window.localStorage.setItem("notifdrive_tour_seen", "true");
    setHasSeenTour(true);
  }

  function completeTour() {
    setShowTour(false);
    window.localStorage.setItem("notifdrive_tour_seen", "true");
    setHasSeenTour(true);
    setActiveTab("overview");
  }

  if (!authReady) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#08111a] text-white">
        <p className="text-sm text-slate-300">Cargando NotifDrive...</p>
      </main>
    );
  }

  if (!authToken) {
    return (
      <main className="min-h-screen overflow-hidden bg-[#08111a] text-white">
        <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(56,189,248,0.28),transparent_26%),radial-gradient(circle_at_82%_86%,rgba(251,146,60,0.22),transparent_22%),linear-gradient(120deg,#0f2536_0%,#111820_48%,#0b0f16_100%)]" />
        <div className="relative grid min-h-screen place-items-center px-4">
          <GlassPanel className="w-full max-w-md">
            <div className="p-7">
              <LogoMark />
              <div className="mt-8">
                <h1 className="text-2xl font-black">Acceso seguro</h1>
                <p className="mt-2 text-sm text-slate-300">Ingresa para administrar API keys y campanas.</p>
              </div>
              <div className="mt-6 space-y-4">
                <input
                  className="w-full rounded-xl border border-sky-100/[0.15] bg-black/25 p-3 text-white outline-none ring-orange-400/40 placeholder:text-slate-600 focus:ring-2"
                  placeholder="Nombre de usuario"
                  value={loginForm.username}
                  onChange={(event) => setLoginForm((current) => ({ ...current, username: event.target.value }))}
                />
                <input
                  className="w-full rounded-xl border border-sky-100/[0.15] bg-black/25 p-3 text-white outline-none ring-orange-400/40 placeholder:text-slate-600 focus:ring-2"
                  placeholder="Contraseña"
                  type="password"
                  value={loginForm.password}
                  onChange={(event) => setLoginForm((current) => ({ ...current, password: event.target.value }))}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void handleLogin();
                  }}
                />
                {loginError ? <p className="rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-100">{loginError}</p> : null}
                <button onClick={handleLogin} className="w-full rounded-xl bg-gradient-to-r from-orange-500 via-orange-400 to-orange-600 py-3 font-black text-white shadow-[0_0_28px_rgba(251,146,60,0.42)]">
                  Entrar
                </button>
              </div>
            </div>
          </GlassPanel>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen overflow-hidden bg-[#08111a] text-white">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_12%_6%,rgba(56,189,248,0.26),transparent_25%),radial-gradient(circle_at_88%_92%,rgba(14,165,233,0.42),transparent_25%),linear-gradient(120deg,#0f2536_0%,#111820_48%,#0b0f16_100%)]" />
      <div className="pointer-events-none fixed inset-0 bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:48px_48px] opacity-20" />

      <div className="relative grid min-h-screen grid-cols-1 lg:grid-cols-[250px_1fr]">
        <aside className="animate-fade-in-left border-r border-sky-100/[0.14] bg-slate-950/[0.35] px-5 py-8 backdrop-blur-xl">
          <LogoMark />
          <nav className="mt-14 space-y-4">
            {navItems.map((item, idx) => {
              const active = activeTab === item.key;
              const navId = item.key === "campaigns" ? "nav-campaigns" : item.key === "drivers" ? "nav-drivers" : item.key === "configuracion" ? "nav-settings" : "";
              return (
                <button
                  key={item.key}
                  id={navId}
                  onClick={() => setActiveTab(item.key)}
                  className={cx(
                    "group flex w-full items-center gap-4 rounded-xl px-4 py-3 text-left text-base transition animate-fade-in-left",
                    active
                      ? "border border-orange-300/[0.35] bg-white/[0.15] text-white shadow-[inset_-4px_0_0_#fb923c,0_0_26px_rgba(251,146,60,0.28)]"
                      : "text-slate-300 hover:bg-white/[0.08] hover:text-white",
                    `stagger-${idx + 1}`,
                  )}
                >
                  <Icon name={item.icon} className="h-6 w-6 text-orange-400 drop-shadow-[0_0_10px_rgba(251,146,60,0.75)]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <section className="animate-fade-in-up px-4 py-4 md:px-7 lg:px-8">
          <GlassPanel id="dashboard-header" className="mb-6 animate-fade-in-up">
            <div className="flex flex-col gap-4 px-5 py-3 md:flex-row md:items-center md:justify-between">
              <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
              <div className="flex items-center gap-4">
                <div className="relative grid h-10 w-10 place-items-center text-slate-300">
                  <Icon name="bell" className="h-6 w-6" />
                  <span className="absolute right-2 top-1 h-2.5 w-2.5 rounded-full bg-orange-500 shadow-[0_0_10px_rgba(251,146,60,1)]" />
                </div>
                <div className="grid h-11 w-11 place-items-center rounded-full border border-white/[0.15] bg-slate-700 text-slate-300">
                  <Icon name="drivers" className="h-6 w-6" />
                </div>
                <div className="leading-tight">
                  <p className="font-bold">Motoclick</p>
                  <p className="text-sm text-slate-400">{authUser?.username || "Operator"}</p>
                </div>
                <button onClick={logout} className="rounded-lg border border-sky-100/[0.15] px-3 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/[0.08]">
                  Salir
                </button>
              </div>
            </div>
          </GlassPanel>

          {activeTab === "configuracion" ? (
            <GlassPanel className="mx-auto max-w-5xl">
              <div className="p-6 md:p-8">
                <div className="mb-7">
                  <h2 className="text-2xl font-bold">Configuracion de API Keys</h2>
                  <p className="mt-2 text-sm text-slate-300">Guarda las credenciales para este usuario. Usa el boton ? de cada campo para saber que pegar, donde sacarlo y para que sirve.</p>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {settingsFields.map((field) => {
                    const value = settings[field.key];
                    return (
                      <SettingsField
                        key={field.key}
                        field={field}
                        value={typeof value === "string" ? value : ""}
                        onChange={(nextValue) => setSettings((current) => ({ ...current, [field.key]: nextValue }))}
                      />
                    );
                  })}
                </div>

                <div className="mt-7 flex flex-wrap gap-3">
                  <button onClick={loadSettings} className="rounded-xl border border-sky-100/[0.15] bg-white/10 px-5 py-3 font-semibold text-white transition hover:bg-white/[0.15]">Recargar</button>
                  <button onClick={saveSettings} className="rounded-xl bg-orange-500 px-5 py-3 font-bold text-white shadow-[0_0_24px_rgba(251,146,60,0.45)] transition hover:bg-orange-400">Guardar Configuracion</button>
                </div>

                {settingsMessage ? <p className="mt-4 text-sm text-slate-300">{settingsMessage}</p> : null}
              </div>
            </GlassPanel>
          ) : activeTab === "campaigns" ? (
            <GlassPanel className="mx-auto max-w-5xl">
              <div className="p-6 md:p-8">
                <div className="mb-7 flex items-center justify-between">
                  <div>
                    <h2 className="text-2xl font-bold">Campañas</h2>
                    <p className="mt-2 text-sm text-slate-300">Historial de campañas de notificaciones enviadas.</p>
                  </div>
                  <button onClick={loadCampaigns} className="rounded-xl border border-sky-100/[0.15] bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/[0.15]">Recargar</button>
                </div>
                {campaigns.length === 0 ? (
                  <p className="text-slate-400">No hay campañas registradas aun.</p>
                ) : (
                  <div className="space-y-4">
                    {campaigns.map((campaign) => (
                      <div key={campaign.id} className="rounded-xl border border-sky-100/[0.15] bg-black/25 p-4">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="font-bold">ID: {campaign.id}</p>
                            <p className="mt-1 text-sm text-slate-400">Mensaje: {campaign.message.slice(0, 50)}...</p>
                            <p className="text-sm text-slate-400">Canales: {campaign.channels.join(", ")}</p>
                            <p className="text-xs text-slate-500 mt-1">Creada: {new Date(campaign.createdAt).toLocaleString()}</p>
                          </div>
                          <div className="text-right">
                            <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${campaign.status === "completed" ? "bg-green-500/20 text-green-300" : campaign.status === "queued" ? "bg-orange-500/20 text-orange-300" : "bg-slate-500/20 text-slate-300"}`}>
                              {campaign.status}
                            </span>
                            <p className="mt-2 text-sm text-slate-400">{campaign.completed}/{campaign.total} completados</p>
                            {campaign.failed > 0 && <p className="text-sm text-red-400">{campaign.failed} fallidos</p>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </GlassPanel>
          ) : activeTab === "drivers" ? (
            <GlassPanel className="mx-auto max-w-5xl">
              <div className="p-6 md:p-8">
                <div className="mb-7 flex items-center justify-between">
                  <div>
                    <h2 className="text-2xl font-bold">Conductores</h2>
                    <p className="mt-2 text-sm text-slate-300">Lista de conductores que han recibido notificaciones.</p>
                  </div>
                  <button onClick={loadSavedDrivers} className="rounded-xl border border-sky-100/[0.15] bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/[0.15]">Recargar</button>
                </div>
                {savedDrivers.length === 0 ? (
                  <p className="text-slate-400">No hay conductores registrados aun.</p>
                ) : (
                  <div className="space-y-4">
                    {savedDrivers.map((driver, idx) => (
                      <div key={idx} className="rounded-xl border border-sky-100/[0.15] bg-black/25 p-4">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="font-bold">{driver.name}</p>
                            <p className="text-sm text-slate-400">Telefono: {driver.phone || "N/A"}</p>
                            <p className="text-sm text-slate-400">Email: {driver.email || "N/A"}</p>
                          </div>
                          <div className="text-right">
                            <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${driver.lastStatus === "completed" ? "bg-green-500/20 text-green-300" : driver.lastStatus === "failed" ? "bg-red-500/20 text-red-300" : "bg-orange-500/20 text-orange-300"}`}>
                              {driver.lastStatus}
                            </span>
                            <p className="mt-2 text-sm text-slate-400">{driver.messagesCount} mensajes enviados</p>
                            <p className="text-xs text-slate-500">Canal: {driver.lastChannel}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </GlassPanel>
          ) : (
            <>
              <div id="stats-section" className="animate-fade-in-up stagger-1 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Total Drivers" value={formatNumber(totalDrivers)} icon="users" accent="orange" />
                <StatCard label="Sent" value={formatNumber(sentTotal)} icon="send" accent="orange" />
                <StatCard label="Success Rate" value={`${successRate.toFixed(1)}%`} icon="trend" accent="orange" />
                <StatCard label="Failed" value={formatNumber(failedTotal)} icon="alert" accent="orange" />
              </div>

              <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr_280px]">
                <GlassPanel id="upload-section" className="animate-fade-in-up stagger-2 xl:col-span-1">
                  <label
                    className="relative block min-h-[312px] cursor-pointer p-4"
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={handleDrop}
                  >
                    <input
                      type="file"
                      className="hidden"
                      accept=".xlsx,.xls,.csv"
                      onChange={(event) => event.target.files?.[0] && handleFile(event.target.files[0])}
                    />
                    <div className="relative flex min-h-[280px] flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-orange-400/80 bg-white/[0.06] text-center shadow-[inset_0_0_32px_rgba(251,146,60,0.28),0_0_28px_rgba(251,146,60,0.34)]">
                      <CircuitUpload />
                      <Icon name="truck" className="relative h-20 w-20 text-orange-400 drop-shadow-[0_0_16px_rgba(251,146,60,0.95)]" />
                      <p className="relative mt-4 text-xl font-black">Arrastrar Excel aqui</p>
                      <p className="relative mt-1 text-sm text-slate-300">Soporta .xlsx, .csv</p>
                      {fileName ? <p className="relative mt-4 rounded-full bg-black/30 px-4 py-1 text-xs text-cyan-100">{fileName} - {drivers.length} conductores</p> : null}
                    </div>
                  </label>
                  <div className="px-4 pb-4">
                    <button
                      onClick={downloadExcelTemplate}
                      className="w-full rounded-xl border border-cyan-200/20 bg-cyan-200/10 px-4 py-3 text-sm font-bold text-cyan-50 transition hover:bg-cyan-200/15"
                    >
                      Descargar plantilla de Excel
                    </button>
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">Columnas requeridas: telefono, email y nombre. Estos datos se guardaran en la base de datos.</p>
                  </div>
                </GlassPanel>

                <GlassPanel id="message-section" className="animate-fade-in-up stagger-3">
                  <div className="p-5">
                    <h2 className="text-xl font-bold">Composicion del Mensaje</h2>
                    {channels.includes("whatsapp") ? (
                      <p className="mt-2 rounded-xl border border-orange-300/20 bg-orange-400/10 p-3 text-xs leading-relaxed text-orange-50">
                        WhatsApp por Twilio usa Programmable Messaging. En sandbox solo podras enviar a numeros unidos al sandbox; en produccion necesitas remitente WhatsApp aprobado y plantillas para mensajes fuera de la ventana permitida.
                      </p>
                    ) : null}
                    <div id="channels-section" className="mt-4 grid grid-cols-4 overflow-hidden rounded-full border border-sky-100/[0.12] bg-black/20 p-1">
                      {channelOptions.map((channel) => {
                        const active = channels.includes(channel.key);
                        return (
                          <button
                            key={channel.key}
                            onClick={() => toggleChannel(channel.key)}
                            className={cx(
                              "rounded-full px-2 py-2 text-sm transition",
                              active ? "bg-orange-400/25 text-white shadow-[inset_0_0_12px_rgba(251,146,60,0.55)]" : "text-slate-400 hover:text-white",
                            )}
                          >
                            {channel.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-4 overflow-hidden rounded-xl border border-sky-100/[0.15] bg-black/25">
                      <div className="flex flex-wrap gap-2 border-b border-sky-100/10 p-3">
                        {tokens.map((token) => (
                          <button
                            key={token}
                            onClick={() => setMessage((current) => `${current}${current.endsWith(" ") ? "" : " "}${token}`)}
                            className="rounded-full border border-orange-300/30 bg-orange-400/[0.15] px-3 py-1 text-sm font-semibold text-white shadow-[0_0_12px_rgba(251,146,60,0.18)]"
                          >
                            {token}
                          </button>
                        ))}
                      </div>
                      <textarea
                        className="min-h-[150px] w-full resize-none bg-transparent p-4 text-sm text-white outline-none placeholder:text-slate-500"
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                      />
                    </div>

                    {detectedColumns.length ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {detectedColumns.slice(0, 8).map((col) => (
                          <span key={col} className="rounded-full border border-cyan-200/[0.15] bg-cyan-200/10 px-3 py-1 text-xs text-cyan-100">
                            {col}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {validationError ? <p className="mt-3 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-100">{validationError}</p> : null}
                  </div>
                </GlassPanel>

                <div id="preview-section" className="animate-fade-in-scale stagger-4 xl:row-span-2">
                  <PhonePreview preview={preview} />
                </div>

                <GlassPanel id="send-section" className="animate-fade-in-up stagger-5 xl:col-span-2">
                  <div className="grid gap-6 p-5 md:grid-cols-[1.1fr_.9fr]">
                    <div>
                      <div className="flex items-center justify-between gap-4">
                        <h2 className="text-xl font-bold">Estado y Envio</h2>
                        <p className="text-sm text-slate-300">Envio en Progreso: <span className="font-bold text-orange-400">{Math.round(visibleProgress)}%</span></p>
                      </div>
                      <div className="mt-4 h-3 overflow-hidden rounded-full border border-sky-100/10 bg-black/[0.35]">
                        <div className="h-full rounded-full bg-gradient-to-r from-orange-500 via-amber-300 to-orange-500 shadow-[0_0_14px_rgba(251,146,60,0.9)]" style={{ width: `${visibleProgress}%` }} />
                      </div>
                      <button className="mt-8 w-full rounded-[1.5rem] bg-gradient-to-r from-orange-500 via-orange-400 to-orange-600 py-4 text-lg font-black text-white shadow-[0_0_28px_rgba(251,146,60,0.62)] transition hover:scale-[1.01]" onClick={handleSend}>
                        Enviar Notificaciones Ahora
                      </button>
                      {campaignId ? <p className="mt-3 text-xs text-slate-400">Campaign ID: {campaignId}</p> : null}
                    </div>

                    <div className="border-l border-sky-100/[0.12] pl-5">
                      <div className="space-y-5">
                        {[
                          { dot: "bg-orange-400", text: "Notificacion enviada a Carlos M. (WhatsApp)", time: "7 minutes ago" },
                          { dot: "bg-orange-400", text: "Notificacion enviada a Ana R. (Email)", time: "7 minutes ago" },
                          { dot: "bg-red-400", text: "Notificacion fallida a Luis G. (SMS)", time: "3 minutes ago" },
                        ].map((item) => (
                          <div key={item.text} className="relative flex gap-4">
                            <span className={cx("mt-1.5 h-2.5 w-2.5 rounded-full shadow-[0_0_12px_currentColor]", item.dot)} />
                            <div>
                              <p className="text-sm text-white">{item.text}</p>
                              <p className="text-xs text-slate-400">{item.time}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </GlassPanel>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Tour Overlay */}
      {showTour && (
        <TourOverlay
          step={tourSteps[tourStep]}
          stepIndex={tourStep}
          totalSteps={tourSteps.length}
          onNext={tourStep === tourSteps.length - 1 ? completeTour : nextTourStep}
          onPrev={prevTourStep}
          onSkip={skipTour}
          isLast={tourStep === tourSteps.length - 1}
        />
      )}

      {/* Botón flotante para iniciar tour */}
      {hasSeenTour && (
        <button
          onClick={startTour}
          className="fixed bottom-6 right-6 z-30 flex items-center gap-2 rounded-full bg-gradient-to-r from-orange-500 to-orange-600 px-4 py-3 font-semibold text-white shadow-[0_0_20px_rgba(251,146,60,0.5)] transition hover:scale-105"
        >
          <Icon name="help" className="h-5 w-5" />
          <span>¿Necesitas ayuda?</span>
        </button>
      )}
    </main>
  );
}

// Componente TourOverlay
function TourOverlay({
  step,
  stepIndex,
  totalSteps,
  onNext,
  onPrev,
  onSkip,
  isLast,
}: {
  step: TourStep;
  stepIndex: number;
  totalSteps: number;
  onNext: () => void;
  onPrev: () => void;
  onSkip: () => void;
  isLast: boolean;
}) {
  const [position, setPosition] = useState({ top: 100, left: 100 });
  const tooltipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const targetElement = document.getElementById(step.target);
    if (targetElement && tooltipRef.current) {
      const rect = targetElement.getBoundingClientRect();
      const tooltipRect = tooltipRef.current.getBoundingClientRect();
      const padding = 20;

      let top = rect.top + rect.height / 2 - tooltipRect.height / 2;
      let left = rect.left + rect.width + padding;

      if (step.position === "top") {
        top = rect.top - tooltipRect.height - padding;
        left = rect.left + rect.width / 2 - tooltipRect.width / 2;
      } else if (step.position === "bottom") {
        top = rect.bottom + padding;
        left = rect.left + rect.width / 2 - tooltipRect.width / 2;
      } else if (step.position === "left") {
        top = rect.top + rect.height / 2 - tooltipRect.height / 2;
        left = rect.left - tooltipRect.width - padding;
      }

      // Ajustar si se sale de la pantalla
      if (left < padding) left = padding;
      if (left + tooltipRect.width > window.innerWidth) left = window.innerWidth - tooltipRect.width - padding;
      if (top < padding) top = padding;
      if (top + tooltipRect.height > window.innerHeight) top = window.innerHeight - tooltipRect.height - padding;

      setPosition({ top, left });
    }
  }, [step]);

  // Scroll al elemento
  useEffect(() => {
    const targetElement = document.getElementById(step.target);
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: "smooth", block: "center" });
      targetElement.classList.add("tour-spotlight");
      return () => {
        targetElement.classList.remove("tour-spotlight");
      };
    }
  }, [step]);

  return (
    <>
      {/* Overlay oscuro */}
      <div className="tour-overlay" onClick={onSkip} />

      {/* Tooltip del tour */}
      <div
        ref={tooltipRef}
        className="tour-tooltip animate-fade-in-scale fixed"
        style={{ top: position.top, left: position.left }}
      >
        {/* Indicador de pasos */}
        <div className="mb-4 flex items-center justify-center gap-2">
          {Array.from({ length: totalSteps }).map((_, idx) => (
            <div key={idx} className={cx("tour-progress-dot", idx === stepIndex ? "active" : "")} />
          ))}
        </div>

        {/* Contenido */}
        <h3 className="mb-3 text-center text-xl font-bold text-orange-400">{step.title}</h3>
        <p className="mb-6 text-center text-sm leading-relaxed text-slate-200">{step.description}</p>

        {/* Botones */}
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={onSkip}
            className="rounded-lg border border-sky-100/[0.2] px-4 py-2 text-sm text-slate-400 transition hover:bg-white/[0.1] hover:text-white"
          >
            Saltar
          </button>

          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                onClick={onPrev}
                className="rounded-lg border border-sky-100/[0.2] px-4 py-2 text-sm text-white transition hover:bg-white/[0.1]"
              >
                Anterior
              </button>
            )}
            <button
              onClick={onNext}
              className="flex items-center gap-2 rounded-lg bg-gradient-to-r from-orange-500 to-orange-600 px-5 py-2 text-sm font-bold text-white shadow-[0_0_20px_rgba(251,146,60,0.4)] transition hover:scale-105"
            >
              {isLast ? "¡Finalizar!" : "Siguiente"}
              {!isLast && <Icon name="arrow-right" className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Numero de paso */}
        <p className="mt-4 text-center text-xs text-slate-500">
          Paso {stepIndex + 1} de {totalSteps}
        </p>
      </div>
    </>
  );
}
