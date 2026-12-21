import mongoose from "mongoose";

const customerProductPriceSchema = new mongoose.Schema(
    {
        tenantId: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
            index: true,
        },
        customerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Customer",
            required: true,
        },
        productId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "DigiProduct",
            required: true,
        },
        price: {
            type: Number,
            required: true,
            min: 0,
        },
        updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "employee",
            default: null,
        },
        updatedByName: {
            type: String,
            trim: true,
            default: "",
        },
        lastOrderNumber: {
            type: String,
            trim: true,
            default: "",
        },
    },
    { timestamps: true }
);

// One active default price per (tenant, customer, product)
customerProductPriceSchema.index(
    { tenantId: 1, customerId: 1, productId: 1 },
    { unique: true }
);

// Fast lookup of all custom prices for a customer within a tenant
customerProductPriceSchema.index({ tenantId: 1, customerId: 1 });

export default mongoose.model("CustomerProductPrice", customerProductPriceSchema);
