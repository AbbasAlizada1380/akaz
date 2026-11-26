import { Op } from "sequelize";
import { Quotation, Customer, StockExist, Bill } from "../../Models/index.js";

/* ============================================================
   QUOTATIONS (price offers)
   A quotation only records the offer. Stock, money, customer
   accounts and benefits are untouched until it is converted to
   an invoice via the normal sale endpoint: POST /sells { quotationId }.
============================================================ */

const generateQuoteNumber = async () => {
  const last = await Quotation.findOne({ order: [["id", "DESC"]] });
  const lastNumber = last ? parseInt(String(last.quoteNumber).split("-")[1]) || last.id : 0;
  return `QUO-${String(lastNumber + 1).padStart(6, "0")}`;
};

class QuoteError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Validate customer + items and compute totals (same maths as a sale)
const buildQuotationData = async (body) => {
  const { customerId, newCustomerName, items, notes, validUntil, billDiscountPercent, billDiscountAmount } = body;

  let finalCustomerId = null;
  let customerName = null;
  if (customerId) {
    const customer = await Customer.findByPk(customerId);
    if (!customer) throw new QuoteError(404, "Customer not found");
    finalCustomerId = customer.id;
    customerName = customer.fullname || null;
  } else if (newCustomerName && String(newCustomerName).trim()) {
    customerName = String(newCustomerName).trim();
  } else {
    throw new QuoteError(400, "Either customerId or newCustomerName is required");
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new QuoteError(400, "At least one item is required");
  }

  const prepared = [];
  let total = 0;
  for (const [i, item] of items.entries()) {
    const { existId, amount, unit_price, discount_percent = 0, discount_amount = 0, discounted_total } = item;
    if (!existId || amount === undefined || amount === null || amount === "" ||
        unit_price === undefined || unit_price === null || unit_price === "") {
      throw new QuoteError(400, `Row ${i + 1}: product, quantity and unit price are required`);
    }
    const product = await StockExist.findByPk(existId);
    if (!product) throw new QuoteError(404, `Row ${i + 1}: product with id ${existId} not found`);

    const lineTotal = discounted_total !== undefined && discounted_total !== null
      ? Number(discounted_total)
      : Number(amount) * Number(unit_price) - Number(discount_amount);

    prepared.push({
      existId: product.id,
      departmentId: product.departmentId,
      name: product.name,
      code_number: product.code_number,
      amount: Number(amount),
      unit_price: Number(unit_price),
      discount_percent: Number(discount_percent) || 0,
      discount_amount: Number(discount_amount) || 0,
      discounted_total: lineTotal,
    });
    total += lineTotal;
  }

  return {
    customerId: finalCustomerId,
    customerName,
    items: prepared,
    totalAmount: total,
    notes: notes || null,
    validUntil: validUntil || null,
    discount_percent: billDiscountPercent ?? 0,
    discounted_amount: billDiscountAmount ?? 0,
  };
};

// Attach live stock info to each item (useful when deciding to convert)
const withStockInfo = async (quotation) => {
  const json = quotation.toJSON ? quotation.toJSON() : quotation;
  const items = Array.isArray(json.items) ? json.items : (typeof json.items === "string" ? JSON.parse(json.items) : []);
  const ids = [...new Set(items.map((i) => i.existId))];
  const products = ids.length ? await StockExist.findAll({ where: { id: ids } }) : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  json.items = items.map((i) => {
    const p = byId.get(Number(i.existId));
    return {
      ...i,
      name: p?.name ?? i.name,
      code_number: p?.code_number ?? i.code_number,
      currentStock: p ? Number(p.amount) : null,
      inStock: p ? Number(i.amount) <= Number(p.amount) : false,
    };
  });
  json.allInStock = json.items.every((i) => i.inStock || Number(i.amount) <= 0);
  return json;
};

const includeAll = [
  { model: Customer, as: "quotationCustomer", attributes: ["id", "fullname", "phoneNumber", "address"] },
  { model: Bill, as: "quotationBill", attributes: ["id", "billNumber", "totalAmount", "status"] },
];

const sendError = (res, error, label) => {
  if (error instanceof QuoteError) return res.status(error.status).json({ success: false, message: error.message, error: error.message });
  console.error(label, error);
  return res.status(500).json({ success: false, message: "Server error", error: error.message });
};

/* POST /quotation */
export const createQuotation = async (req, res) => {
  try {
    const data = await buildQuotationData(req.body);
    const quoteNumber = await generateQuoteNumber();
    const quotation = await Quotation.create({ ...data, quoteNumber, date: new Date(), status: "pending" });
    const full = await Quotation.findByPk(quotation.id, { include: includeAll });
    res.status(201).json({ success: true, message: `Quotation ${quoteNumber} saved`, quotation: await withStockInfo(full) });
  } catch (error) {
    sendError(res, error, "CREATE QUOTATION ERROR:");
  }
};

/* GET /quotation?page=&limit=&status=&search= */
export const getQuotations = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const where = {};
    if (req.query.status && req.query.status !== "all") where.status = req.query.status;
    if (req.query.search) {
      where[Op.or] = [
        { quoteNumber: { [Op.like]: `%${req.query.search}%` } },
        { customerName: { [Op.like]: `%${req.query.search}%` } },
      ];
    }
    const { count, rows } = await Quotation.findAndCountAll({
      where,
      include: includeAll,
      order: [["createdAt", "DESC"]],
      limit,
      offset: (page - 1) * limit,
      distinct: true,
    });
    res.json({
      success: true,
      quotations: rows,
      pagination: {
        totalItems: count,
        totalPages: Math.max(Math.ceil(count / limit), 1),
        currentPage: page,
        itemsPerPage: limit,
      },
    });
  } catch (error) {
    sendError(res, error, "GET QUOTATIONS ERROR:");
  }
};

/* GET /quotation/:id */
export const getQuotationById = async (req, res) => {
  try {
    const quotation = await Quotation.findByPk(req.params.id, { include: includeAll });
    if (!quotation) return res.status(404).json({ success: false, message: "Quotation not found" });
    res.json({ success: true, quotation: await withStockInfo(quotation) });
  } catch (error) {
    sendError(res, error, "GET QUOTATION ERROR:");
  }
};

/* PUT /quotation/:id  (only while pending) */
export const updateQuotation = async (req, res) => {
  try {
    const quotation = await Quotation.findByPk(req.params.id);
    if (!quotation) return res.status(404).json({ success: false, message: "Quotation not found" });
    if (quotation.status === "converted") {
      throw new QuoteError(400, "This quotation was already converted to an invoice and can't be edited");
    }
    const data = await buildQuotationData(req.body);
    await quotation.update({ ...data, status: "pending" });
    const full = await Quotation.findByPk(quotation.id, { include: includeAll });
    res.json({ success: true, message: `Quotation ${quotation.quoteNumber} updated`, quotation: await withStockInfo(full) });
  } catch (error) {
    sendError(res, error, "UPDATE QUOTATION ERROR:");
  }
};

/* PATCH /quotation/:id/status  { status: "rejected" | "pending" } */
export const setQuotationStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!["pending", "rejected"].includes(status)) {
      throw new QuoteError(400, "Status must be 'pending' or 'rejected' (use the sale form to convert)");
    }
    const quotation = await Quotation.findByPk(req.params.id);
    if (!quotation) return res.status(404).json({ success: false, message: "Quotation not found" });
    if (quotation.status === "converted") throw new QuoteError(400, "Converted quotations can't change status");
    await quotation.update({ status });
    res.json({ success: true, message: `Quotation ${quotation.quoteNumber} marked as ${status}`, quotation });
  } catch (error) {
    sendError(res, error, "QUOTATION STATUS ERROR:");
  }
};

/* DELETE /quotation/:id  (not allowed once converted) */
export const deleteQuotation = async (req, res) => {
  try {
    const quotation = await Quotation.findByPk(req.params.id);
    if (!quotation) return res.status(404).json({ success: false, message: "Quotation not found" });
    if (quotation.status === "converted") throw new QuoteError(400, "Converted quotations can't be deleted (they are linked to an invoice)");
    await quotation.destroy();
    res.json({ success: true, message: `Quotation ${quotation.quoteNumber} deleted` });
  } catch (error) {
    sendError(res, error, "DELETE QUOTATION ERROR:");
  }
};
