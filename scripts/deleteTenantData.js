import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

// =============================================================================
// CONFIGURATION — Yahan sirf TENANT_ID change karke run karein
// =============================================================================
const TENANT_ID = "TEN-CRYSTA-UGQJH"; // Example: CRYSTAL OPTICS

// SAFETY SWITCH:
// DRY_RUN = true  → Sirf count dikhayega, kuch delete NAHI hoga.
// Actually delete karne ke liye CLI me --confirm pass karein (ya DRY_RUN = false karein).
const DRY_RUN = true;

// GUARANTEED PROTECTED (kabhi delete NAHI honge):
//   - Tenant workspace document
//   - PLATFORM_OWNER accounts
//   - SUPERADMIN accounts & workspace owner email (email + password untouched)
// =============================================================================

// Import all tenant-scoped & related models
import Tenant from "../src/models/Tenant/Tenant.model.js";
import Employee from "../src/models/Auth/Employee.js";
import EmployeeDraft from "../src/models/Auth/EmployeeDraft.js";
import Department from "../src/models/Auth/Department.js";
import SystemConfig from "../src/models/Auth/SystemConfig.js";
import Settings from "../src/models/SETTING/Settings.js";
import Location from "../src/models/Location/Location.js";

import Customer from "../src/models/Auth/Customer.js";
import CustomerDraft from "../src/models/Auth/CustomerDraft.js";
import Order from "../src/models/order/customer.order.js";
import BulkOrder from "../src/models/order/BulkOrder.js";
import CustomerProductPrice from "../src/models/order/CustomerProductPrice.model.js";
import ExternalOrder from "../src/models/ExternalOrder.model.js";
import JobCard from "../src/models/JobCard.model.js";
import JobCardProduct from "../src/models/JobCardProduct.model.js";

import DigiProduct from "../src/models/Product/Product.model.js";
import ProductBatch from "../src/models/Product/ProductBatch.model.js";
import LensHistory from "../src/models/Product/LensHistory.model.js";
import Brand from "../src/models/Product/Brand.js";
import Category from "../src/models/Product/Category.js";
import CourierName from "../src/models/Product/CourierName.js";
import FittingCenter from "../src/models/Product/FittingCenter.js";
import Plant from "../src/models/Product/Plant.js";
import SpecificLab from "../src/models/Product/SpecificLab.js";

import Vendor from "../src/models/Vendor.model.js";
import VendorOrder from "../src/models/VendorOrder.model.js";
import VendorOrderItem from "../src/models/VendorOrderItem.model.js";
import VendorPurchase from "../src/models/Purchase/VendorPurchase.model.js";
import PurchaseProposal from "../src/models/Purchase/PurchaseProposal.model.js";
import PurchaseInward from "../src/models/Purchase/PurchaseInward.model.js";
import PurchaseQC from "../src/models/Purchase/PurchaseQC.model.js";
import PurchaseReturn from "../src/models/Purchase/PurchaseReturn.model.js";

import Sale from "../src/models/SALES/Sale.model.js";
import ReturnRefund from "../src/models/SALES/ReturnRefund.model.js";
import Exchange from "../src/models/SALES/Exchange.model.js";

import Account from "../src/models/Accounting/Account.model.js";
import BankAccount from "../src/models/Accounting/BankAccount.model.js";
import CustomerLedger from "../src/models/Accounting/CustomerLedger.model.js";
import VendorLedger from "../src/models/Accounting/VendorLedger.model.js";
import LedgerTransaction from "../src/models/Accounting/LedgerTransaction.model.js";
import Payment from "../src/models/Accounting/Payment.model.js";

const args = process.argv.slice(2);
const cliConfirm = args.includes("--confirm");
const cliTenantArg = args.find((a) => a.startsWith("--tenant="));

const targetTenantId = (cliTenantArg ? cliTenantArg.split("=")[1] : TENANT_ID || "")
  .trim()
  .toUpperCase();
const isDryRun = cliConfirm ? false : DRY_RUN;

const run = async () => {
  if (!targetTenantId || targetTenantId.length < 4) {
    console.error("ERROR: Valid TENANT_ID provide karein.");
    process.exit(1);
  }

  const mongoUri = process.env.MONGODB_URL || process.env.MONGO_URI;
  if (!mongoUri) {
    console.error("ERROR: MONGODB_URL .env file me nahi mila.");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  console.log(`Connected to MongoDB (DB: "${mongoose.connection.name}", Host: "${mongoose.connection.host}")\n`);

  const tenant = await Tenant.findOne({ tenantId: targetTenantId }).lean();
  console.log("==========================================================");
  console.log(`TARGET TENANT ID : ${targetTenantId}`);
  console.log(`MODE             : ${isDryRun ? "DRY RUN (NO DATA WILL BE DELETED)" : "LIVE DELETE"}`);
  console.log("TENANT WORKSPACE : PROTECTED (NEVER DELETED)");
  console.log("SUPERADMIN/OWNER : PROTECTED (NEVER DELETED)");
  if (tenant) {
    console.log(`STORE NAME       : ${tenant.storeInformation?.storeName || "N/A"}`);
    console.log(`OWNER            : ${tenant.owner?.ownerName || "N/A"} (${tenant.owner?.email || "N/A"})`);
    console.log(`STATUS           : ${tenant.status || "N/A"}`);
  } else {
    console.log("STORE NAME       : (Tenant document DB me nahi mila — orphan data scan hoga)");
    const existingTenants = await Tenant.find({})
      .select("tenantId storeInformation.storeName status")
      .sort({ tenantId: 1 })
      .lean();
    if (existingTenants.length > 0) {
      console.log("\nAvailable tenants in THIS database:");
      for (const t of existingTenants) {
        console.log(`  - ${t.tenantId}  →  ${t.storeInformation?.storeName || "N/A"} (${t.status || "N/A"})`);
      }
    } else {
      console.log("\n(Is database me koi bhi Tenant document nahi mila — .env MONGODB_URL check karein!)");
    }
  }
  console.log("==========================================================\n");

  // Build strict filter to PROTECT workspace owner + all SUPERADMIN & PLATFORM_OWNER accounts
  const ownerEmail = (tenant?.owner?.email || "").trim().toLowerCase();
  const protectedEmployeeOr = [
    { EmployeeType: { $in: ["PLATFORM_OWNER", "SUPERADMIN"] } },
    ...(ownerEmail ? [{ email: ownerEmail }] : []),
  ];

  const preservedEmployees = await Employee.find({
    tenantId: targetTenantId,
    $or: protectedEmployeeOr,
  })
    .select("_id employeeName email username EmployeeType")
    .lean();

  const preservedEmployeeIds = preservedEmployees.map((e) => e._id);
  const deletableEmployeeFilter = {
    tenantId: targetTenantId,
    EmployeeType: { $nin: ["PLATFORM_OWNER", "SUPERADMIN"] },
    ...(ownerEmail ? { email: { $ne: ownerEmail } } : {}),
  };

  console.log("PROTECTED ACCOUNTS (WILL NOT BE DELETED):");
  if (preservedEmployees.length > 0) {
    for (const emp of preservedEmployees) {
      console.log(`  ✓ ${emp.employeeName} | ${emp.email} | ${emp.EmployeeType}`);
    }
  } else {
    console.log("  (No SUPERADMIN / Owner employee found in DB for this tenant)");
  }
  console.log("");

  // Collect tenant-owned parent IDs BEFORE deletion for indirect FK-linked collections
  const [customers, allTenantEmployees, vendorOrders] = await Promise.all([
    Customer.find({ tenantId: targetTenantId }).select("_id").lean(),
    Employee.find({ tenantId: targetTenantId }).select("_id").lean(),
    VendorOrder.find({ tenantId: targetTenantId }).select("_id").lean(),
  ]);

  const customerIds = customers.map((c) => c._id);
  const employeeIds = allTenantEmployees.map((e) => e._id);
  const vendorOrderIds = vendorOrders.map((v) => v._id);

  const jobCards = customerIds.length
    ? await JobCard.find({ customerId: { $in: customerIds } }).select("_id").lean()
    : [];
  const jobCardIds = jobCards.map((j) => j._id);

  // Ordered child → parent deletion plan (100% isolated to targetTenantId)
  const deletionPlan = [
    // Indirect FK-linked child records
    {
      label: "VendorOrderItem (linked to tenant VendorOrders)",
      model: VendorOrderItem,
      filter: vendorOrderIds.length ? { vendorOrderId: { $in: vendorOrderIds } } : null,
    },
    {
      label: "JobCardProduct (linked to tenant JobCards)",
      model: JobCardProduct,
      filter: jobCardIds.length ? { jobCardId: { $in: jobCardIds } } : null,
    },
    {
      label: "JobCard (linked to tenant Customers)",
      model: JobCard,
      filter: customerIds.length ? { customerId: { $in: customerIds } } : null,
    },
    {
      label: "Legacy Order (linked to tenant Customers/Employees)",
      model: Order,
      filter:
        customerIds.length || employeeIds.length
          ? {
              $or: [
                ...(customerIds.length ? [{ "customer.customerId": { $in: customerIds } }] : []),
                ...(employeeIds.length ? [{ createdBy: { $in: employeeIds } }] : []),
              ],
            }
          : null,
    },
    {
      label: "EmployeeDraft (created by tenant Employees)",
      model: EmployeeDraft,
      filter: employeeIds.length ? { createdBy: { $in: employeeIds } } : null,
    },

    // Accounting
    { label: "LedgerTransaction", model: LedgerTransaction, filter: { tenantId: targetTenantId } },
    { label: "Payment", model: Payment, filter: { tenantId: targetTenantId } },
    { label: "CustomerLedger", model: CustomerLedger, filter: { tenantId: targetTenantId } },
    { label: "VendorLedger", model: VendorLedger, filter: { tenantId: targetTenantId } },
    { label: "Account", model: Account, filter: { tenantId: targetTenantId } },
    { label: "BankAccount", model: BankAccount, filter: { tenantId: targetTenantId } },

    // Sales & Returns
    { label: "ReturnRefund", model: ReturnRefund, filter: { tenantId: targetTenantId } },
    { label: "Exchange", model: Exchange, filter: { tenantId: targetTenantId } },
    { label: "Sale", model: Sale, filter: { tenantId: targetTenantId } },

    // Orders & Customer Pricing
    { label: "CustomerProductPrice", model: CustomerProductPrice, filter: { tenantId: targetTenantId } },
    { label: "BulkOrder", model: BulkOrder, filter: { tenantId: targetTenantId } },
    { label: "ExternalOrder (wholesalerTenantId)", model: ExternalOrder, filter: { wholesalerTenantId: targetTenantId } },

    // Purchases & Vendors
    { label: "PurchaseReturn", model: PurchaseReturn, filter: { tenantId: targetTenantId } },
    { label: "PurchaseQC", model: PurchaseQC, filter: { tenantId: targetTenantId } },
    { label: "PurchaseInward", model: PurchaseInward, filter: { tenantId: targetTenantId } },
    { label: "PurchaseProposal", model: PurchaseProposal, filter: { tenantId: targetTenantId } },
    { label: "VendorPurchase", model: VendorPurchase, filter: { tenantId: targetTenantId } },
    { label: "VendorOrder", model: VendorOrder, filter: { tenantId: targetTenantId } },
    { label: "Vendor", model: Vendor, filter: { tenantId: targetTenantId } },

    // Products & Inventory
    { label: "ProductBatch", model: ProductBatch, filter: { tenantId: targetTenantId } },
    { label: "LensHistory", model: LensHistory, filter: { tenantId: targetTenantId } },
    { label: "DigiProduct", model: DigiProduct, filter: { tenantId: targetTenantId } },

    // Customers
    { label: "CustomerDraft", model: CustomerDraft, filter: { tenantId: targetTenantId } },
    { label: "Customer", model: Customer, filter: { tenantId: targetTenantId } },

    // Settings, Master Dropdowns & Locations
    { label: "Category", model: Category, filter: { tenantId: targetTenantId } },
    { label: "Brand", model: Brand, filter: { tenantId: targetTenantId } },
    { label: "CourierName", model: CourierName, filter: { tenantId: targetTenantId } },
    { label: "FittingCenter", model: FittingCenter, filter: { tenantId: targetTenantId } },
    { label: "Plant", model: Plant, filter: { tenantId: targetTenantId } },
    { label: "SpecificLab", model: SpecificLab, filter: { tenantId: targetTenantId } },
    { label: "Location", model: Location, filter: { tenantId: targetTenantId } },
    { label: "Department", model: Department, filter: { tenantId: targetTenantId } },
    { label: "SystemConfig", model: SystemConfig, filter: { tenantId: targetTenantId } },
    { label: "Settings", model: Settings, filter: { tenantId: targetTenantId } },

    // Staff (NEVER delete PLATFORM_OWNER, SUPERADMIN, or workspace owner email/password)
    {
      label: "Employee (excluding SUPERADMIN/OWNER)",
      model: Employee,
      filter: {
        ...deletableEmployeeFilter,
        ...(preservedEmployeeIds.length ? { _id: { $nin: preservedEmployeeIds } } : {}),
      },
    },
  ];

  let totalMatched = 0;
  let totalDeleted = 0;

  for (const step of deletionPlan) {
    if (!step.filter) {
      console.log(`- ${step.label.padEnd(50)} : 0`);
      continue;
    }

    if (isDryRun) {
      const count = await step.model.countDocuments(step.filter);
      totalMatched += count;
      if (count > 0) {
        console.log(`- ${step.label.padEnd(50)} : ${count} (would delete)`);
      } else {
        console.log(`- ${step.label.padEnd(50)} : 0`);
      }
    } else {
      const res = await step.model.deleteMany(step.filter);
      totalDeleted += res.deletedCount || 0;
      console.log(`- ${step.label.padEnd(50)} : ${res.deletedCount || 0} deleted`);
    }
  }

  console.log("\n==========================================================");
  if (isDryRun) {
    console.log(`TOTAL DOCUMENTS FOUND FOR ${targetTenantId}: ${totalMatched}`);
    console.log("DRY RUN COMPLETE — Koi data delete nahi hua.");
    console.log("Actually delete karne ke liye chalayein:");
    console.log(`  node scripts/deleteTenantData.js --tenant=${targetTenantId} --confirm`);
    console.log("Note: Workspace (Tenant) aur SUPERADMIN / Owner login kabhi delete nahi honge.");
  } else {
    console.log(`TOTAL DOCUMENTS DELETED FOR ${targetTenantId}: ${totalDeleted}`);
    console.log("CLEANUP COMPLETE!");
  }
  console.log("==========================================================");

  await mongoose.connection.close();
};

run().catch(async (err) => {
  console.error("Script failed:", err);
  try {
    await mongoose.connection.close();
  } catch {}
  process.exit(1);
});
