# Group Lead Collector

A Chrome extension that automatically captures Facebook Group member request data and syncs it to a database for lead management.

## Table of Contents
- [Overview](#overview)
- [Architecture](#architecture)
- [System Flow](#system-flow)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Local Setup](#local-setup)
- [Usage Guide](#usage-guide)
- [API Reference](#api-reference)
- [Troubleshooting](#troubleshooting)

---

## Overview

Group Lead Collector helps Facebook Group admins capture and manage member join requests. When someone requests to join your Facebook group, they often answer screening questions. This tool captures those answers along with profile information and stores them in a database.

### Key Features
- **Chrome Extension** - Works directly on Facebook pages
- **Local-First** - Saves leads locally first, then syncs to database
- **Auto-Create Groups** - Groups are automatically created from Facebook Group IDs
- **Export to CSV** - Download captured leads as CSV files
- **Dashboard** - Web interface to view and manage leads

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        CHROME EXTENSION                                  │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐              │
│  │  popup.html  │    │  content.js  │    │ background.js│              │
│  │  popup.js    │    │              │    │              │              │
│  │  popup.css   │    │ (Facebook    │    │ (Service     │              │
│  │              │    │  Page DOM)   │    │  Worker)     │              │
│  │ - Login/     │    │              │    │              │              │
│  │   Signup     │    │ - Detect     │    │ - Handle     │              │
│  │ - Stats      │    │   cards      │    │   messages   │              │
│  │ - Settings   │    │ - Capture    │    │ - Token      │              │
│  │              │    │   leads      │    │   refresh    │              │
│  └──────┬───────┘    │ - Control    │    │              │              │
│         │            │   Panel      │    └──────────────┘              │
│         │            └──────┬───────┘                                   │
│         │                   │                                           │
│         └───────────────────┼───────────────────────────────────────────┤
│                             │                                           │
│                    chrome.storage.local                                 │
│                    (authToken, leads)                                   │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
                              │
                              │ HTTP API (localhost:5000)
                              ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         BACKEND (Node.js/Express)                        │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐              │
│  │  /api/auth   │    │  /api/leads  │    │  /api/groups │              │
│  │              │    │              │    │              │              │
│  │ - login      │    │ - create     │    │ - list       │              │
│  │ - register   │    │ - list       │    │ - create     │              │
│  │ - refresh    │    │ - export     │    │ - update     │              │
│  └──────────────┘    └──────────────┘    └──────────────┘              │
│                                                                          │
│                         PostgreSQL Database                              │
│                    (users, groups, leads)                               │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
                              │
                              │ HTTP API (localhost:3000)
                              ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                       FRONTEND (Next.js)                                 │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐              │
│  │  /dashboard  │    │   /groups    │    │   /groups/   │              │
│  │              │    │              │    │   [id]       │              │
│  │ - Overview   │    │ - List all   │    │              │              │
│  │ - Stats      │    │   groups     │    │ - View leads │              │
│  │ - Charts     │    │              │    │ - Export     │              │
│  └──────────────┘    └──────────────┘    └──────────────┘              │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## System Flow

### 1. Authentication Flow

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   User      │     │   Popup     │     │   Backend   │     │  Storage    │
│             │     │  (popup.js) │     │  (/auth)    │     │  (chrome)   │
└──────┬──────┘     └──────┬──────┘     └──────┬──────┘     └──────┬──────┘
       │                   │                   │                   │
       │ 1. Click Sign In  │                   │                   │
       │──────────────────>│                   │                   │
       │                   │                   │                   │
       │ 2. Enter email/   │                   │                   │
       │    password       │                   │                   │
       │──────────────────>│                   │                   │
       │                   │                   │                   │
       │                   │ 3. POST /auth/    │                   │
       │                   │    login          │                   │
       │                   │──────────────────>│                   │
       │                   │                   │                   │
       │                   │ 4. JWT tokens     │                   │
       │                   │<──────────────────│                   │
       │                   │                   │                   │
       │                   │ 5. Store tokens   │                   │
       │                   │───────────────────────────────────────>
       │                   │                   │                   │
       │ 6. Show logged in │                   │                   │
       │<──────────────────│                   │                   │
       │                   │                   │                   │
```

### 2. Lead Capture Flow

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Facebook   │     │ content.js  │     │  Storage    │     │   Backend   │
│   Page      │     │(Control     │     │  (chrome)   │     │  (/leads)   │
│             │     │ Panel)      │     │             │     │             │
└──────┬──────┘     └──────┬──────┘     └──────┬──────┘     └──────┬──────┘
       │                   │                   │                   │
       │ 1. User on Member │                   │                   │
       │    Requests page  │                   │                   │
       │──────────────────>│                   │                   │
       │                   │                   │                   │
       │ 2. Click "Add     │                   │                   │
       │    Capture Btns"  │                   │                   │
       │──────────────────>│                   │                   │
       │                   │                   │                   │
       │ 3. Scan DOM for   │                   │                   │
       │    member cards   │                   │                   │
       │<─ ─ ─ ─ ─ ─ ─ ─ ─>│                   │                   │
       │                   │                   │                   │
       │ 4. Inject capture │                   │                   │
       │    buttons        │                   │                   │
       │<──────────────────│                   │                   │
       │                   │                   │                   │
       │ 5. Click Capture  │                   │                   │
       │──────────────────>│                   │                   │
       │                   │                   │                   │
       │                   │ 6. Extract:       │                   │
       │                   │    - Name         │                   │
       │                   │    - Profile ID   │                   │
       │                   │    - Q&A          │                   │
       │                   │    - Group ID     │                   │
       │                   │                   │                   │
       │                   │ 7. Save locally   │                   │
       │                   │──────────────────>│                   │
       │                   │                   │                   │
       │ 8. Show "Saved"   │                   │                   │
       │<──────────────────│                   │                   │
       │                   │                   │                   │
```

### 3. Sync to Database Flow

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   User      │     │ content.js  │     │  Storage    │     │   Backend   │
│             │     │ syncNow()   │     │  (chrome)   │     │  (/leads)   │
└──────┬──────┘     └──────┬──────┘     └──────┬──────┘     └──────┬──────┘
       │                   │                   │                   │
       │ 1. Click "Sync    │                   │                   │
       │    to Database"   │                   │                   │
       │──────────────────>│                   │                   │
       │                   │                   │                   │
       │                   │ 2. Get authToken  │                   │
       │                   │<──────────────────│                   │
       │                   │                   │                   │
       │                   │ 3. Check backend  │                   │
       │                   │   /health         │                   │
       │                   │──────────────────────────────────────>│
       │                   │                   │                   │
       │                   │ 4. Get unsynced   │                   │
       │                   │    leads          │                   │
       │                   │<──────────────────│                   │
       │                   │                   │                   │
       │                   │ 5. For each lead: │                   │
       │                   │    POST /leads    │                   │
       │                   │──────────────────────────────────────>│
       │                   │                   │                   │
       │                   │                   │   6. Create/find  │
       │                   │                   │      group by     │
       │                   │                   │      FB Group ID  │
       │                   │                   │                   │
       │                   │                   │   7. Save lead    │
       │                   │                   │      to DB        │
       │                   │                   │                   │
       │                   │ 8. Mark synced    │                   │
       │                   │──────────────────>│                   │
       │                   │                   │                   │
       │ 9. "Synced X      │                   │                   │
       │    leads!"        │                   │                   │
       │<──────────────────│                   │                   │
       │                   │                   │                   │
```

---

## Project Structure

```
group_collector/
├── manifest.json          # Chrome extension manifest (v3)
├── background.js          # Service worker for extension
├── content.js             # Injected into Facebook pages
├── popup.html             # Extension popup UI
├── popup.js               # Popup logic (login, stats)
├── popup.css              # Popup styles
├── extension-auth.js      # Auth helper for web app
├── config.js              # Configuration
├── icons/                 # Extension icons
│
├── backend/               # Node.js/Express API
│   ├── server.js          # Main server file
│   ├── package.json
│   ├── .env               # Environment variables
│   ├── config/
│   │   └── database.js    # PostgreSQL connection
│   ├── middleware/
│   │   └── auth.js        # JWT authentication
│   ├── routes/
│   │   ├── auth.js        # /api/auth routes
│   │   ├── leads.js       # /api/leads routes
│   │   ├── groups.js      # /api/groups routes
│   │   ├── stats.js       # /api/stats routes
│   │   └── integrations.js
│   └── migrations/
│       └── 001_initial_schema.sql
│
└── frontend/              # Next.js web dashboard
    ├── pages/
    │   ├── dashboard.tsx
    │   ├── login.tsx
    │   └── groups/
    │       ├── index.tsx
    │       └── [id].tsx
    ├── components/
    ├── lib/
    │   └── api.ts
    └── context/
        └── AuthContext.tsx
```

---

## Prerequisites

Before you begin, ensure you have:

- **Node.js** v18 or higher
- **PostgreSQL** v14 or higher
- **Chrome Browser** (for extension)
- **Git** (optional, for cloning)

---

## Local Setup

### Step 1: Clone/Download the Project

```bash
cd C:\Users\pavan\OneDrive\Desktop\internship
# Project is already at: group_collector/
```

### Step 2: Setup PostgreSQL Database

1. **Install PostgreSQL** if not already installed
2. **Create a database:**

```sql
CREATE DATABASE group_lead_collector;
```

3. **Run the migration** to create tables:

```bash
cd backend
psql -U postgres -d group_lead_collector -f migrations/001_initial_schema.sql
```

Or manually run the SQL from `backend/migrations/001_initial_schema.sql`

### Step 3: Configure Backend Environment

Create or edit `backend/.env`:

```env
# Database
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/group_lead_collector

# JWT Secrets (generate random strings)
JWT_SECRET=your-super-secret-jwt-key-change-this
JWT_REFRESH_SECRET=your-refresh-token-secret-change-this

# Server
PORT=5000
NODE_ENV=development

# Frontend URL (for CORS)
FRONTEND_URL=http://localhost:3000
```

### Step 4: Install Dependencies & Start Backend

```bash
# Terminal 1: Backend
cd backend
npm install
npm start
```

You should see:
```
Server running on port 5000
Environment: development
```

### Step 5: Install Dependencies & Start Frontend

```bash
# Terminal 2: Frontend
cd frontend
npm install
npm run dev
```

You should see:
```
ready - started server on http://localhost:3000
```

### Step 6: Load Chrome Extension

1. Open Chrome and go to: `chrome://extensions`
2. Enable **Developer mode** (toggle in top right)
3. Click **Load unpacked**
4. Select the `group_collector` folder (the root folder containing manifest.json)
5. The extension icon should appear in your toolbar

### Step 7: Verify Everything Works

1. **Backend health check:** Open http://localhost:5000/health
   - Should show: `{"status":"ok","timestamp":"..."}`

2. **Frontend:** Open http://localhost:3000
   - Should show login page

3. **Extension:** Click the extension icon
   - Should show Sign In form

---

## Usage Guide

### 1. Sign Up / Sign In

1. Click the **extension icon** in Chrome toolbar
2. Click **Sign Up** tab and create an account:
   - Enter your name, email, password
   - Click **Create Account**
3. Or **Sign In** if you already have an account

### 2. Navigate to Facebook Group

1. Go to your Facebook Group
2. Click **Member requests** (or go to `/member-requests` URL)
3. Example: `https://www.facebook.com/groups/123456789/member-requests`

### 3. Capture Leads

1. You should see a **blue control panel** on the right side
2. Click **"Add Capture Buttons"** - this scans the page
3. Click **"Capture"** button on each member request card
4. Or click **"Capture All Visible"** to capture all at once

### 4. Sync to Database

1. Click **"Sync to Database"** button
2. Wait for sync to complete
3. You'll see a notification: "Synced X leads!"

### 5. View in Dashboard

1. Open http://localhost:3000/dashboard
2. Or click **"Open Dashboard"** in the extension popup
3. Click on a group to see all leads
4. Export to CSV if needed

---

## API Reference

### Authentication

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/auth/register` | POST | Create new account |
| `/api/auth/login` | POST | Login and get tokens |
| `/api/auth/refresh` | POST | Refresh access token |
| `/api/auth/logout` | POST | Invalidate tokens |

### Leads

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/leads` | GET | Get all leads (with filters) |
| `/api/leads` | POST | Create a new lead |
| `/api/leads/export` | GET | Export leads as CSV |

### Groups

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/groups` | GET | Get all groups |
| `/api/groups/:id` | GET | Get single group |
| `/api/groups` | POST | Create/update group |
| `/api/groups/:id/toggle` | PATCH | Toggle group active status |

---

## Troubleshooting

### "Not logged in" Error

**Problem:** Clicking "Sync to Database" shows "Not logged in"

**Solution:**
1. Click extension icon → Sign In with your credentials
2. Reload the Facebook page (F5)
3. Try sync again

### "Backend not running" Error

**Problem:** Sync fails with backend error

**Solution:**
1. Make sure backend is running:
   ```bash
   cd backend && npm start
   ```
2. Check http://localhost:5000/health
3. Check backend console for errors

### Cards Not Detected

**Problem:** "No cards found" when clicking "Add Capture Buttons"

**Solution:**
1. Make sure you're on the Member Requests page
2. URL should contain `/member-requests` or `/pending`
3. Scroll down to load more cards
4. Click **"Debug Page"** to see what's detected

### Extension Not Loading

**Problem:** Extension doesn't appear or crashes

**Solution:**
1. Go to `chrome://extensions`
2. Click **Reload** on the extension
3. Check for errors in the extension card
4. Click "Errors" to see detailed error messages

### Database Connection Failed

**Problem:** Backend can't connect to PostgreSQL

**Solution:**
1. Make sure PostgreSQL is running
2. Check `backend/.env` has correct credentials
3. Test connection:
   ```bash
   psql -U postgres -d group_lead_collector
   ```

---

## Quick Start Commands

```bash
# Start everything (run in separate terminals)

# Terminal 1: Backend
cd backend && npm start

# Terminal 2: Frontend
cd frontend && npm run dev

# Then:
# 1. Load extension in Chrome (chrome://extensions → Load unpacked)
# 2. Click extension icon → Sign Up/Sign In
# 3. Go to Facebook Group → Member Requests
# 4. Capture leads → Sync to Database
# 5. View at http://localhost:3000/dashboard
```

---

## Tech Stack

- **Extension:** Chrome Manifest V3, Vanilla JS
- **Backend:** Node.js, Express, PostgreSQL
- **Frontend:** Next.js, React, TypeScript
- **Auth:** JWT (Access + Refresh tokens)

---

## License

MIT License - See LICENSE file for details.
