import BulkOrder from "../../../models/order/BulkOrder.js";
import Customer from "../../../models/Auth/Customer.js";
import Tenant from "../../../models/Tenant/Tenant.model.js";
import generatePDF from "../pdfService.js";
import {
  generateDeliveryChallanHTML,
  generatedorderInvoice,
} from "../../../Utils/templates/deliveryChallanTemplate.js";
import { sendEmail } from "../../config/Email/emailService.js";
import CustomerOrderInvoiceTemplate from "../../../Utils/Mail/CustomerOrderInvoiceTemplate.js";
import {
  sendWhatsAppOTP,
  sendWhatsAppMedia,
} from "../../config/Whatsapp/sendWhatsappOtp.js";
import mongoose from "mongoose";

const buildChallanData = (bulkOrder, customer, tenantDoc = null) => {
  const store = tenantDoc?.storeInformation || {};
  const owner = tenantDoc?.owner || {};
  const wholesalerLogo = store.storeLogo || "";
  const wholesalerName = store.storeName || tenantDoc?.companyName || process.env.COMPANY_NAME || "DigiOptics";
  const wholesalerAddress = store.address || process.env.COMPANY_ADDRESS || "WeWork Eldeco Centre, New Delhi";
  const wholesalerEmail = owner.email || process.env.COMPANY_EMAIL || "support@digioptics.com";
  const wholesalerPhone = store.storeMobileNumber || owner.mobileNumber || process.env.COMPANY_PHONE || "+91 9650560526";
  const wholesalerGstin = tenantDoc?.gstNumber || process.env.COMPANY_GSTIN || "GST9876543210";

  return {
    billNumber: bulkOrder.orders[0]?.orderNumber,
    orderDate: bulkOrder.createdAt,
    deliveryDate: bulkOrder.createdAt,
    companyLogo: wholesalerLogo,
    companyName: wholesalerName,
    companyAddress: wholesalerAddress,
    companyEmail: wholesalerEmail,
    companyPhone: wholesalerPhone,
    companyGstin: wholesalerGstin,
    customerName: bulkOrder.customer.customerName,
    customerAddress:
      bulkOrder.customer.customerShipToBranchName ||
      customer?.billToAddress?.address ||
      "",
    customerPhone: customer?.mobileNo1 || "",
    orders: bulkOrder.orders,
    shippingCharges: Number(bulkOrder.shippingCharges || 0),
    otherCharges: Number(bulkOrder.otherCharges || 0),
    advanceAmount: Number(bulkOrder.advanceAmount || 0),
  };
};

const buildInvoiceData = (bulkOrder, customer, tenantDoc = null) => {
  const store = tenantDoc?.storeInformation || {};
  const owner = tenantDoc?.owner || {};
  const wholesalerLogo = store.storeLogo || "";
  const wholesalerName = store.storeName || tenantDoc?.companyName || process.env.COMPANY_NAME || "DigiOptics Wholesale";
  const wholesalerAddress = store.address || process.env.COMPANY_ADDRESS || "WeWork Eldeco Centre, Block A, Shivalik Colony, Malviya Nagar, New Delhi, Delhi 110017";
  const wholesalerGstin = tenantDoc?.invoiceDetails?.clientGSTIN || tenantDoc?.gstNumber || process.env.COMPANY_GSTIN || "GST9876543210";
  const wholesalerPhone = store.storeMobileNumber || owner.mobile || owner.mobileNumber || process.env.COMPANY_PHONE || "";
  const wholesalerEmail = owner.email || process.env.COMPANY_EMAIL || "";
  const billTo = customer?.billToAddress || {};
  const shipToAddress = bulkOrder.customer.customerShipToId
    ? customer?.customerShipToDetails?.find(
        (s) =>
          s._id.toString() === bulkOrder.customer.customerShipToId.toString(),
      )
    : null;
  const shipTo = shipToAddress || billTo;

  const allItems = bulkOrder.orders.flatMap((order) =>
    order.items.map((item) => {
      const price = Number(item.price || 0);
      const qty = Number(item.qty || 0);
      const value = price * qty;
      const discountAmt =
        item.discountAmount != null && Number(item.discountAmount) > 0
          ? Number(item.discountAmount)
          : item.discountPercent
            ? (value * Number(item.discountPercent)) / 100
            : 0;
      const discountPercent = Number(item.discountPercent || 0);
      const netValue = Math.max(0, value - discountAmt);
      return {
        orderNo: order.orderNumber || "",
        dcNo: "",
        orderDate: new Date(
          order.createdAt || bulkOrder.createdAt || Date.now(),
        ).toLocaleDateString("en-IN"),
        referenceNo: item.code || "",
        materialDescription: item.itemName || "",
        hsn: item.hsnSac || "",
        quantity: qty,
        unitRate: price,
        value,
        discount: discountPercent,
        discountAmount: discountAmt,
        netValue,
        gstPercent: Number(item.gst || 0),
      };
    }),
  );

  const totalQty = allItems.reduce((s, i) => s + Number(i.quantity), 0);
  const grossAmount = allItems.reduce((s, i) => s + Number(i.value), 0);
  const discountAmount = allItems.reduce(
    (s, i) => s + (Number(i.value) - Number(i.netValue)),
    0,
  );
  const taxableAmount = grossAmount - discountAmount;
  const cgstAmount = bulkOrder.orders.reduce(
    (s, o) => s + (parseFloat(o.cgst) || 0),
    0,
  );
  const sgstAmount = bulkOrder.orders.reduce(
    (s, o) => s + (parseFloat(o.sgst) || 0),
    0,
  );
  const shippingCharges = Number(bulkOrder.shippingCharges || 0);
  const otherCharges = Number(bulkOrder.otherCharges || 0);
  const advanceAmount = Number(bulkOrder.advanceAmount || 0);
  const grandTotal = taxableAmount + cgstAmount + sgstAmount + shippingCharges + otherCharges;
  const balanceDue = Math.max(0, grandTotal - advanceAmount);

  return {
    invoiceNo: bulkOrder.orders[0]?.orderNumber || bulkOrder._id.toString(),
    invoiceDate: new Date(bulkOrder.createdAt || Date.now()).toLocaleDateString("en-IN"),
    irnNo: "",
    placeOfSupply: billTo.state || "",
    company: {
      name: wholesalerName,
      logo: wholesalerLogo,
      addressLine1: wholesalerAddress,
      addressLine2: "",
      city: "",
      gstin: wholesalerGstin,
      phone: wholesalerPhone,
      email: wholesalerEmail,
      stateCode: tenantDoc?.invoiceDetails?.clientStateCode || "",
    },
    billTo: {
      name: bulkOrder.customer.customerName,
      branchName: billTo.branchName || "",
      contactName: billTo.customerContactName || "",
      contactNumber: billTo.customerContactNumber || "",
      address: billTo.address || "",
      state: billTo.state || "",
      city: billTo.city || "",
      pincode: billTo.zipCode || "",
      gstin: customer?.gstNumber || "",
    },
    shipTo: {
      name:
        bulkOrder.customer.customerShipToBranchName ||
        bulkOrder.customer.customerName,
      branchName: shipTo.branchName || "",
      contactName: shipTo.customerContactName || "",
      contactNumber: shipTo.customerContactNumber || "",
      address: shipTo.address || "",
      state: shipTo.state || "",
      city: shipTo.city || "",
      pincode: shipTo.zipCode || "",
    },
    items: allItems,
    totalQty,
    grossAmount: grossAmount.toFixed(2),
    discountAmount: discountAmount.toFixed(2),
    taxableAmount: taxableAmount.toFixed(2),
    cgstAmount,
    sgstAmount,
    igstAmount: 0,
    shippingCharges,
    otherCharges,
    advanceAmount,
    grandTotal: grandTotal.toFixed(2),
    balanceDue: balanceDue.toFixed(2),
  };
};

const sendChallanNotification = async ({
  bulkOrder,
  customer,
  subject,
  emailSubject,
}) => {
  const challanHTML = generateDeliveryChallanHTML(
    buildChallanData(bulkOrder, customer),
  );
  const pdfBuffer = await generatePDF(challanHTML);
  const orderNumber =
    bulkOrder.orders[0]?.orderNumber || bulkOrder._id.toString();

  if (!customer.businessEmail) {
    throw new Error(`Customer has no businessEmail — challan cannot be sent`);
  }

  const emailResult = await sendEmail({
    to: customer.businessEmail,
    subject: emailSubject || `Delivery Challan — ${orderNumber}`,
    html: `<p>Dear ${customer.ownerName || customer.shopName},</p><p>Please find your delivery challan attached.</p>`,
    attachments: [
      {
        name: `Challan-${orderNumber}.pdf`,
        content: pdfBuffer.toString("base64"),
      },
    ],
  });

  if (!emailResult.success) {
    throw new Error(
      `Email delivery failed for challan to ${customer.businessEmail}`,
    );
  }

  if (customer.mobileNo1) {
    sendWhatsAppMedia({
      phone: `91${customer.mobileNo1}`,
      message: `Dear ${customer.ownerName || customer.shopName}, please find your Delivery Challan for Order ${orderNumber} attached.`,
      fileBuffer: pdfBuffer,
      fileName: `Challan-${orderNumber}.pdf`,
      mimeType: "application/pdf",
    }).catch((err) =>
      console.error("Challan WhatsApp media error:", err.message),
    );
  }
};

const sendInvoiceNotification = async ({ bulkOrder, customer, tenantDoc = null }) => {
  const recipientEmail = (customer?.businessEmail || customer?.email || "").toString().trim();
  if (!recipientEmail) {
    console.warn(`[Billing] Customer ${customer?._id || ""} has no businessEmail/email — order/invoice email skipped`);
    return;
  }

  const invoiceData = buildInvoiceData(bulkOrder, customer, tenantDoc);
  const orderNumber =
    bulkOrder.orders[0]?.orderNumber || bulkOrder._id.toString();
  const companyName = invoiceData.company?.name || "DigiOptics Wholesale";

  // Try attaching the Tax Invoice PDF; if PDF generation fails or times out,
  // still send the full Order Details + Invoice Details email in the body.
  let pdfBuffer = null;
  try {
    const invoiceHTML = generatedorderInvoice(invoiceData);
    pdfBuffer = await generatePDF(invoiceHTML);
  } catch (pdfErr) {
    console.error(`[Billing] Invoice PDF generation failed for ${orderNumber} (sending HTML email without PDF):`, pdfErr.message);
  }

  const emailHTML = CustomerOrderInvoiceTemplate({
    bulkOrder,
    customer,
    invoiceData,
    hasPdfAttachment: Boolean(pdfBuffer),
  });

  const attachments = pdfBuffer
    ? [
        {
          name: `Invoice-${orderNumber}.pdf`,
          content: pdfBuffer.toString("base64"),
        },
      ]
    : [];

  const emailResult = await sendEmail({
    to: recipientEmail,
    subject: `Order Confirmation & Invoice — ${orderNumber} | ${companyName}`,
    html: emailHTML,
    attachments,
  });

  if (!emailResult.success) {
    throw new Error(
      `Email delivery failed for order/invoice to ${recipientEmail}`,
    );
  }

  if (pdfBuffer && customer.mobileNo1 && customer.billingMode === "Direct") {
    sendWhatsAppMedia({
      phone: `91${customer.mobileNo1}`,
      message: `Dear ${customer.ownerName || customer.shopName}, please find your Invoice for Order ${orderNumber} attached.`,
      fileBuffer: pdfBuffer,
      fileName: `Invoice-${orderNumber}.pdf`,
      mimeType: "application/pdf",
    }).catch((err) =>
      console.error("Invoice WhatsApp media error:", err.message),
    );
  }
};

export const handleOrderBillingNotification = async ({
  bulkOrder,
  customer,
}) => {
  const tenantId = bulkOrder?.tenantId || customer?.tenantId || null;
  const tenantDoc = tenantId
    ? await Tenant.findOne({ tenantId }).lean().catch(() => null)
    : null;

  // Always send Order Details + Invoice Details to the customer's email on order creation
  await sendInvoiceNotification({ bulkOrder, customer, tenantDoc });

  if (customer?.billingMode === "DC") {
    console.log(
      `[Billing] DC mode — order/invoice email sent; periodic challan will also be sent on billing cycle for customer: ${customer._id}`,
    );
  }
};

export const sendDCBillingCycleChallan = async (customerId) => {
  try {
    const customer = await Customer.findById(customerId).lean();
    if (!customer || customer.billingMode !== "DC") return;

    const billingCycle = customer.billingCycle;

    const now = new Date();
    let fromDate = new Date();

    if (billingCycle === "7_days") {
      fromDate.setDate(now.getDate() - 7);
    } else if (billingCycle === "15_days") {
      fromDate.setDate(now.getDate() - 15);
    } else if (billingCycle === "end_of_month") {
      fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else {
      fromDate.setDate(now.getDate() - 30);
    }

    const orders = await BulkOrder.find({
      "customer.customerId": new mongoose.Types.ObjectId(customerId),
      createdAt: { $gte: fromDate, $lte: now },
    }).lean();

    if (!orders || orders.length === 0) {
      console.log(
        `No orders found for customer ${customerId} in billing cycle`,
      );
      return;
    }

    const periodLabel =
      billingCycle === "7_days"
        ? "7 Days"
        : billingCycle === "15_days"
          ? "15 Days"
          : billingCycle === "end_of_month"
            ? "Monthly"
            : "30 Days";

    const combinedOrders = orders.flatMap((bo) => bo.orders);

    const fakeBulkOrder = {
      _id: orders[0]._id,
      customer: orders[0].customer,
      orders: combinedOrders,
      createdAt: now,
    };

    await sendChallanNotification({
      bulkOrder: fakeBulkOrder,
      customer,
      emailSubject: `Delivery Challan — ${periodLabel} Summary (${fromDate.toLocaleDateString("en-IN")} to ${now.toLocaleDateString("en-IN")})`,
    });
  } catch (err) {
    console.error("sendDCBillingCycleChallan error:", err.message);
  }
};
