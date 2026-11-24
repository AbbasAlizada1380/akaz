import { useEffect, useState } from "react";
import axios from "axios";
import ExpenseTable from "./ExpenseTable";
import { useSelector } from "react-redux";

const BASE_URL = import.meta.env.VITE_BASE_URL;
const limit = 10;

/* ======================
   Expense Categories
====================== */
const EXPENSE_CATEGORIES = [
  { en: "Repair Rent", fa: "کرایه تعمیر" },
  { en: "Administrative Expenses", fa: "مصارف اداری" },
  { en: "Urban Transport", fa: "کرایه شهری" },
  { en: "Procurement & Goods", fa: "تدارکات و اجناس" },
  { en: "Advertising & Entertainment", fa: "اعلانات و ضیافت" },
  { en: "Utilities (Electricity, Water, etc.)", fa: "برق، آب، تلفن و..." },
  { en: "Maintenance & Security", fa: "ترمیم، حفظ و مراقبت" },
  { en: "Travel & Food", fa: "سفر و ماکول" },
  { en: "Marketing", fa: "مارکتینگ" },
  { en: "Informal Payments", fa: "پرداخت‌های غیررسمی" },
  { en: "Salaries Tax", fa: "مالیه معاشات" },
  { en: "Rent Tax", fa: "مالیه کرایه" },
  { en: "Quarterly Tax", fa: "مالیه ربع وار" },
  { en: "Net Revenue Tax", fa: "مالیه عواید خالص" },
  { en: "Differenc Of Currency", fa: "تفاوت ارز" },
  { en: "Refund / Correction", fa: "برگشت / اصلاح" } // 👈 Added category for negative amounts
];

const ExpenseManager = () => {
  const [expenses, setExpenses] = useState([]);
  const [departments, setDepartments] = useState([]);
  const { currentUser } = useSelector((state) => state.user);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    purpose: "",
    by: "",
    amount: "",
    departmentId: "",
    description: "",
  });

  const fetchDepartments = async () => {
    try {
      const res = await axios.get(`${BASE_URL}/department`);
      const departmentsData = res.data.data || res.data;
      setDepartments(departmentsData);
    } catch (err) {
      console.error("Failed to fetch departments:", err);
      alert("Failed to load departments list");
    }
  };

  const fetchExpenses = async (page = 1) => {
    try {
      setLoading(true);
      const res = await axios.get(
        `${BASE_URL}/expense?page=${page}&limit=${limit}`
      );
      setExpenses(res.data.data || []);
      setTotalRecords(res.data.totalRecords || 0);
      setTotalPages(res.data.totalPages || 1);
      setCurrentPage(res.data.currentPage || page);
    } catch (err) {
      console.error(err);
      alert("Failed to fetch expenses");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExpenses(currentPage);
    fetchDepartments();
  }, [currentPage]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (!form.departmentId) {
      alert("Please select a department");
      return;
    }

    const payload = {
      ...form,
      amount: parseFloat(form.amount), // ✅ Accepts negative values
      departmentId: parseInt(form.departmentId),
    };

    try {
      setSubmitting(true);

      if (editingId) {
        await axios.put(`${BASE_URL}/expense/${editingId}`, payload);
      } else {
        await axios.post(`${BASE_URL}/expense`, payload);
      }

      resetForm();
      fetchExpenses(currentPage);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || "Error saving expense");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (expense) => {
    setEditingId(expense.id);
    setForm({
      purpose: expense.purpose,
      by: expense.by,
      amount: expense.amount,
      departmentId: expense.departmentId || "",
      description: expense.description || "",
    });
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this expense?"))
      return;

    try {
      await axios.delete(`${BASE_URL}/expense/${id}`);
      if (expenses.length === 1 && currentPage > 1) {
        setCurrentPage(currentPage - 1);
      } else {
        fetchExpenses(currentPage);
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || "Error deleting expense");
    }
  };

  const resetForm = () => {
    setForm({
      purpose: "",
      by: "",
      amount: "",
      departmentId: "",
      description: "",
    });
    setEditingId(null);
  };

  const handlePageChange = (newPage) => {
    if (newPage >= 1 && newPage <= totalPages) {
      setCurrentPage(newPage);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-primary/5 p-6 space-y-8">
      {/* Header */}
      <div className="text-center mb-6">
        <h1 className="text-3xl font-bold text-gray-800 mb-2">
          Expense Management
        </h1>
        <p className="text-gray-600">
          Record and manage organizational expenses
        </p>

        {editingId && (
          <div className="mt-4 p-4 bg-yellow-100 border border-yellow-400 rounded-xl max-w-md mx-auto">
            <div className="flex items-center justify-center gap-2 text-yellow-800">
              <span className="font-semibold">
                Edit Mode – Expense #{editingId}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Form Section */}
      <div className="bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden">
        <div className="bg-primary text-white p-4">
          <h2 className="text-xl font-bold">
            {editingId ? "Edit Expense" : "Add New Expense"}
          </h2>
          <p className="text-sm">
            {editingId
              ? "Update expense information"
              : "Enter new expense details"}
          </p>
        </div>

        <div className="p-6">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <span className="text-red-500">*</span> Expense Purpose
                </label>
                <select
                  required
                  value={form.purpose}
                  onChange={(e) =>
                    setForm({ ...form, purpose: e.target.value })
                  }
                  className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-primary focus:border-primary bg-white"
                >
                  <option value="" disabled>Select an expense category</option>
                  {EXPENSE_CATEGORIES.map((cat, index) => (
                    <option key={index} value={`${cat.en} (${cat.fa})`}>
                      {cat.en} ({cat.fa})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <span className="text-red-500">*</span> Paid By
                </label>
                <input
                  required
                  placeholder="Example: Finance Department"
                  value={form.by}
                  onChange={(e) =>
                    setForm({ ...form, by: e.target.value })
                  }
                  className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-primary focus:border-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <span className="text-red-500">*</span> Amount (AFN)
                </label>
                <input
                  required
                  type="number"
                  step="0.01"
                  // ✅ Removed `min="0"` to allow negative amounts
                  value={form.amount}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      amount: e.target.value,
                    })
                  }
                  placeholder="e.g. 500.00 or -500.00 for refunds"
                  className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-primary focus:border-primary"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Use a negative value (e.g. -500) for refunds or corrections.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  <span className="text-red-500">*</span> Department
                </label>
                <select
                  required
                  value={form.departmentId}
                  onChange={(e) =>
                    setForm({ ...form, departmentId: e.target.value })
                  }
                  className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-primary focus:border-primary bg-white"
                >
                  <option value="">Select Department</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Description
              </label>
              <textarea
                placeholder="Additional details about the expense (optional)"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                rows={3}
                className="w-full border border-gray-300 rounded-lg px-4 py-3 focus:ring-2 focus:ring-primary focus:border-primary"
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-3 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 transition-colors"
              >
                {submitting
                  ? "Saving..."
                  : editingId
                  ? "Save Changes"
                  : "Save Expense"}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Expense Table with Pagination */}
      <ExpenseTable
        expenses={expenses}
        loading={loading}
        currentPage={currentPage}
        totalPages={totalPages}
        totalRecords={totalRecords}
        onPageChange={handlePageChange}
        onEdit={handleEdit}
        onDelete={handleDelete}
      />
    </div>
  );
};

export default ExpenseManager;