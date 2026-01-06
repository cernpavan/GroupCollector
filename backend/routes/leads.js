const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');

// Get all leads
router.get('/', authenticateToken, async (req, res) => {
  try {
    const { groupId, startDate, endDate, limit = 100, offset = 0 } = req.query;
    const userId = req.user.userId;

    let query = `
      SELECT l.*, l.email, g.name as group_name
      FROM leads l
      JOIN groups g ON l.group_id = g.id
      WHERE l.user_id = $1
    `;
    const params = [userId];
    let paramCount = 1;

    if (groupId) {
      paramCount++;
      query += ` AND l.group_id = $${paramCount}`;
      params.push(groupId);
    }

    if (startDate) {
      paramCount++;
      query += ` AND l.captured_at >= $${paramCount}`;
      params.push(startDate);
    }

    if (endDate) {
      paramCount++;
      query += ` AND l.captured_at <= $${paramCount}`;
      params.push(endDate);
    }

    query += ` ORDER BY l.captured_at DESC LIMIT $${paramCount + 1} OFFSET $${paramCount + 2}`;
    params.push(limit, offset);

    const result = await db.query(query, params);

    // Get total count
    const countQuery = `
      SELECT COUNT(*) 
      FROM leads l 
      WHERE l.user_id = $1
      ${groupId ? ' AND l.group_id = $2' : ''}
    `;
    const countParams = groupId ? [userId, groupId] : [userId];
    const countResult = await db.query(countQuery, countParams);

    res.json({
      leads: result.rows,
      total: parseInt(countResult.rows[0].count),
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

  } catch (error) {
    console.error('Error fetching leads:', error);
    res.status(500).json({ error: 'Failed to fetch leads' });
  }
});

// Create lead (from extension)
router.post('/', [
  authenticateToken,
  body('facebookProfileId').notEmpty(),
  body('name').notEmpty(),
  body('groupId').notEmpty(),
  body('questions').isArray()
], async (req, res) => {
  // Log incoming POST request for debugging
  console.log('POST /api/leads received:', {
    origin: req.get('origin'),
    hasAuth: !!req.get('authorization'),
    userId: req.user?.userId,
    bodyKeys: Object.keys(req.body || {})
  });

  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      console.log('Validation errors:', errors.array());
      return res.status(400).json({ errors: errors.array() });
    }

    const userId = req.user.userId;
    const {
      facebookProfileId,
      name,
      email,
      profileUrl,
      groupId,
      groupName,
      questions,
      timestamp
    } = req.body;

    // Try to find group - first by UUID, then by Facebook Group ID
    let actualGroupId = null;
    let groupCheck;

    // Check if groupId looks like a UUID
    const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(groupId);

    if (isUUID) {
      // Try to find by UUID first
      groupCheck = await db.query(
        'SELECT id, facebook_group_id FROM groups WHERE id = $1 AND user_id = $2',
        [groupId, userId]
      );
      if (groupCheck.rows.length > 0) {
        actualGroupId = groupCheck.rows[0].id;
      }
    }

    // If not found by UUID, try to find by Facebook Group ID
    if (!actualGroupId) {
      groupCheck = await db.query(
        'SELECT id, facebook_group_id FROM groups WHERE facebook_group_id = $1 AND user_id = $2',
        [groupId, userId]
      );
      if (groupCheck.rows.length > 0) {
        actualGroupId = groupCheck.rows[0].id;
      }
    }

    // If still not found, create a new group
    if (!actualGroupId) {
      console.log('Creating new group for Facebook Group ID:', groupId);
      const newGroup = await db.query(
        'INSERT INTO groups (user_id, facebook_group_id, name) VALUES ($1, $2, $3) RETURNING id',
        [userId, groupId, groupName || 'Unknown Group']
      );
      actualGroupId = newGroup.rows[0].id;
    }

    console.log('Using group ID:', actualGroupId, 'for Facebook Group:', groupId);

    // Convert questions array to JSONB
    const answers = {};
    questions.forEach((q, index) => {
      answers[`question_${index + 1}`] = {
        question: q.question,
        answer: q.answer
      };
    });

    // Check for duplicate
    const duplicateCheck = await db.query(
      'SELECT id FROM leads WHERE group_id = $1 AND facebook_profile_id = $2',
      [actualGroupId, facebookProfileId]
    );

    if (duplicateCheck.rows.length > 0) {
      return res.status(200).json({
        status: 'duplicate',
        leadId: duplicateCheck.rows[0].id,
        message: 'Lead already captured'
      });
    }

    // Insert lead
    const result = await db.query(
      `INSERT INTO leads
       (user_id, group_id, facebook_profile_id, name, email, profile_url, answers, captured_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        userId,
        actualGroupId,
        facebookProfileId,
        name,
        email || null,
        profileUrl,
        JSON.stringify(answers),
        timestamp || new Date().toISOString()
      ]
    );

    const lead = result.rows[0];

    // Trigger Google Sheets sync if configured
    syncToSheets(userId, lead).catch(err => {
      console.error('Failed to sync to sheets:', err);
    });

    res.status(201).json({
      status: 'success',
      lead
    });

  } catch (error) {
    console.error('Error creating lead:', error);
    
    // Log error for retry
    try {
      await db.query(
        `INSERT INTO capture_errors 
         (user_id, error_type, error_message, lead_data) 
         VALUES ($1, $2, $3, $4)`,
        [req.user.userId, 'capture_failed', error.message, JSON.stringify(req.body)]
      );
    } catch (logError) {
      console.error('Failed to log error:', logError);
    }

    res.status(500).json({ error: 'Failed to capture lead' });
  }
});

// Export leads to CSV
router.get('/export', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { groupId, startDate, endDate } = req.query;

    let query = `
      SELECT
        l.name,
        l.email,
        l.facebook_profile_id,
        l.profile_url,
        g.name as group_name,
        l.answers,
        l.captured_at
      FROM leads l
      JOIN groups g ON l.group_id = g.id
      WHERE l.user_id = $1
    `;
    const params = [userId];
    let paramCount = 1;

    if (groupId) {
      paramCount++;
      query += ` AND l.group_id = $${paramCount}`;
      params.push(groupId);
    }

    if (startDate) {
      paramCount++;
      query += ` AND l.captured_at >= $${paramCount}`;
      params.push(startDate);
    }

    if (endDate) {
      paramCount++;
      query += ` AND l.captured_at <= $${paramCount}`;
      params.push(endDate);
    }

    query += ` ORDER BY l.captured_at DESC`;

    const result = await db.query(query, params);

    // Convert to CSV
    const csv = convertToCSV(result.rows);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=leads-${Date.now()}.csv`);
    res.send(csv);

  } catch (error) {
    console.error('Error exporting leads:', error);
    res.status(500).json({ error: 'Failed to export leads' });
  }
});

// Helper functions
function convertToCSV(data) {
  if (data.length === 0) return '';

  // Extract all unique answer keys
  const answerKeys = new Set();
  data.forEach(row => {
    if (row.answers) {
      Object.keys(row.answers).forEach(key => answerKeys.add(key));
    }
  });

  // Build CSV header - Email column added after Name
  const headers = ['Name', 'Email', 'Facebook Profile ID', 'Profile URL', 'Group Name', 'Captured At'];
  answerKeys.forEach(key => {
    headers.push(`Question: ${key}`);
    headers.push(`Answer: ${key}`);
  });

  const rows = [headers.join(',')];

  // Build CSV rows
  data.forEach(row => {
    const values = [
      escapeCSV(row.name),
      escapeCSV(row.email),
      escapeCSV(row.facebook_profile_id),
      escapeCSV(row.profile_url),
      escapeCSV(row.group_name),
      escapeCSV(row.captured_at)
    ];

    answerKeys.forEach(key => {
      const qa = row.answers[key];
      if (qa) {
        values.push(escapeCSV(qa.question));
        values.push(escapeCSV(qa.answer));
      } else {
        values.push('');
        values.push('');
      }
    });

    rows.push(values.join(','));
  });

  return rows.join('\n');
}

function escapeCSV(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function syncToSheets(userId, lead) {
  // This will be implemented in the integrations route
  const { syncLeadToSheets } = require('./integrations');
  return syncLeadToSheets(userId, lead);
}

module.exports = router;






