const express = require('express');
const mongoose = require('mongoose');
const Razorpay = require('razorpay');
const cors = require('cors');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const PDFDocument = require('pdfkit');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());


const path = require('path');
const fs = require('fs');

// MongoDB Connection
mongoose.connect(process.env.MONGODB_URI)
.then(() => console.log('MongoDB connected'))
.catch(err => console.log('MongoDB connection error:', err));

// Payment Schema
const paymentSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  amount: { type: Number, required: true },
  razorpayOrderId: { type: String },
  razorpayPaymentId: { type: String },
  razorpaySignature: { type: String },
  status: { type: String, required: true, enum: ['pending', 'success', 'failed'] },
  timestamp: { type: Date, default: Date.now },
  errorCode: { type: String },
  errorDescription: { type: String }
});

const Payment = mongoose.model('Payment', paymentSchema);

// Initialize Razorpay
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET
});

// Email Configuration
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

const getStyledEmailHTML = ({
    name,
    phone,
    email,
    productName,
    quantity,
    price,
    convenienceFee,
    total,
    downloadLink
  }) => `
  <!DOCTYPE html>
  <html>
  <body style="margin:0;padding:0;background:#f6f6f6;font-family:Arial,sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center">
          <table width="600" style="background:#ffffff;border-radius:6px;padding:30px;">
            
            <tr>
              <td align="center">
                <h1 style="font-size:28px;margin:0;">🎉 Yay! Your order is confirmed.</h1>
                <p style="color:#555;font-size:16px;">
                  Your order from <strong>PaisaAlert</strong> is ready to download.
                </p>
                <div style="width:60px;height:3px;background:#ccc;margin:15px auto;"></div>
              </td>
            </tr>
  
            <tr>
              <td>
                <h2 style="text-align:center;">Order details</h2>
  
                <table width="100%" cellpadding="10" cellspacing="0" style="border-collapse:collapse;border:1px solid #ddd;">
                  <tr style="background:#f9f9f9;font-weight:bold;">
                    <td style="border:1px solid #ddd;">Product</td>
                    <td style="border:1px solid #ddd;" align="center">Quantity</td>
                    <td style="border:1px solid #ddd;" align="right">Price</td>
                  </tr>
                  <tr>
                    <td style="border:1px solid #ddd;">${productName}</td>
                    <td style="border:1px solid #ddd;" align="center">${quantity}</td>
                    <td style="border:1px solid #ddd;" align="right">₹${price}</td>
                  </tr>
                </table>
  
                <table width="100%" cellpadding="8" cellspacing="0" style="margin-top:15px;">
                  <tr><td align="right">Subtotal</td><td align="right">₹${price}</td></tr>
                  <tr><td align="right">Convenience Fee</td><td align="right">₹${convenienceFee}</td></tr>
                  <tr style="font-weight:bold;background:#f1f1f1;">
                    <td align="right">Total</td>
                    <td align="right">₹${total}</td>
                  </tr>
                </table>
  
                <hr style="margin:25px 0;border:none;border-top:1px solid #ddd;" />
  
                <p>${name}</p>
                <p>${phone}</p>
                <p>${email}</p>
  
                <div style="text-align:center;margin-top:30px;">
                  <a href="${downloadLink}"
                    style="padding:14px 26px;background:#4f6ef7;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">
                    Business Bookkeeping Tracker Sheet
                  </a>
                </div>
  
                <p style="text-align:center;color:#777;font-size:13px;margin-top:20px;">
                  Your CSV file is attached to this email.
                </p>
              </td>
            </tr>
  
          </table>
        </td>
      </tr>
    </table>
  </body>
  </html>
  `;
  

// Generate PDF
const generatePDF = (name, paymentId, amount) => {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument();
    const chunks = [];

    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // PDF Content
    doc.fontSize(25).text('Payment Receipt', { align: 'center' });
    doc.moveDown();
    doc.fontSize(12).text(`Date: ${new Date().toLocaleDateString()}`, { align: 'right' });
    doc.moveDown();
    doc.fontSize(16).text('Payment Details', { underline: true });
    doc.moveDown();
    doc.fontSize(12);
    doc.text(`Name: ${name}`);
    doc.text(`Payment ID: ${paymentId}`);
    doc.text(`Amount Paid: ₹${amount}`);
    doc.text(`Status: Success`);
    doc.moveDown();
    doc.fontSize(10).text('Thank you for your purchase!', { align: 'center' });
    doc.text('For any queries, contact support@yourcompany.com', { align: 'center' });

    doc.end();
  });
};

// Send Email with PDF
const sendEmailWithCSV = async (payment) => {
    try {
      const csvFilePath = path.join(__dirname, 'files', 'paisaalert-business-bookkeeping-tracker-sheet.xlsx'); 
      // 👆 put your CSV inside /files folder
  
      if (!fs.existsSync(csvFilePath)) {
        console.error('CSV file not found');
        return false;
      }
  
      const mailOptions = {
        from: process.env.EMAIL_USER,
        to: payment.email,
        subject: 'Yay! Your order is confirmed.',
        html: getStyledEmailHTML({
          name: payment.name,
          phone: payment.phone,
          email: payment.email,
          productName: 'Smart Business Bookkeeping Sheet',
          quantity: 1,
          price: payment.amount,
          convenienceFee: '0',
          total: (payment.amount).toFixed(2),
          downloadLink: 'https://your-download-link.com'
        }),
        attachments: [
          {
            filename: 'paisaalert-business-bookkeeping-tracker-sheet.xlsx',
            path: csvFilePath,
            contentType: 'text/xlsx'
          }
        ]
      };
  
      await transporter.sendMail(mailOptions);
      console.log('Styled email + CSV sent');
      return true;
    } catch (error) {
      console.error('Email error:', error);
      return false;
    }
  };
  
// API Routes

// Create Razorpay Order
app.post('/api/create-order', async (req, res) => {
  try {
    const { amount, name, email, phone } = req.body;

    const options = {
      amount: amount * 100, // amount in paise
      currency: 'INR',
      receipt: `receipt_${Date.now()}`
    };

    const order = await razorpay.orders.create(options);

    // Save initial payment record
    const payment = new Payment({
      name,
      email,
      phone,
      amount,
      razorpayOrderId: order.id,
      status: 'pending'
    });

    await payment.save();

    res.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency
    });
  } catch (error) {
    console.error('Error creating order:', error);
    res.status(500).json({ success: false, message: 'Failed to create order' });
  }
});

// Verify Payment
app.post('/api/verify-payment', async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    } = req.body;

    console.log('Payment verification request received:', {
      razorpay_order_id,
      razorpay_payment_id,
      has_signature: !!razorpay_signature
    });

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Missing payment details'
      });
    }

    // Verify signature
    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(body.toString())
      .digest('hex');

    const isAuthentic = expectedSignature === razorpay_signature;
    console.log('Signature verification:', { isAuthentic });

    if (isAuthentic) {
      // Update payment status to success
      const payment = await Payment.findOneAndUpdate(
        { razorpayOrderId: razorpay_order_id },
        {
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
          status: 'success'
        },
        { new: true }
      );

      if (payment) {
        console.log('Payment record updated successfully:', payment._id);
        
        // Send email with CSV (don't wait for it to complete)
        sendEmailWithCSV(payment).catch(err => {
            console.error('Email sending failed:', err);
          })

        return res.json({
          success: true,
          message: 'Payment verified successfully'
        });
      } else {
        console.error('Payment record not found for order:', razorpay_order_id);
        return res.status(404).json({
          success: false,
          message: 'Payment record not found'
        });
      }
    } else {
      console.error('Invalid signature for order:', razorpay_order_id);
      // Update payment status to failed
      await Payment.findOneAndUpdate(
        { razorpayOrderId: razorpay_order_id },
        { status: 'failed' }
      );

      return res.status(400).json({
        success: false,
        message: 'Invalid signature'
      });
    }
  } catch (error) {
    console.error('Error verifying payment:', error);
    return res.status(500).json({
      success: false,
      message: 'Payment verification failed',
      error: error.message
    });
  }
});

// Handle Payment Failure
app.post('/api/payment-failed', async (req, res) => {
  try {
    const { orderId, error } = req.body;

    await Payment.findOneAndUpdate(
      { razorpayOrderId: orderId },
      {
        status: 'failed',
        errorCode: error.code,
        errorDescription: error.description
      }
    );

    res.json({ success: true, message: 'Payment failure recorded' });
  } catch (error) {
    console.error('Error recording payment failure:', error);
    res.status(500).json({ success: false, message: 'Failed to record payment failure' });
  }
});

// Get all payments (for admin dashboard) or get payment by orderId
app.get('/api/payments', async (req, res) => {
  try {
    const { orderId } = req.query;
    
    // If orderId is provided, return specific payment
    if (orderId) {
      const payment = await Payment.findOne({ razorpayOrderId: orderId });
      if (payment) {
        return res.json({ success: true, payment });
      } else {
        return res.status(404).json({ success: false, message: 'Payment not found' });
      }
    }
    
    // Otherwise return all payments
    const payments = await Payment.find().sort({ timestamp: -1 });
    res.json({ success: true, payments });
  } catch (error) {
    console.error('Error fetching payments:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch payments' });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Server is running' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});