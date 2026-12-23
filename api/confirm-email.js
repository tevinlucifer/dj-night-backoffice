import nodemailer from 'nodemailer'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { email, customer_name, id, quantity, total_lkr } = req.body
  const ticketLabel = Number(quantity) === 1 ? 'ticket' : 'tickets'

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  })

  try {
    await transporter.sendMail({
      from: `"Royal Mount Hotel" <${process.env.GMAIL_USER}>`,
      to: email,
      subject: 'Ticket Order Received - Royal Mount Hotel 31st Night Gala Dinner',
      html: `
        <div style="font-family: Arial, sans-serif; background: #06291f; color: #f5f0e2; padding: 28px; border: 1px solid #d3ae61; border-radius: 6px; max-width: 520px;">
          <h2 style="color: #efd38e; margin-top: 0;">Ticket order received</h2>
          <p style="line-height: 1.6;">
            Thanks, <strong>${customer_name}</strong>. Your order for <strong>${quantity} ${ticketLabel}</strong> is pending payment confirmation.
          </p>
          <p style="line-height: 1.6; background: rgba(255,255,255,0.06); padding: 12px 14px; border-left: 3px solid #d3ae61;">
            <strong>Reference:</strong> ${id}<br />
            <strong>Tickets:</strong> ${quantity} ${ticketLabel}<br />
            <strong>Total to pay at hotel desk:</strong> LKR ${Number(total_lkr).toLocaleString('en-LK')}<br />
            <strong>Event:</strong> 31 December · 8:00 PM onwards<br />
            <strong>Location:</strong> Royal Mount Hotel, Pussellawa
          </p>
          <p style="line-height: 1.6;">
            Our hotel team will be in touch. Please pay at the hotel desk.
          </p>
          <p style="margin-bottom: 0;">
            Questions? Call <a href="tel:+94740335907" style="color: #efd38e;">074 033 5907</a>
          </p>
        </div>
      `,
    })

    return res.status(200).json({ success: true })
  } catch (error) {
    console.error('Email failed:', error)
    return res.status(500).json({ error: 'Failed to send email' })
  }
}