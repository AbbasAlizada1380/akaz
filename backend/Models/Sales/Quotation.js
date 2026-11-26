import { DataTypes } from "sequelize";
import sequelize from "../../dbconnection.js";

/*
 * Quotation (price offer) for a customer.
 * - Does NOT touch stock, money, customer accounts or benefits.
 * - When the customer accepts, it is converted into a real invoice (Bill)
 *   through the normal sale procedure (POST /sells with quotationId).
 */
const Quotation = sequelize.define(
  "Quotation",
  {
    quoteNumber: {
      type: DataTypes.STRING,
      allowNull: false,
      unique: true,
    },
    customerId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "Existing customer (null when quoted to a new / walk-in customer)",
    },
    customerName: {
      type: DataTypes.STRING,
      allowNull: true,
      comment: "Name for a new customer; the customer is created only on conversion",
    },
    date: {
      type: DataTypes.DATEONLY,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    validUntil: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    items: {
      // [{ existId, departmentId, name, code_number, amount, unit_price,
      //    discount_percent, discount_amount, discounted_total }]
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: [],
    },
    totalAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0,
    },
    discount_percent: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
      defaultValue: 0,
    },
    discounted_amount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: true,
      defaultValue: 0,
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    status: {
      type: DataTypes.ENUM("pending", "converted", "rejected"),
      allowNull: false,
      defaultValue: "pending",
    },
    billId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: "Invoice created when the quotation was accepted",
    },
    convertedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    timestamps: true,
    indexes: [{ fields: ["status"] }, { fields: ["customerId"] }],
  }
);

export default Quotation;
