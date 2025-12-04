const { Router } = require('express');
const { query } = require('../utils/db.js');
const { authenticateToken, requireAdmin } = require('../middleware/auth.js');

const router = Router();

router.get('/', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const { role, limit = 50, offset = 0 } = req.query;
    
    let sql = 'SELECT id, email, name, avatar, role, is_creator, is_verified, created_at FROM users';
    const params = [];
    let paramIndex = 1;

    if (role) {
      sql += ` WHERE role = $${paramIndex}`;
      params.push(role);
      paramIndex++;
    }

    sql += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(parseInt(limit), parseInt(offset));

    const result = await query(sql, params);

    res.json(result.rows.map(row => ({
      id: row.id,
      email: row.email,
      name: row.name,
      avatar: row.avatar,
      role: row.role,
      isCreator: row.is_creator,
      isVerified: row.is_verified,
      createdAt: row.created_at
    })));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT id, name, avatar, role, is_creator, created_at FROM users WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    
    const postsResult = await query(
      'SELECT COUNT(*) as count FROM posts WHERE author_id = $1',
      [req.params.id]
    );

    res.json({
      id: user.id,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      isCreator: user.is_creator,
      postCount: parseInt(postsResult.rows[0].count),
      createdAt: user.created_at
    });
  } catch (error) {
    next(error);
  }
});

router.put('/:id/role', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const { role } = req.body;
    
    if (!['user', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    await query('UPDATE users SET role = $1 WHERE id = $2', [role, req.params.id]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.put('/:id/creator', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const { isCreator } = req.body;
    await query('UPDATE users SET is_creator = $1 WHERE id = $2', [isCreator, req.params.id]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.get('/stats/overview', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const [usersCount, creatorsCount, postsCount, commentsCount] = await Promise.all([
      query('SELECT COUNT(*) FROM users'),
      query('SELECT COUNT(*) FROM users WHERE is_creator = true'),
      query('SELECT COUNT(*) FROM posts'),
      query('SELECT COUNT(*) FROM comments')
    ]);

    res.json({
      totalUsers: parseInt(usersCount.rows[0].count),
      totalCreators: parseInt(creatorsCount.rows[0].count),
      totalPosts: parseInt(postsCount.rows[0].count),
      totalComments: parseInt(commentsCount.rows[0].count)
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
