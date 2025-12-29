const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');

// Get all groups for user
router.get('/', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;

    const result = await db.query(
      `SELECT 
        g.*,
        COUNT(l.id) as lead_count,
        MAX(l.captured_at) as last_lead_at
       FROM groups g
       LEFT JOIN leads l ON g.id = l.group_id
       WHERE g.user_id = $1
       GROUP BY g.id
       ORDER BY g.created_at DESC`,
      [userId]
    );

    res.json(result.rows);

  } catch (error) {
    console.error('Error fetching groups:', error);
    res.status(500).json({ error: 'Failed to fetch groups' });
  }
});

// Get single group
router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const groupId = req.params.id;

    const result = await db.query(
      `SELECT 
        g.*,
        COUNT(l.id) as lead_count,
        MAX(l.captured_at) as last_lead_at
       FROM groups g
       LEFT JOIN leads l ON g.id = l.group_id
       WHERE g.id = $1 AND g.user_id = $2
       GROUP BY g.id`,
      [groupId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Group not found' });
    }

    // Get questions
    const questions = await db.query(
      'SELECT * FROM group_questions WHERE group_id = $1 ORDER BY field_order',
      [groupId]
    );

    const group = result.rows[0];
    group.questions = questions.rows;

    res.json(group);

  } catch (error) {
    console.error('Error fetching group:', error);
    res.status(500).json({ error: 'Failed to fetch group' });
  }
});

// Create or update group
router.post('/', [
  authenticateToken,
  body('facebookGroupId').notEmpty(),
  body('name').notEmpty()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const userId = req.user.userId;
    const { facebookGroupId, name } = req.body;

    // Check if group already exists
    const existing = await db.query(
      'SELECT id FROM groups WHERE user_id = $1 AND facebook_group_id = $2',
      [userId, facebookGroupId]
    );

    let result;
    if (existing.rows.length > 0) {
      // Update existing
      result = await db.query(
        'UPDATE groups SET name = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *',
        [name, existing.rows[0].id]
      );
    } else {
      // Create new
      result = await db.query(
        'INSERT INTO groups (user_id, facebook_group_id, name) VALUES ($1, $2, $3) RETURNING *',
        [userId, facebookGroupId, name]
      );
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error creating/updating group:', error);
    res.status(500).json({ error: 'Failed to save group' });
  }
});

// Update group questions mapping
router.put('/:id/questions', [
  authenticateToken,
  body('questions').isArray()
], async (req, res) => {
  try {
    const userId = req.user.userId;
    const groupId = req.params.id;
    const { questions } = req.body;

    // Verify group ownership
    const groupCheck = await db.query(
      'SELECT id FROM groups WHERE id = $1 AND user_id = $2',
      [groupId, userId]
    );

    if (groupCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Group not found' });
    }

    // Delete existing questions
    await db.query('DELETE FROM group_questions WHERE group_id = $1', [groupId]);

    // Insert new questions
    for (let i = 0; i < questions.length; i++) {
      const { questionText, fieldName } = questions[i];
      await db.query(
        'INSERT INTO group_questions (group_id, question_text, field_name, field_order) VALUES ($1, $2, $3, $4)',
        [groupId, questionText, fieldName, i]
      );
    }

    res.json({ message: 'Questions updated successfully' });

  } catch (error) {
    console.error('Error updating questions:', error);
    res.status(500).json({ error: 'Failed to update questions' });
  }
});

// Toggle group active status
router.patch('/:id/toggle', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const groupId = req.params.id;

    const result = await db.query(
      'UPDATE groups SET is_active = NOT is_active WHERE id = $1 AND user_id = $2 RETURNING *',
      [groupId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Group not found' });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error toggling group:', error);
    res.status(500).json({ error: 'Failed to toggle group' });
  }
});

// Delete group
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const groupId = req.params.id;

    const result = await db.query(
      'DELETE FROM groups WHERE id = $1 AND user_id = $2 RETURNING id',
      [groupId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Group not found' });
    }

    res.json({ message: 'Group deleted successfully' });

  } catch (error) {
    console.error('Error deleting group:', error);
    res.status(500).json({ error: 'Failed to delete group' });
  }
});

module.exports = router;









