const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const db = require('../config/database');
const axios = require('axios');

// Get Facebook connection status
router.get('/status', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;

    const result = await db.query(
      'SELECT * FROM facebook_connections WHERE user_id = $1',
      [userId]
    );

    if (result.rows.length === 0) {
      return res.json({ connected: false });
    }

    const connection = result.rows[0];
    
    // Check if token is expired
    const isExpired = connection.token_expires_at && new Date(connection.token_expires_at) < new Date();
    
    res.json({
      connected: !isExpired,
      expiresAt: connection.token_expires_at,
      permissions: connection.permissions || []
    });

  } catch (error) {
    console.error('Error checking Facebook status:', error);
    res.status(500).json({ error: 'Failed to check Facebook connection' });
  }
});

// Generate Facebook OAuth URL
router.get('/auth-url', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const redirectUri = `${process.env.API_URL}/api/facebook/callback`;
    
    const authUrl = `https://www.facebook.com/v18.0/dialog/oauth?` +
      `client_id=${process.env.FACEBOOK_APP_ID}&` +
      `redirect_uri=${encodeURIComponent(redirectUri)}&` +
      `scope=groups_access_member_info,groups_show_list&` +
      `state=${userId}&` +
      `response_type=code`;

    res.json({ authUrl });

  } catch (error) {
    console.error('Error generating auth URL:', error);
    res.status(500).json({ error: 'Failed to generate auth URL' });
  }
});

// Handle Facebook OAuth callback
router.get('/callback', async (req, res) => {
  try {
    const { code, state: userId } = req.query;

    if (!code || !userId) {
      return res.redirect(`${process.env.FRONTEND_URL}/groups/connect?error=invalid_request`);
    }

    // Exchange code for access token
    const tokenResponse = await axios.get('https://graph.facebook.com/v18.0/oauth/access_token', {
      params: {
        client_id: process.env.FACEBOOK_APP_ID,
        client_secret: process.env.FACEBOOK_APP_SECRET,
        redirect_uri: `${process.env.API_URL}/api/facebook/callback`,
        code
      }
    });

    const { access_token, expires_in } = tokenResponse.data;

    // Get user info
    const userResponse = await axios.get('https://graph.facebook.com/v18.0/me', {
      params: {
        access_token,
        fields: 'id,name,email'
      }
    });

    const facebookUser = userResponse.data;
    const expiresAt = expires_in ? new Date(Date.now() + expires_in * 1000) : null;

    // Store connection
    await db.query(
      `INSERT INTO facebook_connections 
       (user_id, facebook_user_id, access_token, token_expires_at, permissions) 
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, facebook_user_id) 
       DO UPDATE SET 
         access_token = $3,
         token_expires_at = $4,
         permissions = $5,
         updated_at = CURRENT_TIMESTAMP`,
      [userId, facebookUser.id, access_token, expiresAt, ['groups_access_member_info', 'groups_show_list']]
    );

    res.redirect(`${process.env.FRONTEND_URL}/groups/connect?success=true`);

  } catch (error) {
    console.error('Error handling Facebook callback:', error);
    res.redirect(`${process.env.FRONTEND_URL}/groups/connect?error=auth_failed`);
  }
});

// Get user's Facebook groups (where they are admin)
router.get('/groups', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;

    // Get Facebook connection
    const connectionResult = await db.query(
      'SELECT access_token, token_expires_at FROM facebook_connections WHERE user_id = $1',
      [userId]
    );

    if (connectionResult.rows.length === 0) {
      return res.status(400).json({ error: 'Facebook not connected' });
    }

    const connection = connectionResult.rows[0];

    // Check if token is expired
    if (connection.token_expires_at && new Date(connection.token_expires_at) < new Date()) {
      return res.status(401).json({ error: 'Facebook token expired. Please reconnect.' });
    }

    // Fetch groups where user is admin
    const groupsResponse = await axios.get('https://graph.facebook.com/v18.0/me/groups', {
      params: {
        access_token: connection.access_token,
        fields: 'id,name,administrator',
        admin_only: true
      }
    });

    const groups = groupsResponse.data.data || [];

    res.json({ groups });

  } catch (error) {
    console.error('Error fetching Facebook groups:', error);
    if (error.response?.status === 401) {
      return res.status(401).json({ error: 'Facebook token expired. Please reconnect.' });
    }
    res.status(500).json({ error: 'Failed to fetch groups' });
  }
});

// Disconnect Facebook
router.delete('/', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;

    await db.query(
      'DELETE FROM facebook_connections WHERE user_id = $1',
      [userId]
    );

    res.json({ success: true });

  } catch (error) {
    console.error('Error disconnecting Facebook:', error);
    res.status(500).json({ error: 'Failed to disconnect Facebook' });
  }
});

module.exports = router;




