# PCAP project setup and run guide

This guide covers the software to install, first-time setup, and how to run the API,
field app, and dashboard locally.

## What you need to install

### Required

1. **Git** - to clone and update the project. If you received the source as a ZIP
   file, Git is optional.
   - Download: [git-scm.com/downloads](https://git-scm.com/downloads)
2. **Node.js 20 LTS or later** - runs the API and frontend development servers.
   npm is included with Node.js; you do not need to install it separately.
   - Download: [nodejs.org](https://nodejs.org/)
3. **Docker Desktop with Docker Compose v2** - runs PostgreSQL with PostGIS, the
   project's spatial database extension. On Windows, install/enable the WSL 2
   backend if Docker Desktop requests it.
   - Download: [docker.com/products/docker-desktop](https://www.docker.com/products/docker-desktop/)
4. **A current web browser**, such as Microsoft Edge or Google Chrome, to use the
   dashboard and field app.

The commands in this guide are written for **PowerShell** on Windows. On macOS
or Linux, use a terminal and the equivalent copy command (for example,
`cp .env.example .env`).

### Optional

- **DBeaver** or **pgAdmin** if you want to inspect the database visually.
  A PostgreSQL client is not needed to run the project.
- **Local PostgreSQL 16 with PostGIS 3.4** if you do not want to use Docker.
  The Docker setup is recommended for new developers.
- A phone on the same Wi-Fi network as your development computer if you want to
  try the field app on a real device.

## Check the installations

Open a new PowerShell window after installing the tools and check:

```powershell
node --version
npm --version
git --version
docker --version
docker compose version
```

Node and npm should print version numbers. Docker Desktop must be running for
the Docker commands to work.

## Get the project

If you have not already received the project files, clone the repository:

```powershell
git clone https://github.com/m-junad-sabir/PCAP-track-machines.git
Set-Location .\PCAP-track-machines
```

If you received a ZIP file, extract it and open PowerShell in the extracted
project folder instead. The project root is the folder containing the root
`package.json`, `docker-compose.yml`, and `apps` folder.

## First-time setup

Run these commands from the **project root**.

### 1. Create your local environment file

```powershell
Copy-Item .env.example .env
```

Open `.env` in a text editor. The example contains these development settings:

| Variable | Purpose | Example |
|---|---|---|
| `DATABASE_URL` | Connection string used by the API and database scripts | `postgresql://pcap:pcap@localhost:5432/pcap` |
| `JWT_SECRET` | Secret used to sign login tokens | Replace the example with a long, random value |
| `API_PORT` | Port used by the API | `3000` |
| `UPLOAD_DIR` | Location where uploaded files are stored | `./uploads` |

Use the example database URL with the default Docker database settings. If you
change the database username, password, or database name, make sure the values
also match the `db` service in `docker-compose.yml`. Keep `.env` private and do
not commit it. The example credentials and JWT secret are for local development
only, not production.

### 2. Install project dependencies

```powershell
npm install
```

This installs dependencies for the API, field app, and dashboard from the
project's npm workspaces. You do not need to install NestJS, React, Vite, or
TypeScript globally.

### 3. Start the database

Make sure Docker Desktop is running, then run:

```powershell
npm run db:up
```

This starts PostgreSQL 16 with PostGIS 3.4 and exposes it on port `5432`.
The default database name, username, and password are all `pcap`. The database
data is stored in a Docker volume, so stopping the containers does not remove
it.

### 4. Create the database tables and demo data

```powershell
npm run db:migrate
npm run db:seed
```

The migration command creates or updates the database tables. The seed command
adds sample districts, users, manufacturers, and certificates for development.
Use demo data only in a local development database.

## Run the applications

Open **three PowerShell terminals**, each in the project root, and run one
command in each terminal:

```powershell
npm run dev:api
```

```powershell
npm run dev:field
```

```powershell
npm run dev:dash
```

Keep all three terminals open while using the project. The local addresses are:

| Application | Address |
|---|---|
| API | [http://localhost:3000/api](http://localhost:3000/api) |
| Field app | [https://localhost:5173](https://localhost:5173) |
| Dashboard | [http://localhost:5174](http://localhost:5174) |

The frontend development servers proxy `/api` requests to the API on port
`3000`. The field app uses HTTPS in development because browser GPS and camera
features require a secure context.

For demo usernames and roles, see [Login-Credentials.md](./Login-Credentials.md).
The seeded demo password is `pcap123`. Do not use these accounts or password
outside local development.

## Try the field app on a phone

1. Connect the phone and development computer to the same Wi-Fi network.
2. Find the computer's local network IP address.
3. On the phone, open `https://<computer-local-IP>:5173` (replace the placeholder
   with the computer's IP address).
4. Accept the local, self-signed HTTPS certificate warning if prompted.
5. If Windows Firewall asks, allow Node.js on your private network.

The field app proxies API requests through its development server, so the phone
does not need a separate API URL. GPS and camera access require HTTPS. Do not
expose the development server to an untrusted public network.

## Stop the project

Press `Ctrl+C` in each terminal running an application. Stop the database
containers from the project root with:

```powershell
docker compose down
```

This stops the database container but keeps its data volume. Start it again
later with `npm run db:up`.

## Ports used

Ensure these ports are available on your computer:

| Port | Used by |
|---|---|
| `3000` | API |
| `5173` | Field app |
| `5174` | Dashboard |
| `5432` | PostgreSQL |

If one is already in use, stop the other application using it or adjust the
relevant project configuration before starting PCAP.

## Troubleshooting

- **`node`, `npm`, `git`, or `docker` is not recognized:** install the relevant
  software, close and reopen PowerShell, and check its version command again.
- **Docker commands cannot connect:** start Docker Desktop and wait for it to
  finish starting, then retry `docker compose version` and `npm run db:up`.
- **Database connection refused during migration or seeding:** confirm the
  database container is running with `docker compose ps`, wait briefly for
  PostgreSQL to finish starting, then retry the migration.
- **The app says the database does not exist or authentication failed:** check
  that `.env`'s `DATABASE_URL` matches the database settings in
  `docker-compose.yml`.
- **An address is already in use:** another process is using the required port.
  Stop that process or change the corresponding app/database port and its
  dependent configuration.
- **The phone cannot reach the field app:** confirm both devices are on the
  same Wi-Fi, use the computer's LAN IP (not `localhost`), and allow Node.js
  through the private-network firewall prompt.
- **The phone shows a certificate warning:** this is expected for the local
  self-signed development certificate. Continue only when connecting to your
  own d  git config user.name "Syed Faiq Hashmi"
  git config user.email "your-email@example.com"  git config user.name "Syed Faiq Hashmi"
  git config user.email "your-email@example.com"