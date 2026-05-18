# NotifDrive Broadcast Hub

Proyecto Full Stack para notificaciones masivas a conductores.

## Stack

- Frontend: Next.js (App Router) + React + Tailwind + xlsx + socket.io-client
- Backend: Node.js + Express + Socket.IO
- Cola: BullMQ + Redis
- ORM: Prisma + SQLite (local sin Docker)

## Requisitos locales

- Node.js 20+
- Redis local (Windows: Redis for Windows / WSL / servicio remoto)

## Configuración

1. Instala dependencias:

```bash
npm run install:all
```

2. Crea archivo de entorno:

```bash
copy backend\\.env.example backend\\.env
```

3. Ejecuta migración Prisma:

```bash
npm run migrate
```

4. Levanta todo (API + Worker + Frontend):

```bash
npm run dev
```

## URLs

- Frontend: http://localhost:3000
- Backend: http://localhost:4000
- Health API: http://localhost:4000/health

## Docker (opcional cuando lo tengas)

Se incluye `docker-compose.yml` para levantar `frontend`, `backend`, `worker` y `redis`.
