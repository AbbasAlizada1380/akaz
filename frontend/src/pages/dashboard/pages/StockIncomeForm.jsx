// components/StockIncomeForm.jsx
import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';

const BASE_URL = import.meta.env.VITE_BASE_URL;

const emptyRow = (department = "") => ({
    id: null,
    existId: "",
    code_number: "",
    newExist: "",
    department,
    type: "quantity",
    amount: "",
    net_unite_price: "",
    sell_price: "",
    expense: "0",
});

const StockIncomeForm = ({ onSuccess, departments, sellers, exists, editingFactor = null, onCancelEdit }) => {
    const isEditMode = !!editingFactor;
    const [saving, setSaving] = useState(false);
    const [notes, setNotes] = useState("");
    const [sellerMode, setSellerMode] = useState("existing");
    const [sellerId, setSellerId] = useState("");
    const [newSeller, setNewSeller] = useState("");
    const [globalDepartmentId, setGlobalDepartmentId] = useState("");
    const [globalExpense, setGlobalExpense] = useState("");
    const [paidAmount, setPaidAmount] = useState("");
    const [factorMode, setFactorMode] = useState("stock");

    const [rows, setRows] = useState([emptyRow()]);

    const resetForm = () => {
        setRows([emptyRow()]);
        setSellerMode("existing");
        setSellerId("");
        setNewSeller("");
        setPaidAmount("");
        setGlobalDepartmentId("");
        setGlobalExpense("");
        setFactorMode("stock");
        setNotes("");
    };

    /* ============================================================
       EDIT MODE: load the selected factor into the form
    ============================================================ */
    useEffect(() => {
        if (!editingFactor) {
            resetForm();
            return;
        }
        const incomes = editingFactor.incomeDetails || [];
        const firstDept = editingFactor.dep_Number
            || incomes[0]?.stockIncomeStockExist?.departmentId
            || incomes[0]?.departmentId
            || "";
        setSellerMode("existing");
        setSellerId(String(editingFactor.sellerId || ""));
        setNewSeller("");
        setGlobalDepartmentId(firstDept ? String(firstDept) : "");
        setGlobalExpense("");
        setFactorMode(editingFactor.mode || "stock");
        setNotes(editingFactor.notes || "");
        setPaidAmount(String(parseFloat(editingFactor.paidAmount || 0)));
        setRows(
            incomes.length
                ? incomes.map((inc) => ({
                      id: inc.id,
                      existId: inc.existId ? String(inc.existId) : "",
                      code_number: inc.code_number || "",
                      newExist: "",
                      department: inc.stockIncomeStockExist?.departmentId || inc.departmentId || "",
                      type: inc.type || "quantity",
                      amount: String(inc.amount ?? ""),
                      net_unite_price: String(inc.net_unite_price ?? ""),
                      sell_price: String(inc.sell_price ?? ""),
                      expense: String(inc.expense ?? "0"),
                  }))
                : [emptyRow(firstDept ? String(firstDept) : "")]
        );
    }, [editingFactor]);

    /* ============================================================
       Filter existing products based on selected global department
    ============================================================ */
    const filteredExists = useMemo(() => {
        if (!globalDepartmentId) return exists;
        return exists.filter(ex => String(ex.departmentId) === String(globalDepartmentId));
    }, [exists, globalDepartmentId]);

    /* ============================================================
       Products WITH a code → suggestions for the Code Number field
    ============================================================ */
    const codedExists = useMemo(() => {
        return filteredExists.filter(
            ex => ex.code_number && String(ex.code_number).trim() !== ""
        );
    }, [filteredExists]);

    // Products referenced by the factor being edited (fallback if not in `exists`)
    const factorProducts = useMemo(() => {
        const map = {};
        (editingFactor?.incomeDetails || []).forEach((inc) => {
            const ex = inc.stockIncomeStockExist;
            if (ex) map[String(ex.id)] = { ...ex, code_number: ex.code_number || inc.code_number };
        });
        return map;
    }, [editingFactor]);

    const computeTotalCostWithoutExpense = () => {
        let total = 0;
        for (const row of rows) {
            const amount = parseFloat(row.amount) || 0;
            const netUnit = parseFloat(row.net_unite_price) || 0;
            total += amount * netUnit;
        }
        return total;
    };

    const computeTotalExpense = () => {
        let total = 0;
        for (const row of rows) {
            total += parseFloat(row.expense) || 0;
        }
        return total;
    };

    const totalCostWithoutExpense = computeTotalCostWithoutExpense();
    const totalExpense = computeTotalExpense();
    const totalCost = totalCostWithoutExpense + totalExpense;

    const distributeExpenseProportionally = (expenseAmount) => {
        const totalWithoutExpense = computeTotalCostWithoutExpense();

        if (totalWithoutExpense === 0 || !expenseAmount || parseFloat(expenseAmount) === 0) {
            setRows(prevRows =>
                prevRows.map(row => ({ ...row, expense: "0" }))
            );
            return;
        }

        const expenseNum = parseFloat(expenseAmount);
        const newRows = rows.map(row => {
            const rowCost = (parseFloat(row.amount) || 0) * (parseFloat(row.net_unite_price) || 0);
            const proportion = rowCost / totalWithoutExpense;
            const proportionalExpense = expenseNum * proportion;
            return { ...row, expense: proportionalExpense.toFixed(2) };
        });
        setRows(newRows);
    };

    const handleGlobalExpenseChange = (e) => {
        const value = e.target.value;
        setGlobalExpense(value);
        if (value && !isNaN(parseFloat(value))) {
            distributeExpenseProportionally(value);
        } else {
            setRows(prevRows => prevRows.map(row => ({ ...row, expense: "0" })));
        }
    };

    useEffect(() => {
        if (globalExpense && !isNaN(parseFloat(globalExpense)) && parseFloat(globalExpense) > 0) {
            distributeExpenseProportionally(globalExpense);
        }
    }, [rows.length]);

    useEffect(() => {
        if (globalExpense && !isNaN(parseFloat(globalExpense)) && parseFloat(globalExpense) > 0) {
            const timer = setTimeout(() => {
                distributeExpenseProportionally(globalExpense);
            }, 300);
            return () => clearTimeout(timer);
        }
    }, [rows.map(row => row.amount + row.net_unite_price).join(',')]);

    useEffect(() => {
        if (!paidAmount || paidAmount === "") setPaidAmount(totalCost.toString());
    }, [totalCost]);

    useEffect(() => {
        setRows((prevRows) =>
            prevRows.map((row) => {
                if (!row.existId) {
                    return { ...row, department: globalDepartmentId };
                }
                return row;
            })
        );
    }, [globalDepartmentId]);

    useEffect(() => {
        if (isEditMode) return; // keep the factor's original products while editing
        setRows(prevRows =>
            prevRows.map(row => {
                if (row.existId && globalDepartmentId) {
                    const stillValid = filteredExists.some(
                        ex => String(ex.id) === String(row.existId)
                    );
                    if (!stillValid) {
                        return {
                            ...row,
                            existId: "",
                            code_number: "",
                            newExist: "",
                            department: globalDepartmentId,
                            expense: "0",
                        };
                    }
                }
                return row;
            })
        );
    }, [globalDepartmentId, filteredExists]);

    const addRow = () => {
        setRows([...rows, emptyRow(globalDepartmentId)]);
    };

    const removeRow = (index) => {
        if (rows.length === 1) {
            alert("At least one item is required");
            return;
        }
        const newRows = [...rows];
        newRows.splice(index, 1);
        setRows(newRows);
    };

    /* ============================================================
       Bidirectional linking
       - Selecting Product → picks its code (if any), locks the product field
       - Typing a Code (from datalist OR free-form)
         → if it matches an existing coded product, auto-select it
         → if not, treat as a NEW product code (user must type name)
       - Typing a New Product name → clears selections
    ============================================================ */
    const handleRowChange = (index, field, value) => {
        const newRows = [...rows];

        if (field === "existId") {
            newRows[index].existId = value;
            if (value) {
                newRows[index].newExist = "";
                const selected = exists.find(ex => String(ex.id) === String(value));
                newRows[index].department = selected?.departmentId || "";
                newRows[index].code_number = selected?.code_number || "";
            } else {
                newRows[index].code_number = "";
                newRows[index].department = globalDepartmentId;
            }
        } else if (field === "code_number") {
            // value can be free-form text OR a code picked from the datalist
            newRows[index].code_number = value;
            const trimmed = (value || "").trim();

            if (trimmed) {
                const match = codedExists.find(
                    ex => String(ex.code_number).toLowerCase() === trimmed.toLowerCase()
                );
                if (match) {
                    // Found an existing coded product → auto-link
                    newRows[index].existId = match.id;
                    newRows[index].newExist = "";
                    newRows[index].department = match.departmentId || "";
                } else {
                    // Unknown code → treat as new product code
                    newRows[index].existId = "";
                    // leave newExist as user typed it (or empty if not yet typed)
                    newRows[index].department = globalDepartmentId;
                }
            } else {
                // Cleared the code → clear the linked product
                newRows[index].existId = "";
                newRows[index].department = globalDepartmentId;
            }
        } else if (field === "newExist") {
            newRows[index].newExist = value;
            if (value && value.trim() !== "") {
                // Typing a new product name clears the selected product,
                // but keeps the code if the user already typed one
                newRows[index].existId = "";
                newRows[index].department = globalDepartmentId;
            }
        } else if (field === "expense") {
            newRows[index].expense = value;
        } else {
            newRows[index][field] = value;
        }

        setRows(newRows);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (sellerMode === "existing" && !sellerId) {
            alert("Please select a seller");
            return;
        }
        if (sellerMode === "new" && !newSeller.trim()) {
            alert("Please enter the new seller name");
            return;
        }

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            if (!row.existId && !row.newExist.trim()) {
                alert(`Row ${i + 1}: Please select a product, choose a code, or enter a new product name`);
                return;
            }
            if (!row.existId && row.newExist.trim() && !row.department) {
                alert(`Row ${i + 1}: Please select a department for the new product`);
                return;
            }
            if (!row.amount || !row.net_unite_price || !row.sell_price) {
                alert(`Row ${i + 1}: Amount, Net Unit Price and Sell Price are required`);
                return;
            }
        }

        // Duplicate code check
        const filledCodes = rows
            .map(r => (r.code_number || "").trim())
            .filter(Boolean);
        const duplicates = filledCodes.filter((code, i) => filledCodes.indexOf(code) !== i);
        if (duplicates.length > 0) {
            alert(`Duplicate code numbers detected: ${[...new Set(duplicates)].join(", ")}`);
            return;
        }

        const paid = parseFloat(paidAmount);
        if (isNaN(paid) || paid < 0) {
            alert("Please enter a valid paid amount (0 or positive)");
            return;
        }

        const payload = {
            seller: sellerMode === "existing" ? { id: sellerId } : { name: newSeller.trim() },
            mode: factorMode,
            items: rows.map((row) => {
                const codeNumber = (row.code_number || "").trim() || null;

                if (row.existId) {
                    const fullExist = exists.find(ex => String(ex.id) === String(row.existId))
                        || { id: row.existId };
                    return {
                        ...(row.id ? { id: row.id } : {}),
                        code_number: codeNumber,
                        exist: fullExist,
                        type: row.type,
                        amount: parseFloat(row.amount),
                        net_unite_price: parseFloat(row.net_unite_price),
                        sell_price: parseFloat(row.sell_price),
                        expense: parseFloat(row.expense) || 0,
                    };
                }
                return {
                    ...(row.id ? { id: row.id } : {}),
                    code_number: codeNumber,
                    exist: {
                        name: row.newExist.trim(),
                        department: row.department,
                    },
                    type: row.type,
                    amount: parseFloat(row.amount),
                    net_unite_price: parseFloat(row.net_unite_price),
                    sell_price: parseFloat(row.sell_price),
                    expense: parseFloat(row.expense) || 0,
                };
            }),
            paidAmount: paid,
            notes: notes.trim() || null,
            departmentId: globalDepartmentId || null,
        };

        setSaving(true);
        try {
            if (isEditMode) {
                const res = await axios.put(`${BASE_URL}/stockIncome/factor/${editingFactor.id}`, payload);
                alert(res.data?.message || "Factor updated successfully");
            } else {
                await axios.post(`${BASE_URL}/stockIncome`, payload);
                alert("All data saved successfully");
            }
            resetForm();
            if (onSuccess) onSuccess();
        } catch (err) {
            console.error(err);
            const msg = err.response?.data?.message || err.response?.data?.error || err.message;
            alert(`Error saving data: ${msg}`);
        } finally {
            setSaving(false);
        }
    };

    const getDepartmentName = (deptId) => {
        const dept = departments.find((d) => String(d.id) === String(deptId));
        return dept ? dept.name : "";
    };

    return (
        <form onSubmit={handleSubmit} className="divide-y divide-gray-200">
            {isEditMode && (
                <div className="px-6 py-4 sm:px-8 bg-amber-50 border-l-4 border-amber-500 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className="text-sm font-semibold text-amber-800">
                            Editing factor {editingFactor.factorNumber}
                        </p>
                        <p className="text-xs text-amber-700">
                            {editingFactor.mode === "stock"
                                ? "This factor is already in stock — inventory will be adjusted by the difference."
                                : "This factor is pending — stock will only change when it is approved."}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => { resetForm(); onCancelEdit && onCancelEdit(); }}
                        className="px-4 py-2 text-sm font-medium rounded-md border border-amber-300 text-amber-800 bg-white hover:bg-amber-100 transition"
                    >
                        Cancel Edit
                    </button>
                </div>
            )}
            {/* Seller Section */}
            <div className="px-6 py-6 sm:px-8">
                <h2 className="text-lg font-medium text-gray-900 mb-4">Seller Information</h2>
                <div className="space-y-6">
                    <div className="flex flex-wrap gap-4">
                        <label className="inline-flex items-center">
                            <input
                                type="radio"
                                value="existing"
                                checked={sellerMode === "existing"}
                                onChange={() => setSellerMode("existing")}
                                className="h-4 w-4 text-primary focus:ring-primary border-gray-300"
                            />
                            <span className="ml-2 text-sm text-gray-700">Existing Seller</span>
                        </label>
                        <label className="inline-flex items-center">
                            <input
                                type="radio"
                                value="new"
                                checked={sellerMode === "new"}
                                onChange={() => setSellerMode("new")}
                                className="h-4 w-4 text-primary focus:ring-primary border-gray-300"
                            />
                            <span className="ml-2 text-sm text-gray-700">New Seller</span>
                        </label>
                    </div>

                    {sellerMode === "existing" && (
                        <div className="max-w-md">
                            <label className="block text-sm font-medium text-gray-700 mb-1">Select Seller *</label>
                            <select
                                value={sellerId}
                                onChange={(e) => setSellerId(e.target.value)}
                                required
                                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                            >
                                <option value="">Select a seller</option>
                                {sellers.map((s) => (
                                    <option key={s.id} value={s.id}>{s.fullname}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    {sellerMode === "new" && (
                        <div className="max-w-md">
                            <label className="block text-sm font-medium text-gray-700 mb-1">New Seller Name *</label>
                            <input
                                type="text"
                                placeholder="e.g., John Smith"
                                value={newSeller}
                                onChange={(e) => setNewSeller(e.target.value)}
                                required
                                className="block w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                            />
                        </div>
                    )}
                </div>
            </div>

            {/* Factor Mode Section */}
            <div className="px-6 py-6 sm:px-8 bg-primary/5">
                <h2 className="text-lg font-medium text-gray-900 mb-4">Factor Mode</h2>
                <div className="space-y-4">
                    <div className="flex flex-wrap gap-6">
                        <label className="inline-flex items-center">
                            <input
                                type="radio"
                                value="stock"
                                checked={factorMode === "stock"}
                                onChange={() => setFactorMode("stock")}
                                disabled={isEditMode}
                                className="h-4 w-4 text-primary focus:ring-primary border-gray-300"
                            />
                            <span className="ml-2 text-sm text-gray-700">
                                <span className="font-medium text-green-600">Add to Stock</span>
                                <span className="text-xs text-gray-500 block">Products will be added to inventory immediately</span>
                            </span>
                        </label>
                        <label className="inline-flex items-center">
                            <input
                                type="radio"
                                value="pending"
                                checked={factorMode === "pending"}
                                onChange={() => setFactorMode("pending")}
                                disabled={isEditMode}
                                className="h-4 w-4 text-primary focus:ring-primary border-gray-300"
                            />
                            <span className="ml-2 text-sm text-gray-700">
                                <span className="font-medium text-yellow-600">Pending</span>
                                <span className="text-xs text-gray-500 block">Products will be stored as pending (awaiting approval)</span>
                            </span>
                        </label>
                    </div>
                    <div className="text-xs text-gray-500 mt-2">
                        {isEditMode ? (
                            <span className="text-gray-600">Mode can't be changed while editing — use Approve / Reject in the factor list for pending factors.</span>
                        ) : factorMode === "stock" ? (
                            <span className="text-green-600">✓ All items in this factor will be added to stock immediately</span>
                        ) : (
                            <span className="text-yellow-600">⏳ All items in this factor will be marked as pending and require approval</span>
                        )}
                    </div>
                </div>
            </div>

            {/* Items Section */}
            <div className="px-6 py-6 sm:px-8">
                <div className="flex justify-between items-center mb-4">
                    <h2 className="text-lg font-medium text-gray-900">Stock Items</h2>
                    <button
                        type="button"
                        onClick={addRow}
                        className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-primary bg-primary/10 hover:bg-primary/20 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary transition"
                    >
                        + Add Row
                    </button>
                </div>

                {/* Global controls */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 p-4 bg-gray-50 rounded-lg border border-gray-200">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            Global Department *
                        </label>
                        <select
                            value={globalDepartmentId}
                            onChange={(e) => setGlobalDepartmentId(e.target.value)}
                            required
                            className="block w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                        >
                            <option value="">Select a department</option>
                            {departments.map((dept) => (
                                <option key={dept.id} value={dept.id}>{dept.name}</option>
                            ))}
                        </select>
                        <p className="text-xs text-gray-500 mt-1">
                            This department will be used for new products and filters existing products.
                        </p>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                            Global Expense (distributed proportionally)
                        </label>
                        <input
                            type="number"
                            step="any"
                            min="0"
                            placeholder="Enter total expense"
                            value={globalExpense}
                            onChange={handleGlobalExpenseChange}
                            className="block w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                        />
                        <p className="text-xs text-gray-500 mt-1">
                            Expense will be distributed based on item cost proportion.
                        </p>
                    </div>
                </div>

                <div className="overflow-x-auto border border-gray-200 rounded-lg">
                    <table className="min-w-full divide-y divide-gray-200 text-sm">
                        <thead className="bg-gray-50">
                            <tr>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">#</th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Code Number</th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Product</th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">New Product</th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Department</th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Amount</th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Net Unit Price</th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Sell Price</th>
                                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Expense</th>
                                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">Remove</th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                            {rows.map((row, idx) => {
                                let departmentDisplay = "";
                                if (row.existId) {
                                    const p = exists.find(ex => String(ex.id) === String(row.existId));
                                    departmentDisplay = p?.department?.name || getDepartmentName(p?.departmentId) || "—";
                                } else {
                                    departmentDisplay = getDepartmentName(row.department) || "—";
                                }
                                const productLocked = !!row.existId;

                                return (
                                    <tr key={row.id ? `inc-${row.id}` : `new-${idx}`} className={row.id ? "" : (isEditMode ? "bg-green-50/40" : "")}>
                                        <td className="px-4 py-2 text-center text-gray-500">{idx + 1}</td>

                                        {/* Code Number — free-text input with datalist of existing codes */}
                                        <td className="px-4 py-2">
                                            <input
                                                type="text"
                                                list={`codes-${idx}`}
                                                placeholder="Code / type new"
                                                value={row.code_number}
                                                onChange={(e) => handleRowChange(idx, "code_number", e.target.value)}
                                                className="block w-40 rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                                            />
                                            <datalist id={`codes-${idx}`}>
                                                {codedExists.map((ex) => (
                                                    <option key={ex.id} value={ex.code_number}>
                                                        {ex.name}
                                                    </option>
                                                ))}
                                            </datalist>
                                        </td>

                                        {/* Product — full list */}
                                        <td className="px-4 py-2">
                                            <select
                                                value={row.existId}
                                                onChange={(e) => handleRowChange(idx, "existId", e.target.value)}
                                                className="block w-48 rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                                            >
                                                <option value="">Select product</option>
                                                {(row.existId && !filteredExists.some(ex => String(ex.id) === String(row.existId))
                                                    ? [...filteredExists, ...(exists.some(ex => String(ex.id) === String(row.existId))
                                                        ? exists.filter(ex => String(ex.id) === String(row.existId))
                                                        : [factorProducts[String(row.existId)] || { id: row.existId, name: `Product #${row.existId}` }])]
                                                    : filteredExists
                                                ).map((ex) => (
                                                    <option key={ex.id} value={ex.id}>
                                                        {ex.name}
                                                        {ex.code_number ? ` [${ex.code_number}]` : ""}
                                                        {` (${ex.department?.name || getDepartmentName(ex.departmentId)})`}
                                                    </option>
                                                ))}
                                            </select>
                                        </td>

                                        {/* New Product */}
                                        <td className="px-4 py-2">
                                            <input
                                                type="text"
                                                placeholder="Product name"
                                                value={row.newExist}
                                                onChange={(e) => handleRowChange(idx, "newExist", e.target.value)}
                                                disabled={productLocked}
                                                className="block w-40 rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary disabled:bg-gray-100 sm:text-sm"
                                            />
                                        </td>

                                        {/* Department display */}
                                        <td className="px-4 py-2">
                                            <div className="text-sm text-gray-700 px-2 py-1 bg-gray-50 rounded">
                                                {departmentDisplay || "—"}
                                            </div>
                                        </td>

                                        {/* Type */}
                                        <td className="px-4 py-2">
                                            <select
                                                value={row.type}
                                                onChange={(e) => handleRowChange(idx, "type", e.target.value)}
                                                className="block w-28 rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                                            >
                                                <option value="quantity">Quantity</option>
                                                <option value="length">Length</option>
                                                <option value="weight">Weight</option>
                                            </select>
                                        </td>

                                        {/* Amount */}
                                        <td className="px-4 py-2">
                                            <input
                                                type="number"
                                                step="any"
                                                placeholder="Amount"
                                                value={row.amount}
                                                onChange={(e) => handleRowChange(idx, "amount", e.target.value)}
                                                className="block w-24 rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                                            />
                                        </td>

                                        {/* Net Unit Price */}
                                        <td className="px-4 py-2">
                                            <input
                                                type="number"
                                                step="any"
                                                placeholder="Net unit price"
                                                value={row.net_unite_price}
                                                onChange={(e) => handleRowChange(idx, "net_unite_price", e.target.value)}
                                                className="block w-32 rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                                            />
                                        </td>

                                        {/* Sell Price */}
                                        <td className="px-4 py-2">
                                            <input
                                                type="number"
                                                step="any"
                                                placeholder="Sell price"
                                                value={row.sell_price}
                                                onChange={(e) => handleRowChange(idx, "sell_price", e.target.value)}
                                                className="block w-32 rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                                            />
                                        </td>

                                        {/* Expense */}
                                        <td className="px-4 py-2">
                                            <input
                                                type="number"
                                                step="any"
                                                placeholder="Expense"
                                                value={row.expense}
                                                onChange={(e) => handleRowChange(idx, "expense", e.target.value)}
                                                disabled={!!globalExpense && parseFloat(globalExpense) > 0}
                                                className={`block w-28 rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm ${
                                                    (globalExpense && parseFloat(globalExpense) > 0) ? 'bg-gray-100' : ''
                                                }`}
                                            />
                                        </td>

                                        {/* Remove */}
                                        <td className="px-4 py-2 text-center">
                                            <button
                                                type="button"
                                                onClick={() => removeRow(idx)}
                                                className="text-red-600 hover:text-red-800 transition"
                                            >
                                                ✕
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Payment Section */}
            <div className="px-6 py-6 sm:px-8 bg-gray-50">
                <h2 className="text-lg font-medium text-gray-900 mb-4">Payment to Seller</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div>
                        <p className="text-sm font-medium text-gray-700">Total Cost (without expense)</p>
                        <p className="text-2xl font-bold text-gray-700">{totalCostWithoutExpense.toFixed(2)}</p>
                        <p className="text-xs text-gray-500 mt-1">(Amount × Net Unit Price)</p>
                    </div>
                    <div>
                        <p className="text-sm font-medium text-gray-700">Total Expense</p>
                        <p className="text-2xl font-bold text-primary">{totalExpense.toFixed(2)}</p>
                        <p className="text-xs text-gray-500 mt-1">Sum of all row expenses</p>
                    </div>
                    <div>
                        <p className="text-sm font-medium text-gray-700">Total Cost</p>
                        <p className="text-2xl font-bold text-primary">{totalCost.toFixed(2)}</p>
                        <p className="text-xs text-gray-500 mt-1">(Cost + Expense)</p>
                    </div>
                </div>
                <div className="mt-4">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Paid Amount to Seller *</label>
                    <input
                        type="number"
                        step="any"
                        value={paidAmount}
                        onChange={(e) => setPaidAmount(e.target.value)}
                        className="block w-64 rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                        required
                    />
                    <p className="text-xs text-gray-500 mt-1">Amount actually paid (can be partial)</p>
                </div>
                <div className="mt-4">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
                    <textarea
                        rows="2"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Optional notes for this factor"
                        className="block w-full max-w-xl rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary sm:text-sm"
                    />
                </div>
            </div>

            {/* Submit Button */}
            <div className="px-6 py-6 sm:px-8 flex justify-end gap-3">
                {isEditMode && (
                    <button
                        type="button"
                        onClick={() => { resetForm(); onCancelEdit && onCancelEdit(); }}
                        className="inline-flex items-center px-6 py-2 border border-gray-300 text-base font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 transition"
                    >
                        Cancel
                    </button>
                )}
                <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center px-6 py-2 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary transition disabled:opacity-60"
                >
                    {saving ? "Saving..." : isEditMode ? "Update Factor" : "Save All Rows"}
                </button>
            </div>
        </form>
    );
};

export default StockIncomeForm;