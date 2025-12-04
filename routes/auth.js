const { Router } = require('express');
const bcrypt = require('bcryptjs');
const { query } = require('../utils/db.js');
const { generateToken, authenticateToken } = require('../middleware/auth.js');
const { sendVerificationEmail } = require('../utils/email.js');

const router = Router();

const generateVerificationCode = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
};

router.post('/register', async (req, res, next) => {
  try {
    const { email, password, name } = req.body;
    
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Email, password, and name are required' });
    }

    const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const role = email.endsWith('@admin.com') ? 'admin' : 'user';
    const isCreator = role === 'admin';
    const avatar = Math.floor(Math.random() * 6);
    const isVerified = role === 'admin';
    const verificationCode = isVerified ? null : generateVerificationCode();

    const result = await query(
      `INSERT INTO users (email, password_hash, name, avatar, role, is_creator, is_verified, verification_code) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [email, passwordHash, name, avatar, role, isCreator, isVerified, verificationCode]
    );

    const user = result.rows[0];

    let emailSent = false;
    if (!isVerified && verificationCode) {
      const emailResult = await sendVerificationEmail(email, verificationCode);
      emailSent = emailResult.success;
      if (!emailResult.success) {
        console.error(`Failed to send verification email to ${email}:`, emailResult.error);
      }
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        role: user.role,
        isCreator: user.is_creator,
        isVerified: user.is_verified
      },
      requiresVerification: !isVerified,
      emailSent: emailSent
    });
  } catch (error) {
    next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const result = await query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = result.rows[0];
    const validPassword = await bcrypt.compare(password, user.password_hash);
    
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    if (!user.is_verified) {
      return res.status(403).json({ 
        error: 'Email not verified', 
        requiresVerification: true,
        email: user.email
      });
    }

    const token = generateToken(user);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        role: user.role,
        isCreator: user.is_creator,
        isVerified: user.is_verified
      },
      token
    });
  } catch (error) {
    next(error);
  }
});

router.post('/verify-email', async (req, res, next) => {
  try {
    const { email, code } = req.body;

    if (!email || !code) {
      return res.status(400).json({ error: 'Email and verification code are required' });
    }

    const result = await query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];

    if (user.is_verified) {
      return res.status(400).json({ error: 'Email already verified' });
    }

    if (user.verification_code !== code) {
      return res.status(400).json({ error: 'Invalid verification code' });
    }

    await query(
      'UPDATE users SET is_verified = true, verification_code = NULL WHERE id = $1',
      [user.id]
    );

    const token = generateToken({ ...user, is_verified: true });

    res.json({
      message: 'Email verified successfully',
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatar: user.avatar,
        role: user.role,
        isCreator: user.is_creator,
        isVerified: true
      },
      token
    });
  } catch (error) {
    next(error);
  }
});

router.post('/resend-verification', async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ error: 'Email is required' });
    }

    const result = await query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];

    if (user.is_verified) {
      return res.status(400).json({ error: 'Email already verified' });
    }

    const verificationCode = generateVerificationCode();
    await query(
      'UPDATE users SET verification_code = $1 WHERE id = $2',
      [verificationCode, user.id]
    );

    const emailResult = await sendVerificationEmail(email, verificationCode);
    if (!emailResult.success) {
      console.error(`Failed to send verification email to ${email}:`, emailResult.error);
    }

    res.json({ 
      message: 'Verification code sent',
      emailSent: emailResult.success
    });
  } catch (error) {
    next(error);
  }
});

router.post('/send-verification-email', async (req, res, next) => {
  try {
    const { email, code } = req.body;

    if (!email || !code) {
      return res.status(400).json({ error: 'Email and code are required' });
    }

    const emailResult = await sendVerificationEmail(email, code);
    
    if (!emailResult.success) {
      console.error(`Failed to send verification email to ${email}:`, emailResult.error);
      return res.status(500).json({ error: 'Failed to send email' });
    }

    res.json({ success: true, message: 'Verification email sent' });
  } catch (error) {
    next(error);
  }
});

router.get('/me', authenticateToken, async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      isCreator: user.is_creator
    });
  } catch (error) {
    next(error);
  }
});

router.post('/change-password', authenticateToken, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters' });
    }

    const result = await query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = result.rows[0];
    const validPassword = await bcrypt.compare(currentPassword, user.password_hash);
    
    if (!validPassword) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    await query('UPDATE users SET password_hash = $1 WHERE id = $2', [newPasswordHash, req.user.id]);

    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
