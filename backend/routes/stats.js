const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken } = require('../middleware/auth');

// Get stats
router.get('/', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const now = new Date();

    // Today
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayResult = await db.query(
      'SELECT COUNT(*) FROM leads WHERE user_id = $1 AND captured_at >= $2',
      [userId, todayStart]
    );

    // This week
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - 7);
    const weekResult = await db.query(
      'SELECT COUNT(*) FROM leads WHERE user_id = $1 AND captured_at >= $2',
      [userId, weekStart]
    );

    // This month
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthResult = await db.query(
      'SELECT COUNT(*) FROM leads WHERE user_id = $1 AND captured_at >= $2',
      [userId, monthStart]
    );

    // Total
    const totalResult = await db.query(
      'SELECT COUNT(*) FROM leads WHERE user_id = $1',
      [userId]
    );

    // Groups count
    const groupsResult = await db.query(
      'SELECT COUNT(*) FROM groups WHERE user_id = $1 AND is_active = true',
      [userId]
    );

    res.json({
      today: parseInt(todayResult.rows[0].count),
      week: parseInt(weekResult.rows[0].count),
      month: parseInt(monthResult.rows[0].count),
      total: parseInt(totalResult.rows[0].count),
      groups: parseInt(groupsResult.rows[0].count)
    });

  } catch (error) {
    console.error('Error fetching stats:', error);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// Get chart data
router.get('/chart', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { days = 30 } = req.query;

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - parseInt(days));

    const result = await db.query(
      `SELECT 
        DATE(captured_at) as date,
        COUNT(*) as count
       FROM leads
       WHERE user_id = $1 AND captured_at >= $2
       GROUP BY DATE(captured_at)
       ORDER BY date`,
      [userId, startDate]
    );

    res.json(result.rows);

  } catch (error) {
    console.error('Error fetching chart data:', error);
    res.status(500).json({ error: 'Failed to fetch chart data' });
  }
});

// Get stats for a specific group
router.get('/group/:groupId', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { groupId } = req.params;
    const now = new Date();

    // Verify group ownership
    const groupCheck = await db.query(
      'SELECT id FROM groups WHERE id = $1 AND user_id = $2',
      [groupId, userId]
    );

    if (groupCheck.rows.length === 0) {
      return res.status(404).json({ error: 'Group not found' });
    }

    // Today
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayResult = await db.query(
      'SELECT COUNT(*) FROM leads WHERE group_id = $1 AND captured_at >= $2',
      [groupId, todayStart]
    );

    // This week
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - 7);
    const weekResult = await db.query(
      'SELECT COUNT(*) FROM leads WHERE group_id = $1 AND captured_at >= $2',
      [groupId, weekStart]
    );

    // This month
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthResult = await db.query(
      'SELECT COUNT(*) FROM leads WHERE group_id = $1 AND captured_at >= $2',
      [groupId, monthStart]
    );

    // Total
    const totalResult = await db.query(
      'SELECT COUNT(*) FROM leads WHERE group_id = $1',
      [groupId]
    );

    res.json({
      today: parseInt(todayResult.rows[0].count),
      week: parseInt(weekResult.rows[0].count),
      month: parseInt(monthResult.rows[0].count),
      total: parseInt(totalResult.rows[0].count)
    });

  } catch (error) {
    console.error('Error fetching group stats:', error);
    res.status(500).json({ error: 'Failed to fetch group stats' });
  }
});

module.exports = router;






