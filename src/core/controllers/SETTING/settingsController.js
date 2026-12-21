import mongoose from "mongoose";
import Settings from "../../../models/SETTING/Settings.js";
import Tenant from "../../../models/Tenant/Tenant.model.js";
import Employee from "../../../models/Auth/Employee.js";
import SystemConfig from "../../../models/Auth/SystemConfig.js";
import {
  DEFAULT_PRICE_EDIT_ROLES,
  STANDARD_EMPLOYEE_ROLES,
  normalizeRole,
  normalizeAllowedRoles,
  getOrderPriceEditConfig,
  evaluateOrderPriceEditAccess,
} from "../../services/order/orderPricing.service.js";
import { sendSuccessResponse, sendErrorResponse } from "../../../Utils/response/responseHandler.js";

const isAdminUser = (user) => {
  const empType = normalizeRole(user?.EmployeeType);
  return DEFAULT_PRICE_EDIT_ROLES.includes(empType) || empType === "PLATFORM_OWNER";
};

export const getSettingsByStore = async (req, res) => {
  try {
    const settings = await Settings.find({}).lean();
    return sendSuccessResponse(res, 200, { settings });

  } catch (error) {
    console.error("Get Settings Data Error:", error);
    return sendErrorResponse(res, 500, "GET_SETTINGS_ERROR", "Failed to fetch settings data");
  }
};

export const updateSettings = async (req, res) => {
  try {
    const payload = { ...req.body };
    if (!isAdminUser(req.user)) {
      delete payload.orderPriceEditAccess;
    } else if (payload.orderPriceEditAccess) {
      payload.orderPriceEditAccess = {
        allowedRoles: normalizeAllowedRoles(payload.orderPriceEditAccess.allowedRoles),
        allowedEmployees: Array.isArray(payload.orderPriceEditAccess.allowedEmployees)
          ? payload.orderPriceEditAccess.allowedEmployees.filter((id) => mongoose.Types.ObjectId.isValid(id))
          : [],
      };
    }

    const settings = await Settings.findOneAndUpdate(
      { tenantId: req.user.tenantId },
      { $set: payload },
      { new: true, upsert: true, runValidators: true }
    );

    return sendSuccessResponse(res, 200, { settings }, "Settings updated successfully");

  } catch (error) {
    console.error("Update Settings Data Error:", error);
    return sendErrorResponse(res, 500, "UPDATE_SETTINGS_ERROR", "Failed to update settings data");
  }
};

/**
 * GET /api/settings/features
 * Returns the featureFlags for the requesting user's own tenant.
 * Read-only — any authenticated user of the tenant can call this.
 */
export const getMyFeatureFlags = async (req, res) => {
  try {
    const { tenantId } = req.user;

    if (!tenantId) {
      return sendErrorResponse(res, 400, "NO_TENANT", "User is not associated with a tenant");
    }

    const tenant = await Tenant.findOne({ tenantId }).select("featureFlags demoMode demoExpiry").lean();

    if (!tenant) {
      return sendErrorResponse(res, 404, "TENANT_NOT_FOUND", "Tenant not found");
    }

    const featureFlags = { ...(tenant.featureFlags || {}) };
    featureFlags.demoMode   = Boolean(tenant.demoMode || tenant.featureFlags?.demoMode);
    featureFlags.demoExpiry = tenant.demoExpiry || tenant.featureFlags?.demoExpiry || null;

    return sendSuccessResponse(res, 200, { featureFlags }, "Feature flags retrieved successfully");

  } catch (error) {
    console.error("Get Feature Flags Error:", error);
    return sendErrorResponse(res, 500, "GET_FEATURE_FLAGS_ERROR", "Failed to fetch feature flags");
  }
};

/**
 * GET /api/settings/order-price-access
 * Returns the requesting user's effective permission to edit product prices during order creation.
 * Admins/SuperAdmins also receive the full role and employee allow-lists.
 */
export const getOrderPriceEditAccess = async (req, res) => {
  try {
    const config = await getOrderPriceEditConfig(req.user.tenantId);
    const canEditOrderPrice = evaluateOrderPriceEditAccess(req.user, config);
    const isAdmin = isAdminUser(req.user);

    return sendSuccessResponse(
      res,
      200,
      {
        canEditOrderPrice,
        defaultRoles: DEFAULT_PRICE_EDIT_ROLES,
        ...(isAdmin
          ? {
              allowedRoles: config.allowedRoles,
              allowedEmployees: config.allowedEmployees,
            }
          : {}),
      },
      "Order price edit access retrieved successfully"
    );
  } catch (error) {
    console.error("Get Order Price Edit Access Error:", error);
    return sendErrorResponse(res, 500, "GET_ORDER_PRICE_ACCESS_ERROR", "Failed to fetch order price edit access");
  }
};

/**
 * GET /api/settings/order-price-access/options
 * Admin/SuperAdmin only: returns available roles and active tenant employees for configuration UI.
 */
export const getOrderPriceEditAccessOptions = async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return sendErrorResponse(res, 403, "FORBIDDEN", "Only Super Admin or Admin can manage order price edit access");
    }

    const tenantId = normalizeRole(req.user.tenantId);

    const [roleConfig, employees, currentConfig] = await Promise.all([
      SystemConfig.findOne({ configType: "EmployeeType" }).select("values").lean(),
      Employee.find({
        tenantId,
        isActive: true,
        isDeleted: { $ne: true },
        EmployeeType: { $nin: ["PLATFORM_OWNER"] },
      })
        .select("_id employeeName username employeeCode EmployeeType Department.name")
        .sort({ EmployeeType: 1, employeeName: 1 })
        .lean(),
      getOrderPriceEditConfig(tenantId),
    ]);

    const roleSet = new Set(STANDARD_EMPLOYEE_ROLES);
    if (Array.isArray(roleConfig?.values)) {
      for (const r of roleConfig.values) {
        const norm = normalizeRole(r);
        if (norm && norm !== "PLATFORM_OWNER") roleSet.add(norm);
      }
    }
    for (const emp of employees) {
      const norm = normalizeRole(emp.EmployeeType);
      if (norm && norm !== "PLATFORM_OWNER") roleSet.add(norm);
    }

    return sendSuccessResponse(
      res,
      200,
      {
        roles: [...roleSet],
        defaultRoles: DEFAULT_PRICE_EDIT_ROLES,
        employees: employees.map((e) => ({
          _id: e._id,
          employeeName: e.employeeName,
          username: e.username,
          employeeCode: e.employeeCode,
          EmployeeType: normalizeRole(e.EmployeeType),
          department: e.Department?.name || "",
        })),
        allowedRoles: currentConfig.allowedRoles,
        allowedEmployees: currentConfig.allowedEmployees,
      },
      "Order price edit access options retrieved successfully"
    );
  } catch (error) {
    console.error("Get Order Price Edit Access Options Error:", error);
    return sendErrorResponse(res, 500, "GET_ORDER_PRICE_OPTIONS_ERROR", "Failed to fetch access options");
  }
};

/**
 * PUT /api/settings/order-price-access
 * Admin/SuperAdmin only: updates which roles and staff members can edit product prices during order creation.
 */
export const updateOrderPriceEditAccess = async (req, res) => {
  try {
    if (!isAdminUser(req.user)) {
      return sendErrorResponse(res, 403, "FORBIDDEN", "Only Super Admin or Admin can update order price edit access");
    }

    const { allowedRoles = [], allowedEmployees = [] } = req.body || {};

    if (!Array.isArray(allowedRoles) || !Array.isArray(allowedEmployees)) {
      return sendErrorResponse(res, 400, "VALIDATION_ERROR", "allowedRoles and allowedEmployees must be arrays");
    }

    const tenantId = normalizeRole(req.user.tenantId);
    const normalizedRoles = normalizeAllowedRoles(allowedRoles);

    const uniqueEmployeeIds = [...new Set(
      allowedEmployees
        .map((id) => (id ? id.toString().trim() : ""))
        .filter((id) => mongoose.Types.ObjectId.isValid(id))
    )];

    // Verify all employee IDs belong to the caller's tenant
    let validEmployeeIds = [];
    if (uniqueEmployeeIds.length > 0) {
      const matched = await Employee.find({
        _id: { $in: uniqueEmployeeIds },
        tenantId,
        isDeleted: { $ne: true },
      })
        .select("_id")
        .lean();
      validEmployeeIds = matched.map((m) => m._id);
    }

    const settings = await Settings.findOneAndUpdate(
      { tenantId },
      {
        $set: {
          tenantId,
          orderPriceEditAccess: {
            allowedRoles: normalizedRoles,
            allowedEmployees: validEmployeeIds,
          },
        },
      },
      { new: true, upsert: true, runValidators: true }
    )
      .select("orderPriceEditAccess")
      .lean();

    return sendSuccessResponse(
      res,
      200,
      {
        defaultRoles: DEFAULT_PRICE_EDIT_ROLES,
        allowedRoles: settings.orderPriceEditAccess?.allowedRoles || DEFAULT_PRICE_EDIT_ROLES,
        allowedEmployees: (settings.orderPriceEditAccess?.allowedEmployees || []).map((id) => id.toString()),
      },
      "Order price edit access updated successfully"
    );
  } catch (error) {
    console.error("Update Order Price Edit Access Error:", error);
    return sendErrorResponse(res, 500, "UPDATE_ORDER_PRICE_ACCESS_ERROR", "Failed to update order price edit access");
  }
};

