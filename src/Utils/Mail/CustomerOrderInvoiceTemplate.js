const escapeHtml = (val) =>
  String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const fmtCurrency = (val) => {
  const n = Number(val || 0);
  return `₹${(Number.isFinite(n) ? n : 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatAddressBlock = (addr = {}) => {
  const lines = [
    addr.branchName ? `<strong>${escapeHtml(addr.branchName)}</strong>` : "",
    addr.address ? escapeHtml(addr.address) : "",
    [addr.city, addr.state, addr.pincode || addr.zipCode].filter(Boolean).map(escapeHtml).join(", "),
    addr.contactName || addr.contactNumber
      ? `Contact: ${[addr.contactName, addr.contactNumber].filter(Boolean).map(escapeHtml).join(" · ")}`
      : "",
    addr.gstin ? `GSTIN: ${escapeHtml(addr.gstin)}` : "",
  ].filter(Boolean);
  return lines.length ? lines.join("<br/>") : "—";
};

const buildItemSpecText = (item) => {
  const specs = [];
  if (item.brand) specs.push(escapeHtml(item.brand));
  if (item.category) specs.push(escapeHtml(item.category));
  if (item.orderType) specs.push(escapeHtml(item.orderType));
  if (item.color) specs.push(`Color: ${escapeHtml(item.color)}`);
  if (item.size) specs.push(`Size: ${escapeHtml(item.size)}`);
  if (item.coating || item.rx?.coating?.name) specs.push(`Coating: ${escapeHtml(item.rx?.coating?.name || item.coating)}`);
  if (item.tint || item.rx?.tint?.name) specs.push(`Tint: ${escapeHtml(item.rx?.tint?.name || item.tint)}`);
  if (item.batchNumber) specs.push(`Batch: ${escapeHtml(item.batchNumber)}`);
  if (item.sph != null && item.sph !== "") {
    specs.push(
      `SPH: ${escapeHtml(item.sph)}${item.cyl != null ? `, CYL: ${escapeHtml(item.cyl)}` : ""}${item.axis != null ? `, AXIS: ${escapeHtml(item.axis)}` : ""}${item.add != null ? `, ADD: ${escapeHtml(item.add)}` : ""}`
    );
  }
  return specs.join(" · ");
};

const CustomerOrderInvoiceTemplate = ({
  bulkOrder,
  customer,
  invoiceData,
  hasPdfAttachment = false,
}) => {
  const company = invoiceData?.company || {};
  const companyName = company.name || "DigiOptics Wholesale";
  const companyAddress = [company.addressLine1, company.addressLine2, company.city]
    .filter(Boolean)
    .join(", ");
  const companyGstin = company.gstin || "";
  const companyPhone = company.phone || "";
  const companyEmail = company.email || "";

  const orderNumbers = (bulkOrder?.orders || [])
    .map((o) => o.orderNumber)
    .filter(Boolean);
  const primaryOrderNo = orderNumbers[0] || invoiceData?.invoiceNo || String(bulkOrder?._id || "");
  const orderDate = invoiceData?.invoiceDate || new Date(bulkOrder?.createdAt || Date.now()).toLocaleDateString("en-IN");
  const customerGreeting = escapeHtml(customer?.ownerName || customer?.shopName || bulkOrder?.customer?.customerName || "Customer");
  const billingMode = customer?.billingMode ? escapeHtml(customer.billingMode) : "Standard";
  const orderStatus = escapeHtml(bulkOrder?.orders?.[0]?.status || "Submitted");

  const estDeliveryRaw = bulkOrder?.orders?.[0]?.estimatedDeliveryDate;
  const estDelivery = estDeliveryRaw
    ? new Date(estDeliveryRaw).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : "";

  const itemRows = [];
  for (const order of bulkOrder?.orders || []) {
    for (const item of order.items || []) {
      const qty = Number(item.qty || 0);
      const price = Number(item.price || 0);
      const gross = price * qty;
      const discountAmt =
        item.discountAmount != null && Number(item.discountAmount) > 0
          ? Number(item.discountAmount)
          : item.discountPercent
            ? (gross * Number(item.discountPercent)) / 100
            : 0;
      const taxable = Math.max(0, gross - discountAmt);
      const gstPercent = Number(item.gst || 0);
      const gstAmt = (taxable * gstPercent) / 100;
      const lineTotal = taxable + gstAmt;
      const specText = buildItemSpecText(item);

      itemRows.push(`
        <tr style="border-bottom:1px solid #e5e7eb;">
          <td style="padding:10px 12px;vertical-align:top;">
            <div style="font-size:13px;font-weight:600;color:#111827;">${escapeHtml(item.itemName || item.code || "Product")}</div>
            ${item.code ? `<div style="font-size:11px;color:#6b7280;margin-top:2px;">Code: ${escapeHtml(item.code)}</div>` : ""}
            ${specText ? `<div style="font-size:11px;color:#4b5563;margin-top:2px;">${specText}</div>` : ""}
          </td>
          <td style="padding:10px 8px;text-align:center;font-size:12px;color:#111827;vertical-align:top;">${qty}</td>
          <td style="padding:10px 8px;text-align:right;font-size:12px;color:#111827;vertical-align:top;">${fmtCurrency(price)}</td>
          <td style="padding:10px 8px;text-align:right;font-size:12px;color:#374151;vertical-align:top;">${discountAmt > 0 ? fmtCurrency(discountAmt) : "—"}</td>
          <td style="padding:10px 8px;text-align:right;font-size:12px;color:#374151;vertical-align:top;">${gstPercent}%</td>
          <td style="padding:10px 12px;text-align:right;font-size:12px;font-weight:600;color:#111827;vertical-align:top;">${fmtCurrency(lineTotal)}</td>
        </tr>
      `);
    }
  }

  const shippingCharges = Number(invoiceData?.shippingCharges || 0);
  const otherCharges = Number(invoiceData?.otherCharges || 0);
  const advanceAmount = Number(invoiceData?.advanceAmount || 0);
  const discountTotal = Number(invoiceData?.discountAmount || 0);
  const cgstAmount = Number(invoiceData?.cgstAmount || 0);
  const sgstAmount = Number(invoiceData?.sgstAmount || 0);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Order Confirmation & Invoice — ${escapeHtml(primaryOrderNo)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:'Segoe UI',Arial,Helvetica,sans-serif;color:#1f2937;">
  <div style="max-width:720px;margin:24px auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;box-shadow:0 4px 16px rgba(0,0,0,0.06);">
    <!-- Header -->
    <div style="background:linear-gradient(135deg,#1F618D,#2980B9);padding:24px 28px;color:#ffffff;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td style="vertical-align:middle;">
            <div style="font-size:20px;font-weight:700;letter-spacing:0.2px;">${escapeHtml(companyName)}</div>
            <div style="font-size:12px;opacity:0.9;margin-top:4px;">Order Confirmation &amp; Invoice Details</div>
          </td>
          <td style="text-align:right;vertical-align:middle;">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.8px;opacity:0.85;">Order / Invoice No.</div>
            <div style="font-size:15px;font-weight:700;margin-top:2px;">${escapeHtml(primaryOrderNo)}</div>
          </td>
        </tr>
      </table>
    </div>

    <!-- Greeting -->
    <div style="padding:22px 28px 12px 28px;">
      <p style="margin:0;font-size:14px;color:#111827;">Dear <strong>${customerGreeting}</strong>,</p>
      <p style="margin:8px 0 0 0;font-size:13px;line-height:1.6;color:#4b5563;">
        Thank you for your order! Your order has been successfully placed. Below are your complete order and invoice details${hasPdfAttachment ? ". A copy of your Tax Invoice PDF is also attached to this email." : "."}
      </p>
    </div>

    <!-- Meta Summary -->
    <div style="padding:10px 28px 18px 28px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;">
        <tr>
          <td style="padding:6px 8px;font-size:12px;color:#64748b;">
            <div>Order Date</div>
            <div style="font-size:13px;font-weight:600;color:#0f172a;margin-top:2px;">${escapeHtml(orderDate)}</div>
          </td>
          <td style="padding:6px 8px;font-size:12px;color:#64748b;">
            <div>Status</div>
            <div style="font-size:13px;font-weight:600;color:#0f172a;margin-top:2px;">${orderStatus}</div>
          </td>
          <td style="padding:6px 8px;font-size:12px;color:#64748b;">
            <div>Billing Mode</div>
            <div style="font-size:13px;font-weight:600;color:#0f172a;margin-top:2px;">${billingMode}</div>
          </td>
          <td style="padding:6px 8px;font-size:12px;color:#64748b;">
            <div>${estDelivery ? "Est. Delivery" : "Total Qty"}</div>
            <div style="font-size:13px;font-weight:600;color:#0f172a;margin-top:2px;">${estDelivery ? escapeHtml(estDelivery) : escapeHtml(invoiceData?.totalQty || 0)}</div>
          </td>
        </tr>
      </table>
    </div>

    <!-- Bill To / Ship To -->
    <div style="padding:0 28px 18px 28px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="48%" style="vertical-align:top;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px 14px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.7px;color:#6b7280;margin-bottom:6px;">Bill To</div>
            <div style="font-size:13px;font-weight:700;color:#111827;margin-bottom:4px;">${escapeHtml(invoiceData?.billTo?.name || customer?.shopName || "")}</div>
            <div style="font-size:12px;line-height:1.5;color:#4b5563;">${formatAddressBlock(invoiceData?.billTo)}</div>
          </td>
          <td width="4%"></td>
          <td width="48%" style="vertical-align:top;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px 14px;">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.7px;color:#6b7280;margin-bottom:6px;">Ship To</div>
            <div style="font-size:13px;font-weight:700;color:#111827;margin-bottom:4px;">${escapeHtml(invoiceData?.shipTo?.name || invoiceData?.billTo?.name || "")}</div>
            <div style="font-size:12px;line-height:1.5;color:#4b5563;">${formatAddressBlock(invoiceData?.shipTo)}</div>
          </td>
        </tr>
      </table>
    </div>

    <!-- Order Items -->
    <div style="padding:0 28px 18px 28px;">
      <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.7px;color:#374151;margin-bottom:8px;">Order Items</div>
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#f1f5f9;border-bottom:1px solid #cbd5e1;">
            <th style="padding:9px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#475569;">Item</th>
            <th style="padding:9px 8px;text-align:center;font-size:11px;text-transform:uppercase;color:#475569;">Qty</th>
            <th style="padding:9px 8px;text-align:right;font-size:11px;text-transform:uppercase;color:#475569;">Rate</th>
            <th style="padding:9px 8px;text-align:right;font-size:11px;text-transform:uppercase;color:#475569;">Disc.</th>
            <th style="padding:9px 8px;text-align:right;font-size:11px;text-transform:uppercase;color:#475569;">GST</th>
            <th style="padding:9px 12px;text-align:right;font-size:11px;text-transform:uppercase;color:#475569;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${itemRows.join("")}
        </tbody>
      </table>
    </div>

    <!-- Invoice Summary -->
    <div style="padding:0 28px 24px 28px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="48%" style="vertical-align:bottom;padding-right:12px;">
            ${orderNumbers.length > 1 ? `<div style="font-size:11px;color:#6b7280;"><strong>Included Orders:</strong> ${orderNumbers.map(escapeHtml).join(", ")}</div>` : ""}
            ${hasPdfAttachment ? `<div style="font-size:11px;color:#1F618D;font-weight:600;margin-top:6px;">Attachment: Invoice-${escapeHtml(primaryOrderNo)}.pdf</div>` : ""}
          </td>
          <td width="52%" style="vertical-align:top;">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;font-size:12px;">
              <tr>
                <td style="padding:4px 0;color:#475569;">Subtotal (Gross)</td>
                <td style="padding:4px 0;text-align:right;font-weight:600;color:#0f172a;">${fmtCurrency(invoiceData?.grossAmount)}</td>
              </tr>
              ${discountTotal > 0 ? `
              <tr>
                <td style="padding:4px 0;color:#475569;">Discount</td>
                <td style="padding:4px 0;text-align:right;color:#16a34a;">- ${fmtCurrency(discountTotal)}</td>
              </tr>` : ""}
              <tr>
                <td style="padding:4px 0;color:#475569;">Taxable Amount</td>
                <td style="padding:4px 0;text-align:right;font-weight:600;color:#0f172a;">${fmtCurrency(invoiceData?.taxableAmount)}</td>
              </tr>
              ${cgstAmount > 0 ? `
              <tr>
                <td style="padding:4px 0;color:#475569;">CGST</td>
                <td style="padding:4px 0;text-align:right;color:#0f172a;">${fmtCurrency(cgstAmount)}</td>
              </tr>` : ""}
              ${sgstAmount > 0 ? `
              <tr>
                <td style="padding:4px 0;color:#475569;">SGST</td>
                <td style="padding:4px 0;text-align:right;color:#0f172a;">${fmtCurrency(sgstAmount)}</td>
              </tr>` : ""}
              ${shippingCharges > 0 ? `
              <tr>
                <td style="padding:4px 0;color:#475569;">Shipping Charges</td>
                <td style="padding:4px 0;text-align:right;color:#0f172a;">${fmtCurrency(shippingCharges)}</td>
              </tr>` : ""}
              ${otherCharges > 0 ? `
              <tr>
                <td style="padding:4px 0;color:#475569;">Other Charges</td>
                <td style="padding:4px 0;text-align:right;color:#0f172a;">${fmtCurrency(otherCharges)}</td>
              </tr>` : ""}
              <tr style="border-top:1px solid #cbd5e1;">
                <td style="padding:8px 0 4px 0;font-size:13px;font-weight:700;color:#0f172a;">Grand Total</td>
                <td style="padding:8px 0 4px 0;text-align:right;font-size:14px;font-weight:700;color:#1F618D;">${fmtCurrency(invoiceData?.grandTotal)}</td>
              </tr>
              ${advanceAmount > 0 ? `
              <tr>
                <td style="padding:3px 0;color:#475569;">Advance Paid</td>
                <td style="padding:3px 0;text-align:right;color:#16a34a;font-weight:600;">- ${fmtCurrency(advanceAmount)}</td>
              </tr>` : ""}
              <tr>
                <td style="padding:4px 0 2px 0;font-weight:700;color:#334155;">Balance Due</td>
                <td style="padding:4px 0 2px 0;text-align:right;font-weight:700;color:#dc2626;">${fmtCurrency(invoiceData?.balanceDue)}</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>

    <!-- Footer -->
    <div style="background:#f8fafc;border-top:1px solid #e5e7eb;padding:16px 28px;text-align:center;font-size:11px;color:#6b7280;line-height:1.5;">
      <div style="font-weight:600;color:#374151;">${escapeHtml(companyName)}</div>
      ${companyAddress ? `<div>${escapeHtml(companyAddress)}</div>` : ""}
      ${[companyGstin ? `GSTIN: ${escapeHtml(companyGstin)}` : "", companyPhone, companyEmail].filter(Boolean).length ? `<div>${[companyGstin ? `GSTIN: ${escapeHtml(companyGstin)}` : "", escapeHtml(companyPhone), escapeHtml(companyEmail)].filter(Boolean).join(" | ")}</div>` : ""}
      <div style="margin-top:6px;">This is an automated order confirmation email.</div>
    </div>
  </div>
</body>
</html>`;
};

export default CustomerOrderInvoiceTemplate;
