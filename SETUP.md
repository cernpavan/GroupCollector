# Group Lead Collector - Setup Guide

A full-stack application with Chrome extension for automatically capturing and organizing Facebook Group join-question data.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Technology Stack](#technology-stack)
3. [Project Architecture](#project-architecture)
4. [Prerequisites](#prerequisites)
5. [Installation](#installation)
6. [Configuration](#configuration)
7. [Database Setup](#database-setup)
8. [Running the Application](#running-the-application)
9. [Chrome Extension Setup](#chrome-extension-setup)
10. [API Endpoints](#api-endpoints)
11. [Troubleshooting](#troubleshooting)

---

## Project Overview

**Group Lead Collector** is a tool designed for Facebook Group administrators to automatically capture member join request data (answers to screening questions). The system consists of:

- **Chrome Extension**: Captures data from Facebook Groups admin panel
- **Backend API**: Node.js/Express server for data storage and management
- **Frontend Dashboard**: Next.js web application for viewing and managing leads
- **Google Sheets Integration**: Export leads directly to Google Sheets

---

## Technology Stack

### Backend
| Technology | Version | Purpose |
|------------|---------|---------|
| Node.js | 18+ | Runtime environment |
| Express.js | 4.18.x | Web framework |
| PostgreSQL | 14+ | Database |
| JWT | - | Authentication |
| bcryptjs | 2.4.x | Password hashing |
| Passport.js | 0.7.x | OAuth authentication |
| Stripe | 14.x | Payment processing |
| Nodemailer | 6.9.x | Email service |
| googleapis | 129.x | Google Sheets integration |

### Frontend
| Technology | Version | Purpose |
|------------|---------|---------|
| Next.js | 14.x | React framework |
| React | 18.x | UI library |
| TypeScript | 5.x | Type safety |
| Tailwind CSS | 3.4.x | Styling |
| Chart.js | 4.4.x | Data visualization |
| SWR | 2.2.x | Data fetching |
| Axios | 1.6.x | HTTP client |
| react-hot-toast | 2.4.x | Notifications |

### Chrome Extension
| Technology | Purpose |
|------------|---------|
| Manifest V3 | Extension manifest format |
| Service Worker | Background processing |
| Content Scripts | Facebook page interaction |
| Chrome Storage API | Local data storage |

### Development Tools
| Tool | Purpose |
|------|---------|
| Nodemon | Auto-restart server |
| Concurrently | Run multiple scripts |
| ESLint | Code linting |
| PostCSS | CSS processing |

---

## Project Architecture

```
group_collector/
├── backend/                 # Express.js API server
│   ├── config/             # Database configuration
│   ├── middleware/         # Auth & validation middleware
│   ├── migrations/         # SQL migration files
│   ├── routes/             # API route handlers
│   ├── server.js           # Main server entry point
│   └── package.json
│
├── frontend/               # Next.js dashboard
│   ├── components/         # React components
│   ├── context/            # React context providers
│   ├── lib/                # Utility functions
│   ├── pages/              # Next.js pages
│   ├── styles/             # CSS styles
│   └── package.json
│
├── icons/                  # Extension icons
├── scripts/                # Setup scripts
│
├── background.js           # Extension service worker
├── content.js              # Facebook content script
├── popup.html              # Extension popup UI
├── popup.js                # Extension popup logic
├── popup.css               # Extension popup styles
├── manifest.json           # Chrome extension manifest
├── config.js               # Extension configuration
├── extension-auth.js       # Extension authentication
│
└── package.json            # Root package.json
```

---

## Prerequisites

Before you begin, ensure you have the following installed:

### Required Software

1. **Node.js** (v18 or higher)
   - Download: https://nodejs.org/
   - Verify: `node --version`

2. **npm** (comes with Node.js)
   - Verify: `npm --version`

3. **PostgreSQL** (v14 or higher)
   - Download: https://www.postgresql.org/download/
   - Or use cloud service: [Neon DB](https://neon.tech/) / [Supabase](https://supabase.com/)
   - Verify: `psql --version`

4. **Google Chrome** (latest version)
   - For running the extension

### Optional (for full features)

- **Facebook Developer Account**: For Facebook OAuth
- **Google Cloud Console Account**: For Google Sheets integration
- **Stripe Account**: For payment processing

---

## Installation

### Step 1: Clone the Repository

```bash
git clone <repository-url>
cd group_collector
```

### Step 2: Run Setup Script (Recommended)

```bash
npm run setup
```

This script will:
- Check Node.js version
- Check PostgreSQL installation
- Generate secure JWT secrets
- Create `.env` files
- Install all dependencies

### Step 3: Manual Installation (Alternative)

If you prefer manual setup:

```bash
# Install root dependencies
npm install

# Install backend dependencies
cd backend
npm install
cd ..

# Install frontend dependencies
cd frontend
npm install
cd ..
```

Or use the combined command:

```bash
npm run install:all
```

---

## Configuration

### Backend Configuration

Create `backend/.env` file with the following variables:

```env
# Server Configuration
NODE_ENV=development
PORT=5000
API_URL=http://localhost:5000
FRONTEND_URL=http://localhost:3000

# Database - PostgreSQL connection string
# For local PostgreSQL:
DATABASE_URL=postgresql://username:password@localhost:5432/group_lead_collector

# For Neon DB (cloud):
# DATABASE_URL=postgresql://user:password@host/database?sslmode=require

# For Supabase:
# DATABASE_URL=postgresql://postgres:password@host:5432/postgres

# JWT Secrets (generate random strings for production)
JWT_SECRET=your-super-secret-jwt-key-minimum-32-characters
JWT_REFRESH_SECRET=your-super-secret-refresh-key-minimum-32-characters
JWT_EXPIRES_IN=1h
JWT_REFRESH_EXPIRES_IN=7d

# Facebook OAuth (optional)
FACEBOOK_APP_ID=your-facebook-app-id
FACEBOOK_APP_SECRET=your-facebook-app-secret
FACEBOOK_CALLBACK_URL=http://localhost:5000/api/auth/facebook/callback

# Google OAuth (required for Sheets integration)
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_REDIRECT_URI=http://localhost:5000/api/integrations/sheets/callback

# Stripe (optional - for payments)
STRIPE_SECRET_KEY=sk_test_your-stripe-secret-key
STRIPE_WEBHOOK_SECRET=whsec_your-webhook-secret
STRIPE_PRICE_ID=price_your-price-id

# Email (optional)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password

# Trial Configuration
TRIAL_DAYS=7
```

### Frontend Configuration

Create `frontend/.env.local` file:

```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_your-stripe-publishable-key
```

### Extension Configuration

Edit `config.js` if needed:

```javascript
const CONFIG = {
  API_BASE_URL: 'http://localhost:5000/api',
  VERSION: '1.0.0'
};
```

---

## Database Setup

### Option 1: Local PostgreSQL

1. **Create Database**:

```bash
# Connect to PostgreSQL
psql -U postgres

# Create database
CREATE DATABASE group_lead_collector;

# Exit
\q
```

2. **Run Migrations**:

```bash
cd backend

# Run initial schema
psql -U postgres -d group_lead_collector -f migrations/001_initial_schema.sql

# Run additional migrations
psql -U postgres -d group_lead_collector -f migrations/002_per_group_sheets.sql
psql -U postgres -d group_lead_collector -f migrations/003_add_email_to_leads.sql
```

### Option 2: Cloud Database (Neon/Supabase)

1. Create an account on [Neon](https://neon.tech/) or [Supabase](https://supabase.com/)
2. Create a new project/database
3. Copy the connection string to `DATABASE_URL` in `backend/.env`
4. Run migrations using the SQL editor in the dashboard

### Database Schema Overview

| Table | Purpose |
|-------|---------|
| `users` | User accounts |
| `facebook_connections` | Facebook OAuth tokens |
| `groups` | Facebook groups being monitored |
| `group_questions` | Join question mappings |
| `leads` | Captured lead data |
| `google_sheets_integrations` | Google Sheets connections |
| `subscriptions` | User subscription status |
| `capture_errors` | Error logging |
| `activity_log` | User activity tracking |

---

## Running the Application

### Development Mode

Run both backend and frontend simultaneously:

```bash
npm run dev
```

This uses `concurrently` to run:
- Backend on `http://localhost:5000`
- Frontend on `http://localhost:3000`

### Run Services Separately

**Backend only:**
```bash
npm run backend:dev
# or
cd backend && npm run dev
```

**Frontend only:**
```bash
npm run frontend:dev
# or
cd frontend && npm run dev
```

### Production Mode

**Backend:**
```bash
npm run backend:start
# or
cd backend && npm start
```

**Frontend:**
```bash
npm run frontend:build
npm run frontend:start
# or
cd frontend && npm run build && npm start
```

---

## Chrome Extension Setup

### Loading the Extension

1. Open Google Chrome
2. Navigate to `chrome://extensions/`
3. Enable **Developer mode** (toggle in top-right corner)
4. Click **Load unpacked**
5. Select the `group_collector` project root directory
6. The extension icon should appear in your toolbar

### Extension Permissions

The extension requires these permissions:
- `storage` - Store local data
- `identity` - OAuth authentication
- `tabs` - Access active tabs
- `cookies` - Session management
- `notifications` - Show alerts
- `alarms` - Background tasks

### Using the Extension

1. Click the extension icon to open the popup
2. Log in with your account (or register)
3. Navigate to a Facebook Group's member requests page
4. The extension will automatically capture join request data
5. View captured leads in the dashboard at `http://localhost:3000`

---

## API Endpoints

### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login user |
| POST | `/api/auth/refresh` | Refresh JWT token |
| GET | `/api/auth/me` | Get current user |

### Leads
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/leads` | Get all leads |
| POST | `/api/leads` | Create new lead |
| GET | `/api/leads/:id` | Get single lead |
| DELETE | `/api/leads/:id` | Delete lead |

### Groups
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/groups` | Get all groups |
| POST | `/api/groups` | Create/update group |
| GET | `/api/groups/:id` | Get single group |

### Integrations
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/integrations/sheets/auth` | Start Google auth |
| GET | `/api/integrations/sheets/callback` | OAuth callback |
| POST | `/api/integrations/sheets/sync` | Sync to Sheets |

### Health Check
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Server health status |

---

## Troubleshooting

### Common Issues

#### 1. Database Connection Failed

```
Error: Database connection failed
```

**Solutions:**
- Check if PostgreSQL is running
- Verify `DATABASE_URL` in `backend/.env`
- For cloud DB, ensure SSL is configured correctly
- Check firewall/network settings

#### 2. CORS Errors

```
Access to XMLHttpRequest blocked by CORS policy
```

**Solutions:**
- Ensure backend is running on correct port
- Check `FRONTEND_URL` in backend `.env`
- Verify Chrome extension origin is allowed

#### 3. Extension Not Capturing Data

**Solutions:**
- Ensure you're on a Facebook Groups member requests page
- Check browser console for errors
- Verify backend is running and accessible
- Re-authenticate in the extension popup

#### 4. JWT Token Expired

```
Error: jwt expired
```

**Solutions:**
- Log out and log in again
- Check `JWT_EXPIRES_IN` configuration
- Ensure refresh token mechanism is working

#### 5. Google Sheets Sync Failed

**Solutions:**
- Re-authenticate with Google
- Check Google Cloud Console credentials
- Ensure required scopes are enabled
- Verify spreadsheet permissions

### Checking Logs

**Backend logs:**
```bash
# Logs appear in terminal when running dev server
npm run backend:dev
```

**Frontend logs:**
```bash
# Check browser developer console
# Press F12 or Ctrl+Shift+I
```

**Extension logs:**
```bash
# Go to chrome://extensions/
# Click "Inspect views: service worker" on the extension
```

---

## Support

For issues and feature requests, please create an issue in the repository.

---

## License

MIT License - See LICENSE file for details.
