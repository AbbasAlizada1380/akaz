// SellForm.jsx
import React, { useState, useEffect, useRef, useMemo } from "react";
import moment from "moment-jalaali";
import DatePickerRaw from "react-multi-date-picker";
import persianRaw from "react-date-object/calendars/persian";
import persian_faRaw from "react-date-object/locales/persian_fa";

/* Vite CJS/ESM interop (same as other pages) */
const unwrap = (mod) => (mod && mod.default ? mod.default : mod);
const DatePicker = unwrap(DatePickerRaw);
const persian = unwrap(persianRaw);
const persian_fa = unwrap(persian_faRaw);

const SellForm = ({
    // Customer section
    customerType,
    setCustomerType,
    customerId,
    setCustomerId,
    newCustomerName,
    setNewCustomerName,
    customers,

    // Items section
    items,
    updateItem,
    removeItem,
    addItem,
    allProducts,
    departments,
    applyGlobalDiscount,
    applyGlobalDiscountAmount,

    // Payment & notes
    receipt,
    setReceipt,
    notes,
    setNotes,

    // Computed values
    overallTotal,
    remaind,

    // Submit state
    submitting,
    submitMessage,
    onSubmit,

    // Edit mode props
    isEditMode = false,
    onCancelEdit,

    // Pre-filled department payments (for edit mode)
    initialDeptPayments = null,

    // Quotation mode
    isQuotationMode = false,
    isQuotationEdit = false,
    isConvertingQuotation = false,
    validUntil = "",
    setValidUntil = () => {},
}) => {
    const [globalDiscountPercent, setGlobalDiscountPercent] = useState("");
    const [globalDiscountAmount, setGlobalDiscountAmount] = useState("");

    // Department-wise payments
    const [deptPayments, setDeptPayments] = useState({});

    // For the "Change to return" field (only used in edit mode)
    const [changeToReturn, setChangeToReturn] = useState("");
    const isEditingChange = useRef(false);

    // Reset global discount inputs when submission succeeds
    useEffect(() => {
        if (submitMessage.type === "success") {
            setGlobalDiscountPercent("");
            setGlobalDiscountAmount("");
        }
    }, [submitMessage.type]);

    // Initialize deptPayments from props (edit mode) or default to 0
    useEffect(() => {
        if (initialDeptPayments) {
            setDeptPayments(initialDeptPayments);
        } else {
            const deptIds = [
                ...new Set(items.map((item) => item.departmentId).filter(Boolean)),
            ];
            const initial = {};
            deptIds.forEach((id) => {
                initial[id] = 0;
            });
            setDeptPayments(initial);
        }
    }, [items, initialDeptPayments]);

    // Sync global receipt with the sum of department payments
    useEffect(() => {
        const total = Object.values(deptPayments).reduce(
            (sum, val) => sum + (parseFloat(val) || 0),
            0
        );
        setReceipt(total);
    }, [deptPayments, setReceipt]);

    // Sync changeToReturn with remaind when not actively editing (edit mode)
    useEffect(() => {
        if (!isEditingChange.current) {
            const change = remaind < 0 ? Math.abs(remaind) : 0;
            setChangeToReturn(change.toString());
        }
    }, [remaind]);

    // ---- Helpers ------------------------------------------------------------

    // Filter products by department (all if none selected)
    const getFilteredProducts = (departmentId) => {
        if (!departmentId) return allProducts;
        return allProducts.filter(
            (p) => String(p.departmentId) === String(departmentId)
        );
    };

    // Unique code numbers available in a department
    const getAvailableCodes = (departmentId) => {
        const list = getFilteredProducts(departmentId);
        const set = new Set();
        list.forEach((p) => {
            if (
                p.code_number !== null &&
                p.code_number !== undefined &&
                p.code_number !== ""
            ) {
                set.add(String(p.code_number));
            }
        });
        return [...set].sort();
    };

    // Round to integer
    const toInt = (val) => Math.round(parseFloat(val) || 0);

    // Dept payment handler
    const handleDeptPaymentChange = (deptId, value) => {
        setDeptPayments((prev) => ({
            ...prev,
            [deptId]: value === "" ? "" : parseFloat(value) || 0,
        }));
    };

    // "Change to return" handler (edit mode)
    const handleChangeToReturn = (e) => {
        const value = e.target.value;
        setChangeToReturn(value);
        const num = parseInt(value, 10);
        if (!isNaN(num)) {
            setReceipt(overallTotal + num);
        }
    };

    /* =========================================================
       FIX: Auto-heal missing productId.
    ========================================================= */
    useEffect(() => {
        let changed = false;
        items.forEach((item) => {
            if (!item.productId) {
                const pool = getFilteredProducts(item.departmentId);
                let match = null;

                if (item.codeNumber) {
                    match = pool.find(
                        (p) => String(p.code_number) === String(item.codeNumber)
                    );
                }

                if (!match && item.departmentId && pool.length === 1) {
                    match = pool[0];
                }

                if (match) {
                    updateItem(item.id, "productId", match.id);
                    updateItem(item.id, "productName", match.name);
                    if (match.code_number != null) {
                        updateItem(item.id, "codeNumber", String(match.code_number));
                    }
                    const defaultPrice = match.sell_price || match.unit_price || 0;
                    updateItem(item.id, "unitPrice", toInt(defaultPrice));
                    changed = true;
                }
            }
        });
    }, [items, allProducts, updateItem]);

    /* =========================================================
       Product selection
    ========================================================= */
    const handleProductSelect = (item, productIdRaw) => {
        if (!productIdRaw) {
            updateItem(item.id, "productId", "");
            updateItem(item.id, "productName", "");
            updateItem(item.id, "codeNumber", "");
            updateItem(item.id, "departmentId", null);
            updateItem(item.id, "unitPrice", 0);
            return;
        }

        const selectedProduct = allProducts.find(
            (p) => String(p.id) === String(productIdRaw)
        );
        if (!selectedProduct) return;

        updateItem(item.id, "productId", selectedProduct.id);
        updateItem(item.id, "productName", selectedProduct.name);

        if (selectedProduct.departmentId != null) {
            updateItem(item.id, "departmentId", selectedProduct.departmentId);
        }

        updateItem(
            item.id,
            "codeNumber",
            selectedProduct.code_number != null
                ? String(selectedProduct.code_number)
                : ""
        );

        const defaultPrice =
            selectedProduct.sell_price || selectedProduct.unit_price || 0;
        updateItem(item.id, "unitPrice", toInt(defaultPrice));
    };

    /* =========================================================
       Code-number selection
    ========================================================= */
    const handleCodeSelect = (item, codeRaw) => {
        if (!codeRaw) {
            updateItem(item.id, "codeNumber", "");
            return;
        }

        const code = String(codeRaw);
        const pool = getFilteredProducts(item.departmentId);
        const match =
            pool.find((p) => String(p.code_number) === code) ||
            allProducts.find((p) => String(p.code_number) === code);

        if (!match) {
            updateItem(item.id, "codeNumber", code);
            return;
        }

        handleProductSelect(item, match.id);
    };

    /* =========================================================
       Department change handler
    ========================================================= */
    const handleDepartmentChange = (item, newDeptIdRaw) => {
        const newDeptId = newDeptIdRaw ? parseInt(newDeptIdRaw) : null;
        updateItem(item.id, "departmentId", newDeptId);

        if (item.productId) {
            const prod = allProducts.find(
                (p) => String(p.id) === String(item.productId)
            );
            if (!prod) {
                updateItem(item.id, "productId", "");
                updateItem(item.id, "productName", "");
                updateItem(item.id, "codeNumber", "");
                return;
            }

            const prodDept = prod.departmentId ?? null;
            if (
                newDeptId !== null &&
                String(prodDept) !== String(newDeptId)
            ) {
                updateItem(item.id, "productId", "");
                updateItem(item.id, "productName", "");
                updateItem(item.id, "codeNumber", "");
                updateItem(item.id, "unitPrice", 0);
            } else {
                updateItem(
                    item.id,
                    "codeNumber",
                    prod.code_number != null ? String(prod.code_number) : ""
                );
            }
        } else if (item.codeNumber) {
            if (newDeptId === null) return;
            const codes = getAvailableCodes(newDeptId);
            if (!codes.includes(String(item.codeNumber))) {
                updateItem(item.id, "codeNumber", "");
            }
        }
    };

    // Per-department totals
    const deptTotals = useMemo(
        () =>
            items.reduce((acc, item) => {
                const deptId = item.departmentId;
                if (!deptId) return acc;
                const amount = parseFloat(item.amount) || 0;
                const unitPrice = toInt(item.unitPrice);
                const rawTotal = amount * unitPrice;
                const discountPercent = parseFloat(item.discountPercent) || 0;
                const discountAmountInt = Math.round(
                    rawTotal * (discountPercent / 100)
                );
                const discountedTotalInt = rawTotal - discountAmountInt;
                acc[deptId] = (acc[deptId] || 0) + discountedTotalInt;
                return acc;
            }, {}),
        [items]
    );

    // Departments involved
    const involvedDepartments = departments.filter((dept) =>
        items.some((item) => item.departmentId === dept.id)
    );

    // Total paid
    const totalPaid = Object.values(deptPayments).reduce(
        (sum, val) => sum + (parseFloat(val) || 0),
        0
    );

    return (
        <form onSubmit={onSubmit} className="divide-y divide-gray-200">
            {/* Customer section */}
            <div className="px-6 py-6 sm:px-8">
                <h2 className="text-lg font-medium text-gray-900 mb-4">
                    Customer Information
                </h2>
                <div className="space-y-6">
                    <div className="flex flex-wrap gap-4">
                        <label className="inline-flex items-center">
                            <input
                                type="radio"
                                value="existing"
                                checked={customerType === "existing"}
                                onChange={() => setCustomerType("existing")}
                                className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300"
                            />
                            <span className="ml-2 text-sm text-gray-700">
                                Existing Customer
                            </span>
                        </label>
                        <label className="inline-flex items-center">
                            <input
                                type="radio"
                                value="new"
                                checked={customerType === "new"}
                                onChange={() => setCustomerType("new")}
                                className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300"
                            />
                            <span className="ml-2 text-sm text-gray-700">
                                New Customer
                            </span>
                        </label>
                    </div>

                    {customerType === "existing" && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Select Customer *
                            </label>
                            <select
                                value={customerId}
                                onChange={(e) => setCustomerId(e.target.value)}
                                required
                                className="block w-64 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                            >
                                <option value="">Select a customer</option>
                                {customers.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.fullname || c.name} (ID: {c.id})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {customerType === "new" && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                New Customer Name *
                            </label>
                            <input
                                type="text"
                                value={newCustomerName}
                                onChange={(e) => setNewCustomerName(e.target.value)}
                                placeholder="e.g., John Doe"
                                required
                                className="block w-64 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                            />
                        </div>
                    )}
                </div>
            </div>

            {/* Items table */}
            <div className="px-6 py-6 sm:px-8">
                <h2 className="text-lg font-medium text-gray-900 mb-4">
                    Products & Quantities
                </h2>
                <div className="overflow-x-auto border border-gray-200 rounded-lg">
                    <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                            <tr>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                    Department
                                </th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                    Product *
                                </th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                    Code #
                                </th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                    Quantity *
                                </th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                    Unit Price (integer) *
                                </th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                    Discount %
                                </th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                    Subtotal (integer)
                                </th>
                                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                            {items.map((item) => {
                                const filteredProducts = getFilteredProducts(item.departmentId);
                                const availableCodes = getAvailableCodes(item.departmentId);

                                const selectedProduct = allProducts.find(
                                    (p) => String(p.id) === String(item.productId)
                                );
                                const stockAmount = selectedProduct?.amount ?? 0;
                                const qty = parseFloat(item.amount) || 0;
                                // Only alert if they are taking OUT more than stock. Negative quantities (returns) are fine.
                                const isQtyExceeded = qty > 0 && qty > stockAmount;

                                const amount = parseFloat(item.amount) || 0;
                                const unitPrice = toInt(item.unitPrice);
                                const rawTotal = amount * unitPrice;
                                const discountPercent =
                                    parseFloat(item.discountPercent) || 0;
                                const discountAmountInt = Math.round(
                                    rawTotal * (discountPercent / 100)
                                );
                                const discountedTotalInt =
                                    rawTotal - discountAmountInt;

                                const currentProductId = item.productId ? String(item.productId) : "";

                                return (
                                    <tr
                                        key={item.id}
                                        className={isQtyExceeded ? "bg-red-50" : ""}
                                    >
                                        {/* Department */}
                                        <td className="px-4 py-2">
                                            <select
                                                value={item.departmentId ?? ""}
                                                onChange={(e) =>
                                                    handleDepartmentChange(item, e.target.value)
                                                }
                                                className="block w-36 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                                            >
                                                <option value="">All departments</option>
                                                {departments.map((dept) => (
                                                    <option key={dept.id} value={dept.id}>
                                                        {dept.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </td>

                                        {/* Product selector */}
                                        <td className="px-4 py-2">
                                            <select
                                                value={currentProductId}
                                                onChange={(e) =>
                                                    handleProductSelect(item, e.target.value)
                                                }
                                                required
                                                className="block w-48 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                                            >
                                                <option value="">Select product</option>
                                                {filteredProducts.map((p) => (
                                                    <option key={p.id} value={String(p.id)}>
                                                        {p.name} (stock: {p.amount})
                                                    </option>
                                                ))}
                                            </select>
                                        </td>

                                        {/* Code # */}
                                        <td className="px-4 py-2">
                                            <select
                                                value={item.codeNumber ?? ""}
                                                onChange={(e) =>
                                                    handleCodeSelect(item, e.target.value)
                                                }
                                                disabled={availableCodes.length === 0}
                                                className="block w-28 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm disabled:bg-gray-100"
                                            >
                                                <option value="">
                                                    {availableCodes.length === 0
                                                        ? "—"
                                                        : "Code #"}
                                                </option>
                                                {availableCodes.map((code) => (
                                                    <option key={code} value={code}>
                                                        {code}
                                                    </option>
                                                ))}
                                            </select>
                                        </td>

                                        {/* Quantity — REMOVED min="0" */}
                                        <td className="px-4 py-2">
                                            <input
                                                type="number"
                                                step="any"
                                                value={item.amount}
                                                onChange={(e) =>
                                                    updateItem(item.id, "amount", e.target.value)
                                                }
                                                placeholder="Qty"
                                                required
                                                className={`block w-24 rounded-md shadow-sm focus:ring-blue-500 sm:text-sm ${
                                                    isQtyExceeded
                                                        ? "border-red-500 ring-1 ring-red-500 focus:border-red-500 focus:ring-red-500"
                                                        : "border-gray-300 focus:border-blue-500"
                                                }`}
                                            />
                                            {isQtyExceeded && (
                                                <span className={`${isQuotationMode ? "text-amber-600" : "text-red-500"} text-xs block mt-1`}>
                                                    {isQuotationMode ? `Only ${stockAmount} in stock now` : `Exceeds stock (${stockAmount})`}
                                                </span>
                                            )}
                                        </td>

                                        {/* Unit Price — REMOVED min="0" constraint if it existed */}
                                        <td className="px-4 py-2">
                                            <input
                                                type="number"
                                                step="1"
                                                value={item.unitPrice ?? 0}
                                                onChange={(e) =>
                                                    updateItem(
                                                        item.id,
                                                        "unitPrice",
                                                        toInt(e.target.value)
                                                    )
                                                }
                                                placeholder="Price (int)"
                                                required
                                                className="block w-32 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                                            />
                                        </td>

                                        {/* Discount % — (Can also be negative, for markup) */}
                                        <td className="px-4 py-2">
                                            <input
                                                type="number"
                                                step="any"
                                                /* min="0" REMOVED */ /* max="100" REMOVED */
                                                value={item.discountPercent || 0}
                                                onChange={(e) =>
                                                    updateItem(
                                                        item.id,
                                                        "discountPercent",
                                                        e.target.value
                                                    )
                                                }
                                                placeholder="0"
                                                className="block w-20 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                                            />
                                        </td>

                                        {/* Subtotal */}
                                        <td className="px-4 py-2 font-medium text-gray-900">
                                            {discountedTotalInt}
                                        </td>

                                        {/* Remove */}
                                        <td className="px-4 py-2 text-center">
                                            <button
                                                type="button"
                                                onClick={() => removeItem(item.id)}
                                                className="text-red-600 hover:text-red-800 transition-colors"
                                            >
                                                ✕
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                        <tfoot className="bg-gray-50">
                            <tr>
                                <td
                                    colSpan="6"
                                    className="px-4 py-3 text-right font-bold text-gray-900"
                                >
                                    Total Invoice (after discount):
                                </td>
                                <td className="px-4 py-3 font-bold text-gray-900">
                                    {overallTotal}
                                </td>
                                <td></td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
                <button
                    type="button"
                    onClick={addItem}
                    className="mt-4 inline-flex items-center px-3 py-2 border border-transparent text-sm leading-4 font-medium rounded-md text-green-700 bg-green-100 hover:bg-green-200"
                >
                    + Add Another Product
                </button>
            </div>

            {/* Payment & Notes */}
            <div className="px-6 py-6 sm:px-8">
                <div className="px-6 py-4 sm:px-8 bg-gray-50 border-b border-gray-200">
                    <div className="flex flex-wrap gap-6">
                        <div className="flex flex-wrap items-center gap-4">
                            <label className="text-sm font-medium text-gray-700">
                                Global Discount %:
                            </label>
                            <input
                                type="number"
                                step="any"
                                /* min="0" max="100" REMOVED */
                                value={globalDiscountPercent}
                                onChange={(e) => setGlobalDiscountPercent(e.target.value)}
                                className="block w-24 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    const percent = parseFloat(globalDiscountPercent);
                                    if (!isNaN(percent)) {
                                        applyGlobalDiscount(percent);
                                    }
                                }}
                                className="inline-flex items-center px-3 py-1 border border-transparent text-sm font-medium rounded-md text-blue-700 bg-blue-100 hover:bg-blue-200"
                            >
                                Apply % Discount
                            </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-4">
                            <label className="text-sm font-medium text-gray-700">
                                Global Discount Amount (integer):
                            </label>
                            <input
                                type="number"
                                step="1"
                                /* min="0" REMOVED */
                                value={globalDiscountAmount}
                                onChange={(e) => setGlobalDiscountAmount(e.target.value)}
                                className="block w-32 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    const amount = parseInt(globalDiscountAmount, 10);
                                    if (!isNaN(amount)) {
                                        applyGlobalDiscountAmount(amount);
                                    }
                                }}
                                className="inline-flex items-center px-3 py-1 border border-transparent text-sm font-medium rounded-md text-green-700 bg-green-100 hover:bg-green-200"
                            >
                                Apply Amount Discount
                            </button>
                        </div>
                    </div>
                </div>

                <h2 className="text-lg font-medium text-gray-900 mb-4">
                    {isQuotationMode ? "Quotation Details" : "Payment & Notes"}
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {isQuotationMode ? (
                    <div className="space-y-4">
                        <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">
                            This is a <strong>quotation</strong> (price offer). No payment is taken and stock,
                            customer accounts and benefits are <strong>not</strong> changed. When the customer
                            accepts, use <strong>Convert to Invoice</strong> in the Quotations list.
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Valid until (optional)
                            </label>
                            <div className="flex items-center gap-2">
                                <DatePicker
                                    value={validUntil ? new Date(`${validUntil}T00:00:00`) : null}
                                    onChange={(d) => {
                                        const js = d?.toDate ? d.toDate() : d;
                                        setValidUntil(js ? moment(js).format("YYYY-MM-DD") : "");
                                    }}
                                    calendar={persian}
                                    locale={persian_fa}
                                    calendarPosition="bottom-right"
                                    format="YYYY/MM/DD"
                                    editable={false}
                                    inputClass="block w-64 rounded-md border border-gray-300 px-3 py-2 bg-white cursor-pointer sm:text-sm"
                                    placeholder="Select date"
                                />
                                {validUntil && (
                                    <button
                                        type="button"
                                        onClick={() => setValidUntil("")}
                                        className="text-xs text-gray-500 hover:text-gray-700"
                                    >
                                        Clear
                                    </button>
                                )}
                            </div>
                        </div>
                        <div>
                            <span className="text-sm font-medium text-gray-700">Quoted total: </span>
                            <span className="text-lg font-bold text-amber-600">{overallTotal}</span>
                        </div>
                    </div>
                    ) : (
                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">
                                Payment per Department *
                            </label>
                            {involvedDepartments.length === 0 ? (
                                <p className="text-sm text-gray-500">
                                    No departments added yet.
                                </p>
                            ) : (
                                <div className="space-y-3">
                                    {involvedDepartments.map((dept) => {
                                        const deptTotal = deptTotals[dept.id] || 0;
                                        const paid = parseFloat(deptPayments[dept.id]) || 0;
                                        const remaining = deptTotal - paid;
                                        const isOverpaid = remaining < 0;

                                        return (
                                            <div
                                                key={dept.id}
                                                className="flex flex-wrap items-center gap-3"
                                            >
                                                <span className="text-sm font-medium text-gray-700 w-32 truncate">
                                                    {dept.name}
                                                </span>
                                                <input
                                                    type="number"
                                                    step="1"
                                                    /* min="0" REMOVED */
                                                    value={deptPayments[dept.id] ?? 0}
                                                    onChange={(e) =>
                                                        handleDeptPaymentChange(
                                                            dept.id,
                                                            e.target.value
                                                        )
                                                    }
                                                    placeholder="0"
                                                    className={`block w-32 rounded-md shadow-sm focus:ring-blue-500 sm:text-sm ${
                                                        isOverpaid
                                                            ? "border-red-500 ring-1 ring-red-500 focus:border-red-500 focus:ring-red-500"
                                                            : "border-gray-300 focus:border-blue-500"
                                                    }`}
                                                />
                                                <span className="text-sm text-gray-600">
                                                    {deptTotal !== 0 ? (
                                                        <>
                                                            (Need:{" "}
                                                            <span className="font-medium">
                                                                {deptTotal}
                                                            </span>
                                                            {remaining > 0 && (
                                                                <>
                                                                    , Remaining:{" "}
                                                                    <span className="font-medium text-red-600">
                                                                        {remaining}
                                                                    </span>
                                                                </>
                                                            )}
                                                            {remaining === 0 && (
                                                                <span className="text-green-600 font-medium">
                                                                    {" "}
                                                                    ✓ Fully paid
                                                                </span>
                                                            )}
                                                            {remaining < 0 && (
                                                                <span className="text-red-600 font-medium">
                                                                    {" "}
                                                                    ⚠️ Overpaid by{" "}
                                                                    {Math.abs(remaining)}
                                                                </span>
                                                            )}
                                                            )
                                                        </>
                                                    ) : (
                                                        <span className="text-gray-400">
                                                            (no items)
                                                        </span>
                                                    )}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                            {totalPaid > overallTotal && (
                                <p className="text-red-600 text-sm mt-2">
                                    ⚠️ Total paid ({totalPaid}) exceeds the invoice total (
                                    {overallTotal}).
                                </p>
                            )}
                        </div>

                        <div>
                            <span className="text-sm font-medium text-gray-700">
                                Total Paid:{" "}
                            </span>
                            <span className="text-lg font-bold text-blue-600">
                                {totalPaid}
                            </span>
                        </div>

                        <div>
                            <span className="text-sm font-medium text-gray-700">
                                {remaind >= 0 ? "Remaining balance: " : "Change due: "}
                            </span>
                            <span
                                className={`text-lg font-bold ${
                                    remaind > 0
                                        ? "text-red-600"
                                        : remaind < 0
                                        ? "text-green-600"
                                        : "text-gray-700"
                                }`}
                            >
                                {remaind >= 0 ? remaind : Math.abs(remaind)}
                            </span>
                            {remaind < 0 && (
                                <p className="text-xs text-green-600 mt-1">
                                    The customer overpaid. Enter the change amount below
                                    to record the return.
                                </p>
                            )}
                        </div>

                        {isEditMode && (
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1">
                                    Change to return (if overpaid)
                                </label>
                                <input
                                    type="number"
                                    step="1"
                                    /* min="0" REMOVED */
                                    value={changeToReturn}
                                    onChange={handleChangeToReturn}
                                    onFocus={() => {
                                        isEditingChange.current = true;
                                    }}
                                    onBlur={() => {
                                        isEditingChange.current = false;
                                    }}
                                    placeholder="0"
                                    className="block w-64 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                                />
                                <p className="text-xs text-gray-500 mt-1">
                                    Adjusting this will update the total paid above
                                    automatically.
                                </p>
                            </div>
                        )}
                    </div>
                    )}

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Notes (optional)
                        </label>
                        <textarea
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            rows={3}
                            className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm"
                            placeholder="Additional info..."
                        />
                    </div>
                </div>
            </div>

            {/* Submit section */}
            <div className="px-6 py-6 sm:px-8 bg-gray-50 flex flex-col sm:flex-row justify-between items-center gap-4">
                {submitMessage.text && (
                    <div
                        className={`flex-1 p-3 rounded-md text-sm ${
                            submitMessage.type === "error"
                                ? "bg-red-50 text-red-700 border border-red-200"
                                : "bg-green-50 text-green-700 border border-green-200"
                        }`}
                    >
                        {submitMessage.text}
                    </div>
                )}
                <div className="flex gap-2">
                    {isEditMode && (
                        <button
                            type="button"
                            onClick={onCancelEdit}
                            disabled={submitting}
                            className="inline-flex items-center px-6 py-2 border border-gray-300 text-base font-medium rounded-md shadow-sm text-gray-700 bg-white hover:bg-gray-50 disabled:opacity-50"
                        >
                            Cancel
                        </button>
                    )}
                    <button
                        type="submit"
                        disabled={submitting}
                        className={`inline-flex items-center px-6 py-2 border border-transparent text-base font-medium rounded-md shadow-sm text-white disabled:opacity-50 ${
                            isQuotationMode
                                ? "bg-amber-500 hover:bg-amber-600"
                                : isConvertingQuotation
                                ? "bg-green-600 hover:bg-green-700"
                                : "bg-blue-600 hover:bg-blue-700"
                        }`}
                    >
                        {submitting
                            ? isQuotationMode
                                ? "Saving..."
                                : isEditMode
                                ? "Updating..."
                                : "Recording..."
                            : isQuotationMode
                            ? isQuotationEdit
                                ? `Update Quotation (${items.length} product(s))`
                                : `Save Quotation (${items.length} product(s))`
                            : isConvertingQuotation
                            ? `Convert to Invoice & Record Sale (${items.length} product(s))`
                            : isEditMode
                            ? `Update Bill (${items.length} product(s))`
                            : `Record Sale (${items.length} product(s))`}
                    </button>
                </div>
            </div>
        </form>
    );
};

export default SellForm;