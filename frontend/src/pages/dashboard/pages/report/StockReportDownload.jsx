import React, { useState, useEffect } from "react";
import axios from "axios";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import moment from "moment-jalaali";
import * as XLSX from "xlsx";
import { saveAs } from "file-saver";

const BASE_URL = import.meta.env.VITE_BASE_URL || "http://localhost:5000/api";

// ✅ Persian locale setup for Shamsi dates
moment.loadPersian({ usePersianDigits: false, dialect: "persian-modern" });

// ✅ Shamsi formatter
const formatShamsi = (date, includeTime = false) => {
  if (!date) return "-";
  try {
    return moment(date).format(includeTime ? "jYYYY/jMM/jDD HH:mm" : "jYYYY/jMM/jDD");
  } catch {
    return "-";
  }
};

const StockReportDownload = () => {
  const [stocks, setStocks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedDept, setSelectedDept] = useState("");

  // Fetch stocks on mount
  useEffect(() => {
    fetchStocks();
  }, []);

  const fetchStocks = async () => {
    setLoading(true);
    setError("");
    try {
      // Fetch all stocks (limit 1000 to get everything)
      const res = await axios.get(`${BASE_URL}/stockExist?limit=1000`);
      if (res.data.success) {
        setStocks(res.data.data || []);
      } else {
        setError("Failed to fetch stock data.");
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to fetch stock data.");
    } finally {
      setLoading(false);
    }
  };

  // Filter data by selected department
  const getFilteredStocks = () => {
    if (!selectedDept) return stocks;
    return stocks.filter((s) => s.departmentId === parseInt(selectedDept));
  };

  // Group stocks by department
  const groupByDepartment = (stocksList) => {
    return stocksList.reduce((acc, stock) => {
      const deptName = stock.stockExistDepartment?.name || "Unknown Department";
      const deptId = stock.departmentId || "N/A";
      const key = `${deptId}-${deptName}`;
      
      if (!acc[key]) {
        acc[key] = {
          departmentId: deptId,
          departmentName: deptName,
          items: [],
          totalAmount: 0,
          totalValue: 0,
        };
      }
      
      acc[key].items.push(stock);
      acc[key].totalAmount += parseFloat(stock.amount || 0);
      acc[key].totalValue += parseFloat(stock.amount || 0) * parseFloat(stock.unit_price || 0);
      
      return acc;
    }, {});
  };

  // ─────────────────────────────────────────────────────────
  // PDF Download
  // ─────────────────────────────────────────────────────────
  const handleDownloadPDF = () => {
    if (!stocks.length) {
      alert("No stock data available.");
      return;
    }

    try {
      const filtered = getFilteredStocks();
      if (!filtered.length) {
        alert("No stock data for selected department.");
        return;
      }

      const grouped = groupByDepartment(filtered);
      const deptKeys = Object.keys(grouped);

      const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 40;
      let isFirstPage = true;

      deptKeys.forEach((key, index) => {
        const dept = grouped[key];

        if (!isFirstPage) {
          doc.addPage();
        }
        isFirstPage = false;

        // Department header
        doc.setFontSize(16);
        doc.text(`Stock Report - Department: ${dept.departmentName}`, pageWidth / 2, 50, { align: "center" });
        
        doc.setFontSize(10);
        doc.text(`Department ID: ${dept.departmentId}`, pageWidth / 2, 70, { align: "center" });
        doc.text(`Generated on: ${formatShamsi(new Date(), true)}`, pageWidth / 2, 85, { align: "center" });

        // Table headers
        const headers = [
          ["Code", "Name", "Quantity", "Unit Price (؋)", "Sell Price (؋)", "Total Value (؋)", "Created At"]
        ];

        // Table body
        const body = dept.items.map((s) => [
          s.code_number || "-",
          s.name || "-",
          parseFloat(s.amount || 0).toLocaleString(),
          parseFloat(s.unit_price || 0).toLocaleString(),
          parseFloat(s.sell_price || 0).toLocaleString(),
          (parseFloat(s.amount || 0) * parseFloat(s.unit_price || 0)).toLocaleString(),
          formatShamsi(s.createdAt),
        ]);

        autoTable(doc, {
          startY: 105,
          head: headers,
          body: body,
          theme: "grid",
          styles: { fontSize: 9, cellPadding: 5, halign: "center" },
          headStyles: { fillColor: [41, 128, 185], textColor: 255, fontStyle: "bold" },
          alternateRowStyles: { fillColor: [240, 245, 250] },
          margin: { left: margin, right: margin },
        });

        // Totals row
        const finalY = doc.lastAutoTable.finalY + 15;
        doc.setFontSize(11);
        doc.text(
          `Total Items: ${dept.items.length}   |   Total Quantity: ${dept.totalAmount.toLocaleString()}   |   Total Value: ${dept.totalValue.toLocaleString()} ؋`,
          pageWidth - margin,
          finalY,
          { align: "right" }
        );
      });

      // Page numbers
      const pageCount = doc.internal.getNumberOfPages();
      const pageHeight = doc.internal.pageSize.getHeight();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(9);
        doc.text(`${i} / ${pageCount}`, pageWidth - margin, pageHeight - 30, { align: "right" });
      }

      doc.save(`Stock_Report_${moment().format("jYYYY-jMM-jDD")}.pdf`);
    } catch (err) {
      console.error(err);
      alert("Failed to generate PDF.");
    }
  };

  // ─────────────────────────────────────────────────────────
  // Excel Download
  // ─────────────────────────────────────────────────────────
  const handleDownloadExcel = () => {
    if (!stocks.length) {
      alert("No stock data available.");
      return;
    }

    try {
      const filtered = getFilteredStocks();
      if (!filtered.length) {
        alert("No stock data for selected department.");
        return;
      }

      const grouped = groupByDepartment(filtered);
      const deptKeys = Object.keys(grouped);

      const workbook = XLSX.utils.book_new();

      deptKeys.forEach((key) => {
        const dept = grouped[key];

        // Build sheet rows
        const sheetRows = [
          [`Stock Report - ${dept.departmentName}`],
          [`Department ID: ${dept.departmentId}`],
          [`Generated: ${formatShamsi(new Date(), true)}`],
          [],
          ["Code", "Name", "Quantity", "Unit Price (؋)", "Sell Price (؋)", "Total Value (؋)", "Created At"],
          ...dept.items.map((s) => [
            s.code_number || "-",
            s.name || "-",
            parseFloat(s.amount || 0),
            parseFloat(s.unit_price || 0),
            parseFloat(s.sell_price || 0),
            (parseFloat(s.amount || 0) * parseFloat(s.unit_price || 0)),
            formatShamsi(s.createdAt),
          ]),
          [],
          ["", "", `Total Items: ${dept.items.length}`, "", "", dept.totalValue, ""],
        ];

        const worksheet = XLSX.utils.aoa_to_sheet(sheetRows);
        
        // Adjust column widths
        worksheet["!cols"] = [
          { wch: 15 }, // Code
          { wch: 25 }, // Name
          { wch: 12 }, // Quantity
          { wch: 15 }, // Unit Price
          { wch: 15 }, // Sell Price
          { wch: 18 }, // Total Value
          { wch: 18 }, // Created At
        ];

        // Sheet name: Excel limits to 31 chars and no special chars
        let sheetName = dept.departmentName.replace(/[\\\/\?\*\[\]:]/g, "").slice(0, 28);
        if (!sheetName) sheetName = `Dept_${dept.departmentId}`;
        
        // Ensure unique sheet names
        let finalName = sheetName;
        let counter = 1;
        while (workbook.SheetNames.includes(finalName)) {
          finalName = `${sheetName.slice(0, 26)}_${counter}`;
          counter++;
        }

        XLSX.utils.book_append_sheet(workbook, worksheet, finalName);
      });

      // Add a summary sheet at the end
      const summaryRows = [
        ["Stock Summary by Department"],
        [`Generated: ${formatShamsi(new Date(), true)}`],
        [],
        ["Department", "Department ID", "Items Count", "Total Quantity", "Total Value (؋)"],
        ...deptKeys.map((key) => {
          const dept = grouped[key];
          return [
            dept.departmentName,
            dept.departmentId,
            dept.items.length,
            dept.totalAmount,
            dept.totalValue,
          ];
        }),
        [],
        ["TOTAL", "", Object.values(grouped).reduce((s, d) => s + d.items.length, 0), Object.values(grouped).reduce((s, d) => s + d.totalAmount, 0), Object.values(grouped).reduce((s, d) => s + d.totalValue, 0)],
      ];
      const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
      summarySheet["!cols"] = [{ wch: 25 }, { wch: 15 }, { wch: 12 }, { wch: 15 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");

      const excelBuffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
      const blob = new Blob([excelBuffer], { type: "application/octet-stream" });
      saveAs(blob, `Stock_Report_${moment().format("jYYYY-jMM-jDD")}.xlsx`);
    } catch (err) {
      console.error(err);
      alert("Failed to generate Excel.");
    }
  };

  // Get unique departments for filter dropdown
  const uniqueDepartments = Array.from(
    new Map(
      stocks.map((s) => [
        s.departmentId,
        { id: s.departmentId, name: s.stockExistDepartment?.name || "Unknown" },
      ])
    ).values()
  );

  return (
    <div className="p-6 bg-white rounded-xl shadow-md">
      <h2 className="text-2xl font-bold mb-6">Stock Report Download</h2>
      {/* <p className="text-sm text-gray-600 mb-4">
        Download stock inventory in PDF or Excel, with each department separated into its own table/sheet.
      </p> */}

      {/* Filter */}
      <div className="mb-6 flex flex-wrap gap-4 items-end">
        <div className="space-y-1">
          <label className="block text-sm font-medium text-gray-700">Filter by Department</label>
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="w-64 px-4 py-2 border border-gray-300 rounded-lg"
          >
            <option value="">All Departments</option>
            {uniqueDepartments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} (ID: {d.id})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Stats */}
      {/* {!loading && !error && stocks.length > 0 && (
        <div className="bg-gray-50 p-4 rounded-lg mb-4">
          <p className="text-sm text-gray-600">
            <span className="font-semibold">Total Stock Items:</span> {getFilteredStocks().length}
          </p>
          <p className="text-sm text-gray-600">
            <span className="font-semibold">Departments:</span>{" "}
            {Object.keys(groupByDepartment(getFilteredStocks())).length}
          </p>
        </div>
      )} */}

      {/* Download buttons */}
      <div className="flex flex-wrap gap-3 mb-6">
        <button
          onClick={handleDownloadPDF}
          disabled={loading || stocks.length === 0}
          className="bg-cyan-800 text-white px-5 py-2 rounded hover:bg-cyan-700 disabled:bg-gray-400 transition"
        >
          Download Stock PDF
        </button>
        <button
          onClick={handleDownloadExcel}
          disabled={loading || stocks.length === 0}
          className="bg-green-700 text-white px-5 py-2 rounded hover:bg-green-600 disabled:bg-gray-400 transition"
        >
          Download Stock Excel
        </button>
      </div>

      {/* Loading / Error */}
      {loading && (
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto"></div>
          <p className="mt-2 text-gray-500">Loading stock data...</p>
        </div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {/* Preview table */}
      {/* {!loading && !error && stocks.length > 0 && (
        <div className="mt-6">
          <h3 className="text-lg font-semibold mb-3">Preview</h3>
          {Object.entries(groupByDepartment(getFilteredStocks())).map(([key, dept]) => (
            <div key={key} className="mb-6 border border-gray-200 rounded-lg overflow-hidden">
              <div className="bg-blue-50 px-4 py-2 border-b border-gray-200">
                <h4 className="font-semibold text-blue-800">
                  {dept.departmentName} (ID: {dept.departmentId})
                </h4>
                <p className="text-xs text-blue-600">
                  {dept.items.length} items | Total Quantity: {dept.totalAmount.toLocaleString()} | Total Value: {dept.totalValue.toLocaleString()} ؋
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full bg-white">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="px-3 py-2 text-xs font-medium text-gray-600 text-left">Code</th>
                      <th className="px-3 py-2 text-xs font-medium text-gray-600 text-left">Name</th>
                      <th className="px-3 py-2 text-xs font-medium text-gray-600 text-right">Quantity</th>
                      <th className="px-3 py-2 text-xs font-medium text-gray-600 text-right">Unit Price</th>
                      <th className="px-3 py-2 text-xs font-medium text-gray-600 text-right">Sell Price</th>
                      <th className="px-3 py-2 text-xs font-medium text-gray-600 text-right">Total Value</th>
                      <th className="px-3 py-2 text-xs font-medium text-gray-600 text-center">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dept.items.map((s) => (
                      <tr key={s.id} className="border-t border-gray-100 hover:bg-gray-50">
                        <td className="px-3 py-2 text-sm">{s.code_number || "-"}</td>
                        <td className="px-3 py-2 text-sm">{s.name || "-"}</td>
                        <td className="px-3 py-2 text-sm text-right">{parseFloat(s.amount || 0).toLocaleString()}</td>
                        <td className="px-3 py-2 text-sm text-right">{parseFloat(s.unit_price || 0).toLocaleString()}</td>
                        <td className="px-3 py-2 text-sm text-right">{parseFloat(s.sell_price || 0).toLocaleString()}</td>
                        <td className="px-3 py-2 text-sm text-right font-semibold">
                          {(parseFloat(s.amount || 0) * parseFloat(s.unit_price || 0)).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-sm text-center">{formatShamsi(s.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50">
                    <tr>
                      <td colSpan="2" className="px-3 py-2 text-sm font-semibold text-right">Totals:</td>
                      <td className="px-3 py-2 text-sm font-semibold text-right">{dept.totalAmount.toLocaleString()}</td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2 text-sm font-semibold text-right">{dept.totalValue.toLocaleString()} ؋</td>
                      <td className="px-3 py-2"></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ))}
        </div>
      )} */}
    </div>
  );
};

export default StockReportDownload;