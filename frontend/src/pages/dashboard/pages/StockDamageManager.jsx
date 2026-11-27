// components/StockDamageManager.jsx
// Record damaged items of an existing stock product.
// The damaged items' value is moved onto the remaining items of the same product:
//   4 items × 100 = 400  →  damage 2  →  2 items × 200 = 400
import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import moment from "moment-jalaali";
import { useSelector } from "react-redux";
import { AlertTriangle, Search, X, Undo2, PackageX, ArrowRight } from "lucide-react";
import Pagination from "../pagination/Pagination.jsx";

const BASE_URL = import.meta.env.VITE_BASE_URL;
moment.loadPersian({ usePersianDigits: false, dialect: "persian-modern" });

const money = (n) =>
  new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Number(n || 0)
  );
const shamsi = (d) => (d ? moment(d).format("jYYYY/jMM/jDD") : "—");
const todayISO = () => new Date().toISOString().slice(0, 10);

export default function StockDamageManager() {
  const { currentUser } = useSelector((s) => s.user);
  const isAdmin = currentUser?.role === "admin";

  /* ---------- product picker ---------- */
  const [productQuery, setProductQuery] = useState("");
  const [productOptions, setProductOptions] = useState([]);
  const [showOptions, setShowOptions] = useState(false);
  const [product, setProduct] = useState(null);
  const pickerRef = useRef(null);

  /* ---------- form ---------- */
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(todayISO());
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { type, text }

  /* ---------- list ---------- */
  const [records, setRecords] = useState([]);
  const [totals, setTotals] = useState({ amount: 0, value: 0 });
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [revertingId, setRevertingId] = useState(null);

  /* search products (debounced) */
  useEffect(() => {
    if (product && productQuery === product.name) return;
    const t = setTimeout(async () => {
      try {
        const res = await axios.get(`${BASE_URL}/stockExist`, {
          params: { page: 1, limit: 15, ...(productQuery ? { search: productQuery } : {}) },
        });
        setProductOptions(res.data?.data || []);
      } catch {
        setProductOptions([]);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [productQuery]);

  /* close dropdown on outside click */
  useEffect(() => {
    const onDoc = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) setShowOptions(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const fetchRecords = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${BASE_URL}/stockDamage`, {
        params: { page, limit: 20, ...(search ? { search } : {}) },
      });
      setRecords(res.data?.data || []);
      setTotals(res.data?.totals || { amount: 0, value: 0 });
      setTotalPages(res.data?.pagination?.totalPages || 1);
    } catch (err) {
      console.error(err);
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(fetchRecords, search ? 300 : 0);
    return () => clearTimeout(t);
  }, [page, search]);

  /* ---------- preview ---------- */
  const curAmt = Number(product?.amount) || 0;
  const curUnit = Number(product?.unit_price) || 0;
  const dmg = parseInt(amount, 10) || 0;
  const validQty = product && dmg > 0 && dmg <= curAmt;
  const afterAmt = curAmt - dmg;
  const afterUnit = afterAmt > 0 ? (curAmt * curUnit) / afterAmt : curUnit;

  const pickProduct = (p) => {
    setProduct(p);
    setProductQuery(p.name || `#${p.id}`);
    setShowOptions(false);
  };

  const clearProduct = () => {
    setProduct(null);
    setProductQuery("");
    setAmount("");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);
    if (!product) return setMessage({ type: "error", text: "Please select a product." });
    if (!validQty)
      return setMessage({
        type: "error",
        text: `Damaged quantity must be between 1 and ${curAmt}.`,
      });
    if (
      afterAmt === 0 &&
      !window.confirm(
        "All items of this product will be marked as damaged. Nothing remains to carry the value, so it is recorded as a loss. Continue?"
      )
    )
      return;

    setSaving(true);
    try {
      const res = await axios.post(`${BASE_URL}/stockDamage`, {
        existId: product.id,
        amount: dmg,
        reason: reason.trim() || null,
        date,
      });
      const s = res.data?.stock;
      setMessage({
        type: "success",
        text: `Recorded ${dmg} damaged "${product.name}". Stock is now ${s?.amount} × ${money(
          s?.unit_price
        )}.`,
      });
      setAmount("");
      setReason("");
      setDate(todayISO());
      // refresh the selected product with new numbers
      if (s) setProduct((p) => ({ ...p, amount: s.amount, unit_price: s.unit_price }));
      setPage(1);
      fetchRecords();
    } catch (err) {
      setMessage({
        type: "error",
        text: err?.response?.data?.message || "Failed to record damage.",
      });
    } finally {
      setSaving(false);
    }
  };

  const revert = async (r) => {
    if (
      !window.confirm(
        `Remove this damage record?\n\n${r.amount} item(s) of "${
          r.damageStockExist?.name || "product"
        }" will be put back in stock and the unit price recalculated.`
      )
    )
      return;
    setRevertingId(r.id);
    try {
      await axios.delete(`${BASE_URL}/stockDamage/${r.id}`);
      if (product && product.id === r.existId) clearProduct();
      fetchRecords();
    } catch (err) {
      alert(err?.response?.data?.message || "Failed to remove damage record");
    } finally {
      setRevertingId(null);
    }
  };

  return (
    <div className="bg-white py-8 px-4 md:px-6">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold mb-2">Damaged Products</h1>
        <p className="text-secondary text-sm">
          Damaged items are removed from stock and their cost is added to the remaining items of
          the same product.
        </p>
      </div>

      {/* ---------------- Form ---------------- */}
      <div className="bg-white rounded-lg shadow-lg p-6 border border-gray-200 mb-8">
        <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-200">
          <div className="p-2 bg-red-100 rounded-lg">
            <PackageX size={24} className="text-red-600" />
          </div>
          <h2 className="text-xl font-bold">Record Damage</h2>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Product picker */}
            <div className="lg:col-span-2 relative" ref={pickerRef}>
              <label className="block text-sm font-medium text-secondary mb-2">Product *</label>
              <div className="relative">
                <input
                  type="text"
                  value={productQuery}
                  onChange={(e) => {
                    setProductQuery(e.target.value);
                    setProduct(null);
                    setShowOptions(true);
                  }}
                  onFocus={() => setShowOptions(true)}
                  placeholder="Search product by name or code..."
                  className="w-full pl-10 pr-8 py-3 border border-gray-300 rounded-md focus:ring-1 focus:ring-primary focus:border-primary outline-none bg-gray-50"
                />
                <Search className="absolute left-3 top-3.5 h-4 w-4 text-gray-400" />
                {productQuery && (
                  <button
                    type="button"
                    onClick={clearProduct}
                    className="absolute right-3 top-3.5 text-gray-400 hover:text-gray-600"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              {showOptions && !product && (
                <div className="absolute z-20 mt-1 w-full max-h-64 overflow-auto bg-white border border-gray-200 rounded-md shadow-lg">
                  {productOptions.length === 0 ? (
                    <div className="px-4 py-3 text-sm text-gray-500">No products found</div>
                  ) : (
                    productOptions.map((p) => (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => pickProduct(p)}
                        disabled={!(Number(p.amount) > 0)}
                        className="w-full text-left px-4 py-2 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed flex justify-between gap-3 text-sm"
                      >
                        <span className="font-medium truncate">
                          {p.name || `#${p.id}`}
                          {p.stockExistDepartment?.name && (
                            <span className="text-gray-400 font-normal">
                              {" "}
                              · {p.stockExistDepartment.name}
                            </span>
                          )}
                        </span>
                        <span className="text-gray-500 whitespace-nowrap">
                          {p.amount ?? 0} × {money(p.unit_price)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-secondary mb-2">
                Damaged Quantity *
              </label>
              <input
                type="number"
                min="1"
                step="1"
                max={product ? curAmt : undefined}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={!product}
                className="w-full px-4 py-3 border border-gray-300 rounded-md focus:ring-1 focus:ring-primary focus:border-primary outline-none bg-gray-50 disabled:opacity-60"
                placeholder={product ? `1 – ${curAmt}` : "Select product first"}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-secondary mb-2">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-md focus:ring-1 focus:ring-primary focus:border-primary outline-none bg-gray-50"
              />
            </div>

            <div className="md:col-span-2 lg:col-span-4">
              <label className="block text-sm font-medium text-secondary mb-2">
                Reason / Notes
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. cracked sidewall, water damage..."
                className="w-full px-4 py-3 border border-gray-300 rounded-md focus:ring-1 focus:ring-primary focus:border-primary outline-none bg-gray-50"
              />
            </div>
          </div>

          {/* Preview */}
          {product && (
            <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-4 items-center">
                <div>
                  <div className="text-xs uppercase text-gray-500 mb-1">Current stock</div>
                  <div className="text-lg font-semibold">
                    {curAmt} × {money(curUnit)}
                  </div>
                  <div className="text-xs text-gray-500">Value: {money(curAmt * curUnit)}</div>
                </div>
                <ArrowRight className="hidden md:block text-gray-400" />
                <div>
                  <div className="text-xs uppercase text-gray-500 mb-1">After damage</div>
                  {validQty ? (
                    <>
                      <div className="text-lg font-semibold">
                        {afterAmt} × <span className="text-red-600">{money(afterUnit)}</span>
                      </div>
                      <div className="text-xs text-gray-500">
                        {afterAmt > 0
                          ? `Value: ${money(afterAmt * afterUnit)} (unit price +${money(
                              afterUnit - curUnit
                            )})`
                          : `Loss: ${money(curAmt * curUnit)} — no items left`}
                      </div>
                    </>
                  ) : (
                    <div className="text-sm text-gray-400">
                      {dmg > curAmt
                        ? `Only ${curAmt} in stock`
                        : "Enter the damaged quantity"}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {message && (
            <div
              className={`rounded-lg px-4 py-3 text-sm border ${
                message.type === "success"
                  ? "bg-green-50 border-green-200 text-green-700"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              {message.text}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !validQty}
            className="bg-red-600 px-6 py-3 text-white rounded-xl font-semibold hover:bg-red-700 transition-all shadow-lg flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <AlertTriangle size={18} />
            {saving ? "Saving..." : "Record Damage"}
          </button>
        </form>
      </div>

      {/* ---------------- List ---------------- */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
        <div>
          <h2 className="text-xl font-bold">Damage History</h2>
          <p className="text-xs text-gray-500">
            Total damaged: {totals.amount} item(s) · Value moved to remaining stock:{" "}
            {money(totals.value)}
          </p>
        </div>
        <div className="relative">
          <input
            type="text"
            placeholder="Search product..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="pl-10 pr-8 py-2 border border-gray-300 rounded-lg focus:ring-1 focus:ring-primary focus:border-primary outline-none"
          />
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
        </div>
      </div>

      <div className="overflow-x-auto border border-gray-200 rounded-lg">
        <table className="w-full min-w-[900px]">
          <thead className="bg-primary">
            <tr>
              {[
                "Date",
                "Product",
                "Department",
                "Damaged",
                "Stock (before → after)",
                "Unit price (before → after)",
                "Value",
                "Reason",
                "",
              ].map((h, i) => (
                <th key={i} className="px-4 py-3 text-left text-sm font-semibold text-secondary">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {loading ? (
              <tr>
                <td colSpan={9} className="py-10 text-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
                </td>
              </tr>
            ) : records.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-sm text-gray-500">
                  No damage records yet
                </td>
              </tr>
            ) : (
              records.map((r) => (
                <tr key={r.id} className="hover:bg-gray-50 text-sm">
                  <td className="px-4 py-3 whitespace-nowrap">{shamsi(r.date || r.createdAt)}</td>
                  <td className="px-4 py-3 font-medium">
                    {r.damageStockExist?.name || `#${r.existId}`}
                  </td>
                  <td className="px-4 py-3">{r.damageDepartment?.name || "—"}</td>
                  <td className="px-4 py-3 font-semibold text-red-600">{r.amount}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {r.amount_before} → {r.amount_after}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {money(r.unit_price_before)} →{" "}
                    <span className="font-semibold">{money(r.unit_price_after)}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{money(r.damage_value)}</td>
                  <td className="px-4 py-3 text-gray-600 max-w-[220px] truncate" title={r.reason || ""}>
                    {r.reason || "—"}
                  </td>
                  <td className="px-4 py-3">
                    {isAdmin && (
                      <button
                        onClick={() => revert(r)}
                        disabled={revertingId === r.id}
                        className="text-gray-600 hover:text-red-700 flex items-center gap-1 disabled:opacity-50"
                        title="Remove record and put items back in stock"
                      >
                        <Undo2 size={16} /> Undo
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
    </div>
  );
}
