import express from "express";
import {
  updateSettings,
  getSettingsByStore,
  getMyFeatureFlags,
  getOrderPriceEditAccess,
  getOrderPriceEditAccessOptions,
  updateOrderPriceEditAccess,
} from "../../core/controllers/SETTING/settingsController.js";
import { ProtectUser } from "../../middlewares/Auth/AdminMiddleware/adminMiddleware.js";
import { checkPermission } from "../../middlewares/Auth/AdminMiddleware/rbac.middleware.js";

const settingRouter = express.Router();

settingRouter.use(ProtectUser);

settingRouter.get("/", getSettingsByStore);

settingRouter.put("/", checkPermission("UPDATE_INVENTORY"), updateSettings);

// Read-only: any authenticated tenant user can fetch their own feature flags
settingRouter.get("/features", getMyFeatureFlags);

// Order price edit access (read effective access for any authenticated user; manage for SuperAdmin/Admin only)
settingRouter.get("/order-price-access", getOrderPriceEditAccess);
settingRouter.get("/order-price-access/options", getOrderPriceEditAccessOptions);
settingRouter.put("/order-price-access", updateOrderPriceEditAccess);

export default settingRouter;

