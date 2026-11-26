// SellManager.jsx
import React, { useState, useEffect } from "react";
import axios from "axios";
import BillsList from "../BillsList";
import SellForm from "./SellForm";
import QuotationsList from "./QuotationsList";

const BASE_URL = import.meta.env.VITE_BASE_URL;

const SellManager = () => {
  // --- State ---
  const [customers, setCustomers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [allProducts, setAllProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [billsKey, setBillsKey] = useState(0);

  // Form state
  const [customerType, setCustomerType] = useState("existing");
  const [customerId, setCustomerId] = useState("");
  const [newCustomerName, setNewCustomerName] = useState("");
  const [items, setItems] = useState([
    {
      id: Date.now(),
      departmentId: "",
      productId: "",
      productName: "",
      amount: "",
      unitPrice: "",
      discountPercent: 0,
      discountedTotal: 0,
      total: 0,
    },
  ]);
  const [receipt, setReceipt] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState({ type: "", text: "" });

  // Edit mode
  const [isEditMode, setIsEditMode] = useState(false);
  const [editingBillId, setEditingBillId] = useState(null);

  // Quotation mode
  // docMode: "invoice" → real sale, "quotation" → price offer only (no stock / money changes)
  const [docMode, setDocMode] = useState("invoice");
  const [editingQuotation, setEditingQuotation] = useState(null);     // quotation being edited
  const [convertingQuotation, setConvertingQuotation] = useState(null); // quotation being turned into an invoice
  const [validUntil, setValidUntil] = useState("");
  const [listTab, setListTab] = useState("invoices");
  const [quotationsKey, setQuotationsKey] = useState(0);
  const isQuotationMode = docMode === "quotation";
  const formTopRef = React.useRef(null);
  const scrollToForm = () => formTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  // Helper
  const toInt = (val) => Math.round(parseFloat(val) || 0);

  // Derived totals
  const overallTotal = items.reduce((sum, item) => sum + (item.discountedTotal || 0), 0);
  const remaind = receipt ? overallTotal - parseFloat(receipt) : overallTotal;

  // --- Load bill for editing ---
  const loadBillForEdit = async (billId) => {
    setSubmitting(false);
    setSubmitMessage({ type: "", text: "" });
    try {
      const res = await axios.get(`${BASE_URL}/Bill/bills/${billId}`);
      if (!res.data.success) throw new Error("Failed to load bill");
      const { bill, sells } = res.data;

      // Customer
      setCustomerType("existing");
      setCustomerId(bill.customerId?.toString() || "");

      // Receipt and notes
      setReceipt(bill.paidAmount?.toString() || "0");
      setNotes(bill.notes || "");

      // Map sells – ensure numeric types for dropdowns
      const mappedItems = sells.map((sell, index) => {
        // Find the product to grab its details safely
        const matchedProduct = allProducts.find(p => p.id === Number(sell.exist));

        return {
          id: Date.now() + index,
          departmentId: sell.departmentId != null ? Number(sell.departmentId) : null,
          productId: sell.exist != null ? Number(sell.exist) : null,
          productName: matchedProduct?.name || sell.sellStockExist?.name || "",
          
          // ADDED: Map the code number from the matched product or the sell record itself
          codeNumber: matchedProduct?.code_number != null 
            ? String(matchedProduct.code_number) 
            : (sell.sellStockExist?.code_number != null ? String(sell.sellStockExist.code_number) : ""),

          amount: sell.amount,
          unitPrice: parseFloat(sell.unit_price),
          discountPercent: parseFloat(sell.discount_percent) || 0,
          total: parseFloat(sell.amount) * parseFloat(sell.unit_price),
          discountedTotal: parseFloat(sell.total) || 0,
        };
      });

      setItems(mappedItems.length ? mappedItems : [{
        id: Date.now(),
        departmentId: null,
        productId: null,
        productName: "",
        codeNumber: "", // Added empty default for new blank row
        amount: "",
        unitPrice: "",
        discountPercent: 0,
        discountedTotal: 0,
        total: 0,
      }]);

      setEditingQuotation(null);
      setConvertingQuotation(null);
      setDocMode("invoice");
      setEditingBillId(billId);
      setIsEditMode(true);
      scrollToForm();
    } catch (err) {
      setSubmitMessage({ type: "error", text: err.message });
    }
  };

  const cancelEdit = () => {
    setIsEditMode(false);
    setEditingBillId(null);
    setEditingQuotation(null);
    setConvertingQuotation(null);
    resetForm();
    setSubmitMessage({ type: "", text: "" });
  };

  // --- Load a quotation into the form (purpose: "edit" | "convert") ---
  const loadQuotation = async (quotationId, purpose) => {
    setSubmitting(false);
    setSubmitMessage({ type: "", text: "" });
    try {
      const res = await axios.get(`${BASE_URL}/quotation/${quotationId}`);
      const q = res.data.quotation;
      if (!q) throw new Error("Quotation not found");
      if (q.status === "converted") throw new Error(`Quotation ${q.quoteNumber} was already converted`);

      if (q.customerId) {
        setCustomerType("existing");
        setCustomerId(String(q.customerId));
        setNewCustomerName("");
      } else {
        setCustomerType("new");
        setCustomerId("");
        setNewCustomerName(q.customerName || "");
      }
      setNotes(q.notes || "");
      setReceipt("");
      setValidUntil(q.validUntil || "");

      const base = Date.now();
      const mapped = (q.items || []).map((it, index) => {
        const product = allProducts.find((p) => p.id === Number(it.existId));
        const amount = parseFloat(it.amount) || 0;
        const unitPrice = toInt(it.unit_price);
        const discountPercent = parseFloat(it.discount_percent) || 0;
        const rawTotal = amount * unitPrice;
        return {
          id: base + index,
          departmentId: product?.departmentId ?? (it.departmentId != null ? Number(it.departmentId) : null),
          productId: Number(it.existId),
          productName: product?.name || it.name || "",
          codeNumber: (product?.code_number ?? it.code_number) != null ? String(product?.code_number ?? it.code_number) : "",
          amount: it.amount,
          unitPrice,
          discountPercent,
          total: rawTotal,
          discountedTotal: rawTotal - Math.round(rawTotal * (discountPercent / 100)),
        };
      });
      setItems(mapped.length ? mapped : [{
        id: base, departmentId: "", productId: "", productName: "", amount: "",
        unitPrice: "", discountPercent: 0, discountedTotal: 0, total: 0,
      }]);

      setIsEditMode(false);
      setEditingBillId(null);
      if (purpose === "convert") {
        setEditingQuotation(null);
        setConvertingQuotation(q);
        setDocMode("invoice");
        if (!q.allInStock) {
          setSubmitMessage({
            type: "error",
            text: "Some items don't have enough stock right now (highlighted in red). Adjust them before converting.",
          });
        }
      } else {
        setConvertingQuotation(null);
        setEditingQuotation(q);
        setDocMode("quotation");
      }
      scrollToForm();
    } catch (err) {
      setSubmitMessage({ type: "error", text: err.response?.data?.message || err.message });
      scrollToForm();
    }
  };

  // Switch between "New Sale" and "New Quotation" (only when not editing)
  const switchDocMode = (mode) => {
    if (mode === docMode) return;
    setDocMode(mode);
    setReceipt("");
    setSubmitMessage({ type: "", text: "" });
    if (mode === "invoice") setValidUntil("");
  };

  // --- Data fetching ---
  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        setLoading(true);
        const [customersRes, departmentsRes, productsRes] = await Promise.all([
          axios.get(`${BASE_URL}/customer/active`),
          axios.get(`${BASE_URL}/department`),
          axios.get(`${BASE_URL}/stockExist?limit=1000`),
        ]);

        setCustomers(customersRes.data.customers || customersRes.data.data || []);
        const depts = departmentsRes.data.data || departmentsRes.data.departments || departmentsRes.data;
        setDepartments(Array.isArray(depts) ? depts : []);

        let productsData = [];
        if (productsRes.data.success) {
          productsData = Array.isArray(productsRes.data.data) ? productsRes.data.data : [];
        } else {
          throw new Error(productsRes.data.message || "Failed to fetch products");
        }
        setAllProducts(productsData);
      } catch (err) {
        setError(err.response?.data?.message || err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchInitialData();
  }, []);

  // --- Item management ---
  const addItem = () => {
    setItems(prev => [
      ...prev,
      {
        id: Date.now(),
        departmentId: "",
        productId: "",
        productName: "",
        amount: "",
        unitPrice: "",
        discountPercent: 0,
        discountedTotal: 0,
        total: 0,
      },
    ]);
  };

  const removeItem = (id) => {
    if (items.length === 1) {
      setSubmitMessage({ type: "error", text: "At least one product is required" });
      return;
    }
    setItems(prev => prev.filter(item => item.id !== id));
  };

  const updateItem = (id, field, value) => {
    setItems(prev =>
      prev.map(item => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: value };
        const amount = parseFloat(updated.amount) || 0;
        const unitPrice = toInt(updated.unitPrice);
        const discountPercent = parseFloat(updated.discountPercent) || 0;

        const rawTotal = amount * unitPrice;
        const discountAmount = Math.round(rawTotal * (discountPercent / 100));
        const discountedTotal = rawTotal - discountAmount;

        updated.total = rawTotal;
        updated.discountedTotal = discountedTotal;

        if (field === "departmentId") {
          updated.productId = "";
          updated.productName = "";
          updated.amount = "";
          updated.unitPrice = "";
          updated.discountPercent = 0;
          updated.total = 0;
          updated.discountedTotal = 0;
        }

        return updated;
      })
    );
  };

  const applyGlobalDiscount = (percent) => {
    setItems(prev =>
      prev.map(item => {
        const amount = parseFloat(item.amount) || 0;
        const unitPrice = toInt(item.unitPrice);
        const rawTotal = amount * unitPrice;
        const discountAmount = Math.round(rawTotal * (percent / 100));
        const discountedTotal = rawTotal - discountAmount;
        return {
          ...item,
          discountPercent: percent,
          total: rawTotal,
          discountedTotal: discountedTotal,
        };
      })
    );
  };

  const applyGlobalDiscountAmount = (totalDiscountAmount) => {
    const totalRaw = items.reduce((sum, item) => sum + (parseFloat(item.amount) * toInt(item.unitPrice) || 0), 0);
    // ALLOW NEGATIVE: We remove the totalRaw <= 0 restriction and Math.max(0, ...)
    if (totalRaw === 0) return; 
    
    const targetTotal = totalRaw - totalDiscountAmount;
    const effectivePercent = ((totalRaw - targetTotal) / totalRaw) * 100;
    
    setItems(prev =>
      prev.map(item => {
        const amount = parseFloat(item.amount) || 0;
        const unitPrice = toInt(item.unitPrice);
        const rawTotal = amount * unitPrice;
        const discountAmount = Math.round(rawTotal * (effectivePercent / 100));
        const discountedTotal = rawTotal - discountAmount;
        return {
          ...item,
          discountPercent: effectivePercent,
          total: rawTotal,
          discountedTotal: discountedTotal,
        };
      })
    );
  };

  // --- Validation ---
  const validateCustomer = () => {
    if (customerType === "existing" && !customerId) {
      setSubmitMessage({ type: "error", text: "Please select an existing customer" });
      return false;
    }
    if (customerType === "new" && (!newCustomerName || newCustomerName.trim() === "")) {
      setSubmitMessage({ type: "error", text: "Please enter the new customer's name" });
      return false;
    }
    return true;
  };

  const validateItems = () => {
    for (const item of items) {
      if (!item.departmentId) {
        setSubmitMessage({ type: "error", text: "Each item must have a department selected" });
        return false;
      }
      if (!item.productId) {
        setSubmitMessage({ type: "error", text: "Each item must have a product selected" });
        return false;
      }
      // ALLOW NEGATIVE: Removed the <= 0 checks
      if (item.amount === "" || isNaN(parseFloat(item.amount))) {
        setSubmitMessage({ type: "error", text: "Each item must have a valid quantity" });
        return false;
      }
      if (item.unitPrice === "" || isNaN(parseFloat(item.unitPrice))) {
        setSubmitMessage({ type: "error", text: "Each item must have a valid unit price" });
        return false;
      }
      
      const discount = parseFloat(item.discountPercent) || 0;
      // ALLOW NEGATIVE: Changed bounds check from < 0 or > 100 to just disallow > 100 if you still want to prevent massive markdowns, 
      // but since negative makes it a markup, we'll just check for valid number. (I'll allow anything).
      if (isNaN(discount)) {
        setSubmitMessage({ type: "error", text: "Discount % must be a valid number" });
        return false;
      }
    }
    return true;
  };

  const validateReceipt = () => {
    if (isQuotationMode) return true; // no payment on a quotation
    const receiptAmount = parseFloat(receipt) || 0;
    // ALLOW NEGATIVE: Removed the < 0 check
    if (isNaN(receiptAmount)) {
      setSubmitMessage({ type: "error", text: "Receipt must be a valid number" });
      return false;
    }
    return true;
  };

  // --- Build payload (create & update) ---
  const buildPayload = () => {
    const receiptAmount = toInt(receipt);
    const itemsPayload = [];
    let totalRaw = 0;
    let totalDiscountAmount = 0;

    for (const item of items) {
      const amount = parseFloat(item.amount) || 0;
      const unitPrice = toInt(item.unitPrice);
      const discountPercent = parseFloat(item.discountPercent) || 0;
      const rawTotal = amount * unitPrice;
      const discountAmount = Math.round(rawTotal * (discountPercent / 100));
      const discountedTotal = rawTotal - discountAmount;

      totalRaw += rawTotal;
      totalDiscountAmount += discountAmount;

      itemsPayload.push({
        existId: parseInt(item.productId),
        amount,
        unit_price: unitPrice,
        departmentId: parseInt(item.departmentId),
        discount_percent: discountPercent,
        discount_amount: discountAmount,
        discounted_total: discountedTotal,
      });
    }

    const billDiscountAmount = totalDiscountAmount;
    const billDiscountPercent = totalRaw > 0 ? (totalDiscountAmount / totalRaw) * 100 : 0;

    const payload = {
      items: itemsPayload,
      receipt: receiptAmount,
      notes: notes || null,
      billDiscountPercent: parseFloat(billDiscountPercent.toFixed(2)),
      billDiscountAmount: billDiscountAmount,
    };

    if (customerType === "existing") {
      payload.customerId = parseInt(customerId);
    } else {
      payload.newCustomerName = newCustomerName.trim();
    }

    if (isQuotationMode) {
      delete payload.receipt;
      payload.validUntil = validUntil || null;
    } else if (convertingQuotation) {
      payload.quotationId = convertingQuotation.id;
    }

    return payload;
  };

  // --- Reset form ---
  const resetForm = () => {
    setCustomerId("");
    setNewCustomerName("");
    setCustomerType("existing");
    setItems([
      {
        id: Date.now(),
        departmentId: "",
        productId: "",
        productName: "",
        amount: "",
        unitPrice: "",
        discountPercent: 0,
        discountedTotal: 0,
        total: 0,
      },
    ]);
    setReceipt("");
    setNotes("");
    setValidUntil("");
  };

  // --- Refresh data ---
  const refreshData = async () => {
    const refreshRes = await axios.get(`${BASE_URL}/stockExist`);
    if (refreshRes.data.success) {
      setAllProducts(refreshRes.data.data);
    }
    if (customerType === "new") {
      const customersRes = await axios.get(`${BASE_URL}/customer`);
      setCustomers(customersRes.data.customers || customersRes.data.data || []);
    }
    setBillsKey(prev => prev + 1);
    setQuotationsKey(prev => prev + 1);
  };

  // --- Submit handler (POST for create, PUT for update) ---
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitMessage({ type: "", text: "" });

    if (!validateCustomer()) return;
    if (!validateItems()) return;
    if (!validateReceipt()) return;

    const payload = buildPayload();

    setSubmitting(true);
    try {
      let res;
      if (isQuotationMode) {
        // QUOTATION: create or update – no stock / money changes
        if (editingQuotation) {
          res = await axios.put(`${BASE_URL}/quotation/${editingQuotation.id}`, payload);
        } else {
          res = await axios.post(`${BASE_URL}/quotation`, payload);
        }
        setSubmitMessage({
          type: "success",
          text: res.data.message || "Quotation saved",
        });
        setEditingQuotation(null);
        setListTab("quotations");
      } else if (isEditMode && editingBillId) {
        // UPDATE
        res = await axios.put(`${BASE_URL}/Bill/bills/${editingBillId}`, payload);
        setSubmitMessage({
          type: "success",
          text: `Bill #${editingBillId} updated successfully!`,
        });
      } else {
        // CREATE
        res = await axios.post(`${BASE_URL}/sells`, payload);
        const data = res.data;
        setSubmitMessage({
          type: "success",
          text: data.quotation
            ? `Quotation ${data.quotation.quoteNumber} converted! Invoice #${data.bill.billNumber} - Remaining: ${data.bill.remainingAmount}`
            : `Sale recorded! Bill #${data.bill.billNumber || data.bill.id} - Remaining: ${data.bill.remainingAmount}`,
        });
        if (data.quotation) {
          setConvertingQuotation(null);
          setListTab("invoices");
        }
      }
      resetForm();
      setIsEditMode(false);
      setEditingBillId(null);
      await refreshData();
    } catch (err) {
      setSubmitMessage({
        type: "error",
        text: err.response?.data?.message || err.response?.data?.error || err.message || "Submission failed",
      });
    } finally {
      setSubmitting(false);
    }
  };

  // --- Loading & error ---
  if (loading) return <div className="p-6 text-center text-gray-500">Loading sale data...</div>;
  if (error) return <div className="p-6 text-center text-red-500">Error: {error}</div>;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold text-gray-900 sm:text-4xl">
            {isEditMode
              ? "Edit Invoice"
              : convertingQuotation
              ? "Convert Quotation to Invoice"
              : editingQuotation
              ? "Edit Quotation"
              : isQuotationMode
              ? "New Quotation"
              : "New Sale (Invoice)"}
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            {isEditMode
              ? `Editing Bill #${editingBillId}`
              : convertingQuotation
              ? `The customer accepted ${convertingQuotation.quoteNumber}. Review, enter the payment and record the sale.`
              : editingQuotation
              ? `Editing ${editingQuotation.quoteNumber}`
              : isQuotationMode
              ? "Prepare a price offer for a customer. Stock and accounts are not changed until it is converted to an invoice."
              : "Create a new invoice for a customer"}
          </p>
        </div>

        {/* Document type toggle (hidden while editing / converting) */}
        {!isEditMode && !editingQuotation && !convertingQuotation && (
          <div className="flex justify-center">
            <div className="inline-flex rounded-lg border border-gray-300 bg-white p-1 shadow-sm">
              <button
                type="button"
                onClick={() => switchDocMode("invoice")}
                className={`px-5 py-2 text-sm font-medium rounded-md transition ${
                  !isQuotationMode ? "bg-blue-600 text-white shadow" : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                Invoice (Sale)
              </button>
              <button
                type="button"
                onClick={() => switchDocMode("quotation")}
                className={`px-5 py-2 text-sm font-medium rounded-md transition ${
                  isQuotationMode ? "bg-amber-500 text-white shadow" : "text-gray-600 hover:bg-gray-100"
                }`}
              >
                Quotation
              </button>
            </div>
          </div>
        )}

        {(editingQuotation || convertingQuotation) && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border-l-4 px-5 py-3 ${
              convertingQuotation ? "bg-green-50 border-green-500" : "bg-amber-50 border-amber-500"
            }`}
          >
            <p className={`text-sm font-medium ${convertingQuotation ? "text-green-800" : "text-amber-800"}`}>
              {convertingQuotation
                ? `Converting ${convertingQuotation.quoteNumber} → this will create a real invoice, reduce stock and record the payment.`
                : `Editing quotation ${editingQuotation.quoteNumber}`}
            </p>
            <button
              type="button"
              onClick={cancelEdit}
              className="px-4 py-1.5 text-sm rounded-md border border-gray-300 bg-white hover:bg-gray-50"
            >
              Cancel
            </button>
          </div>
        )}

        <div
          ref={formTopRef}
          className={`bg-white rounded-2xl shadow-xl overflow-hidden scroll-mt-4 ${
            isQuotationMode ? "ring-2 ring-amber-300" : convertingQuotation ? "ring-2 ring-green-400" : ""
          }`}
        >
          <SellForm
            key={
              isEditMode
                ? `edit-${editingBillId}`
                : convertingQuotation
                ? `convert-${convertingQuotation.id}`
                : editingQuotation
                ? `quote-${editingQuotation.id}`
                : `create-${docMode}`
            }
            isQuotationMode={isQuotationMode}
            isQuotationEdit={!!editingQuotation}
            isConvertingQuotation={!!convertingQuotation}
            validUntil={validUntil}
            setValidUntil={setValidUntil}
            customerType={customerType}
            setCustomerType={setCustomerType}
            customerId={customerId}
            setCustomerId={setCustomerId}
            newCustomerName={newCustomerName}
            setNewCustomerName={setNewCustomerName}
            customers={customers}
            items={items}
            updateItem={updateItem}
            removeItem={removeItem}
            addItem={addItem}
            allProducts={allProducts}
            departments={departments}
            receipt={receipt}
            setReceipt={setReceipt}
            notes={notes}
            setNotes={setNotes}
            overallTotal={overallTotal}
            remaind={remaind}
            submitting={submitting}
            submitMessage={submitMessage}
            onSubmit={handleSubmit}
            applyGlobalDiscount={applyGlobalDiscount}
            applyGlobalDiscountAmount={applyGlobalDiscountAmount}
            isEditMode={isEditMode}
            onCancelEdit={cancelEdit}
          />
        </div>

        <div className="border-t border-gray-200 pt-8">
          <div className="flex space-x-2 border-b border-gray-200 mb-4">
            <button
              type="button"
              onClick={() => setListTab("invoices")}
              className={`px-6 py-3 text-sm font-medium rounded-t-lg transition ${
                listTab === "invoices" ? "bg-cyan-600 text-white shadow" : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              Invoices
            </button>
            <button
              type="button"
              onClick={() => setListTab("quotations")}
              className={`px-6 py-3 text-sm font-medium rounded-t-lg transition ${
                listTab === "quotations" ? "bg-amber-500 text-white shadow" : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              Quotations
            </button>
          </div>
          {listTab === "invoices" ? (
            <BillsList key={billsKey} onEditBill={loadBillForEdit} />
          ) : (
            <QuotationsList
              key={quotationsKey}
              onEditQuotation={(id) => loadQuotation(id, "edit")}
              onConvertQuotation={(id) => loadQuotation(id, "convert")}
              activeQuotationId={editingQuotation?.id || convertingQuotation?.id}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default SellManager;