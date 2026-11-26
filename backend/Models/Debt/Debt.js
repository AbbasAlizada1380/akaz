import { DataTypes } from "sequelize";
import sequelize from "../../dbconnection.js";

const Debt = sequelize.define(
  "Debt",
  {
    staffId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "Staffs", key: "id" },
      onDelete: "SET NULL",
      comment: "Reference to staff if the debtor is an employee",
    },
    nonStaffId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "NonStaffs", key: "id" },
      onDelete: "SET NULL",
      comment: "Reference to non‑staff debtor (customer, supplier, etc.)",
    },
    purpose: {
      type: DataTypes.STRING,
      allowNull: false,
      comment: "What the Debt is for",
    },
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      // Can be negative (e.g. the company owes this person / advance in the other direction)
    },
    remainingAmount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0,
      comment: "Outstanding balance after payments (same sign as amount; 0 = settled)",
    },
    departmentId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: "Departments", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "RESTRICT",
      comment: "Department this debt belongs to",
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      comment: "True = unsettled (remainingAmount != 0), false = fully settled",
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    timestamps: true,
    tableName: "Debts",
    indexes: [
      { fields: ["departmentId"] },
      { fields: ["departmentId", "createdAt"] },
      { fields: ["isActive"] },
      { fields: ["staffId"] },
      { fields: ["nonStaffId"] },
      { fields: ["remainingAmount"] }, // optional: for faster filtering by outstanding debt
    ],
  }
);

export default Debt;