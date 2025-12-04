const { Router } = require('express');
const { query } = require('../utils/db.js');
const { authenticateToken } = require('../middleware/auth.js');

const router = Router();

router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const result = await query(`
      SELECT n.*, 
             u.name as actor_name, u.avatar as actor_avatar,
             p.title as post_title
      FROM notifications n
      LEFT JOIN users u ON n.actor_id = u.id
      LEFT JOIN posts p ON n.post_id = p.id
      WHERE n.recipient_id = $1
      ORDER BY n.created_at DESC
      LIMIT 50
    `, [req.user.id]);

    res.json(result.rows.map(row => ({
      id: row.id,
      type: row.type,
      actorId: row.actor_id,
      actorName: row.actor_name,
      actorAvatar: row.actor_avatar,
      postId: row.post_id,
      postTitle: row.post_title,
      isRead: row.is_read,
      createdAt: row.created_at
    })));
  } catch (error) {
    next(error);
  }
});

router.get('/unread-count', authenticateToken, async (req, res, next) => {
  try {
    const result = await query(
      'SELECT COUNT(*) as count FROM notifications WHERE recipient_id = $1 AND is_read = false',
      [req.user.id]
    );
    res.json({ count: parseInt(result.rows[0].count) });
  } catch (error) {
    next(error);
  }
});

router.put('/:id/read', authenticateToken, async (req, res, next) => {
  try {
    await query(
      'UPDATE notifications SET is_read = true WHERE id = $1 AND recipient_id = $2',
      [req.params.id, req.user.id]
    );
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.put('/read-all', authenticateToken, async (req, res, next) => {
  try {
    await query(
      'UPDATE notifications SET is_read = true WHERE recipient_id = $1',
      [req.user.id]
    );
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
