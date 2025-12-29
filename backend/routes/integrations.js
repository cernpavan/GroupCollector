const express = require('express');
const router = express.Router();
const { google } = require('googleapis');
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');

// Google OAuth2 client
const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI
);

// Get Google Sheets integration status (per-group or global)
router.get('/sheets', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { groupId } = req.query;

    let result;
    if (groupId) {
      // Get integration for specific group
      result = await db.query(
        `SELECT id, spreadsheet_id, spreadsheet_name, sheet_name, is_active, group_id 
         FROM google_sheets_integrations 
         WHERE user_id = $1 AND group_id = $2`,
        [userId, groupId]
      );
    } else {
      // Get global integration (backward compatibility)
      result = await db.query(
        `SELECT id, spreadsheet_id, spreadsheet_name, sheet_name, is_active, group_id 
         FROM google_sheets_integrations 
         WHERE user_id = $1 AND group_id IS NULL`,
        [userId]
      );
    }

    if (result.rows.length === 0) {
      return res.json({ connected: false });
    }

    const integration = result.rows[0];
    res.json({
      connected: integration.is_active,
      sheetName: integration.spreadsheet_name,
      sheetId: integration.spreadsheet_id,
      groupId: integration.group_id
    });

  } catch (error) {
    console.error('Error fetching sheets integration:', error);
    res.status(500).json({ error: 'Failed to fetch integration status' });
  }
});

// Generate Google OAuth URL (supports groupId in state)
router.get('/sheets/auth-url', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { groupId } = req.query;

    // Encode userId and groupId in state
    const state = JSON.stringify({ userId, groupId: groupId || null });

    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: [
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/userinfo.email'
      ],
      state: Buffer.from(state).toString('base64')
    });

    res.json({ authUrl });

  } catch (error) {
    console.error('Error generating auth URL:', error);
    res.status(500).json({ error: 'Failed to generate auth URL' });
  }
});

// Handle Google OAuth callback
router.get('/sheets/callback', async (req, res) => {
  try {
    const { code, state } = req.query;

    if (!code || !state) {
      return res.redirect(`${process.env.FRONTEND_URL}/integrations?error=invalid_request`);
    }

    // Decode state to get userId and groupId
    const stateData = JSON.parse(Buffer.from(state, 'base64').toString());
    const { userId, groupId } = stateData;

    if (!userId) {
      return res.redirect(`${process.env.FRONTEND_URL}/integrations?error=invalid_request`);
    }

    // Exchange code for tokens
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);

    // Get user info
    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const userInfo = await oauth2.userinfo.get();

    // Store tokens
    const expiresAt = new Date(Date.now() + (tokens.expiry_date || 3600000));

    if (groupId) {
      // Per-group integration - check if exists first
      const existing = await db.query(
        'SELECT id FROM google_sheets_integrations WHERE user_id = $1 AND group_id = $2',
        [userId, groupId]
      );

      if (existing.rows.length > 0) {
        // Update existing
        await db.query(
          `UPDATE google_sheets_integrations SET
            google_user_id = $1,
            access_token = $2,
            refresh_token = $3,
            token_expires_at = $4,
            is_active = true,
            updated_at = CURRENT_TIMESTAMP
           WHERE user_id = $5 AND group_id = $6`,
          [userInfo.data.id, tokens.access_token, tokens.refresh_token, expiresAt, userId, groupId]
        );
      } else {
        // Insert new
        await db.query(
          `INSERT INTO google_sheets_integrations
           (user_id, group_id, google_user_id, access_token, refresh_token, token_expires_at, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, true)`,
          [userId, groupId, userInfo.data.id, tokens.access_token, tokens.refresh_token, expiresAt]
        );
      }
      res.redirect(`${process.env.FRONTEND_URL}/groups/${groupId}?sheets_connected=true`);
    } else {
      // Global integration (backward compatibility) - check if exists first
      const existing = await db.query(
        'SELECT id FROM google_sheets_integrations WHERE user_id = $1 AND group_id IS NULL',
        [userId]
      );

      if (existing.rows.length > 0) {
        // Update existing
        await db.query(
          `UPDATE google_sheets_integrations SET
            google_user_id = $1,
            access_token = $2,
            refresh_token = $3,
            token_expires_at = $4,
            is_active = true,
            updated_at = CURRENT_TIMESTAMP
           WHERE user_id = $5 AND group_id IS NULL`,
          [userInfo.data.id, tokens.access_token, tokens.refresh_token, expiresAt, userId]
        );
      } else {
        // Insert new
        await db.query(
          `INSERT INTO google_sheets_integrations
           (user_id, google_user_id, access_token, refresh_token, token_expires_at, is_active)
           VALUES ($1, $2, $3, $4, $5, true)`,
          [userId, userInfo.data.id, tokens.access_token, tokens.refresh_token, expiresAt]
        );
      }
      res.redirect(`${process.env.FRONTEND_URL}/integrations?success=true`);
    }

  } catch (error) {
    console.error('Error handling OAuth callback:', error);
    res.redirect(`${process.env.FRONTEND_URL}/integrations?error=auth_failed`);
  }
});

// Configure spreadsheet (supports per-group)
router.post('/sheets/configure', [
  authenticateToken,
  body('spreadsheetId').optional(),
  body('spreadsheetName').optional(),
  body('fieldMapping').isObject()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const userId = req.user.userId;
    const { spreadsheetId, spreadsheetName, sheetName, fieldMapping, groupId } = req.body;

    // Get integration (per-group or global)
    let integration;
    if (groupId) {
      integration = await db.query(
        'SELECT access_token, refresh_token FROM google_sheets_integrations WHERE user_id = $1 AND group_id = $2',
        [userId, groupId]
      );
    } else {
      integration = await db.query(
        'SELECT access_token, refresh_token FROM google_sheets_integrations WHERE user_id = $1 AND group_id IS NULL',
        [userId]
      );
    }

    if (integration.rows.length === 0) {
      return res.status(400).json({ error: 'Google Sheets not connected' });
    }

    // Set up OAuth client
    oauth2Client.setCredentials({
      access_token: integration.rows[0].access_token,
      refresh_token: integration.rows[0].refresh_token
    });

    const sheets = google.sheets({ version: 'v4', auth: oauth2Client });

    let finalSpreadsheetId = spreadsheetId;
    let finalSpreadsheetName = spreadsheetName;

    // Create new spreadsheet if not provided
    if (!spreadsheetId) {
      const spreadsheet = await sheets.spreadsheets.create({
        requestBody: {
          properties: {
            title: spreadsheetName || 'Group Lead Collector'
          }
        }
      });

      finalSpreadsheetId = spreadsheet.data.spreadsheetId;
      finalSpreadsheetName = spreadsheet.data.properties.title;
    }

    // Add headers to sheet
    const headers = ['Name', 'Facebook Profile ID', 'Profile URL', 'Group Name', 'Captured At'];
    Object.values(fieldMapping).forEach(field => {
      headers.push(field);
    });

    await sheets.spreadsheets.values.update({
      spreadsheetId: finalSpreadsheetId,
      range: `${sheetName || 'Sheet1'}!A1`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [headers]
      }
    });

    // Update integration
    if (groupId) {
      await db.query(
        `UPDATE google_sheets_integrations 
         SET spreadsheet_id = $1, spreadsheet_name = $2, sheet_name = $3, field_mapping = $4 
         WHERE user_id = $5 AND group_id = $6`,
        [finalSpreadsheetId, finalSpreadsheetName, sheetName || 'Sheet1', JSON.stringify(fieldMapping), userId, groupId]
      );
    } else {
      await db.query(
        `UPDATE google_sheets_integrations 
         SET spreadsheet_id = $1, spreadsheet_name = $2, sheet_name = $3, field_mapping = $4 
         WHERE user_id = $5 AND group_id IS NULL`,
        [finalSpreadsheetId, finalSpreadsheetName, sheetName || 'Sheet1', JSON.stringify(fieldMapping), userId]
      );
    }

    res.json({
      success: true,
      spreadsheetId: finalSpreadsheetId,
      spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${finalSpreadsheetId}`
    });

  } catch (error) {
    console.error('Error configuring spreadsheet:', error);
    res.status(500).json({ error: 'Failed to configure spreadsheet' });
  }
});

// Disconnect Google Sheets (supports per-group)
router.delete('/sheets', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { groupId } = req.query;

    if (groupId) {
      await db.query(
        'UPDATE google_sheets_integrations SET is_active = false WHERE user_id = $1 AND group_id = $2',
        [userId, groupId]
      );
    } else {
      await db.query(
        'UPDATE google_sheets_integrations SET is_active = false WHERE user_id = $1 AND group_id IS NULL',
        [userId]
      );
    }

    res.json({ success: true });

  } catch (error) {
    console.error('Error disconnecting sheets:', error);
    res.status(500).json({ error: 'Failed to disconnect' });
  }
});

// Sync lead to Google Sheets (called from leads route)
async function syncLeadToSheets(userId, lead) {
  try {
    // Get integration - prefer per-group, fallback to global
    let integration = await db.query(
      `SELECT * FROM google_sheets_integrations 
       WHERE user_id = $1 AND group_id = $2 AND is_active = true`,
      [userId, lead.group_id]
    );

    // Fallback to global integration if no per-group integration
    if (integration.rows.length === 0) {
      integration = await db.query(
        `SELECT * FROM google_sheets_integrations 
         WHERE user_id = $1 AND group_id IS NULL AND is_active = true`,
        [userId]
      );
    }

    if (integration.rows.length === 0) {
      return; // No active integration
    }

    const config = integration.rows[0];

    // Check token expiration
    if (new Date(config.token_expires_at) < new Date()) {
      // Refresh token
      oauth2Client.setCredentials({
        refresh_token: config.refresh_token
      });

      const { credentials } = await oauth2Client.refreshAccessToken();
      
      // Update stored token
      await db.query(
        'UPDATE google_sheets_integrations SET access_token = $1, token_expires_at = $2 WHERE user_id = $3',
        [credentials.access_token, new Date(credentials.expiry_date), userId]
      );

      oauth2Client.setCredentials(credentials);
    } else {
      oauth2Client.setCredentials({
        access_token: config.access_token,
        refresh_token: config.refresh_token
      });
    }

    const sheets = google.sheets({ version: 'v4', auth: oauth2Client });

    // Prepare row data
    const row = [
      lead.name,
      lead.facebook_profile_id,
      lead.profile_url,
      lead.group_name || '',
      new Date(lead.captured_at).toISOString()
    ];

    // Add answer fields based on mapping
    const fieldMapping = config.field_mapping || {};
    Object.keys(fieldMapping).forEach(key => {
      const answer = lead.answers[key];
      row.push(answer ? answer.answer : '');
    });

    // Append row
    await sheets.spreadsheets.values.append({
      spreadsheetId: config.spreadsheet_id,
      range: `${config.sheet_name}!A:A`,
      valueInputOption: 'RAW',
      requestBody: {
        values: [row]
      }
    });

    // Mark as synced
    await db.query(
      'UPDATE leads SET synced_to_sheets = true, synced_at = CURRENT_TIMESTAMP, synced_to_group_sheet_id = $2 WHERE id = $1',
      [lead.id, config.id]
    );

    console.log('Lead synced to sheets:', lead.id);

  } catch (error) {
    console.error('Error syncing to sheets:', error);
    throw error;
  }
}

module.exports = router;
module.exports.syncLeadToSheets = syncLeadToSheets;






