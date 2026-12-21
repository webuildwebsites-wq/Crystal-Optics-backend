import mongoose from "mongoose";

const orderPriceEditAccessSchema = new mongoose.Schema(
    {
        allowedRoles: {
            type: [String],
            default: ["SUPERADMIN", "ADMIN"],
        },
        allowedEmployees: {
            type: [{ type: mongoose.Schema.Types.ObjectId, ref: "employee" }],
            default: [],
        },
    },
    { _id: false }
);

const settingsSchema = new mongoose.Schema(
    {
        tenantId:             { type: String, trim: true, uppercase: true, default: null, index: true },
        allCategories:        { type: [String], default: [] },
        gst:                  { type: [String], default: [] },
        paymentFor:           { type: [String], default: [] },
        salesPaymentFor:      { type: [String], default: [] },
        status:               { type: [String], default: [] },
        transactionType:      { type: [String], default: [] },
        orderPriceEditAccess: { type: orderPriceEditAccessSchema, default: () => ({}) },
    },
    {
        timestamps: true,
        strict: false,
    }
);

export default mongoose.model("Settings", settingsSchema);
