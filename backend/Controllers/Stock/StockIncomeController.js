// controllers/stockIncomeController.js
import Pay from "../../Models/Finance/Pay.js"
import { Department, Seller, SellerAccount, StockIncome, StockExist, Factor } from '../../Models/index.js';
import sequelize from "../../dbconnection.js";
import { Op, Transaction } from "sequelize";

async function updateSellerAccountWithFactor(sellerId, factorId, status, transaction) {
  const seller = Number(sellerId);
  const factor = Number(factorId);

  let sellerAccount = await SellerAccount.findOne({ where: { sellerId: seller }, transaction });

  if (!sellerAccount) {
    const totalArr = [factor];
    const paidArr = status === 'paid' ? [factor] : [];
    const unpaidArr = status !== 'paid' ? [factor] : [];

    sellerAccount = await SellerAccount.create({
      sellerId: seller,
      paid: paidArr,
      unpaid: unpaidArr,
      total: totalArr
    }, { transaction });
  } else {
    let currentPaid = sellerAccount.paid || [];
    let currentUnpaid = sellerAccount.unpaid || [];
    let currentTotal = sellerAccount.total || [];

    currentPaid = currentPaid.map(Number);
    currentUnpaid = currentUnpaid.map(Number);
    currentTotal = currentTotal.map(Number);

    let newTotal = [...currentTotal];
    if (!newTotal.includes(factor)) newTotal.push(factor);

    let newPaid = [...currentPaid];
    let newUnpaid = [...currentUnpaid];

    if (status === 'paid') {
      if (!newPaid.includes(factor)) newPaid.push(factor);
      newUnpaid = newUnpaid.filter(id => id !== factor);
    } else {
      if (!newUnpaid.includes(factor)) newUnpaid.push(factor);
      newPaid = newPaid.filter(id => id !== factor);
    }

    await sellerAccount.update({
      paid: newPaid,
      unpaid: newUnpaid,
      total: newTotal
    }, { transaction });
  }

  return sellerAccount;
}

// Update StockExist with weighted averages
async function updateStockExistFromIncome(existId, newAmount, newUnitPrice, newSellPrice, transaction) {
  const stockExist = await StockExist.findByPk(existId, { transaction });
  if (!stockExist) {
    throw new Error(`StockExist with id ${existId} not found`);
  }

  const result = await StockIncome.findAll({
    where: { existId },
    attributes: [
      [sequelize.fn('SUM', sequelize.col('amount')), 'totalAmount'],
      [sequelize.fn('SUM', sequelize.literal('amount * unit_price')), 'totalValue']
    ],
    raw: true,
    transaction
  });

  const totalAmount = parseFloat(result[0]?.totalAmount) || 0;
  const totalValue = parseFloat(result[0]?.totalValue) || 0;
  const avgUnitPrice = totalAmount > 0 ? totalValue / totalAmount : 0;

  const sellPriceResult = await StockIncome.findAll({
    where: { existId },
    attributes: [
      [sequelize.fn('SUM', sequelize.col('amount')), 'totalAmount'],
      [sequelize.fn('SUM', sequelize.literal('amount * sell_price')), 'totalSellValue']
    ],
    raw: true,
    transaction
  });

  const totalSellAmount = parseFloat(sellPriceResult[0]?.totalAmount) || 0;
  const totalSellValue = parseFloat(sellPriceResult[0]?.totalSellValue) || 0;
  const avgSellPrice = totalSellAmount > 0 ? totalSellValue / totalSellAmount : newSellPrice || 0;

  await stockExist.update({
    amount: totalAmount,
    unit_price: avgUnitPrice,
    sell_price: avgSellPrice
  }, { transaction });

  return stockExist;
}

export const createBatchStockIncome = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const {
      seller,
      items,
      paidAmount: userPaidAmount,
      notes,
      departmentId,
      mode = "stock"
    } = req.body;

    if (!seller || !items || !Array.isArray(items) || items.length === 0) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Invalid payload. Need seller and items array.' });
    }

    // ---------- 1. Handle Seller ----------
    let sellerId;
    if (seller.id) {
      const existingSeller = await Seller.findByPk(parseInt(seller.id), { transaction });
      if (!existingSeller) {
        await transaction.rollback();
        return res.status(404).json({ error: `Seller with id ${seller.id} not found` });
      }
      sellerId = existingSeller.id;
    } else if (seller.name) {
      const newSeller = await Seller.create({ fullname: seller.name }, { transaction });
      sellerId = newSeller.id;
    } else {
      await transaction.rollback();
      return res.status(400).json({ error: 'Seller must provide either id or name' });
    }

    // ---------- 2. Process each item ----------
    const createdIncomes = [];
    const createdIncomeIds = [];
    const existIds = [];
    let totalAmount = 0;

    for (const item of items) {
      const {
        exist,
        type,
        amount,
        sell_price,
        net_unite_price,
        expense = 0,
        code_number = null,   // ← per-item code_number (nullable)
      } = item;

      if (!exist || (!exist.id && !exist.name)) {
        await transaction.rollback();
        return res.status(400).json({ error: 'Each item must have exist.id or exist.name' });
      }
      if (!type || !amount || amount <= 0) {
        await transaction.rollback();
        return res.status(400).json({ error: 'Each item must have type and a positive amount' });
      }
      if (net_unite_price === undefined || net_unite_price === null) {
        await transaction.rollback();
        return res.status(400).json({ error: 'Each item must have net_unite_price' });
      }
      if (sell_price === undefined || sell_price === null) {
        await transaction.rollback();
        return res.status(400).json({ error: 'Each item must have sell_price' });
      }

      const parsedAmount = parseFloat(amount);
      const parsedNetUnitPrice = parseFloat(net_unite_price);
      const parsedExpense = parseFloat(expense) || 0;
      const parsedSellPrice = parseFloat(sell_price);
      const trimmedCode = code_number ? String(code_number).trim() : null;

      const computedUnitPrice = (parsedExpense / parsedAmount) + parsedNetUnitPrice;
      const totalPrice = parsedAmount * computedUnitPrice;

      let existId;
      let itemDepartmentId;

      /* ============================================================
         Resolve StockExist:
         1. If exist.id provided → use that exact StockExist row.
         2. Else if code_number provided → match by code_number.
            - Found → reuse.
            - Not found → create new StockExist with that code.
         3. Else → match by name (legacy behavior).
            - Found → reuse.
            - Not found → create new StockExist with code_number = null.
      ============================================================ */
      if (exist.id) {
        const existingExist = await StockExist.findByPk(parseInt(exist.id), { transaction });
        if (!existingExist) {
          await transaction.rollback();
          return res.status(404).json({ error: `StockExist with id ${exist.id} not found` });
        }
        existId = existingExist.id;
        itemDepartmentId = existingExist.departmentId;

        // If user also provided a code_number and the found record doesn't have one, set it
        if (trimmedCode && !existingExist.code_number) {
          await existingExist.update({ code_number: trimmedCode }, { transaction });
        }
      } else if (trimmedCode) {
        // ---------- Lookup / create by code_number ----------
        let foundByCode = await StockExist.findOne({
          where: { code_number: trimmedCode },
          transaction,
        });

        if (foundByCode) {
          existId = foundByCode.id;
          itemDepartmentId = foundByCode.departmentId;
        } else {
          // New product with a unique code
          let deptId = null;
          if (exist.department) {
            if (typeof exist.department === 'object' && exist.department.id) {
              deptId = exist.department.id;
            } else if (typeof exist.department === 'number' || !isNaN(parseInt(exist.department))) {
              deptId = parseInt(exist.department);
            }
          } else if (exist.departmentId) {
            deptId = parseInt(exist.departmentId);
          }

          if (!deptId) {
            await transaction.rollback();
            return res.status(400).json({
              error: `Department ID is required for new product: ${exist.name} (code ${trimmedCode})`
            });
          }

          const dept = await Department.findByPk(deptId, { transaction });
          if (!dept) {
            await transaction.rollback();
            return res.status(404).json({ error: `Department with id ${deptId} not found` });
          }

          const newExist = await StockExist.create({
            code_number: trimmedCode,
            name: exist.name,
            departmentId: deptId,
            sell_price: parsedSellPrice,
          }, { transaction });

          existId = newExist.id;
          itemDepartmentId = deptId;
        }
      } else if (exist.name) {
        // ---------- Legacy: match by name (no code) ----------
        let found = await StockExist.findOne({
          where: { name: exist.name },
          transaction,
        });

        if (found) {
          existId = found.id;
          itemDepartmentId = found.departmentId;
        } else {
          let deptId = null;
          if (exist.department) {
            if (typeof exist.department === 'object' && exist.department.id) {
              deptId = exist.department.id;
            } else if (typeof exist.department === 'number' || !isNaN(parseInt(exist.department))) {
              deptId = parseInt(exist.department);
            }
          } else if (exist.departmentId) {
            deptId = parseInt(exist.departmentId);
          }

          if (!deptId) {
            await transaction.rollback();
            return res.status(400).json({
              error: `Department ID is required for new product: ${exist.name}`
            });
          }

          const dept = await Department.findByPk(deptId, { transaction });
          if (!dept) {
            await transaction.rollback();
            return res.status(404).json({ error: `Department with id ${deptId} not found` });
          }

          const newExist = await StockExist.create({
            code_number: null,
            name: exist.name,
            departmentId: deptId,
            sell_price: parsedSellPrice,
          }, { transaction });

          existId = newExist.id;
          itemDepartmentId = deptId;
        }
      } else {
        await transaction.rollback();
        return res.status(400).json({ error: 'Invalid exist reference in item' });
      }

      if (!existIds.includes(existId)) existIds.push(existId);

      const income = await StockIncome.create({
        code_number: trimmedCode,      // ← save code on the income row too
        sellerId: sellerId,
        existId: existId,
        departmentId: itemDepartmentId,
        type: type,
        amount: parsedAmount,
        unit_price: computedUnitPrice,
        net_unite_price: parsedNetUnitPrice,
        expense: parsedExpense,
        sell_price: parsedSellPrice,
        total: totalPrice,
        remaind: totalPrice,
      }, { transaction });

      if (mode === "stock") {
        await updateStockExistFromIncome(
          existId,
          parsedAmount,
          computedUnitPrice,
          parsedSellPrice,
          transaction
        );
      }

      createdIncomes.push({ ...income.toJSON(), total_price: totalPrice });
      createdIncomeIds.push(income.id);
      totalAmount += totalPrice;
    }

    // ---------- 3. Determine paid amount and factor status ----------
    const finalPaidAmount = (userPaidAmount !== undefined && !isNaN(parseFloat(userPaidAmount)))
      ? parseFloat(userPaidAmount)
      : totalAmount;

    const remainingAmount = totalAmount - finalPaidAmount;
    const status = remainingAmount === 0 ? "paid" : (finalPaidAmount > 0 ? "partial" : "unpaid");

    // ---------- 4. Create Factor with mode ----------
    const factor = await Factor.create({
      factorNumber: null,
      sellerId: sellerId,
      totalAmount: totalAmount,
      paidAmount: finalPaidAmount,
      remainingAmount: remainingAmount,
      status: status,
      notes: notes || null,
      incomes: createdIncomeIds,
      dep_Number: departmentId || null,
      mode: mode
    }, { transaction });

    await factor.update({
      factorNumber: `FAC-${factor.id.toString().padStart(6, '0')}`
    }, { transaction });

    // ---------- 5. Update SellerAccount ----------
    await updateSellerAccountWithFactor(sellerId, factor.id, status, transaction);

    // ---------- 6. Create Pay record ----------
    let payId = null;
    if (finalPaidAmount > 0) {
      const payRecord = await Pay.create({
        seller: sellerId,
        departmentId: departmentId || null,
        amount: finalPaidAmount,
        description: `Payment for factor ${factor.id} (batch number of ${createdIncomeIds})`,
      }, { transaction });
      payId = payRecord.id;
    }

    // ---------- 7. Update department ----------
    if (departmentId) {
      const targetDepartment = await Department.findByPk(parseInt(departmentId), { transaction });
      if (targetDepartment) {
        let currentFactors = Array.isArray(targetDepartment.Factors) ? [...targetDepartment.Factors] : [];
        let currentPays = Array.isArray(targetDepartment.pays) ? [...targetDepartment.pays] : [];
        let currentExist = Array.isArray(targetDepartment.exist) ? [...targetDepartment.exist] : [];

        let factorsChanged = false;
        let paysChanged = false;
        let existChanged = false;

        if (!currentFactors.includes(factor.id)) {
          currentFactors.push(factor.id);
          factorsChanged = true;
        }
        if (payId && !currentPays.includes(payId)) {
          currentPays.push(payId);
          paysChanged = true;
        }
        for (const eid of existIds) {
          if (!currentExist.includes(eid)) {
            currentExist.push(eid);
            existChanged = true;
          }
        }

        if (factorsChanged || paysChanged || existChanged) {
          await targetDepartment.update({
            Factors: currentFactors,
            pays: currentPays,
            exist: currentExist
          }, { transaction });
        }
      }
    }

    // ---------- 8. Link incomes to factor ----------
    if (createdIncomeIds.length > 0) {
      await StockIncome.update(
        { FactorId: factor.id },
        { where: { id: createdIncomeIds }, transaction }
      );
    }

    await transaction.commit();

    res.status(201).json({
      message: 'Batch stock incomes created successfully',
      sellerId,
      factorId: factor.id,
      factorNumber: factor.factorNumber,
      mode,
      payId,
      totalAmount,
      paidAmount: finalPaidAmount,
      remainingAmount,
      status,
      incomesCount: createdIncomes.length,
      incomes: createdIncomes,
      isPending: mode === "pending"
    });
  } catch (error) {
    if (transaction) await transaction.rollback();
    console.error('Batch create error:', error);
    res.status(500).json({ error: 'Internal server error', details: error.message });
  }
};


export const getAllStockIncome = async (req, res) => {
  try {
    // Get pagination parameters from query string, with defaults
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    // Use findAndCountAll to get both data and total count
    const { count, rows } = await StockIncome.findAndCountAll({
      include: [
        {
          model: Department,
          as: "stockIncomeDepartment", // Fixed: changed from "department" to "stockIncomeDepartment"
          attributes: ['id', 'name', 'holding', 'isActive']
        },
        {
          model: Seller,
          as: "stockIncomeSeller", // Fixed: changed from "seller" to "stockIncomeSeller"
          attributes: ['id', 'fullname', 'phoneNumber', 'address']
        },
        {
          model: StockExist,
          as: "stockIncomeStockExist", // Added StockExist association
          attributes: ['id', 'name', 'amount', 'unit_price']
        }
      ],
      order: [["createdAt", "DESC"]],
      distinct: true,
      limit: limit,
      offset: offset,
    });

    // Transform the data
    const transformedIncomes = rows.map(income => ({
      ...income.toJSON(),
      departmentName: income.stockIncomeDepartment?.name,
      sellerName: income.stockIncomeSeller?.fullname,
      productName: income.stockIncomeStockExist?.name
    }));

    // Calculate total pages
    const totalPages = Math.ceil(count / limit);

    // Send paginated response
    res.json({
      success: true,
      stockIncomes: transformedIncomes,
      pagination: {
        totalItems: count,
        totalPages: totalPages,
        currentPage: page,
        itemsPerPage: limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error) {
    console.error('Error fetching stock incomes:', error);
    res.status(500).json({
      message: "Failed to fetch stock incomes",
      error: error.message
    });
  }
};

// Get single stock income with associations
export const getStockIncomeById = async (req, res) => {
  try {
    const { id } = req.params;
    const income = await StockIncome.findByPk(id, {
      include: [
        {
          model: Department,
          as: "stockIncomeDepartment" // Fixed: changed from "department" to "stockIncomeDepartment"
        },
        {
          model: Seller,
          as: "stockIncomeSeller" // Fixed: changed from "seller" to "stockIncomeSeller"
        },
        {
          model: StockExist,
          as: "stockIncomeStockExist" // Added StockExist association
        }
      ],
    });

    if (!income) {
      return res.status(404).json({ message: "Stock income not found" });
    }

    res.json({
      success: true,
      data: income
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: error.message });
  }
};

export const undoCreateStockIncome = async (req, res) => {
  const { id } = req.params;
  const transaction = await sequelize.transaction();

  try {
    // 1. Find the stock income to be undone
    const income = await StockIncome.findByPk(id, { transaction });
    if (!income) {
      await transaction.rollback();
      return res.status(404).json({ success: false, message: 'Stock income not found' });
    }

    const { departmentId, sellerId, received = 0 } = income;

    // 2. Update StockExist: remove the income ID from allStockIds and remainingStockIds
    const stockExist = await StockExist.findOne({ where: { departmentId }, transaction });
    if (stockExist) {
      const allStockIds = (stockExist.allStockIds || []).filter(stockId => stockId !== income.id);
      const remainingStockIds = (stockExist.remainingStockIds || []).filter(stockId => stockId !== income.id);
      await stockExist.update({ allStockIds, remainingStockIds }, { transaction });
    }

    // 3. Delete the associated Pay record(s)
    const payRecords = await Pay.findAll({
      where: {
        amount: received,
        seller: sellerId,
        description: { [Op.like]: `%stock income #${income.id}%` }
      },
      transaction
    });
    for (const pay of payRecords) {
      await pay.destroy({ transaction });
    }

    // 4. Update SellerAccount: remove income ID from paid, unpaid, and total arrays
    const sellerAccount = await SellerAccount.findOne({ where: { sellerId }, transaction });
    if (sellerAccount) {
      const paid = (sellerAccount.paid || []).filter(id => id !== income.id);
      const unpaid = (sellerAccount.unpaid || []).filter(id => id !== income.id);
      const total = (sellerAccount.total || []).filter(id => id !== income.id);
      await sellerAccount.update({ paid, unpaid, total }, { transaction });
    }

    // 5. Delete the stock income record itself
    await income.destroy({ transaction });

    await transaction.commit();

    res.status(200).json({
      success: true,
      message: 'Stock income undone successfully'
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error undoing stock income:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Update stock income
export const updateStockIncome = async (req, res) => {
  try {
    const { id } = req.params;
    const income = await StockIncome.findByPk(id);

    if (!income) {
      return res.status(404).json({ message: "Stock income not found" });
    }

    await income.update(req.body);

    // Fetch updated record with associations
    const updatedIncome = await StockIncome.findByPk(id, {
      include: [
        { model: Department, as: "stockIncomeDepartment" }, // Fixed alias
        { model: Seller, as: "stockIncomeSeller" }, // Fixed alias
        { model: StockExist, as: "stockIncomeStockExist" }
      ],
    });

    res.json({
      success: true,
      data: updatedIncome
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: error.message });
  }
};

// Delete stock income
export const deleteStockIncome = async (req, res) => {
  try {
    const { id } = req.params;
    const income = await StockIncome.findByPk(id);

    if (!income) {
      return res.status(404).json({ message: "Stock income not found" });
    }

    await income.destroy();
    res.json({ message: "Stock income deleted successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: error.message });
  }
};

/* =========================
   TOGGLE SELLER STATUS (ACTIVE/INACTIVE)
========================= */
export const toggleSellerStatus = async (req, res) => {
  try {
    const { id } = req.params;

    const seller = await Seller.findByPk(id);

    if (!seller) {
      return res.status(404).json({
        success: false,
        message: "Seller not found",
      });
    }

    // Toggle the isActive status
    const newStatus = !seller.isActive;
    await seller.update({ isActive: newStatus });

    return res.status(200).json({
      success: true,
      message: `Seller ${newStatus ? 'activated' : 'deactivated'} successfully`,
      data: seller,
    });
  } catch (error) {
    console.error("Toggle Seller Status Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while toggling seller status",
    });
  }
};

// ==============================
// Get Stock Incomes by Date Range (with optional department/seller filters)
// ==============================
export const getStockIncomeByDateRange = async (req, res) => {
  const { from, to, departmentId, sellerId } = req.query;

  // Validate required date parameters
  if (!from || !to) {
    return res.status(400).json({
      success: false,
      message: "from and to dates are required",
    });
  }

  try {
    // Convert to full day range
    const startDate = new Date(`${from}T00:00:00`);
    const endDate = new Date(`${to}T23:59:59`);

    // Build where clause for StockIncome
    const whereClause = {
      createdAt: {
        [Op.between]: [startDate, endDate],
      },
    };

    // Add department filter if provided
    if (departmentId) {
      whereClause.departmentId = departmentId;
    }

    // Add seller filter if provided
    if (sellerId) {
      whereClause.sellerId = sellerId;
    }

    // Fetch stock incomes with associated department and seller info
    const stockIncomes = await StockIncome.findAll({
      where: whereClause,
      include: [
        {
          model: Department,
          as: "stockIncomeDepartment", // Fixed alias
          attributes: ["id", "name", "holding", "isActive"],
        },
        {
          model: Seller,
          as: "stockIncomeSeller", // Fixed alias
          attributes: ["id", "fullname", "phoneNumber", "address", "isActive"],
        },
        {
          model: StockExist,
          as: "stockIncomeStockExist", // Added StockExist association
          attributes: ["id", "name", "amount", "unit_price"]
        }
      ],
      order: [["createdAt", "DESC"]],
    });

    // Calculate totals
    const totalAmount = stockIncomes.reduce(
      (sum, income) => sum + parseFloat(income.total || 0),
      0
    );
    const totalReceived = stockIncomes.reduce(
      (sum, income) => sum + parseFloat(income.receipt || 0),
      0
    );

    // Return response
    return res.status(200).json({
      success: true,
      message: "Stock incomes fetched successfully",
      data: {
        stockIncomes,
        totalCount: stockIncomes.length,
        totalAmount,        // Sum of 'total' field (full value)
        totalReceived,      // Sum of 'receipt' field (amount paid so far)
        filters: {
          from,
          to,
          departmentId: departmentId || null,
          sellerId: sellerId || null,
        },
      },
    });
  } catch (error) {
    console.error("Error in getStockIncomeByDateRange:", error);
    return res.status(500).json({
      success: false,
      message: "Error fetching stock incomes",
      error: error.message,
    });
  }
};
// controllers/stockIncomeController.js




// controllers/stockIncomeController.js

/* ===============================
   APPROVE PENDING FACTOR
   This approves all pending incomes in a factor and adds them to stock
================================ */
export const approvePendingFactor = async (req, res) => {
  const transaction = await sequelize.transaction();
  
  try {
    const { factorId } = req.params;
    
    const factor = await Factor.findByPk(factorId, { transaction });
    if (!factor) {
      await transaction.rollback();
      return res.status(404).json({ 
        success: false, 
        message: "Factor not found" 
      });
    }

    if (factor.mode !== "pending") {
      await transaction.rollback();
      return res.status(400).json({ 
        success: false, 
        message: "Factor is not in pending mode" 
      });
    }

    const incomes = await StockIncome.findAll({
      where: { FactorId: factorId },
      transaction
    });

    if (incomes.length === 0) {
      await transaction.rollback();
      return res.status(404).json({ 
        success: false, 
        message: "No incomes found for this factor" 
      });
    }

    // Update stock for each income with sell_price
    for (const income of incomes) {
      await updateStockExistFromIncome(
        income.existId, 
        income.amount, 
        income.unit_price, 
        income.sell_price, 
        transaction
      );
    }

    await factor.update({ mode: "stock" }, { transaction });
    await transaction.commit();

    res.json({
      success: true,
      message: `Successfully approved factor ${factor.factorNumber} with ${incomes.length} items`,
      factorId: factorId,
      factorNumber: factor.factorNumber,
      approvedCount: incomes.length
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error approving pending factor:', error);
    res.status(500).json({ 
      success: false, 
      message: "Failed to approve pending factor", 
      error: error.message 
    });
  }
};

/* ===============================
   REJECT PENDING FACTOR
   This rejects all pending incomes in a factor and deletes them
================================ */
export const rejectPendingFactor = async (req, res) => {
  const transaction = await sequelize.transaction();
  
  try {
    const { factorId } = req.params;
    
    // Find the factor
    const factor = await Factor.findByPk(factorId, { transaction });
    if (!factor) {
      await transaction.rollback();
      return res.status(404).json({ 
        success: false, 
        message: "Factor not found" 
      });
    }

    // Check if factor is pending
    if (factor.mode !== "pending") {
      await transaction.rollback();
      return res.status(400).json({ 
        success: false, 
        message: "Factor is not in pending mode" 
      });
    }

    // Find all stock incomes for this factor
    const incomes = await StockIncome.findAll({
      where: { FactorId: factorId },
      transaction
    });

    if (incomes.length === 0) {
      await transaction.rollback();
      return res.status(404).json({ 
        success: false, 
        message: "No incomes found for this factor" 
      });
    }

    // Delete all incomes
    for (const income of incomes) {
      await income.destroy({ transaction });
    }

    // Delete the factor
    await factor.destroy({ transaction });

    await transaction.commit();

    res.json({
      success: true,
      message: `Successfully rejected factor ${factor.factorNumber} with ${incomes.length} items`,
      factorId: factorId,
      factorNumber: factor.factorNumber,
      rejectedCount: incomes.length
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error rejecting pending factor:', error);
    res.status(500).json({ 
      success: false, 
      message: "Failed to reject pending factor", 
      error: error.message 
    });
  }
};

/* ===============================
   GET PENDING FACTORS
   Get all factors with pending mode
================================ */
export const getPendingFactors = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;

    const { count, rows } = await Factor.findAndCountAll({
      where: { mode: "pending" },
      distinct: true,
      include: [
        {
          model: Seller,
          as: "factorSeller",
          attributes: ["id", "fullname", "phoneNumber", "address"],
        },
      ],
      order: [["createdAt", "DESC"]],
      limit,
      offset,
    });

    const totalPages = Math.ceil(count / limit);

    // Fetch income details for each factor
    const factorsWithIncomes = await Promise.all(
      rows.map(async (factor) => {
        let incomeDetails = [];
        if (factor.incomes && factor.incomes.length) {
          incomeDetails = await StockIncome.findAll({
            where: { id: factor.incomes },
            include: [
              {
                model: StockExist,
                as: "stockIncomeStockExist",
                attributes: ["id", "name", "departmentId"],
              },
            ],
            order: [["createdAt", "ASC"]],
          });
        }
        return {
          ...factor.toJSON(),
          incomeDetails,
        };
      })
    );

    res.json({
      success: true,
      factors: factorsWithIncomes,
      pagination: {
        totalItems: count,
        totalPages,
        currentPage: page,
        itemsPerPage: limit,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error) {
    console.error("Error in getPendingFactors:", error);
    res.status(500).json({ 
      success: false, 
      message: "Failed to fetch pending factors", 
      error: error.message 
    });
  }
};

/* =====================================================================
   EDIT AN INCOMING FACTOR (full edit of seller, items, payment, notes)
   PUT /stockIncome/factor/:factorId

   Body (same shape as createBatchStockIncome):
   {
     seller: { id } | { name },
     items: [{
       id?,                 // existing StockIncome id → updated; omitted → new row
       exist: { id } | { name, department },
       code_number, type, amount, net_unite_price, sell_price, expense
     }],
     paidAmount, notes, departmentId
   }

   - Incomes removed from the list are deleted.
   - For factors already in stock (mode "stock") inventory is adjusted by
     the DIFFERENCE between old and new rows, so sales already made are
     respected and stock can never go negative.
   - Pending factors only update their records (stock untouched until approval).
   - The factor's initial Pay record is adjusted to the new paid amount.
   - SellerAccount and Department links are kept in sync.
===================================================================== */
class EditFactorError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const toArray = (v) => {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") {
    try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; }
  }
  return [];
};

const parseDeptId = (exist) => {
  if (exist.department) {
    if (typeof exist.department === "object" && exist.department.id) return parseInt(exist.department.id);
    if (!isNaN(parseInt(exist.department))) return parseInt(exist.department);
  }
  if (exist.departmentId) return parseInt(exist.departmentId);
  return null;
};

// Same resolution rules as createBatchStockIncome
async function resolveExistForItem(exist, trimmedCode, sellPrice, transaction) {
  if (exist.id) {
    const found = await StockExist.findByPk(parseInt(exist.id), { transaction });
    if (!found) throw new EditFactorError(404, `StockExist with id ${exist.id} not found`);
    if (trimmedCode && !found.code_number) {
      const clash = await StockExist.findOne({ where: { code_number: trimmedCode }, transaction });
      if (!clash) await found.update({ code_number: trimmedCode }, { transaction });
    }
    return found;
  }

  const lookup = trimmedCode ? { code_number: trimmedCode } : (exist.name ? { name: exist.name } : null);
  if (!lookup) throw new EditFactorError(400, "Invalid exist reference in item");

  const found = await StockExist.findOne({ where: lookup, transaction });
  if (found) return found;

  const deptId = parseDeptId(exist);
  if (!deptId) {
    throw new EditFactorError(400, `Department ID is required for new product: ${exist.name}${trimmedCode ? ` (code ${trimmedCode})` : ""}`);
  }
  const dept = await Department.findByPk(deptId, { transaction });
  if (!dept) throw new EditFactorError(404, `Department with id ${deptId} not found`);

  return StockExist.create({
    code_number: trimmedCode || null,
    name: exist.name,
    departmentId: deptId,
    sell_price: sellPrice,
  }, { transaction });
}

async function removeFactorFromSellerAccount(sellerId, factorId, transaction) {
  const acc = await SellerAccount.findOne({ where: { sellerId: Number(sellerId) }, transaction });
  if (!acc) return;
  const fid = Number(factorId);
  await acc.update({
    paid: toArray(acc.paid).map(Number).filter((x) => x !== fid),
    unpaid: toArray(acc.unpaid).map(Number).filter((x) => x !== fid),
    total: toArray(acc.total).map(Number).filter((x) => x !== fid),
  }, { transaction });
}

export const updateBatchStockIncome = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { factorId } = req.params;
    const {
      seller,
      items,
      paidAmount: userPaidAmount,
      notes,
      departmentId: rawDepartmentId,
    } = req.body;

    if (!seller || !Array.isArray(items) || items.length === 0) {
      throw new EditFactorError(400, "Invalid payload. Need seller and items array.");
    }

    const factor = await Factor.findByPk(factorId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!factor) throw new EditFactorError(404, "Factor not found");

    const isStockMode = factor.mode === "stock";
    const oldSellerId = Number(factor.sellerId);
    const oldDepartmentId = factor.dep_Number ? Number(factor.dep_Number) : null;
    const newDepartmentId = rawDepartmentId ? Number(rawDepartmentId) : oldDepartmentId;

    // ---------- 1. Seller ----------
    let sellerId;
    if (seller.id) {
      const s = await Seller.findByPk(parseInt(seller.id), { transaction });
      if (!s) throw new EditFactorError(404, `Seller with id ${seller.id} not found`);
      sellerId = s.id;
    } else if (seller.name && String(seller.name).trim()) {
      const s = await Seller.create({ fullname: String(seller.name).trim() }, { transaction });
      sellerId = s.id;
    } else {
      throw new EditFactorError(400, "Seller must provide either id or name");
    }

    // ---------- 2. Existing incomes of this factor ----------
    const oldIncomes = await StockIncome.findAll({ where: { FactorId: factor.id }, transaction });
    // also include any ids listed in factor.incomes that may not have FactorId set
    const listedIds = toArray(factor.incomes).map(Number).filter(Boolean);
    const missing = listedIds.filter((id) => !oldIncomes.some((i) => i.id === id));
    if (missing.length) {
      const extra = await StockIncome.findAll({ where: { id: missing }, transaction });
      oldIncomes.push(...extra);
    }
    const oldById = new Map(oldIncomes.map((i) => [i.id, i]));

    // ---------- 3. Validate + normalise new items ----------
    const prepared = [];
    for (const [idx, item] of items.entries()) {
      const row = idx + 1;
      const { id, exist, type, amount, sell_price, net_unite_price, expense = 0, code_number = null } = item;

      if (id && !oldById.has(Number(id))) {
        throw new EditFactorError(400, `Row ${row}: income #${id} does not belong to this factor`);
      }
      if (!exist || (!exist.id && !exist.name)) throw new EditFactorError(400, `Row ${row}: product is required`);
      if (!type || !amount || parseFloat(amount) <= 0) throw new EditFactorError(400, `Row ${row}: type and a positive amount are required`);
      if (net_unite_price === undefined || net_unite_price === null || net_unite_price === "") throw new EditFactorError(400, `Row ${row}: net unit price is required`);
      if (sell_price === undefined || sell_price === null || sell_price === "") throw new EditFactorError(400, `Row ${row}: sell price is required`);

      const parsedAmount = parseFloat(amount);
      const parsedNet = parseFloat(net_unite_price);
      const parsedExpense = parseFloat(expense) || 0;
      const parsedSell = parseFloat(sell_price);
      const trimmedCode = code_number ? String(code_number).trim() || null : null;
      const unitPrice = parsedExpense / parsedAmount + parsedNet;

      const existRecord = await resolveExistForItem(exist, trimmedCode, parsedSell, transaction);

      prepared.push({
        id: id ? Number(id) : null,
        existId: existRecord.id,
        departmentId: existRecord.departmentId,
        code_number: trimmedCode,
        type,
        amount: parsedAmount,
        net_unite_price: parsedNet,
        expense: parsedExpense,
        sell_price: parsedSell,
        unit_price: unitPrice,
        total: parsedAmount * unitPrice,
      });
    }

    const keptIds = new Set(prepared.filter((p) => p.id).map((p) => p.id));

    // ---------- 4. Adjust stock by difference (stock-mode factors only) ----------
    if (isStockMode) {
      const agg = new Map(); // existId -> { oldAmt, oldVal, oldSell, newAmt, newVal, newSell }
      const slot = (eid) => {
        if (!agg.has(eid)) agg.set(eid, { oldAmt: 0, oldVal: 0, oldSell: null, newAmt: 0, newVal: 0, newSell: null });
        return agg.get(eid);
      };
      for (const inc of oldIncomes) {
        if (!inc.existId) continue;
        const s = slot(Number(inc.existId));
        s.oldAmt += Number(inc.amount) || 0;
        s.oldVal += (Number(inc.amount) || 0) * (Number(inc.unit_price) || 0);
        s.oldSell = Number(inc.sell_price);
      }
      for (const p of prepared) {
        const s = slot(Number(p.existId));
        s.newAmt += p.amount;
        s.newVal += p.amount * p.unit_price;
        s.newSell = p.sell_price;
      }

      for (const [existId, s] of agg) {
        const se = await StockExist.findByPk(existId, { transaction, lock: transaction.LOCK.UPDATE });
        if (!se) continue;
        const curAmt = Number(se.amount) || 0;
        const curUnit = Number(se.unit_price) || 0;
        const newAmt = curAmt - s.oldAmt + s.newAmt;

        if (newAmt < 0) {
          throw new EditFactorError(
            400,
            `Cannot reduce "${se.name || se.code_number || existId}": only ${curAmt} left in stock ` +
            `(the rest is already sold), but this edit removes ${s.oldAmt - s.newAmt}.`
          );
        }

        const patch = { amount: newAmt };
        if (s.newSell !== null && s.newSell !== s.oldSell) patch.sell_price = s.newSell;
        await se.update(patch, { transaction });
      }
    }

    // ---------- 5. Delete removed incomes, update kept ones, create new ones ----------
    for (const inc of oldIncomes) {
      if (!keptIds.has(inc.id)) await inc.destroy({ transaction });
    }

    const finalIncomeIds = [];
    const existIds = [];
    let totalAmount = 0;

    for (const p of prepared) {
      const data = {
        code_number: p.code_number,
        sellerId,
        existId: p.existId,
        departmentId: p.departmentId,
        type: p.type,
        amount: p.amount,
        unit_price: p.unit_price,
        net_unite_price: p.net_unite_price,
        expense: p.expense,
        sell_price: p.sell_price,
        total: p.total,
        FactorId: factor.id,
      };
      let income;
      if (p.id) {
        income = oldById.get(p.id);
        await income.update(data, { transaction });
      } else {
        income = await StockIncome.create({ ...data, remaind: p.total }, { transaction });
      }
      finalIncomeIds.push(income.id);
      if (!existIds.includes(p.existId)) existIds.push(p.existId);
      totalAmount += p.total;
    }

    // ---------- 5b. Re-compute average cost of affected products ----------
    // (from all non-pending income rows of each product, like on create)
    if (isStockMode) {
      const affected = new Set([
        ...oldIncomes.map((i) => Number(i.existId)).filter(Boolean),
        ...prepared.map((p) => Number(p.existId)),
      ]);
      const pendingIds = (await Factor.findAll({ where: { mode: "pending" }, attributes: ["id"], transaction }))
        .map((f) => f.id);
      for (const existId of affected) {
        const where = { existId };
        if (pendingIds.length) {
          where[Op.or] = [{ FactorId: null }, { FactorId: { [Op.notIn]: pendingIds } }];
        }
        const [agg] = await StockIncome.findAll({
          where,
          attributes: [
            [sequelize.fn("SUM", sequelize.col("amount")), "qty"],
            [sequelize.fn("SUM", sequelize.literal("amount * unit_price")), "val"],
          ],
          raw: true,
          transaction,
        });
        const qty = parseFloat(agg?.qty) || 0;
        const val = parseFloat(agg?.val) || 0;
        if (qty > 0) {
          await StockExist.update({ unit_price: val / qty }, { where: { id: existId }, transaction });
        }
      }
    }

    // ---------- 6. Payment ----------
    const oldPaid = parseFloat(factor.paidAmount) || 0;
    const newPaid = (userPaidAmount !== undefined && userPaidAmount !== "" && !isNaN(parseFloat(userPaidAmount)))
      ? parseFloat(userPaidAmount)
      : oldPaid;
    if (newPaid < 0) throw new EditFactorError(400, "Paid amount cannot be negative");

    let initialPay = await Pay.findOne({
      where: { description: { [Op.like]: `Payment for factor ${factor.id} (%` } },
      transaction,
    });
    const initialPayAmount = initialPay ? parseFloat(initialPay.amount) || 0 : 0;
    const laterPayments = Math.max(oldPaid - initialPayAmount, 0); // paid later via Pay page
    const newInitialPay = newPaid - laterPayments;
    if (newInitialPay < 0) {
      throw new EditFactorError(
        400,
        `Paid amount cannot be lower than ${laterPayments.toFixed(2)} (payments already recorded separately for this factor).`
      );
    }

    let removedPayId = null;
    if (initialPay) {
      if (newInitialPay === 0) {
        removedPayId = initialPay.id;
        await initialPay.destroy({ transaction });
        initialPay = null;
      } else {
        await initialPay.update({
          amount: newInitialPay,
          seller: sellerId,
          departmentId: newDepartmentId || null,
          description: `Payment for factor ${factor.id} (batch number of ${finalIncomeIds})`,
        }, { transaction });
      }
    } else if (newInitialPay > 0) {
      initialPay = await Pay.create({
        seller: sellerId,
        departmentId: newDepartmentId || null,
        amount: newInitialPay,
        description: `Payment for factor ${factor.id} (batch number of ${finalIncomeIds})`,
      }, { transaction });
    }

    const remainingAmount = totalAmount - newPaid;
    const status = Math.abs(remainingAmount) < 0.005 ? "paid" : (newPaid > 0 ? "partial" : "unpaid");

    // ---------- 7. Factor ----------
    await factor.update({
      sellerId,
      totalAmount,
      paidAmount: newPaid,
      remainingAmount,
      status,
      notes: notes !== undefined ? (notes || null) : factor.notes,
      incomes: finalIncomeIds,
      dep_Number: newDepartmentId || null,
    }, { transaction });

    // ---------- 8. Seller account ----------
    if (oldSellerId !== Number(sellerId)) {
      await removeFactorFromSellerAccount(oldSellerId, factor.id, transaction);
    }
    await updateSellerAccountWithFactor(sellerId, factor.id, status, transaction);

    // ---------- 9. Department links ----------
    const payId = initialPay ? initialPay.id : null;
    if (oldDepartmentId && oldDepartmentId !== newDepartmentId) {
      const oldDept = await Department.findByPk(oldDepartmentId, { transaction });
      if (oldDept) {
        await oldDept.update({
          Factors: toArray(oldDept.Factors).filter((x) => Number(x) !== Number(factor.id)),
          pays: toArray(oldDept.pays).filter((x) => Number(x) !== Number(payId) && Number(x) !== Number(removedPayId)),
        }, { transaction });
      }
    }
    if (newDepartmentId) {
      const dept = await Department.findByPk(newDepartmentId, { transaction });
      if (dept) {
        const factorsArr = toArray(dept.Factors);
        let paysArr = toArray(dept.pays);
        const existArr = toArray(dept.exist);
        if (!factorsArr.map(Number).includes(Number(factor.id))) factorsArr.push(factor.id);
        if (removedPayId) paysArr = paysArr.filter((x) => Number(x) !== Number(removedPayId));
        if (payId && !paysArr.map(Number).includes(Number(payId))) paysArr.push(payId);
        for (const eid of existIds) if (!existArr.map(Number).includes(Number(eid))) existArr.push(eid);
        await dept.update({ Factors: factorsArr, pays: paysArr, exist: existArr }, { transaction });
      }
    }

    await transaction.commit();

    res.json({
      success: true,
      message: `Factor ${factor.factorNumber} updated successfully`,
      factorId: factor.id,
      factorNumber: factor.factorNumber,
      mode: factor.mode,
      totalAmount,
      paidAmount: newPaid,
      remainingAmount,
      status,
      incomes: finalIncomeIds,
    });
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    if (error instanceof EditFactorError) {
      return res.status(error.status).json({ success: false, message: error.message, error: error.message });
    }
    console.error("Error updating factor:", error);
    res.status(500).json({ success: false, message: "Failed to update factor", error: error.message });
  }
};
