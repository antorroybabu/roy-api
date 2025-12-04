const { Router } = require('express');
const { query } = require('../utils/db.js');
const { authenticateToken, requireAdmin } = require('../middleware/auth.js');

const router = Router();

router.get('/', async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM categories ORDER BY name');
    res.json(result.rows.map(row => ({
      id: row.id,
      name: row.name,
      icon: row.icon
    })));
  } catch (error) {
    next(error);
  }
});

router.post('/', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const { name, icon = 'folder' } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Category name is required' });
    }

    const result = await query(
      'INSERT INTO categories (name, icon) VALUES ($1, $2) RETURNING *',
      [name, icon]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.put('/:id', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    const { name, icon } = req.body;

    await query(
      'UPDATE categories SET name = COALESCE($1, name), icon = COALESCE($2, icon) WHERE id = $3',
      [name, icon, req.params.id]
    );

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authenticateToken, requireAdmin, async (req, res, next) => {
  try {
    await query('DELETE FROM categories WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
