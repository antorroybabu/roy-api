const { Router } = require('express');
const { query } = require('../utils/db.js');
const { authenticateToken, requireAdmin } = require('../middleware/auth.js');

const router = Router();

router.get('/', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const { status = 'pending' } = req.query;
    
    const result = await query(`
      SELECT pr.*, u.name as user_name, u.email as user_email, u.avatar as user_avatar
      FROM permission_requests pr
      LEFT JOIN users u ON pr.user_id = u.id
      WHERE pr.status = $1
      ORDER BY pr.created_at DESC
    `, [status]);

    res.json(result.rows.map(row => ({
      id: row.id,
      userId: row.user_id,
      userName: row.user_name,
      userEmail: row.user_email,
      userAvatar: row.user_avatar,
      reason: row.reason,
      status: row.status,
      createdAt: row.created_at
    })));
  } catch (error) {
    next(error);
  }
});

router.post('/', authenticateToken, async (req, res, next) => {
  try {
    const existing = await query(
      'SELECT * FROM permission_requests WHERE user_id = $1 AND status = $2',
      [req.user.id, 'pending']
    );

    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'You already have a pending request' });
    }

    const { reason } = req.body;

    const result = await query(
      'INSERT INTO permission_requests (user_id, reason) VALUES ($1, $2) RETURNING *',
      [req.user.id, reason]
    );

    res.status(201).json({
      id: result.rows[0].id,
      status: 'pending',
      createdAt: result.rows[0].created_at
    });
  } catch (error) {
    next(error);
  }
});

router.put('/:id/approve', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const request = await query('SELECT * FROM permission_requests WHERE id = $1', [req.params.id]);
    
    if (request.rows.length === 0) {
      return res.status(404).json({ error: 'Request not found' });
    }

    await query(
      `UPDATE permission_requests 
       SET status = 'approved', reviewed_by = $1, reviewed_at = CURRENT_TIMESTAMP 
       WHERE id = $2`,
      [req.user.id, req.params.id]
    );

    await query('UPDATE users SET is_creator = true WHERE id = $1', [request.rows[0].user_id]);

    await query(
      `INSERT INTO notifications (recipient_id, actor_id, type)
       VALUES ($1, $2, 'permission_approved')`,
      [request.rows[0].user_id, req.user.id]
    );

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.put('/:id/reject', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const request = await query('SELECT * FROM permission_requests WHERE id = $1', [req.params.id]);
    
    if (request.rows.length === 0) {
      return res.status(404).json({ error: 'Request not found' });
    }

    await query(
      `UPDATE permission_requests 
       SET status = 'rejected', reviewed_by = $1, reviewed_at = CURRENT_TIMESTAMP 
       WHERE id = $2`,
      [req.user.id, req.params.id]
    );

    await query(
      `INSERT INTO notifications (recipient_id, actor_id, type)
       VALUES ($1, $2, 'permission_rejected')`,
      [request.rows[0].user_id, req.user.id]
    );

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.get('/my-status', authenticateToken, async (req, res, next) => {
  try {
    const result = await query(
      'SELECT * FROM permission_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.json({ hasRequest: false });
    }

    res.json({
      hasRequest: true,
      status: result.rows[0].status,
      createdAt: result.rows[0].created_at
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
