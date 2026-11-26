// QuotationsList.jsx
// Lists customer quotations (price offers). A quotation can be edited,
// rejected/reopened, printed as PDF, or converted into a real invoice
// (which then goes through the normal sale procedure).
import React, { useEffect, useState } from "react";
import axios from "axios";
import moment from "moment-jalaali";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import Pagination from "../../pagination/Pagination.jsx";
import VazirmatnTTF from "../../../../../public/ttf/Vazirmatn.js";

const BASE_URL = import.meta.env.VITE_BASE_URL;

moment.loadPersian({ usePersianDigits: false, dialect: "persian-modern" });

const formatShamsi = (date) => {
  if (!date) return "—";
  try {
    return moment(date).format("jYYYY/jMM/jDD");
  } catch {
    return "—";
  }
};

const money = (v) => {
  const n = parseFloat(v);
  return isNaN(n) ? "0" : n.toLocaleString(undefined, { maximumFractionDigits: 2 });
};

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-800",
  converted: "bg-green-100 text-green-800",
  rejected: "bg-gray-200 text-gray-700",
};

const STATUS_LABELS = {
  pending: "Pending",
  converted: "Converted to invoice",
  rejected: "Rejected",
};

const customerLabel = (q) => q.quotationCustomer?.fullname || q.customerName || "—";

const isExpired = (q) =>
  q.status === "pending" && q.validUntil && moment(q.validUntil).endOf("day").isBefore(moment());

/* ---------------- PDF ---------------- */
const downloadQuotationPDF = (q) => {
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  doc.addFileToVFS("Vazirmatn.ttf", VazirmatnTTF);
  doc.addFont("Vazirmatn.ttf", "Vazirmatn", "normal");
  doc.setFont("Vazirmatn");
  const W = doc.internal.pageSize.getWidth();

  doc.setFontSize(18);
  doc.text("QUOTATION", 40, 45);
  doc.setFontSize(16);
  doc.text(`#${q.quoteNumber}`, W - 40, 45, { align: "right" });
  doc.setFontSize(10);
  let y = 70;
  doc.text(`Date: ${formatShamsi(q.date || q.createdAt)}`, W - 40, y, { align: "right" });
  if (q.validUntil) {
    y += 15;
    doc.text(`Valid until: ${formatShamsi(q.validUntil)}`, W - 40, y, { align: "right" });
  }
  y += 15;
  doc.text(`Customer: ${customerLabel(q)}`, W - 40, y, { align: "right" });
  if (q.quotationCustomer?.phoneNumber) {
    y += 15;
    doc.text(`Phone: ${q.quotationCustomer.phoneNumber}`, W - 40, y, { align: "right" });
  }
  if (q.notes) {
    y += 15;
    doc.text(`Notes: ${q.notes}`, W - 40, y, { align: "right" });
  }

  autoTable(doc, {
    startY: y + 20,
    head: [["Code #", "Product", "Quantity", "Unit Price", "Discount %", "Total"]],
    body: (q.items || []).map((i) => [
      i.code_number ?? "-",
      i.name || "-",
      i.amount,
      money(i.unit_price),
      `${parseFloat(i.discount_percent || 0).toFixed(2)}%`,
      money(i.discounted_total),
    ]),
    theme: "grid",
    styles: { font: "Vazirmatn", fontSize: 9, halign: "center", valign: "middle" },
    headStyles: { fillColor: [220, 220, 220], textColor: 20, fontStyle: "normal" },
    margin: { left: 30, right: 30 },
  });

  let fy = doc.lastAutoTable.finalY + 25;
  doc.setFontSize(12);
  doc.text(`Total: ${money(q.totalAmount)} ؋`, W - 40, fy, { align: "right" });
  fy += 30;
  doc.setFontSize(9);
  doc.text(
    "This is a price quotation, not an invoice. Prices and availability are subject to confirmation.",
    40,
    fy
  );
  doc.save(`Quotation_${q.quoteNumber}.pdf`);
};

/* ---------------- Component ---------------- */
const QuotationsList = ({ onEditQuotation, onConvertQuotation, activeQuotationId }) => {
  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [selected, setSelected] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const fetchQuotations = async (p = page) => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${BASE_URL}/quotation`, {
        params: { page: p, limit: 20, status: statusFilter, search: search || undefined },
      });
      setQuotations(res.data.quotations || []);
      setTotalPages(res.data.pagination?.totalPages || 1);
      setTotalItems(res.data.pagination?.totalItems || 0);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuotations(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, statusFilter]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    fetchQuotations(1);
  };

  const openDetails = async (id) => {
    try {
      const res = await axios.get(`${BASE_URL}/quotation/${id}`);
      setSelected(res.data.quotation);
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    }
  };

  const downloadPDF = async (id) => {
    try {
      const res = await axios.get(`${BASE_URL}/quotation/${id}`);
      downloadQuotationPDF(res.data.quotation);
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    }
  };

  const setStatus = async (q, status) => {
    const verb = status === "rejected" ? "reject" : "reopen";
    if (!window.confirm(`Do you want to ${verb} quotation ${q.quoteNumber}?`)) return;
    setBusyId(q.id);
    try {
      await axios.patch(`${BASE_URL}/quotation/${q.id}/status`, { status });
      fetchQuotations(page);
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (q) => {
    if (!window.confirm(`Delete quotation ${q.quoteNumber}? This cannot be undone.`)) return;
    setBusyId(q.id);
    try {
      await axios.delete(`${BASE_URL}/quotation/${q.id}`);
      fetchQuotations(page);
    } catch (err) {
      alert(err.response?.data?.message || err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <h1 className="text-2xl font-bold">Quotations</h1>
        <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border-gray-300 text-sm"
            >
              <option value="pending">Pending</option>
              <option value="converted">Converted</option>
              <option value="rejected">Rejected</option>
              <option value="all">All</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Search</label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Quote # or customer"
              className="rounded-md border-gray-300 text-sm w-48"
            />
          </div>
          <button type="submit" className="px-4 py-2 bg-cyan-600 text-white text-sm rounded-md hover:bg-cyan-700">
            Search
          </button>
        </form>
      </div>

      {error && <div className="p-3 mb-4 text-red-700 bg-red-50 rounded">Error: {error}</div>}

      {loading ? (
        <div className="p-6 text-center text-gray-500">Loading quotations...</div>
      ) : quotations.length === 0 ? (
        <p className="text-gray-500 text-center py-8">No quotations found.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="min-w-full border">
              <thead className="bg-gray-100">
                <tr>
                  <th className="px-4 py-2 text-left">Quote #</th>
                  <th className="px-4 py-2 text-left">Customer</th>
                  <th className="px-4 py-2 text-left">Date</th>
                  <th className="px-4 py-2 text-left">Valid Until</th>
                  <th className="px-4 py-2 text-right">Total</th>
                  <th className="px-4 py-2 text-left">Status</th>
                  <th className="px-4 py-2 text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {quotations.map((q) => {
                  const expired = isExpired(q);
                  const busy = busyId === q.id;
                  return (
                    <tr
                      key={q.id}
                      className={`border-t ${activeQuotationId === q.id ? "bg-amber-50" : "hover:bg-gray-50"}`}
                    >
                      <td className="px-4 py-2 font-mono">{q.quoteNumber}</td>
                      <td className="px-4 py-2">
                        {customerLabel(q)}
                        {!q.customerId && q.status !== "converted" && (
                          <span className="ml-1 text-[10px] text-gray-500">(new)</span>
                        )}
                      </td>
                      <td className="px-4 py-2">{formatShamsi(q.date || q.createdAt)}</td>
                      <td className={`px-4 py-2 ${expired ? "text-red-600" : ""}`}>
                        {formatShamsi(q.validUntil)}
                        {expired && <span className="block text-[10px]">expired</span>}
                      </td>
                      <td className="px-4 py-2 text-right">{money(q.totalAmount)}</td>
                      <td className="px-4 py-2">
                        <span className={`px-2 py-1 rounded text-xs font-medium ${STATUS_STYLES[q.status] || ""}`}>
                          {STATUS_LABELS[q.status] || q.status}
                        </span>
                        {q.status === "converted" && q.quotationBill && (
                          <span className="block text-xs text-gray-500 mt-1 font-mono">
                            → {q.quotationBill.billNumber}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-sm">
                          <button onClick={() => openDetails(q.id)} className="text-blue-600 hover:text-blue-800">
                            View
                          </button>
                          <button onClick={() => downloadPDF(q.id)} className="text-cyan-700 hover:text-cyan-900">
                            PDF
                          </button>
                          {q.status === "pending" && (
                            <button
                              onClick={() => onConvertQuotation(q.id)}
                              disabled={busy}
                              className="font-semibold text-green-700 hover:text-green-900"
                            >
                              Convert to Invoice
                            </button>
                          )}
                          {q.status !== "converted" && (
                            <button
                              onClick={() => onEditQuotation(q.id)}
                              disabled={busy}
                              className="text-amber-600 hover:text-amber-800"
                            >
                              Edit
                            </button>
                          )}
                          {q.status === "pending" && (
                            <button
                              onClick={() => setStatus(q, "rejected")}
                              disabled={busy}
                              className="text-gray-600 hover:text-gray-800"
                            >
                              Reject
                            </button>
                          )}
                          {q.status === "rejected" && (
                            <button
                              onClick={() => setStatus(q, "pending")}
                              disabled={busy}
                              className="text-gray-600 hover:text-gray-800"
                            >
                              Reopen
                            </button>
                          )}
                          {q.status !== "converted" && (
                            <button onClick={() => remove(q)} disabled={busy} className="text-red-600 hover:text-red-800">
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <Pagination currentPage={page} totalPages={totalPages} onPageChange={(p) => p >= 1 && p <= totalPages && setPage(p)} />
          )}
          <p className="text-sm text-gray-500 mt-3">{totalItems} quotation(s)</p>
        </>
      )}

      {/* Detail modal */}
      {selected && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 max-w-3xl w-full max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-bold">Quotation {selected.quoteNumber}</h2>
              <button onClick={() => setSelected(null)} className="text-gray-500 hover:text-gray-700">
                ✕
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4 text-sm">
              <p><strong>Customer:</strong> {customerLabel(selected)}</p>
              <p><strong>Date:</strong> {formatShamsi(selected.date || selected.createdAt)}</p>
              <p><strong>Valid until:</strong> {formatShamsi(selected.validUntil)}</p>
              <p>
                <strong>Status:</strong>{" "}
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_STYLES[selected.status] || ""}`}>
                  {STATUS_LABELS[selected.status] || selected.status}
                </span>
                {selected.quotationBill && (
                  <span className="ml-2 font-mono text-xs">→ {selected.quotationBill.billNumber}</span>
                )}
              </p>
              {selected.notes && <p className="sm:col-span-2"><strong>Notes:</strong> {selected.notes}</p>}
            </div>
            <table className="min-w-full border text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-1 text-left">Code #</th>
                  <th className="px-3 py-1 text-left">Product</th>
                  <th className="px-3 py-1 text-right">Qty</th>
                  <th className="px-3 py-1 text-right">Unit Price</th>
                  <th className="px-3 py-1 text-right">Disc %</th>
                  <th className="px-3 py-1 text-right">Total</th>
                  {selected.status === "pending" && <th className="px-3 py-1 text-right">In stock now</th>}
                </tr>
              </thead>
              <tbody>
                {(selected.items || []).map((i, idx) => (
                  <tr key={idx} className="border-t">
                    <td className="px-3 py-1">{i.code_number ?? "-"}</td>
                    <td className="px-3 py-1">{i.name}</td>
                    <td className="px-3 py-1 text-right">{i.amount}</td>
                    <td className="px-3 py-1 text-right">{money(i.unit_price)}</td>
                    <td className="px-3 py-1 text-right">{parseFloat(i.discount_percent || 0).toFixed(2)}%</td>
                    <td className="px-3 py-1 text-right">{money(i.discounted_total)}</td>
                    {selected.status === "pending" && (
                      <td className={`px-3 py-1 text-right ${i.inStock ? "text-green-700" : "text-red-600 font-medium"}`}>
                        {i.currentStock ?? "—"}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t font-bold">
                  <td colSpan="5" className="px-3 py-2 text-right">Total</td>
                  <td className="px-3 py-2 text-right">{money(selected.totalAmount)}</td>
                  {selected.status === "pending" && <td></td>}
                </tr>
              </tfoot>
            </table>
            {selected.status === "pending" && !selected.allInStock && (
              <p className="mt-3 text-sm text-red-600">
                Some items don't have enough stock right now. You'll need to adjust them before converting.
              </p>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-3">
              <button
                onClick={() => downloadQuotationPDF(selected)}
                className="px-4 py-2 bg-cyan-800 text-white rounded hover:bg-cyan-700"
              >
                PDF
              </button>
              {selected.status === "pending" && (
                <button
                  onClick={() => {
                    const id = selected.id;
                    setSelected(null);
                    onConvertQuotation(id);
                  }}
                  className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700"
                >
                  Convert to Invoice
                </button>
              )}
              <button onClick={() => setSelected(null)} className="px-4 py-2 bg-gray-200 rounded hover:bg-gray-300">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuotationsList;
