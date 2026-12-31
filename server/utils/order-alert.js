const { Resend } = require('resend');
const { SITE_NAMES } = require('../middleware/site.middleware');

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;
const DASHBOARD_URL = (process.env.DASHBOARD_URL || 'https://check-dashboard-git-main-kyrillosibrahim-af83ac03.vercel.app').replace(/\/+$/, '');

const escapeHtml = (input) => String(input ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const formatEgp = (amount) => `${Number(amount || 0).toLocaleString('en-US')} ج.م`;

const firstNonEmpty = (...candidates) => candidates.find(
  candidate => candidate !== undefined && candidate !== null && String(candidate).trim()
);

const getPlainOrder = (order) => order.toObject ? order.toObject() : order;

const getCustomerDetails = (orderData) => {
  const customer = orderData.customer || {};
  const shippingAddress = orderData.shippingAddress || {};
  const name = String(firstNonEmpty(
    customer.name,
    customer.fullName,
    shippingAddress.fullName,
    'عميل'
  )).trim();
  const phone = String(firstNonEmpty(
    shippingAddress.phone,
    customer.phone,
    customer.mobile,
    ''
  ) || '').trim();

  return { name, phone, shippingAddress };
};

const getPaymentLabel = (paymentMethod) => {
  if (paymentMethod === 'cod') return 'الدفع عند الاستلام';
  if (paymentMethod === 'instapay') return 'تحويل انستاباي';
  return paymentMethod || '';
};

const buildItemRows = (items) => items.map((orderItem) => {
  const quantity = orderItem.quantity ?? 0;
  const itemTotal = orderItem.total ?? Number(orderItem.price || 0) * Number(quantity || 0);
  const merchant = String(orderItem.merchant ?? '').trim();

  return `
                <tr>
                  <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;color:#1f2937;text-align:right;">
                    ${escapeHtml(orderItem.titleAr || orderItem.title || '')}
                    ${merchant ? `<div style="margin-top:3px;color:#6b7280;font-size:11px;">${escapeHtml(merchant)}</div>` : ''}
                  </td>
                  <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;color:#1f2937;text-align:center;">${escapeHtml(quantity)}</td>
                  <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;color:#1f2937;text-align:left;white-space:nowrap;">${formatEgp(orderItem.price)}</td>
                  <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;color:#1f2937;text-align:left;white-space:nowrap;">${formatEgp(itemTotal)}</td>
                </tr>`;
}).join('');

const buildCustomerRows = ({ name, phone, shippingAddress }) => {
  const location = [
    shippingAddress.governorate,
    shippingAddress.city,
    shippingAddress.district
  ].filter(part => part !== undefined && part !== null && String(part).trim());
  const address = String(shippingAddress.address ?? '').trim();

  return `
                <tr><td style="padding:4px 0;color:#6b7280;width:72px;">الاسم</td><td style="padding:4px 0;color:#1f2937;">${escapeHtml(name)}</td></tr>
                ${phone ? `<tr><td style="padding:4px 0;color:#6b7280;">الهاتف</td><td style="padding:4px 0;"><a dir="ltr" href="tel:${escapeHtml(phone)}" style="display:inline-block;color:#3582b8;text-decoration:none;">${escapeHtml(phone)}</a></td></tr>` : ''}
                ${location.length ? `<tr><td style="padding:4px 0;color:#6b7280;">المنطقة</td><td style="padding:4px 0;color:#1f2937;">${location.map(escapeHtml).join(' / ')}</td></tr>` : ''}
                ${address ? `<tr><td style="padding:4px 0;color:#6b7280;">العنوان</td><td style="padding:4px 0;color:#1f2937;">${escapeHtml(address)}</td></tr>` : ''}`;
};

const buildDiscountRows = (orderData) => {
  const discount = Number(orderData.discount || 0);
  const couponDiscount = Number(orderData.couponDiscount || 0);

  return `
                ${discount > 0 ? `<tr><td style="padding:5px 0;color:#4b5563;text-align:right;">التخفيضات</td><td style="padding:5px 0;color:#1f2937;text-align:left;white-space:nowrap;">- ${formatEgp(discount)}</td></tr>` : ''}
                ${couponDiscount > 0 ? `<tr><td style="padding:5px 0;color:#4b5563;text-align:right;">خصم الكوبون (${escapeHtml(orderData.couponCode || '')})</td><td style="padding:5px 0;color:#1f2937;text-align:left;white-space:nowrap;">- ${formatEgp(couponDiscount)}</td></tr>` : ''}`;
};

const buildOrderAlertEmail = (order) => {
  const orderData = getPlainOrder(order);
  const customerDetails = getCustomerDetails(orderData);
  const subjectName = customerDetails.name.replace(/[\r\n]+/g, ' ');
  const cairoTime = new Date(orderData.date || Date.now()).toLocaleString('ar-EG', {
    timeZone: 'Africa/Cairo'
  });
  const paymentLabel = getPaymentLabel(orderData.paymentMethod);
  const guestLabel = orderData.userId ? 'عميل مسجّل' : 'طلب كضيف (بدون حساب)';
  const itemRows = buildItemRows(Array.isArray(orderData.items) ? orderData.items : []);
  const customerRows = buildCustomerRows(customerDetails);
  const discountRows = buildDiscountRows(orderData);
  const notes = String(orderData.notes ?? '').trim();
  const invoiceUrl = `${DASHBOARD_URL}/invoices/${encodeURIComponent(orderData.id)}`;
  const siteName = SITE_NAMES[orderData.site || 'kaf'] || SITE_NAMES.kaf;
  const subject = `🛒 طلب جديد ${orderData.id} — ${subjectName} — ${formatEgp(orderData.total)}`;

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:Tahoma,Arial,sans-serif;direction:rtl;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#f3f4f6;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:24px 12px;">
        <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background-color:#ffffff;border-collapse:collapse;">
          <tr>
            <td style="padding:22px 24px;background-color:#3582b8;color:#ffffff;text-align:right;">
              <div style="font-size:22px;font-weight:bold;line-height:1.5;">طلب جديد على ${siteName} 🛒</div>
              <div style="margin-top:5px;font-size:13px;line-height:1.7;">رقم الطلب <span dir="ltr" style="display:inline-block;">${escapeHtml(orderData.id)}</span> · ${escapeHtml(cairoTime)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 24px;border-bottom:1px solid #e5e7eb;text-align:right;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="font-size:17px;color:#374151;text-align:right;">الإجمالي</td>
                  <td style="font-size:25px;font-weight:bold;color:#3582b8;text-align:left;white-space:nowrap;">${formatEgp(orderData.total)}</td>
                </tr>
              </table>
              <div style="margin-top:10px;color:#4b5563;font-size:13px;">${escapeHtml(paymentLabel)}</div>
              <div style="margin-top:8px;display:inline-block;padding:5px 9px;background-color:#e8f2f8;color:#245f87;border-radius:3px;font-size:12px;font-weight:bold;">${guestLabel}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 24px;border-bottom:1px solid #e5e7eb;text-align:right;">
              <div style="margin-bottom:10px;font-size:16px;font-weight:bold;color:#3582b8;">بيانات العميل</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#f8fafc;border-collapse:collapse;font-size:14px;">
                ${customerRows}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 24px;border-bottom:1px solid #e5e7eb;text-align:right;">
              <div style="margin-bottom:10px;font-size:16px;font-weight:bold;color:#3582b8;">المنتجات</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;font-size:13px;">
                <tr style="background-color:#f3f4f6;">
                  <th style="padding:9px 8px;color:#374151;text-align:right;">المنتج</th>
                  <th style="padding:9px 8px;color:#374151;text-align:center;">الكمية</th>
                  <th style="padding:9px 8px;color:#374151;text-align:left;">السعر</th>
                  <th style="padding:9px 8px;color:#374151;text-align:left;">الإجمالي</th>
                </tr>
                ${itemRows}
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 24px;border-bottom:1px solid #e5e7eb;text-align:right;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;font-size:14px;">
                <tr>
                  <td style="padding:5px 0;color:#4b5563;text-align:right;">سعر المنتجات</td>
                  <td style="padding:5px 0;color:#1f2937;text-align:left;white-space:nowrap;">${formatEgp(orderData.subtotal)}</td>
                </tr>
                ${discountRows}
                <tr>
                  <td style="padding:5px 0;color:#4b5563;text-align:right;">الشحن</td>
                  <td style="padding:5px 0;color:#1f2937;text-align:left;white-space:nowrap;">${formatEgp(orderData.shippingCost)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0 0;color:#3582b8;font-size:16px;font-weight:bold;text-align:right;border-top:1px solid #d1d5db;">الإجمالي</td>
                  <td style="padding:10px 0 0;color:#3582b8;font-size:16px;font-weight:bold;text-align:left;white-space:nowrap;border-top:1px solid #d1d5db;">${formatEgp(orderData.total)}</td>
                </tr>
              </table>
            </td>
          </tr>
          ${notes ? `<tr><td style="padding:18px 24px;border-bottom:1px solid #e5e7eb;text-align:right;"><div style="margin-bottom:8px;font-size:15px;font-weight:bold;color:#3582b8;">ملاحظات</div><div style="padding:12px;background-color:#f9fafb;color:#374151;font-size:14px;line-height:1.8;white-space:pre-line;">${escapeHtml(notes)}</div></td></tr>` : ''}
          <tr>
            <td align="center" style="padding:22px 24px 12px;">
              <a href="${escapeHtml(invoiceUrl)}" style="display:inline-block;padding:12px 22px;background-color:#3582b8;color:#ffffff;text-decoration:none;border-radius:4px;font-size:14px;font-weight:bold;">فتح الفاتورة في لوحة التحكم</a>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:6px 24px 20px;color:#9ca3af;font-size:11px;">تنبيه تلقائي من متجر ${siteName}</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html };
};

const sendNewOrderAlert = async (order) => {
  try {
    if (!resend || !process.env.ALERT_EMAIL_TO) {
      console.warn('[order-alert] skipped — missing RESEND_API_KEY or ALERT_EMAIL_TO');
      return;
    }

    const { subject, html } = buildOrderAlertEmail(order);
    const { data, error } = await resend.emails.send({
      from: process.env.ALERT_EMAIL_FROM || 'Kaf Dashboard <onboarding@resend.dev>',
      to: process.env.ALERT_EMAIL_TO,
      subject,
      html
    });

    if (error) {
      console.error('[order-alert] Resend error:', error);
      return;
    }

    const orderData = getPlainOrder(order);
    console.log(`[order-alert] sent for ${orderData.id} (id=${data?.id})`);
  } catch (err) {
    console.error('[order-alert] error:', err.message);
  }
};

module.exports = { sendNewOrderAlert, buildOrderAlertEmail };
