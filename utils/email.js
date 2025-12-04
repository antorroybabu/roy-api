const nodemailer = require('nodemailer');

let transporter = null;

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: parseInt(process.env.SMTP_PORT || '587', 10) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

async function sendVerificationEmail(to, code) {
  const transport = getTransporter();
  
  const mailOptions = {
    from: `"ROY" <${process.env.SMTP_FROM_EMAIL}>`,
    to: to,
    subject: 'ROY - Email Verification Code',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="text-align: center; margin-bottom: 30px;">
          <h1 style="color: #6366f1; font-size: 48px; margin: 0;">ROY</h1>
        </div>
        <h2 style="color: #333; text-align: center;">Email Verification</h2>
        <p style="color: #666; text-align: center; font-size: 16px;">
          Your verification code is:
        </p>
        <div style="background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%); border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0;">
          <span style="font-size: 36px; font-weight: bold; color: #ffffff; letter-spacing: 8px;">${code}</span>
        </div>
        <p style="color: #666; text-align: center; font-size: 14px;">
          This code will expire in 10 minutes.
        </p>
        <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 30px 0;" />
        <p style="color: #999; text-align: center; font-size: 12px;">
          If you didn't request this code, please ignore this email.
        </p>
        <p style="color: #999; text-align: center; font-size: 12px;">
          ROY - Your Content Platform
        </p>
      </div>
    `,
    text: `Your ROY verification code is: ${code}. This code will expire in 10 minutes.`,
  };

  try {
    const info = await transport.sendMail(mailOptions);
    console.log('Verification email sent:', info.messageId);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error('Failed to send verification email:', error);
    return { success: false, error: error.message };
  }
}

async function testConnection() {
  try {
    const transport = getTransporter();
    await transport.verify();
    console.log('SMTP connection verified successfully');
    return true;
  } catch (error) {
    console.error('SMTP connection failed:', error);
    return false;
  }
}

module.exports = {
  sendVerificationEmail,
  testConnection,
};
