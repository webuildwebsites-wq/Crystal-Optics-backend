import mongoose from "mongoose";
import Settings from "../../../models/SETTING/Settings.js";
import CustomerProductPrice from "../../../models/order/CustomerProductPrice.model.js";

export const DEFAULT_PRICE_EDIT_ROLES = ["SUPERADMIN", "ADMIN"];
export const STANDARD_EMPLOYEE_ROLES = ["SUPERADMIN", "ADMIN", "SUPERVISOR", "TEAMLEAD", "EMPLOYEE"];

/**
 * Normalize a role string safely for comparisons.
 */
export const normalizeRole = (role) => (role || "").toString().trim().toUpperCase();

/**
 * Ensure default admin roles are always present in allowedRoles.
 */
export const normalizeAllowedRoles = (roles = []) => {
    const set = new Set(DEFAULT_PRICE_EDIT_ROLES);
    if (Array.isArray(roles)) {
        for (const r of roles) {
            const norm = normalizeRole(r);
            if (norm) set.add(norm);
        }
    }
    return [...set];
};

/**
 * Fetch the order price edit access config for a tenant.
 */
export const getOrderPriceEditConfig = async (tenantId) => {
    const fallback = {
        allowedRoles: [...DEFAULT_PRICE_EDIT_ROLES],
        allowedEmployees: [],
    };
    if (!tenantId) return fallback;

    const settings = await Settings.findOne({ tenantId: normalizeRole(tenantId) })
        .select("orderPriceEditAccess")
        .lean();

    const cfg = settings?.orderPriceEditAccess;
    if (!cfg) return fallback;

    return {
        allowedRoles: normalizeAllowedRoles(cfg.allowedRoles),
        allowedEmployees: Array.isArray(cfg.allowedEmployees)
            ? cfg.allowedEmployees.map((id) => id.toString())
            : [],
    };
};

/**
 * Check whether the given user is allowed to edit product prices during order creation.
 * SUPERADMIN, ADMIN, and PLATFORM_OWNER always have access by default.
 */
export const evaluateOrderPriceEditAccess = (user, config) => {
    if (!user) return false;
    const empType = normalizeRole(user.EmployeeType);
    if (DEFAULT_PRICE_EDIT_ROLES.includes(empType) || empType === "PLATFORM_OWNER") {
        return true;
    }
    if (Array.isArray(config?.allowedRoles) && config.allowedRoles.map(normalizeRole).includes(empType)) {
        return true;
    }
    const userId = (user._id || user.id || "").toString();
    if (userId && Array.isArray(config?.allowedEmployees)) {
        return config.allowedEmployees.some((id) => id.toString() === userId);
    }
    return false;
};

/**
 * Convenience helper to check permission directly from DB.
 */
export const canUserEditOrderPrice = async (user, tenantId) => {
    if (!user) return false;
    const empType = normalizeRole(user.EmployeeType);
    if (DEFAULT_PRICE_EDIT_ROLES.includes(empType) || empType === "PLATFORM_OWNER") {
        return true;
    }
    const config = await getOrderPriceEditConfig(tenantId || user.tenantId);
    return evaluateOrderPriceEditAccess(user, config);
};

/**
 * Batch-fetch customer-specific prices for a list of product IDs.
 * Returns Map<productIdString, { price, updatedAt, updatedByName, lastOrderNumber }>
 */
export const getCustomerPriceMap = async ({ tenantId, customerId, productIds = [] }) => {
    const map = new Map();
    if (!tenantId || !customerId || !mongoose.Types.ObjectId.isValid(customerId)) {
        return map;
    }

    const validIds = [...new Set(
        productIds
            .map((id) => (id ? id.toString() : ""))
            .filter((id) => mongoose.Types.ObjectId.isValid(id))
    )];

    if (validIds.length === 0) return map;

    const docs = await CustomerProductPrice.find({
        tenantId: normalizeRole(tenantId),
        customerId,
        productId: { $in: validIds },
    })
        .select("productId price updatedAt updatedByName lastOrderNumber")
        .lean();

    for (const doc of docs) {
        map.set(doc.productId.toString(), {
            price: Number(doc.price),
            updatedAt: doc.updatedAt,
            updatedByName: doc.updatedByName || "",
            lastOrderNumber: doc.lastOrderNumber || "",
        });
    }

    return map;
};

/**
 * Bulk upsert customer-specific permanent product prices.
 * Expects updates: Array<{ productId, price, orderNumber? }>
 */
export const upsertCustomerProductPrices = async ({ tenantId, customerId, updates = [], user = {} }) => {
    if (!tenantId || !customerId || !mongoose.Types.ObjectId.isValid(customerId) || !updates.length) {
        return;
    }

    // Deduplicate by productId so last update wins cleanly
    const deduped = new Map();
    for (const u of updates) {
        if (!u?.productId || !mongoose.Types.ObjectId.isValid(u.productId)) continue;
        const price = Number(u.price);
        if (!Number.isFinite(price) || price < 0) continue;
        deduped.set(u.productId.toString(), {
            productId: u.productId,
            price,
            orderNumber: u.orderNumber || "",
        });
    }

    if (deduped.size === 0) return;

    const normTenant = normalizeRole(tenantId);
    const updatedBy = user._id || user.id || null;
    const updatedByName = user.employeeName || user.username || user.name || "";

    const ops = [...deduped.values()].map(({ productId, price, orderNumber }) => ({
        updateOne: {
            filter: {
                tenantId: normTenant,
                customerId,
                productId,
            },
            update: {
                $set: {
                    price,
                    updatedBy,
                    updatedByName,
                    lastOrderNumber: orderNumber,
                },
            },
            upsert: true,
        },
    }));

    await CustomerProductPrice.bulkWrite(ops, { ordered: false });
};
