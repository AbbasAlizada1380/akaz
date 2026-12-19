// Controllers/AnnualReportController.js
//
// Year-end report (راپور آخر سال) — four parts:
//   1. Purchases, sales, gross profit, expenses, net profit
//   2. Customer receivables, seller payables, stock at cost (start / end), cash
//   3. Partners: opening share, profit share, withdrawals, closing capital
//   4. Company value = stock + receivables + cash (+ loans) − payables (− unpaid salaries)
//
// GET /report/annual?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
//
// All monetary lists in the response are sorted GREATEST → SMALLEST.
//
// Balances "at start" are everything recorded BEFORE startDate.
// Balances "at end" are everything recorded up to and including endDate.
// Opening balances that were never entered into the system (old customer /
// partner balances) are NOT included — they have no table to come from.

import { Op } from "sequelize";
import {
  sequelize,
  Sells,
  Bill,
  Benefit,
  Customer,
  Receive,
  Factor,
  Pay,
  Seller,
  Expense,
  Attendance,
  PaidSalary,
  StockExist,
  StockIncome,
  StockDamage,
  DepartmentTransaction,
  Department,
  User,
  Debt,
  Payment,
} from "../Models/index.js";
import Return_Pay from "../Models/Finance/Return_Pay.js";

/* ---------------- helpers ---------------- */

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n) => Math.round(num(n) * 100) / 100;

const parseJSON = (v, fallback) => {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return fallback;
    }
  }
  return v;
};

// createdAt condition helpers
const before = (d) => ({ [Op.lt]: d }); // strictly before the period
const upTo = (d) => ({ [Op.lte]: d }); // up to and including end
const between = (a, b) => ({ [Op.gte]: a, [Op.lte]: b });
const after = (d, inclusive) => (inclusive ? { [Op.gte]: d } : { [Op.gt]: d });

const sumOf = async (Model, field, where = {}) => {
  const r = await Model.findAll({
    where,
    attributes: [[sequelize.fn("SUM", sequelize.col(field)), "s"]],
    raw: true,
  });
  return num(r[0]?.s);
};

const sumGrouped = async (Model, field, groupField, where = {}) => {
  const rows = await Model.findAll({
    where,
    attributes: [groupField, [sequelize.fn("SUM", sequelize.col(field)), "s"]],
    group: [groupField],
    raw: true,
  });
  const map = {};
  for (const r of rows) map[r[groupField]] = num(r.s);
  return map;
};

const addInto = (target, key, value) => {
  target[key] = (target[key] || 0) + value;
};

// ---- sorting helpers: greatest money first ----

// Sort an array of objects descending by a numeric field.
const sortDescBy = (list, field) => [...list].sort((a, b) => num(b[field]) - num(a[field]));

// Reorder an object's keys descending by their numeric value (for breakdowns).
const orderBreakdownDesc = (obj) =>
  Object.fromEntries(
    Object.entries(obj)
      .map(([k, v]) => [k, round2(v)])
      .sort((a, b) => Math.abs(num(b[1])) - Math.abs(num(a[1])))
  );

// Sort a flat object of label → amount descending, as { label, amount }.
const objectToSortedList = (obj, labelKey = "label", valueKey = "amount") =>
  Object.entries(obj)
    .map(([k, v]) => ({ [labelKey]: k, [valueKey]: round2(v) }))
    .sort((a, b) => num(b[valueKey]) - num(a[valueKey]));

/* ---------------- lookups ---------------- */

async function loadLookups() {
  const [customers, sellers, users, bills, pendingFactors] = await Promise.all([
    Customer.findAll({ attributes: ["id", "fullname"], raw: true }),
    Seller.findAll({ attributes: ["id", "fullname"], raw: true }),
    User.findAll({ attributes: ["id", "fullname"], raw: true }),
    Bill.findAll({ attributes: ["id", "customerId"], raw: true }),
    Factor.findAll({ where: { mode: "pending" }, attributes: ["incomes"], raw: true }),
  ]);

  const customerName = Object.fromEntries(customers.map((c) => [c.id, c.fullname]));
  const sellerName = Object.fromEntries(sellers.map((s) => [s.id, s.fullname]));
  const userName = Object.fromEntries(users.map((u) => [u.id, u.fullname]));
  const billCustomer = Object.fromEntries(bills.map((b) => [b.id, b.customerId]));

  // Incomes of factors still "pending" never entered stock
  const pendingIncomeIds = [];
  for (const f of pendingFactors) {
    const ids = parseJSON(f.incomes, []);
    if (Array.isArray(ids)) pendingIncomeIds.push(...ids.map(Number));
  }

  return { customerName, sellerName, userName, billCustomer, pendingIncomeIds };
}

/* ---------------- balances at a point in time ---------------- */

// cond = before(start) or upTo(end)
async function customerBalances(cond, lk) {
  const salesByBill = await sumGrouped(Sells, "total", "billId", { createdAt: cond });
  const sales = {};
  for (const [billId, total] of Object.entries(salesByBill)) {
    const cid = lk.billCustomer[billId];
    if (cid !== undefined) addInto(sales, cid, total);
  }
  const received = await sumGrouped(Receive, "amount", "customer", { createdAt: cond });

  const ids = new Set([...Object.keys(sales), ...Object.keys(received)]);
  const list = [];
  for (const id of ids) {
    const balance = round2((sales[id] || 0) - (received[id] || 0));
    if (Math.abs(balance) < 0.01) continue;
    list.push({
      customerId: Number(id),
      name: lk.customerName[id] || `Customer #${id}`,
      totalSales: round2(sales[id] || 0),
      totalReceived: round2(received[id] || 0),
      balance,
    });
  }
  // greatest receivable first
  sortDescBy(list, "balance");
  return { list, total: round2(list.reduce((s, r) => s + r.balance, 0)) };
}

async function sellerBalances(cond, lk) {
  const bought = await sumGrouped(Factor, "totalAmount", "sellerId", {
    createdAt: cond,
    mode: "stock",
  });
  const paid = await sumGrouped(Pay, "amount", "seller", { createdAt: cond });

  const ids = new Set([...Object.keys(bought), ...Object.keys(paid)]);
  const list = [];
  for (const id of ids) {
    const balance = round2((bought[id] || 0) - (paid[id] || 0));
    if (Math.abs(balance) < 0.01) continue;
    list.push({
      sellerId: Number(id),
      name: lk.sellerName[id] || `Seller #${id}`,
      totalPurchases: round2(bought[id] || 0),
      totalPaid: round2(paid[id] || 0),
      balance,
    });
  }
  // greatest payable first
  list.sort((a, b) => num(b.balance) - num(a.balance));
  return { list, total: round2(list.reduce((s, r) => s + r.balance, 0)) };
}

// Stock is rebuilt backwards from today's quantities:
//   qty(at d) = qty(now) − incomes after d + sells after d + damages after d
// valued at each product's current average cost (unit_price).
async function stockAt(d, inclusiveAfter, lk) {
  const products = await StockExist.findAll({
    attributes: ["id", "name", "code_number", "amount", "unit_price"],
    raw: true,
  });

  const incomeWhere = { createdAt: after(d, inclusiveAfter) };
  if (lk.pendingIncomeIds.length) incomeWhere.id = { [Op.notIn]: lk.pendingIncomeIds };

  const [incomesAfter, sellsAfter, damagesAfter] = await Promise.all([
    sumGrouped(StockIncome, "amount", "existId", incomeWhere),
    sumGrouped(Sells, "amount", "exist", { createdAt: after(d, inclusiveAfter) }),
    sumGrouped(StockDamage, "amount", "existId", { createdAt: after(d, inclusiveAfter) }),
  ]);

  const list = [];
  for (const p of products) {
    const qty =
      num(p.amount) -
      (incomesAfter[p.id] || 0) +
      (sellsAfter[p.id] || 0) +
      (damagesAfter[p.id] || 0);
    if (qty === 0) continue;
    const unitCost = num(p.unit_price);
    list.push({
      existId: p.id,
      name: p.name || p.code_number || `Item #${p.id}`,
      code: p.code_number || "",
      quantity: qty,
      unitCost: round2(unitCost),
      value: round2(qty * unitCost),
    });
  }
  // greatest stock value first
  list.sort((a, b) => num(b.value) - num(a.value));
  return { list, total: round2(list.reduce((s, r) => s + r.value, 0)) };
}

// Cash + bank, rebuilt from every recorded money movement
async function cashAt(cond) {
  const w = { createdAt: cond };
  const [
    deposits,
    withdrawals,
    received,
    paid,
    expenses,
    salariesPaid,
    loansGiven,
    loanRepayments,
    refunds,
  ] = await Promise.all([
    sumOf(DepartmentTransaction, "amount", { ...w, is_deposit: true }),
    sumOf(DepartmentTransaction, "amount", { ...w, is_deposit: false }),
    sumOf(Receive, "amount", w),
    sumOf(Pay, "amount", w),
    sumOf(Expense, "amount", w),
    sumOf(PaidSalary, "amount", w),
    sumOf(Debt, "amount", w),
    sumOf(Payment, "amount", w),
    sumOf(Return_Pay, "amount", w),
  ]);

  const total =
    deposits - withdrawals + received - paid - expenses - salariesPaid - loansGiven + loanRepayments - refunds;

  // breakdown keys ordered greatest → smallest by magnitude
  const breakdown = orderBreakdownDesc({
    partnerDeposits: deposits,
    partnerWithdrawals: withdrawals,
    customerReceipts: received,
    sellerPayments: paid,
    expenses: expenses,
    salariesPaid: salariesPaid,
    loansGiven: loansGiven,
    loanRepayments: loanRepayments,
    customerRefunds: refunds,
  });

  return {
    total: round2(total),
    breakdown,
    // explicit sorted list (greatest → smallest) for front-end tables/charts
    breakdownList: objectToSortedList(breakdown, "category", "amount"),
  };
}

// Loans given out (Debt) still outstanding, and salaries earned but not yet paid
async function otherBalances(cond) {
  const w = { createdAt: cond };
  const [loans, loanRepayments, salaryDue, salaryPaid] = await Promise.all([
    sumOf(Debt, "amount", w),
    sumOf(Payment, "amount", w),
    sumOf(Attendance, "total", w),
    sumOf(PaidSalary, "amount", w),
  ]);
  return {
    loansReceivable: round2(loans - loanRepayments),
    unpaidSalaries: round2(salaryDue - salaryPaid),
  };
}

async function balanceSheet(cond, stockArgs, lk) {
  const [customers, sellers, stock, cash, other] = await Promise.all([
    customerBalances(cond, lk),
    sellerBalances(cond, lk),
    stockAt(...stockArgs, lk),
    cashAt(cond),
    otherBalances(cond),
  ]);
  const totalAssets = round2(stock.total + customers.total + cash.total + other.loansReceivable);
  const totalLiabilities = round2(sellers.total + other.unpaidSalaries);
  return {
    customers,
    sellers,
    stock,
    cash,
    loansReceivable: other.loansReceivable,
    unpaidSalaries: other.unpaidSalaries,
    totalAssets,
    totalLiabilities,
    companyValue: round2(totalAssets - totalLiabilities),
  };
}

/* ---------------- part 1: profit & loss for the period ---------------- */

async function profitAndLoss(start, end, lk) {
  const period = { createdAt: between(start, end) };

  // Sales + gross profit per customer
  const sells = await Sells.findAll({
    where: period,
    attributes: ["id", "billId", "total"],
    raw: true,
  });
  const sellIds = sells.map((s) => s.id);
  const benefitBySell = sellIds.length
    ? await sumGrouped(Benefit, "amount", "sellId", { sellId: { [Op.in]: sellIds } })
    : {};

  const byCustomer = {};
  let totalSales = 0;
  let grossProfit = 0;
  for (const s of sells) {
    const total = num(s.total);
    const profit = benefitBySell[s.id] || 0;
    totalSales += total;
    grossProfit += profit;
    const cid = lk.billCustomer[s.billId] ?? "unknown";
    if (!byCustomer[cid]) byCustomer[cid] = { sales: 0, profit: 0, count: 0 };
    byCustomer[cid].sales += total;
    byCustomer[cid].profit += profit;
    byCustomer[cid].count += 1;
  }
  const salesByCustomer = sortDescBy(
    Object.entries(byCustomer).map(([cid, v]) => ({
      customerId: cid === "unknown" ? null : Number(cid),
      name: lk.customerName[cid] || "Unknown",
      sales: round2(v.sales),
      cost: round2(v.sales - v.profit),
      grossProfit: round2(v.profit),
      count: v.count,
    })),
    "sales"
  );

  // Purchases per seller (factors that entered stock)
  const purchasesMap = await sumGrouped(Factor, "totalAmount", "sellerId", {
    ...period,
    mode: "stock",
  });
  const purchasesBySeller = sortDescBy(
    Object.entries(purchasesMap).map(([sid, v]) => ({
      sellerId: Number(sid),
      name: lk.sellerName[sid] || `Seller #${sid}`,
      amount: round2(v),
    })),
    "amount"
  );
  const totalPurchases = round2(purchasesBySeller.reduce((s, r) => s + r.amount, 0));

  // Expenses per category (purpose) + salaries as their own category
  const expenseMap = await sumGrouped(Expense, "amount", "purpose", period);
  const salaries = await sumOf(Attendance, "total", period);
  const expensesByCategory = Object.entries(expenseMap).map(([purpose, v]) => ({
    category: purpose || "—",
    amount: round2(v),
  }));
  if (salaries) expensesByCategory.push({ category: "Salaries", amount: round2(salaries), isSalary: true });
  // greatest expense first
  expensesByCategory.sort((a, b) => num(b.amount) - num(a.amount));
  const totalExpenses = round2(expensesByCategory.reduce((s, r) => s + r.amount, 0));

  return {
    totalPurchases,
    totalSales: round2(totalSales),
    costOfGoodsSold: round2(totalSales - grossProfit),
    grossProfit: round2(grossProfit),
    totalExpenses,
    netProfit: round2(grossProfit - totalExpenses),
    purchasesBySeller,
    salesByCustomer,
    expensesByCategory,
  };
}

/* ---------------- part 3: partners ---------------- */

async function partners(start, end, openingValue, netProfit, lk) {
  // Department.holding = { userId: capital } and is updated by every deposit / withdrawal
  const departments = await Department.findAll({ attributes: ["id", "name", "holding"], raw: true });
  const deptName = Object.fromEntries(departments.map((d) => [d.id, d.name]));
  const holdingNow = {};
  for (const d of departments) {
    const h = parseJSON(d.holding, {});
    if (h && typeof h === "object" && !Array.isArray(h)) {
      for (const [uid, v] of Object.entries(h)) addInto(holdingNow, uid, num(v));
    }
  }

  // Undo every transaction from the start of the period → capital at start
  const sinceStart = await DepartmentTransaction.findAll({
    where: { createdAt: { [Op.gte]: start } },
    attributes: ["id", "userId", "depId", "amount", "is_deposit", "createdAt"],
    order: [["createdAt", "ASC"]],
    raw: true,
  });
  const capitalAtStart = { ...holdingNow };
  for (const t of sinceStart) {
    addInto(capitalAtStart, t.userId, t.is_deposit ? -num(t.amount) : num(t.amount));
  }

  const inPeriod = sinceStart.filter((t) => new Date(t.createdAt) <= end);

  const userIds = new Set([
    ...Object.keys(capitalAtStart).filter((k) => capitalAtStart[k] > 0),
    ...inPeriod.map((t) => String(t.userId)),
  ]);

  let shareBase = 0;
  for (const uid of userIds) shareBase += Math.max(capitalAtStart[uid] || 0, 0);

  // If nobody held capital before the period, fall back to today's holdings
  const pctSource = shareBase > 0 ? capitalAtStart : holdingNow;
  if (shareBase <= 0) {
    shareBase = 0;
    for (const uid of userIds) shareBase += Math.max(holdingNow[uid] || 0, 0);
  }

  const list = [...userIds].map((uid) => {
    const pct = shareBase > 0 ? Math.max(pctSource[uid] || 0, 0) / shareBase : 0;
    const mine = inPeriod.filter((t) => String(t.userId) === uid);
    const deposits = mine.filter((t) => t.is_deposit);
    const withdrawals = mine.filter((t) => !t.is_deposit);
    const depositTotal = deposits.reduce((s, t) => s + num(t.amount), 0);
    const withdrawalTotal = withdrawals.reduce((s, t) => s + num(t.amount), 0);
    const openingShare = openingValue * pct;
    const profitShare = netProfit * pct;

    // detail lists greatest → smallest by amount
    const withdrawalDetails = sortDescBy(
      withdrawals.map((t) => ({
        id: t.id,
        date: t.createdAt,
        department: deptName[t.depId] || "—",
        amount: round2(t.amount),
      })),
      "amount"
    );
    const depositDetails = sortDescBy(
      deposits.map((t) => ({
        id: t.id,
        date: t.createdAt,
        department: deptName[t.depId] || "—",
        amount: round2(t.amount),
      })),
      "amount"
    );

    return {
      userId: Number(uid),
      name: lk.userName[uid] || `User #${uid}`,
      percent: round2(pct * 100),
      openingShare: round2(openingShare),
      profitShare: round2(profitShare),
      deposits: round2(depositTotal),
      withdrawals: round2(withdrawalTotal),
      closingCapital: round2(openingShare + profitShare + depositTotal - withdrawalTotal),
      withdrawalDetails,
      depositDetails,
    };
  });

  // greatest closing capital first (was: percent)
  sortDescBy(list, "closingCapital");

  const totals = list.reduce(
    (acc, p) => {
      acc.openingShare += p.openingShare;
      acc.profitShare += p.profitShare;
      acc.deposits += p.deposits;
      acc.withdrawals += p.withdrawals;
      acc.closingCapital += p.closingCapital;
      return acc;
    },
    { openingShare: 0, profitShare: 0, deposits: 0, withdrawals: 0, closingCapital: 0 }
  );
  Object.keys(totals).forEach((k) => (totals[k] = round2(totals[k])));

  return { list, totals };
}

/* ---------------- endpoint ---------------- */

export const getAnnualReport = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    if (!startDate || !endDate) {
      return res.status(400).json({ message: "startDate and endDate are required (YYYY-MM-DD)" });
    }
    const start = new Date(`${startDate}T00:00:00`);
    const end = new Date(`${endDate}T23:59:59.999`);
    if (isNaN(start) || isNaN(end) || start > end) {
      return res.status(400).json({ message: "Invalid date range" });
    }

    const lk = await loadLookups();

    const [pnl, opening, closing] = await Promise.all([
      profitAndLoss(start, end, lk),
      balanceSheet(before(start), [start, true], lk),
      balanceSheet(upTo(end), [end, false], lk),
    ]);

    const partnerData = await partners(start, end, opening.companyValue, pnl.netProfit, lk);

    // Value at end should equal opening value + profit + deposits − withdrawals.
    // Any gap comes from data the system can't see (opening balances, cost changes, etc.)
    const expectedClosing = round2(
      opening.companyValue + pnl.netProfit + partnerData.totals.deposits - partnerData.totals.withdrawals
    );

    // Part 4 buckets ordered greatest → smallest by value
    const openingBuckets = objectToSortedList(
      {
        stock: opening.stock.total,
        receivables: opening.customers.total,
        cash: opening.cash.total,
        loansReceivable: opening.loansReceivable,
      },
      "component",
      "amount"
    );
    const closingBuckets = objectToSortedList(
      {
        stock: closing.stock.total,
        receivables: closing.customers.total,
        cash: closing.cash.total,
        loansReceivable: closing.loansReceivable,
      },
      "component",
      "amount"
    );

    res.status(200).json({
      message: "Annual report generated",
      data: {
        period: { startDate, endDate },
        part1: pnl,
        part2: {
          receivables: closing.customers, // list sorted balance desc
          payables: closing.sellers, // list sorted balance desc
          stockAtStart: opening.stock, // list sorted value desc
          stockAtEnd: closing.stock, // list sorted value desc
          cash: closing.cash, // breakdown ordered desc + breakdownList
          loansReceivable: closing.loansReceivable,
          unpaidSalaries: closing.unpaidSalaries,
        },
        part3: partnerData, // list sorted closingCapital desc
        part4: {
          opening: {
            stock: opening.stock.total,
            receivables: opening.customers.total,
            cash: opening.cash.total,
            loansReceivable: opening.loansReceivable,
            payables: opening.sellers.total,
            unpaidSalaries: opening.unpaidSalaries,
            totalAssets: opening.totalAssets,
            totalLiabilities: opening.totalLiabilities,
            companyValue: opening.companyValue,
            // component breakdown, greatest → smallest
            components: openingBuckets,
          },
          closing: {
            stock: closing.stock.total,
            receivables: closing.customers.total,
            cash: closing.cash.total,
            loansReceivable: closing.loansReceivable,
            payables: closing.sellers.total,
            unpaidSalaries: closing.unpaidSalaries,
            totalAssets: closing.totalAssets,
            totalLiabilities: closing.totalLiabilities,
            companyValue: closing.companyValue,
            components: closingBuckets,
          },
          expectedClosing,
          difference: round2(closing.companyValue - expectedClosing),
        },
      },
    });
  } catch (error) {
    console.error("Error generating annual report:", error);
    res.status(500).json({ message: "Failed to generate annual report", error: error.message });
  }
};