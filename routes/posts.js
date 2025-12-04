const { Router } = require('express');
const { query } = require('../utils/db.js');
const { authenticateToken, optionalAuth, requireCreator, requireAdmin } = require('../middleware/auth.js');

const router = Router();

router.get('/admin/all', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const { limit = 50, offset = 0 } = req.query;
    
    const countResult = await query('SELECT COUNT(*) FROM posts');
    const totalCount = parseInt(countResult.rows[0].count);
    
    const result = await query(`
      SELECT p.*, 
             u.name as author_name, u.avatar as author_avatar,
             c.name as category_name, c.icon as category_icon,
             m1.url as cover_url,
             m2.url as media_url,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comment_count
      FROM posts p
      LEFT JOIN users u ON p.author_id = u.id
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN media_assets m1 ON p.cover_media_id = m1.id
      LEFT JOIN media_assets m2 ON p.primary_media_id = m2.id
      ORDER BY p.created_at DESC
      LIMIT $1 OFFSET $2
    `, [parseInt(limit), parseInt(offset)]);

    const posts = result.rows.map(row => ({
      id: row.id,
      type: row.type,
      title: row.title,
      content: row.content,
      authorId: row.author_id,
      authorName: row.author_name,
      authorAvatar: row.author_avatar,
      categoryId: row.category_id,
      categoryName: row.category_name,
      categoryIcon: row.category_icon,
      imageUrl: row.cover_url,
      videoUrl: row.media_url,
      duration: row.duration,
      views: row.views,
      likes: row.likes,
      comments: parseInt(row.comment_count),
      isPublished: row.is_published,
      createdAt: row.created_at
    }));

    res.json({
      posts,
      pagination: {
        total: totalCount,
        limit: parseInt(limit),
        offset: parseInt(offset),
        hasMore: parseInt(offset) + posts.length < totalCount
      }
    });
  } catch (error) {
    next(error);
  }
});

router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const { category, type, limit = 50, offset = 0 } = req.query;
    
    let sql = `
      SELECT p.*, 
             u.name as author_name, u.avatar as author_avatar,
             c.name as category_name, c.icon as category_icon,
             m1.url as cover_url,
             m2.url as media_url,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comment_count
      FROM posts p
      LEFT JOIN users u ON p.author_id = u.id
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN media_assets m1 ON p.cover_media_id = m1.id
      LEFT JOIN media_assets m2 ON p.primary_media_id = m2.id
      WHERE p.is_published = true
    `;
    
    const params = [];
    let paramIndex = 1;

    if (category) {
      sql += ` AND p.category_id = $${paramIndex}`;
      params.push(category);
      paramIndex++;
    }

    if (type) {
      sql += ` AND p.type = $${paramIndex}`;
      params.push(type);
      paramIndex++;
    }

    sql += ` ORDER BY p.created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(parseInt(limit), parseInt(offset));

    const result = await query(sql, params);

    let likedPostIds = [];
    if (req.user) {
      const likesResult = await query(
        'SELECT post_id FROM post_likes WHERE user_id = $1',
        [req.user.id]
      );
      likedPostIds = likesResult.rows.map(r => r.post_id);
    }

    const posts = result.rows.map(row => ({
      id: row.id,
      type: row.type,
      title: row.title,
      content: row.content,
      authorId: row.author_id,
      authorName: row.author_name,
      authorAvatar: row.author_avatar,
      categoryId: row.category_id,
      categoryName: row.category_name,
      categoryIcon: row.category_icon,
      imageUrl: row.cover_url,
      videoUrl: row.media_url,
      duration: row.duration,
      views: row.views,
      likes: row.likes,
      comments: parseInt(row.comment_count),
      isLiked: likedPostIds.includes(row.id),
      createdAt: row.created_at
    }));

    res.json(posts);
  } catch (error) {
    next(error);
  }
});

router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const result = await query(`
      SELECT p.*, 
             u.name as author_name, u.avatar as author_avatar,
             c.name as category_name, c.icon as category_icon,
             m1.url as cover_url,
             m2.url as media_url,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) as comment_count
      FROM posts p
      LEFT JOIN users u ON p.author_id = u.id
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN media_assets m1 ON p.cover_media_id = m1.id
      LEFT JOIN media_assets m2 ON p.primary_media_id = m2.id
      WHERE p.id = $1
    `, [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const row = result.rows[0];
    
    let isLiked = false;
    if (req.user) {
      const likeResult = await query(
        'SELECT 1 FROM post_likes WHERE post_id = $1 AND user_id = $2',
        [row.id, req.user.id]
      );
      isLiked = likeResult.rows.length > 0;
    }

    res.json({
      id: row.id,
      type: row.type,
      title: row.title,
      content: row.content,
      authorId: row.author_id,
      authorName: row.author_name,
      authorAvatar: row.author_avatar,
      categoryId: row.category_id,
      categoryName: row.category_name,
      categoryIcon: row.category_icon,
      imageUrl: row.cover_url,
      videoUrl: row.media_url,
      duration: row.duration,
      views: row.views,
      likes: row.likes,
      comments: parseInt(row.comment_count),
      isLiked,
      createdAt: row.created_at
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', authenticateToken, requireCreator, async (req, res, next) => {
  try {
    const { type, title, content, categoryId, coverMediaId, primaryMediaId, duration } = req.body;

    if (!type || !title) {
      return res.status(400).json({ error: 'Type and title are required' });
    }

    const result = await query(
      `INSERT INTO posts (author_id, type, title, content, category_id, cover_media_id, primary_media_id, duration)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [req.user.id, type, title, content, categoryId, coverMediaId, primaryMediaId, duration]
    );

    const post = result.rows[0];
    res.status(201).json({
      id: post.id,
      type: post.type,
      title: post.title,
      createdAt: post.created_at
    });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', authenticateToken, async (req, res, next) => {
  try {
    const postResult = await query('SELECT * FROM posts WHERE id = $1', [req.params.id]);
    
    if (postResult.rows.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const post = postResult.rows[0];
    if (post.author_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const { title, content, categoryId, coverMediaId, primaryMediaId, duration, isPublished } = req.body;

    await query(
      `UPDATE posts SET 
        title = COALESCE($1, title),
        content = COALESCE($2, content),
        category_id = COALESCE($3, category_id),
        cover_media_id = COALESCE($4, cover_media_id),
        primary_media_id = COALESCE($5, primary_media_id),
        duration = COALESCE($6, duration),
        is_published = COALESCE($7, is_published),
        updated_at = CURRENT_TIMESTAMP
       WHERE id = $8`,
      [title, content, categoryId, coverMediaId, primaryMediaId, duration, isPublished, req.params.id]
    );

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    const postResult = await query('SELECT * FROM posts WHERE id = $1', [req.params.id]);
    
    if (postResult.rows.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const post = postResult.rows[0];
    if (post.author_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    await query('DELETE FROM posts WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/like', authenticateToken, async (req, res, next) => {
  try {
    const postId = parseInt(req.params.id);
    const userId = req.user.id;

    const existing = await query(
      'SELECT 1 FROM post_likes WHERE post_id = $1 AND user_id = $2',
      [postId, userId]
    );

    if (existing.rows.length > 0) {
      await query('DELETE FROM post_likes WHERE post_id = $1 AND user_id = $2', [postId, userId]);
      await query('UPDATE posts SET likes = likes - 1 WHERE id = $1', [postId]);
      res.json({ liked: false });
    } else {
      await query('INSERT INTO post_likes (post_id, user_id) VALUES ($1, $2)', [postId, userId]);
      await query('UPDATE posts SET likes = likes + 1 WHERE id = $1', [postId]);
      
      const post = await query('SELECT author_id FROM posts WHERE id = $1', [postId]);
      if (post.rows[0]?.author_id !== userId) {
        await query(
          `INSERT INTO notifications (recipient_id, actor_id, type, post_id)
           VALUES ($1, $2, 'like', $3)`,
          [post.rows[0].author_id, userId, postId]
        );
      }
      
      res.json({ liked: true });
    }
  } catch (error) {
    next(error);
  }
});

module.exports = router;
