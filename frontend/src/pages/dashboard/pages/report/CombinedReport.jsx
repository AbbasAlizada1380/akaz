import React, { useState } from "react";
import axios from "axios";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import moment from "moment-jalaali";

// ── Shamsi DatePicker ──
import DatePickerRaw from "react-multi-date-picker";
import persianRaw from "react-date-object/calendars/persian";
import persian_faRaw from "react-date-object/locales/persian_fa";

import VazirmatnTTF from "../../../../../public/ttf/Vazirmatn.js";

const BASE_URL = import.meta.env.VITE_BASE_URL;

/* ✅ Vite CJS/ESM interop */
const unwrap = (mod) => (mod && mod.default ? mod.default : mod);
const DatePicker = unwrap(DatePickerRaw);
const persian = unwrap(persianRaw);
const persian_fa = unwrap(persian_faRaw);

/* ✅ Persian locale once */
moment.loadPersian({ usePersianDigits: false, dialect: "persian-modern" });

/* ✅ Shamsi formatters — display only */
const formatShamsi = (date) => {
  if (!date) return "";
  try {
    return moment(date).format("jYYYY/jMM/jDD");
  } catch {
    return "";
  }
};

const formatShamsiFilename = (date) => {
  if (!date) return "";
  try {
    return moment(date).format("jYYYY-jMM-jDD");
  } catch {
    return "";
  }
};

/* ✅ Gregorian formatter — for backend storage */
const formatGregorian = (date) => {
  if (!date) return "";
  try {
    return moment(date).format("YYYY-MM-DD");
  } catch {
    return "";
  }
};


/* =====================================================================
   YEAR-END REPORT SECTIONS (راپور آخر سال)
   Data comes from GET /report/annual — see AnnualReportController.js
   ===================================================================== */
const fmt = (n) =>
  (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

const BLUE = [70, 130, 180];
const GREEN = [46, 125, 50];
const DARK = [55, 71, 79];

const addAnnualSections = (doc, a, margin) => {
  const p1 = a.part1 || {};
  const p2 = a.part2 || {};
  const p3 = a.part3 || {};
  const p4 = a.part4 || {};
  const pageHeight = doc.internal.pageSize.getHeight();

  // Tables use bold for headers/totals — map "bold" to the same Vazirmatn file
  // so Persian names render instead of falling back to a Latin-only font.
  if (!doc.getFontList().Vazirmatn?.includes("bold")) {
    doc.addFont("Vazirmatn.ttf", "Vazirmatn", "bold");
  }
  doc.setFont("Vazirmatn", "normal");

  let y = 0;
  const newPage = (title) => {
    doc.addPage();
    doc.setFontSize(15);
    doc.text(title, margin, 40, { align: "left" });
    y = 55;
  };
  const subTitle = (text) => {
    if (y > pageHeight - 120) {
      doc.addPage();
      y = 40;
    }
    doc.setFontSize(12);
    doc.text(text, margin, y + 10, { align: "left" });
    y += 18;
  };
  const table = (head, body, opts = {}) => {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [head],
      body: body.length ? body : [[{ content: "No records", colSpan: head.length }]],
      foot: opts.foot ? [opts.foot] : undefined,
      theme: opts.theme || "grid",
      styles: { font: "Vazirmatn", fontSize: 10, halign: "center", cellPadding: 5 },
      headStyles: { fillColor: opts.color || BLUE, textColor: 255 },
      footStyles: { fillColor: [230, 236, 242], textColor: 20, fontStyle: "bold" },
      columnStyles: opts.columnStyles,
      showFoot: "lastPage",
    });
    y = doc.lastAutoTable.finalY + 18;
  };
  // Two-column "label | amount" table, with bold rows for results
  const keyValue = (rows, color) => {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      body: rows.map(([label, value, bold]) => [
        { content: label, styles: bold ? { fontStyle: "bold", fillColor: [230, 236, 242] } : {} },
        { content: `${fmt(value)} AFN`, styles: bold ? { fontStyle: "bold", fillColor: [230, 236, 242] } : {} },
      ]),
      theme: "grid",
      styles: { font: "Vazirmatn", fontSize: 11, cellPadding: 7 },
      columnStyles: { 0: { halign: "left" }, 1: { halign: "right", cellWidth: 170 } },
      tableLineColor: color || BLUE,
    });
    y = doc.lastAutoTable.finalY + 18;
  };

  /* ---------- PART 1: Profit & Loss ---------- */
  newPage("Year-End Report — Part 1: Profit & Loss");
  keyValue([
    ["1. Income: purchases (خریداری)", p1.totalPurchases],
    ["2. Outgoing: sales (فروشات)", p1.totalSales],
    ["   Cost of goods sold", p1.costOfGoodsSold],
    ["3. Gross profit (sales − cost of goods sold)", p1.grossProfit, true],
    ["4. Total expenses", p1.totalExpenses],
    ["5. Net profit (gross profit − expenses)", p1.netProfit, true],
  ]);

  subTitle("Outgoing (فروشات): sales & gross profit by customer (ordered by sales value)");
  table(
    ["#", "Customer", "Sales (AFN)", "Cost (AFN)", "Gross Profit (AFN)"],
    (p1.salesByCustomer || []).map((r, i) => [i + 1, r.name, fmt(r.sales), fmt(r.cost), fmt(r.grossProfit)]),
    { foot: ["", "Total", fmt(p1.totalSales), fmt(p1.costOfGoodsSold), fmt(p1.grossProfit)] }
  );

  subTitle("Income (خریداری): purchases by seller");
  table(
    ["#", "Seller", "Purchases (AFN)"],
    (p1.purchasesBySeller || []).map((r, i) => [i + 1, r.name, fmt(r.amount)]),
    { foot: ["", "Total", fmt(p1.totalPurchases)] }
  );

  subTitle("Expenses by category");
  table(
    ["#", "Category", "Amount (AFN)"],
    (p1.expensesByCategory || []).map((r, i) => [i + 1, r.category, fmt(r.amount)]),
    { foot: ["", "Total", fmt(p1.totalExpenses)] }
  );

  /* ---------- PART 2: Balances ---------- */
  const rec = p2.receivables || { list: [], total: 0 };
  const pay = p2.payables || { list: [], total: 0 };
  const sStart = p2.stockAtStart || { list: [], total: 0 };
  const sEnd = p2.stockAtEnd || { list: [], total: 0 };
  const cash = p2.cash || { total: 0, breakdown: {} };

  newPage("Year-End Report — Part 2: Balances");
  keyValue([
    ["1. Owed to the company by customers", rec.total],
    ["2. Owed by the company to sellers", pay.total],
    ["3. Stock value at start of period (at cost)", sStart.total],
    ["4. Stock value at end of period (at cost)", sEnd.total],
    ["5. Cash balance (cash + bank)", cash.total, true],
  ]);

  subTitle("Customer receivables (ordered by amount)");
  table(
    ["#", "Customer", "Total Sales", "Total Received", "Balance (AFN)"],
    rec.list.map((r, i) => [i + 1, r.name, fmt(r.totalSales), fmt(r.totalReceived), fmt(r.balance)]),
    { foot: ["", "Total", "", "", fmt(rec.total)] }
  );

  subTitle("Seller payables (ordered by amount)");
  table(
    ["#", "Seller", "Total Purchases", "Total Paid", "Balance (AFN)"],
    pay.list.map((r, i) => [i + 1, r.name, fmt(r.totalPurchases), fmt(r.totalPaid), fmt(r.balance)]),
    { foot: ["", "Total", "", "", fmt(pay.total)] }
  );

  const stockRows = (list) =>
    list.map((r, i) => [i + 1, r.name, r.code || "—", fmt(r.quantity), fmt(r.unitCost), fmt(r.value)]);
  const stockHead = ["#", "Item", "Code", "Quantity", "Unit Cost", "Value (AFN)"];

  subTitle("Stock at start of period (quantity × unit cost, ordered by value)");
  table(stockHead, stockRows(sStart.list), { foot: ["", "Total", "", "", "", fmt(sStart.total)] });

  subTitle("Stock at end of period (quantity × unit cost, ordered by value)");
  table(stockHead, stockRows(sEnd.list), { foot: ["", "Total", "", "", "", fmt(sEnd.total)] });

  const b = cash.breakdown || {};
  subTitle("Cash balance (cash + bank) — how it is made up");
  keyValue([
    ["+ Partner deposits", b.partnerDeposits],
    ["− Partner withdrawals", b.partnerWithdrawals],
    ["+ Receipts from customers", b.customerReceipts],
    ["− Payments to sellers", b.sellerPayments],
    ["− Expenses", b.expenses],
    ["− Salaries paid", b.salariesPaid],
    ["− Loans given", b.loansGiven],
    ["+ Loan repayments", b.loanRepayments],
    ["− Refunds to customers", b.customerRefunds],
    ["= Cash balance", cash.total, true],
  ]);

  /* ---------- PART 3: Partners ---------- */
  const partners = p3.list || [];
  const pt = p3.totals || {};
  newPage("Year-End Report — Part 3: Partners");
  doc.setFontSize(9);
  doc.text(
    "Closing capital = opening share + profit share + deposits − withdrawals",
    margin,
    y,
    { align: "left" }
  );
  y += 12;
  table(
    ["Partner", "Share %", "Opening Share", "Profit Share", "Deposits", "Withdrawals", "Closing Capital"],
    partners.map((p) => [
      p.name,
      `${fmt(p.percent)}%`,
      fmt(p.openingShare),
      fmt(p.profitShare),
      fmt(p.deposits),
      fmt(p.withdrawals),
      fmt(p.closingCapital),
    ]),
    {
      color: GREEN,
      foot: [
        "Total",
        "100%",
        fmt(pt.openingShare),
        fmt(pt.profitShare),
        fmt(pt.deposits),
        fmt(pt.withdrawals),
        fmt(pt.closingCapital),
      ],
    }
  );

  subTitle("Partner withdrawals — details");
  const wRows = [];
  partners.forEach((p) =>
    (p.withdrawalDetails || []).forEach((w) =>
      wRows.push([p.name, formatShamsi(w.date), w.department, fmt(w.amount)])
    )
  );
  table(["Partner", "Date", "Department", "Amount (AFN)"], wRows, {
    color: GREEN,
    foot: ["Total", "", "", fmt(pt.withdrawals)],
  });

  // Deposits — always shown right after withdrawals (even if empty)
  subTitle("Partner deposits — details");
  const dRows = [];
  partners.forEach((p) =>
    (p.depositDetails || []).forEach((d) =>
      dRows.push([p.name, formatShamsi(d.date), d.department, fmt(d.amount)])
    )
  );
  table(["Partner", "Date", "Department", "Amount (AFN)"], dRows, {
    color: GREEN,
    foot: ["Total", "", "", fmt(pt.deposits)],
  });

  /* ---------- PART 4: Company value ---------- */
  const o = p4.opening || {};
  const c = p4.closing || {};
  newPage("Year-End Report — Part 4: Company Value");
  doc.setFontSize(9);
  doc.text(
    "Company value = (stock + receivables + cash + loans) − (seller payables + unpaid salaries)",
    margin,
    y,
    { align: "left" }
  );
  y += 12;
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["", "Start of Period", "End of Period"]],
    body: [
      ["Stock (at cost)", fmt(o.stock), fmt(c.stock)],
      ["Receivables from customers", fmt(o.receivables), fmt(c.receivables)],
      ["Cash (cash + bank)", fmt(o.cash), fmt(c.cash)],
      ["Loans receivable", fmt(o.loansReceivable), fmt(c.loansReceivable)],
      [{ content: "Total assets", styles: { fontStyle: "bold" } }, fmt(o.totalAssets), fmt(c.totalAssets)],
      ["Owed to sellers", fmt(o.payables), fmt(c.payables)],
      ["Unpaid salaries", fmt(o.unpaidSalaries), fmt(c.unpaidSalaries)],
      [{ content: "Total liabilities", styles: { fontStyle: "bold" } }, fmt(o.totalLiabilities), fmt(c.totalLiabilities)],
      [
        { content: "COMPANY VALUE", styles: { fontStyle: "bold", fillColor: [230, 236, 242] } },
        { content: fmt(o.companyValue), styles: { fontStyle: "bold", fillColor: [230, 236, 242] } },
        { content: fmt(c.companyValue), styles: { fontStyle: "bold", fillColor: [230, 236, 242] } },
      ],
    ],
    theme: "grid",
    styles: { font: "Vazirmatn", fontSize: 11, cellPadding: 7 },
    headStyles: { fillColor: DARK, textColor: 255, halign: "center" },
    columnStyles: { 0: { halign: "left" }, 1: { halign: "right" }, 2: { halign: "right" } },
  });
  y = doc.lastAutoTable.finalY + 18;

  subTitle("Check: end value vs. start value + profit + deposits − withdrawals");
  keyValue(
    [
      ["Expected end value", p4.expectedClosing],
      ["Actual end value", c.companyValue],
      ["Difference", p4.difference, true],
    ],
    DARK
  );
  if (Math.abs(Number(p4.difference) || 0) >= 1) {
    doc.setFontSize(8);
    const note = doc.splitTextToSize(
      "A difference usually means some balances were never entered in the system " +
      "(opening balances of customers or partners), or that average unit costs changed during the period.",
      doc.internal.pageSize.getWidth() - margin * 2
    );
    doc.text(note, margin, y, { align: "left" });
  }
};

const CombinedReport = () => {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // To keep the actual DatePicker state objects
  const [fromDate, setFromDate] = useState(null);
  const [toDate, setToDate] = useState(null);

  const [loading, setLoading] = useState(false);

  const handleFromChange = (date) => {
    setFromDate(date);
    const jsDate = date?.toDate ? date.toDate() : date;
    setFrom(formatGregorian(jsDate));
  };

  const handleToChange = (date) => {
    setToDate(date);
    const jsDate = date?.toDate ? date.toDate() : date;
    setTo(formatGregorian(jsDate));
  };

  // Helper: fetch data from multiple endpoints
  const fetchAllData = async (fromDateStr, toDateStr) => {
    const params = { startDate: fromDateStr, endDate: toDateStr, page: 1, limit: 10000 };

    const endpoints = [
      { name: "benefits", url: `${BASE_URL}/department/report`, params: { ...params, limit: 10000 } },
      { name: "receipts", url: `${BASE_URL}/receive/date_range`, params: { from: fromDateStr, to: toDateStr } },
      { name: "payments", url: `${BASE_URL}/pay/date-range`, params: { from: fromDateStr, to: toDateStr } },
      { name: "expenses", url: `${BASE_URL}/expense/date-range`, params: { startDate: fromDateStr, endDate: toDateStr } },
      { name: "salaries", url: `${BASE_URL}/attendance/date-range`, params: { startDate: fromDateStr, endDate: toDateStr } },
      // NEW: Debt report (debts created in period)
      { name: "debts", url: `${BASE_URL}/debts/report`, params: { startDate: fromDateStr, endDate: toDateStr, limit: 10000 } },
      // NEW: Debt payments (payments made in period)
      { name: "debtPayments", url: `${BASE_URL}/payment/date-range`, params: { startDate: fromDateStr, endDate: toDateStr, limit: 10000 } },
      // NEW: Year-end report (purchases, sales, profit, balances, partners, company value)
      { name: "annual", url: `${BASE_URL}/report/annual`, params: { startDate: fromDateStr, endDate: toDateStr } },
    ];

    const results = await Promise.all(
      endpoints.map(async (ep) => {
        try {
          const res = await axios.get(ep.url, { params: ep.params });
          return { name: ep.name, data: res.data, success: true };
        } catch (err) {
          console.error(`Error fetching ${ep.name}:`, err);
          return { name: ep.name, data: null, success: false };
        }
      })
    );

    // Parse responses
    let benefitsList = [];
    let receiptsList = [];
    let paymentsList = [];
    let expensesList = [];
    let salariesList = [];
    let debtsList = [];
    let debtPaymentsList = [];
    let annual = null;

    for (const result of results) {
      if (!result.success) continue;
      switch (result.name) {
        case "benefits":
          benefitsList = result.data.data || [];
          break;
        case "receipts":
          receiptsList = result.data.data?.receives || result.data.receives || [];
          break;
        case "payments":
          paymentsList = result.data.data?.pays || result.data.pays || [];
          break;
        case "expenses":
          expensesList = result.data.data?.expenses || result.data.expenses || [];
          break;
        case "salaries":
          salariesList = result.data.data || result.data || [];
          break;
        case "debts":
          debtsList = result.data.data || [];
          break;
        case "debtPayments":
          debtPaymentsList = result.data.data || [];
          break;
        case "annual":
          annual = result.data.data || null;
          break;
        default:
          break;
      }
    }

    return { benefitsList, receiptsList, paymentsList, expensesList, salariesList, debtsList, debtPaymentsList, annual };
  };

  const handleDownload = async () => {
    if (!from || !to) {
      alert("Please select a date range.");
      return;
    }
    const fromD = new Date(from);
    const toD = new Date(to);
    if (fromD > toD) {
      alert("Start date cannot be later than end date.");
      return;
    }

    setLoading(true);
    try {
      const { benefitsList, receiptsList, paymentsList, expensesList, salariesList, debtsList, debtPaymentsList, annual } =
        await fetchAllData(from, to);

      const hasData =
        benefitsList.length > 0 ||
        receiptsList.length > 0 ||
        paymentsList.length > 0 ||
        expensesList.length > 0 ||
        salariesList.length > 0 ||
        debtsList.length > 0 ||
        debtPaymentsList.length > 0 ||
        !!annual;

      if (!hasData) {
        alert("No data found in the selected date range.");
        return;
      }

      const doc = new jsPDF({ orientation: "p", unit: "pt", format: "a4" });
      doc.setR2L(false);
      doc.addFileToVFS("Vazirmatn.ttf", VazirmatnTTF);
      doc.addFont("Vazirmatn.ttf", "Vazirmatn", "normal");
      doc.setFont("Vazirmatn");

      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 40;

      // Use Shamsi dates for the PDF Title and Filename
      const formattedFrom = formatShamsi(from);
      const formattedTo = formatShamsi(to);
      const today = formatShamsi(new Date());

      // Title
      doc.setFontSize(16);
      doc.text("Combined Financial Report", margin, 50, { align: "left" });
      doc.setFontSize(12);
      doc.text(`Period: ${formattedFrom} to ${formattedTo}`, margin, 75, { align: "left" });
      doc.text(`Generated: ${today}`, margin, 95, { align: "left" });

      // ========== SUMMARY TABLE ==========
      const summaryHeaders = [["Category", "Count", "Total Amount (AFN)"]];
      const summaryBody = [];

      const calcTotal = (list, amountField = "amount") =>
        list.reduce((sum, item) => sum + parseFloat(item[amountField] || 0), 0);

      const benefitsTotal = calcTotal(benefitsList);
      const receiptsTotal = calcTotal(receiptsList);
      const paymentsTotal = calcTotal(paymentsList);
      const expensesTotal = calcTotal(expensesList);
      const salariesTotal = salariesList.reduce((sum, s) => sum + parseFloat(s.total || 0), 0);
      const debtsTotal = debtsList.reduce((sum, d) => sum + parseFloat(d.amount), 0);
      const debtPaymentsTotal = debtPaymentsList.reduce((sum, p) => sum + parseFloat(p.amount), 0);

      if (benefitsList.length > 0) summaryBody.push(["Benefits (Profit)", benefitsList.length, benefitsTotal.toLocaleString()]);
      if (receiptsList.length > 0) summaryBody.push(["Receipts (Customer Payments)", receiptsList.length, receiptsTotal.toLocaleString()]);
      if (paymentsList.length > 0) summaryBody.push(["Payments (Supplier/Seller)", paymentsList.length, paymentsTotal.toLocaleString()]);
      if (expensesList.length > 0) summaryBody.push(["Expenses", expensesList.length, expensesTotal.toLocaleString()]);
      if (salariesList.length > 0) summaryBody.push(["Salaries", salariesList.length, salariesTotal.toLocaleString()]);
      if (debtsList.length > 0) summaryBody.push(["Debts Created", debtsList.length, debtsTotal.toLocaleString()]);
      if (debtPaymentsList.length > 0) summaryBody.push(["Debt Payments Received", debtPaymentsList.length, debtPaymentsTotal.toLocaleString()]);

      if (summaryBody.length > 0) {
        autoTable(doc, {
          startY: 120,
          margin: { left: margin, right: margin },
          head: summaryHeaders,
          body: summaryBody,
          theme: "striped",
          styles: { font: "Vazirmatn", fontSize: 11, halign: "center", cellPadding: 8 },
          headStyles: { fillColor: [70, 130, 180], textColor: 255, fontStyle: "bold" },
        });
      }

      const addDetailSection = (title, headers, rows, totalLabel, totalValue, afterTable) => {
        if (!rows || rows.length === 0) return;
        doc.addPage();
        doc.setFontSize(14);
        doc.text(title, margin, 40, { align: "left" });
        autoTable(doc, {
          startY: 60,
          margin: { left: margin, right: margin },
          head: [headers],
          body: rows,
          theme: "grid",
          styles: { font: "Vazirmatn", fontSize: 10, halign: "center", cellPadding: 6 },
          headStyles: { fillColor: [70, 130, 180], textColor: 255 },
        });
        const finalY = doc.lastAutoTable.finalY + 15;
        doc.setFontSize(10);
        doc.text(`${totalLabel}: ${totalValue.toLocaleString()} AFN`, margin, finalY, { align: "left" });

        // optional extra content (e.g. grouped totals) drawn after the main table
        if (afterTable) afterTable(finalY + 15);
      };

      // ========== YEAR-END REPORT (راپور آخر سال) ==========
      if (annual) {
        addAnnualSections(doc, annual, margin);
      }

      // ========== DETAIL SECTIONS ==========

      // 1. Benefits
      if (benefitsList.length > 0) {
        const benefitRows = benefitsList.map(b => [
          b.id,
          parseFloat(b.amount).toLocaleString(),
          b.sellId || b.sell_id || "—",
          b.department?.name || "—",
          formatShamsi(b.createdAt), // Using Shamsi here for consistency
        ]);
        addDetailSection("Benefits Details", ["ID", "Amount (AFN)", "Sell ID", "Department", "Created At"], benefitRows, "Total Benefits", benefitsTotal);
      }

      // 2. Receipts
      if (receiptsList.length > 0) {
        const receiptRows = receiptsList.map(r => [
          parseFloat(r.amount).toLocaleString(),
          r.customerInfo?.fullname || r.customer?.fullname || "Unknown",
          formatShamsi(r.createdAt),
          r.id.toString().slice(-8),
        ]);
        addDetailSection("Receipts Details", ["Amount (AFN)", "Customer", "Date", "Receipt ID"], receiptRows, "Total Receipts", receiptsTotal);
      }

      // 3. Supplier Payments
      if (paymentsList.length > 0) {
        const paymentRows = paymentsList.map(p => [
          p.id.toString().slice(-8),
          formatShamsi(p.createdAt),
          p.sellerInfo?.fullname || p.paySeller?.fullname || "Unknown",
          parseFloat(p.amount).toLocaleString(),
        ]);
        addDetailSection(
          "Supplier Payments Details",
          ["Payment ID", "Date", "Seller", "Amount (AFN)"],
          paymentRows,
          "Total Payments",
          paymentsTotal
        );
      }

      // 4. Expenses
      if (expensesList.length > 0) {
        const expenseRows = expensesList.map(e => [
          e.id,
          formatShamsi(e.createdAt),
          e.expenseDepartment?.name || "N/A",
          e.by || "Unknown",
          e.purpose || "—",
          parseFloat(e.amount).toLocaleString(),
        ]);

        // Group expenses that have the same purpose
        const purposeGroups = {};
        expensesList.forEach((e) => {
          const raw = (e.purpose || "").trim();
          const key = raw ? raw.toLowerCase() : "—";
          if (!purposeGroups[key]) purposeGroups[key] = { purpose: raw || "—", count: 0, total: 0 };
          purposeGroups[key].count += 1;
          purposeGroups[key].total += parseFloat(e.amount || 0);
        });
        const purposeRows = Object.values(purposeGroups)
          .sort((a, b) => b.total - a.total)
          .map((g, i) => [i + 1, g.purpose, g.count, g.total.toLocaleString()]);

        addDetailSection(
          "Expenses Details",
          ["ID", "Date", "Department", "By", "Purpose", "Amount (AFN)"],
          expenseRows,
          "Total Expenses",
          expensesTotal,
          (startY) => {
            let y0 = startY;
            const pageHeight = doc.internal.pageSize.getHeight();
            if (y0 > pageHeight - 120) {
              doc.addPage();
              y0 = 40;
            }
            doc.setFontSize(12);
            doc.text("Expenses by Purpose (same purpose combined)", margin, y0, { align: "left" });
            autoTable(doc, {
              startY: y0 + 8,
              margin: { left: margin, right: margin },
              head: [["#", "Purpose", "Count", "Total (AFN)"]],
              body: purposeRows,
              foot: [["", "Total of all expenses", expensesList.length, expensesTotal.toLocaleString()]],
              showFoot: "lastPage",
              theme: "grid",
              styles: { font: "Vazirmatn", fontSize: 10, halign: "center", cellPadding: 6 },
              headStyles: { fillColor: [70, 130, 180], textColor: 255 },
              footStyles: { fillColor: [230, 236, 242], textColor: 20, fontStyle: "bold" },
            });
          }
        );
      }

      // 5. Salaries
      if (salariesList.length > 0) {
        const salaryRows = salariesList.map(s => [
          formatShamsi(s.createdAt || s.payment_date),
          parseFloat(s.receipt || s.paid_amount || 0).toLocaleString(),
          parseFloat(s.total || s.payable_amount || 0).toLocaleString(),
          s.Staff?.name || s.employee_name || s.staff?.name || "Unknown",
          s.month || moment(s.createdAt).format("jYYYY/jMM"),
        ]);
        addDetailSection("Salaries Details", ["Payment Date", "Paid Amount (AFN)", "Total Payable (AFN)", "Employee", "Month"], salaryRows, "Total Salaries Payable", salariesTotal);
      }

      // 6. Debts Created
      if (debtsList.length > 0) {
        const debtRows = debtsList.map(d => {
          const debtor = d.debtStaff?.name || d.debtNonStaff?.name || "-";
          return [
            d.id,
            debtor,
            d.purpose || "-",
            parseFloat(d.amount).toLocaleString(),
            parseFloat(d.remainingAmount).toLocaleString(),
            formatShamsi(d.createdAt),
            d.isActive ? "Active" : "Settled",
          ];
        });
        addDetailSection("Debts Created", ["ID", "Debtor", "Purpose", "Total (AFN)", "Remaining (AFN)", "Created At", "Status"], debtRows, "Total Debt Amount", debtsTotal);
      }

      // 7. Debt Payments Received
      if (debtPaymentsList.length > 0) {
        const paymentRows = debtPaymentsList.map(p => {
          const debtor = p.paymentDebt?.debtStaff?.name || p.paymentDebt?.debtNonStaff?.name || "-";
          return [
            p.id,
            debtor,
            p.paymentDebt?.purpose || "-",
            parseFloat(p.amount).toLocaleString(),
            formatShamsi(p.paymentDate || p.createdAt),
            p.description || "-",
            p.paymentDepartment?.name || "-",
          ];
        });
        addDetailSection("Debt Payments Received", ["ID", "Debtor", "Debt Purpose", "Amount (AFN)", "Payment Date", "Description", "Department"], paymentRows, "Total Debt Payments", debtPaymentsTotal);
      }

      // Page numbers
      const pageCount = doc.internal.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(9);
        doc.text(`${i} / ${pageCount}`, pageWidth - margin, pageHeight - 30, { align: "right" });
      }

      // Filename with Shamsi dates
      doc.save(`Combined_Report_${formatShamsiFilename(from)}_to_${formatShamsiFilename(to)}.pdf`);
    } catch (err) {
      console.error("Error generating combined report:", err);
      alert("Failed to generate report. Check console for details.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-4 bg-white rounded-lg shadow">
      <h2 className="text-lg sm:text-xl font-semibold text-gray-800">Combined Financial Report</h2>
      <p className="text-sm text-gray-600">
        Generate a single PDF with the year-end report (profit &amp; loss, balances, partners, company value) plus summary and detailed data for Benefits, Receipts, Supplier Payments, Expenses, Salaries, Debts, and Debt Payments.
        Only sections with data will be included.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Start Date */}
        <div className="space-y-1">
          <label className="text-sm font-medium text-gray-700">Start Date</label>
          <DatePicker
            value={fromDate}
            onChange={handleFromChange}
            calendar={persian}
            locale={persian_fa}
            calendarPosition="bottom-right"
            format="YYYY/MM/DD"
            editable={false}
            inputClass="w-full border p-2.5 rounded bg-white text-black cursor-pointer"
            placeholder="Select Start Date"
          />
        </div>

        {/* End Date */}
        <div className="space-y-1">
          <label className="text-sm font-medium text-gray-700">End Date</label>
          <DatePicker
            value={toDate}
            onChange={handleToChange}
            calendar={persian}
            locale={persian_fa}
            calendarPosition="bottom-right"
            format="YYYY/MM/DD"
            editable={false}
            inputClass="w-full border p-2.5 rounded bg-white text-black cursor-pointer"
            placeholder="Select End Date"
          />
        </div>
      </div>

      <button
        onClick={handleDownload}
        disabled={loading || !from || !to}
        className="bg-primary text-white px-6 py-2 rounded disabled:bg-gray-400 w-full sm:w-auto"
      >
        {loading ? "Generating PDF..." : "Download Combined Report"}
      </button>
    </div>
  );
};

export default CombinedReport;