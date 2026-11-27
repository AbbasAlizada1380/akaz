import { DataTypes } from "sequelize";
import sequelize from "../../dbconnection.js";

/**
 * A record of damaged items removed from an existing stock product.
 *
 * The value of the damaged items is NOT written off: it is spread over
 * the remaining (undamaged) items of the same product, so the product's
 * unit_price goes up.
 *
 *   before: 4 items × 100 = 400
 *   damage: 2 items
 *   after : 2 items × 200 = 400
 */
const StockDamage = sequelize.define(
  "StockDamage",
  {
    existId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    departmentId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    // number of damaged items
    amount: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    // snapshot of the product before / after the damage
    amount_before: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    amount_after: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    unit_price_before: {
      type: DataTypes.FLOAT,
      allowNull: false,
    },
    unit_price_after: {
      type: DataTypes.FLOAT,
      allowNull: false,
    },
    // amount × unit_price_before  (value moved onto the remaining items)
    damage_value: {
      type: DataTypes.FLOAT,
      allowNull: false,
      defaultValue: 0,
    },
    reason: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    date: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    timestamps: true,
  }
);

export default StockDamage;
