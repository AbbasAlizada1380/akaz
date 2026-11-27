// Controllers/Stock/StockDamageController.js
import { Op } from "sequelize";
import sequelize from "../../dbconnection.js";
import { StockDamage, StockExist, Department } from "../../Models/index.js";

const round = (n) => Math.round(Number(n) * 100) / 100;

/* =========================================================
   Create damage record
   - removes `amount` items from the product
   - spreads the damaged items' value over the remaining items
     new unit_price = (amount_before × unit_price_before) / amount_after
========================================================= */
export const createStockDamage = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { existId, amount, reason, date } = req.body;
    const qty = parseInt(amount, 10);

    if (!existId) {
      await transaction.rollback();
      return res.status(400).json({ message: "Product (existId) is required" });
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      await transaction.rollback();
      return res.status(400).json({ message: "Damaged amount must be a positive whole number" });
    }

    const stock = await StockExist.findByPk(existId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!stock) {
      await transaction.rollback();
      return res.status(404).json({ message: "Product not found" });
    }

    const amountBefore = Number(stock.amount) || 0;
    const unitBefore = Number(stock.unit_price) || 0;

    if (qty > amountBefore) {
      await transaction.rollback();
      return res.status(400).json({
        message: `Only ${amountBefore} item(s) of "${stock.name}" exist in stock; cannot mark ${qty} as damaged.`,
      });
    }

    const amountAfter = amountBefore - qty;
    // If every item is damaged there is nothing left to carry the value,
    // so the unit price stays as it was (the value is a pure loss).
    const unitAfter =
      amountAfter > 0 ? round((amountBefore * unitBefore) / amountAfter) : unitBefore;

    await stock.update(
      { amount: amountAfter, unit_price: unitAfter },
      { transaction }
    );

    const damage = await StockDamage.create(
      {
        existId: stock.id,
        departmentId: stock.departmentId,
        amount: qty,
        amount_before: amountBefore,
        amount_after: amountAfter,
        unit_price_before: unitBefore,
        unit_price_after: unitAfter,
        damage_value: round(qty * unitBefore),
        reason: reason || null,
        date: date ? new Date(date) : new Date(),
      },
      { transaction }
    );

    await transaction.commit();

    res.status(201).json({
      success: true,
      data: damage,
      stock: { id: stock.id, name: stock.name, amount: amountAfter, unit_price: unitAfter },
    });
  } catch (error) {
    await transaction.rollback();
    console.error("createStockDamage error:", error);
    res.status(500).json({ message: error.message });
  }
};

/* =========================================================
   List damage records (paginated)
   query: page, limit, existId, departmentId, search, startDate, endDate
========================================================= */
export const getAllStockDamage = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const offset = (page - 1) * limit;
    const { existId, departmentId, search, startDate, endDate } = req.query;

    const where = {};
    if (existId) where.existId = existId;
    if (departmentId) where.departmentId = departmentId;
    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date[Op.gte] = new Date(startDate);
      if (endDate) {
        const e = new Date(endDate);
        e.setHours(23, 59, 59, 999);
        where.date[Op.lte] = e;
      }
    }

    const stockWhere = search ? { name: { [Op.like]: `%${search}%` } } : undefined;

    const { count, rows } = await StockDamage.findAndCountAll({
      where,
      include: [
        {
          model: StockExist,
          as: "damageStockExist",
          attributes: ["id", "name", "amount", "unit_price"],
          where: stockWhere,
          required: !!stockWhere,
        },
        {
          model: Department,
          as: "damageDepartment",
          attributes: ["id", "name"],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit,
      offset,
      distinct: true,
    });

    const totals = await StockDamage.findOne({
      where,
      attributes: [
        [sequelize.fn("SUM", sequelize.col("StockDamage.amount")), "totalAmount"],
        [sequelize.fn("SUM", sequelize.col("damage_value")), "totalValue"],
      ],
      include: stockWhere
        ? [{ model: StockExist, as: "damageStockExist", attributes: [], where: stockWhere, required: true }]
        : [],
      raw: true,
    });

    res.json({
      success: true,
      data: rows,
      totals: {
        amount: Number(totals?.totalAmount) || 0,
        value: Number(totals?.totalValue) || 0,
      },
      pagination: {
        totalItems: count,
        totalPages: Math.ceil(count / limit),
        currentPage: page,
        itemsPerPage: limit,
      },
    });
  } catch (error) {
    console.error("getAllStockDamage error:", error);
    res.status(500).json({ message: error.message });
  }
};

/* =========================================================
   Delete (revert) a damage record
   - puts the damaged items back in stock
   - value stays the same, so the unit price goes back down:
     new unit_price = (current_amount × current_unit_price) / (current_amount + damaged)
========================================================= */
export const deleteStockDamage = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const damage = await StockDamage.findByPk(req.params.id, { transaction });
    if (!damage) {
      await transaction.rollback();
      return res.status(404).json({ message: "Damage record not found" });
    }

    const stock = await StockExist.findByPk(damage.existId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (stock) {
      const curAmt = Number(stock.amount) || 0;
      const curUnit = Number(stock.unit_price) || 0;
      const qty = Number(damage.amount) || 0;
      const newAmt = curAmt + qty;
      const newUnit =
        curAmt > 0 ? round((curAmt * curUnit) / newAmt) : Number(damage.unit_price_before) || curUnit;

      await stock.update({ amount: newAmt, unit_price: newUnit }, { transaction });
    }

    await damage.destroy({ transaction });
    await transaction.commit();

    res.json({ success: true, message: "Damage record removed and stock restored" });
  } catch (error) {
    await transaction.rollback();
    console.error("deleteStockDamage error:", error);
    res.status(500).json({ message: error.message });
  }
};
