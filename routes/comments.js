const { Router } = require('express');
const { query } = require('../utils/db.js');
const { authenticateToken, optionalAuth } = require('../middleware/auth.js');

const router = Router();

router.get('/post/:postId', optionalAuth, async (req, res, next) => {
  try {
    const commentsResult = await query(`
      SELECT c.*, u.name as user_name, u.avatar as user_avatar
      FROM comments c
      LEFT JOIN users u ON c.user_id = u.id
      WHERE c.post_id = $1
      ORDER BY c.created_at DESC
    `, [req.params.postId]);

    const comments = await Promise.all(commentsResult.rows.map(async (comment) => {
      const repliesResult = await query(`
        SELECT r.*, u.name as user_name, u.avatar as user_avatar
        FROM replies r
        LEFT JOIN users u ON r.user_id = u.id
        WHERE r.comment_id = $1
        ORDER BY r.created_at ASC
      `, [comment.id]);

      let isLiked = false;
      if (req.user) {
        const likeResult = await query(
          'SELECT 1 FROM comment_likes WHERE comment_id = $1 AND user_id = $2',
          [comment.id, req.user.id]
        );
        isLiked = likeResult.rows.length > 0;
      }

      return {
        id: comment.id,
        postId: comment.post_id,
        userId: comment.user_id,
        userName: comment.user_name,
        userAvatar: comment.user_avatar,
        text: comment.text,
        likes: comment.likes,
        isLiked,
        timestamp: comment.created_at,
        replies: repliesResult.rows.map(reply => ({
          id: reply.id,
          userId: reply.user_id,
          userName: reply.user_name,
          userAvatar: reply.user_avatar,
          text: reply.text,
          timestamp: reply.created_at
        }))
      };
    }));

    res.json(comments);
  } catch (error) {
    next(error);
  }
});

router.post('/', authenticateToken, async (req, res, next) => {
  try {
    const { postId, text } = req.body;

    if (!postId || !text) {
      return res.status(400).json({ error: 'Post ID and text are required' });
    }

    const result = await query(
      'INSERT INTO comments (post_id, user_id, text) VALUES ($1, $2, $3) RETURNING *',
      [postId, req.user.id, text]
    );

    const post = await query('SELECT author_id FROM posts WHERE id = $1', [postId]);
    if (post.rows[0]?.author_id !== req.user.id) {
      await query(
        `INSERT INTO notifications (recipient_id, actor_id, type, post_id, comment_id)
         VALUES ($1, $2, 'comment', $3, $4)`,
        [post.rows[0].author_id, req.user.id, postId, result.rows[0].id]
      );
    }

    res.status(201).json({
      id: result.rows[0].id,
      text: result.rows[0].text,
      timestamp: result.rows[0].created_at
    });
  } catch (error) {
    next(error);
  }
});

router.put('/:id', authenticateToken, async (req, res, next) => {
  try {
    const comment = await query('SELECT * FROM comments WHERE id = $1', [req.params.id]);
    
    if (comment.rows.length === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    if (comment.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const { text } = req.body;
    await query('UPDATE comments SET text = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [text, req.params.id]);
    
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    const comment = await query('SELECT * FROM comments WHERE id = $1', [req.params.id]);
    
    if (comment.rows.length === 0) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    if (comment.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    await query('DELETE FROM comments WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/like', authenticateToken, async (req, res, next) => {
  try {
    const commentId = parseInt(req.params.id);
    const userId = req.user.id;

    const existing = await query(
      'SELECT 1 FROM comment_likes WHERE comment_id = $1 AND user_id = $2',
      [commentId, userId]
    );

    if (existing.rows.length > 0) {
      await query('DELETE FROM comment_likes WHERE comment_id = $1 AND user_id = $2', [commentId, userId]);
      await query('UPDATE comments SET likes = likes - 1 WHERE id = $1', [commentId]);
      res.json({ liked: false });
    } else {
      await query('INSERT INTO comment_likes (comment_id, user_id) VALUES ($1, $2)', [commentId, userId]);
      await query('UPDATE comments SET likes = likes + 1 WHERE id = $1', [commentId]);
      res.json({ liked: true });
    }
  } catch (error) {
    next(error);
  }
});

router.post('/:id/replies', authenticateToken, async (req, res, next) => {
  try {
    const { text } = req.body;
    const commentId = req.params.id;

    if (!text) {
      return res.status(400).json({ error: 'Text is required' });
    }

    const result = await query(
      'INSERT INTO replies (comment_id, user_id, text) VALUES ($1, $2, $3) RETURNING *',
      [commentId, req.user.id, text]
    );

    const comment = await query(`
      SELECT c.user_id, c.post_id FROM comments c WHERE c.id = $1
    `, [commentId]);
    
    if (comment.rows[0]?.user_id !== req.user.id) {
      await query(
        `INSERT INTO notifications (recipient_id, actor_id, type, post_id, comment_id)
         VALUES ($1, $2, 'reply', $3, $4)`,
        [comment.rows[0].user_id, req.user.id, comment.rows[0].post_id, commentId]
      );
    }

    res.status(201).json({
      id: result.rows[0].id,
      text: result.rows[0].text,
      timestamp: result.rows[0].created_at
    });
  } catch (error) {
    next(error);
  }
});

router.put('/replies/:id', authenticateToken, async (req, res, next) => {
  try {
    const reply = await query('SELECT * FROM replies WHERE id = $1', [req.params.id]);
    
    if (reply.rows.length === 0) {
      return res.status(404).json({ error: 'Reply not found' });
    }

    if (reply.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const { text } = req.body;
    await query('UPDATE replies SET text = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2', [text, req.params.id]);
    
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.delete('/replies/:id', authenticateToken, async (req, res, next) => {
  try {
    const reply = await query('SELECT * FROM replies WHERE id = $1', [req.params.id]);
    
    if (reply.rows.length === 0) {
      return res.status(404).json({ error: 'Reply not found' });
    }

    if (reply.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Not authorized' });
    }

    await query('DELETE FROM replies WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
