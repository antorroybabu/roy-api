const { Router } = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { query } = require('../utils/db.js');
const { authenticateToken, requireCreator } = require('../middleware/auth.js');

const router = Router();

const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const userDir = path.join(uploadDir, String(req.user.id));
    if (!fs.existsSync(userDir)) {
      fs.mkdirSync(userDir, { recursive: true });
    }
    cb(null, userDir);
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const ext = path.extname(file.originalname);
    const filename = `${timestamp}_${Math.random().toString(36).substring(7)}${ext}`;
    cb(null, filename);
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }
});

router.post('/upload', authenticateToken, requireCreator, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { originalname, mimetype, size, filename } = req.file;
    const type = mimetype.startsWith('video/') ? 'video' : 'image';
    const storageKey = `uploads/${req.user.id}/${filename}`;
    const url = `/uploads/${req.user.id}/${filename}`;

    const result = await query(
      `INSERT INTO media_assets (owner_id, type, filename, original_name, mime_type, size_bytes, storage_key, url, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ready') RETURNING *`,
      [req.user.id, type, filename, originalname, mimetype, size, storageKey, url]
    );

    const asset = result.rows[0];

    res.json({
      id: asset.id,
      type: asset.type,
      filename: asset.filename,
      url: asset.url,
      size: asset.size_bytes,
      status: asset.status
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT * FROM media_assets WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Media not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    next(error);
  }
});

router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'admin';
    let result;

    if (isAdmin) {
      result = await query(
        `SELECT m.*, u.name as owner_name, u.email as owner_email 
         FROM media_assets m 
         LEFT JOIN users u ON m.owner_id = u.id 
         ORDER BY m.created_at DESC 
         LIMIT 100`
      );
    } else {
      result = await query(
        'SELECT * FROM media_assets WHERE owner_id = $1 ORDER BY created_at DESC',
        [req.user.id]
      );
    }

    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authenticateToken, async (req, res, next) => {
  try {
    const mediaResult = await query('SELECT * FROM media_assets WHERE id = $1', [req.params.id]);
    
    if (mediaResult.rows.length === 0) {
      return res.status(404).json({ error: 'Media not found' });
    }

    const media = mediaResult.rows[0];
    const isOwner = media.owner_id === req.user.id;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const filePath = path.join(process.cwd(), media.url);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    await query('DELETE FROM media_assets WHERE id = $1', [req.params.id]);

    res.json({ message: 'Media deleted successfully' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
