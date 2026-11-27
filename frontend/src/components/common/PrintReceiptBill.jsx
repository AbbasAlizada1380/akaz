// components/common/PrintReceiptBill.jsx
// Generic A5 printable bill used for salary payments and debts.
import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import moment from "moment-jalaali";
import { FaPrint, FaTimes } from "react-icons/fa";

moment.loadPersian({ usePersianDigits: false, dialect: "persian-modern" });

export const fmtMoney = (n) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(
    Number(n || 0)
  ) + " AFN";

export const fmtShamsi = (d) => {
  if (!d) return "—";
  const m = moment(d);
  return m.isValid() ? m.format("jYYYY/jMM/jDD") : "—";
};

/* Shamsi + Gregorian, e.g. "1405/09/07 (2026-11-28)" */
export const fmtBoth = (d) => {
  if (!d) return "—";
  const m = moment(d);
  return m.isValid() ? `${m.format("jYYYY/jMM/jDD")} (${m.format("YYYY-MM-DD")})` : "—";
};

/**
 * Bilingual label. `label` may be a plain string or { en, fa }.
 *  inline  → "دری / English"
 *  stacked → Dari on top, English underneath (table headers)
 */
export const Bi = ({ label, stacked = false }) => {
  if (!label || typeof label !== "object") return <>{label}</>;
  if (stacked)
    return (
      <span className="inline-flex flex-col leading-tight">
        <span>{label.fa}</span>
        <span dir="ltr" className="text-[10px] font-normal text-gray-600">{label.en}</span>
      </span>
    );
  return (
    <>
      <bdi>{label.fa}</bdi> / <bdi dir="ltr">{label.en}</bdi>
    </>
  );
};

/**
 * Labels (title, info, columns, summary, emptyText) accept a string or { en, fa }.
 * Props
 *  title       – bill heading, e.g. "بل پرداخت معاش"
 *  billNumber  – shown top-left
 *  date        – record date (Date/string)
 *  info        – [{ label, value }] party / meta info
 *  columns     – [{ key, label, align? }]
 *  rows        – array of objects keyed by column.key
 *  emptyText   – shown when rows is empty
 *  summary     – [{ label, value, strong? }]
 *  note        – optional free text
 *  onClose
 */
export default function PrintReceiptBill({
  title,
  billNumber,
  date,
  info = [],
  columns = [],
  rows = [],
  emptyText = { fa: "هیچ موردی ثبت نشده است", en: "No items recorded" },
  summary = [],
  note,
  onClose,
}) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="receipt-bill-overlay fixed inset-0 bg-black/60 flex justify-center items-center z-[100] p-4 overflow-auto"
      onClick={onClose}
    >
      <div onClick={(e) => e.stopPropagation()}>
        <div
          id="receipt-bill-area"
          className="bg-white shadow-2xl rounded-lg py-10 overflow-hidden flex flex-col"
          style={{ width: "148mm", minHeight: "210mm", direction: "rtl" }}
        >
          {/* Header */}
          <div className="py-4 px-4 grid grid-cols-2 text-center">
            <div className="flex items-center justify-center">
              <span className="text-lg font-bold border-b-2 border-gray-800 pb-1 text-center">
                <Bi label={title} stacked />
              </span>
            </div>
            <div className="flex flex-col items-center mt-2 text-sm">
              <span className="font-semibold">
                <Bi label={{ fa: "نمبر بل", en: "Bill No" }} />: <bdi dir="ltr">{billNumber}</bdi>
              </span>
              <span className="font-medium">
                <Bi label={{ fa: "تاریخ", en: "Date" }} />: <bdi dir="ltr">{fmtBoth(date)}</bdi>
              </span>
              <span className="text-xs text-gray-600">
                <Bi label={{ fa: "تاریخ چاپ", en: "Printed" }} />:{" "}
                <bdi dir="ltr">{fmtBoth(new Date())}</bdi>
              </span>
            </div>
          </div>

          {/* Info */}
          <div className="px-4">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
              {info
                .filter((i) => i.value !== undefined && i.value !== null && i.value !== "")
                .map((i, idx) => (
                  <div key={idx} className="font-semibold">
                    <span><Bi label={i.label} />: </span>
                    <bdi className="font-normal">{i.value}</bdi>
                  </div>
                ))}
            </div>
          </div>

          {/* Items */}
          <div className="flex-1 p-4">
            {rows.length === 0 ? (
              <div className="text-center py-6 text-gray-500 text-sm border border-dashed border-gray-300 rounded-lg">
                <Bi label={emptyText} />
              </div>
            ) : (
              <table className="w-full text-xs border border-gray-300 border-collapse">
                <thead>
                  <tr className="font-semibold bg-gray-100">
                    {columns.map((c) => (
                      <th key={c.key} className="border border-gray-300 p-1 text-center">
                        <Bi label={c.label} stacked />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      {columns.map((c) => (
                        <td
                          key={c.key}
                          className={`border border-gray-300 p-1 text-${c.align || "center"}`}
                        >
                          <bdi>{r[c.key] ?? "—"}</bdi>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {note && (
              <div className="mt-3 text-xs text-gray-700">
                <span className="font-semibold">توضیحات / <span dir="ltr">Notes</span>: </span>
                {note}
              </div>
            )}
          </div>

          {/* Summary */}
          <div className="flex border-t border-gray-300 bg-gray-50">
            <div className="w-[58%] p-4 space-y-1 text-sm">
              {summary.map((s, i) => (
                <div
                  key={i}
                  className={`flex justify-between ${s.strong ? "font-bold" : "font-semibold"}`}
                >
                  <span className="whitespace-nowrap"><Bi label={s.label} />:</span>
                  <bdi dir="ltr" className="whitespace-nowrap ps-2">{s.value}</bdi>
                </div>
              ))}
            </div>
            <div className="w-[42%] p-4 flex flex-col justify-end text-xs text-center gap-8">
              <div className="grid grid-cols-2 gap-4">
                <div className="border-t border-gray-500 pt-1">
                  <Bi label={{ fa: "امضای دریافت‌کننده", en: "Receiver's Signature" }} stacked />
                </div>
                <div className="border-t border-gray-500 pt-1">
                  <Bi label={{ fa: "امضای مسئول", en: "Authorized Signature" }} stacked />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="receipt-bill-actions flex justify-center gap-3 mt-4">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded-lg flex items-center gap-2 shadow-lg"
          >
            <FaTimes size={14} /> Close / بستن
          </button>
          <button
            onClick={() => window.print()}
            className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg flex items-center gap-2 shadow-lg"
          >
            <FaPrint size={14} /> Print / چاپ بل
          </button>
        </div>
      </div>

      <style>{`
        @media print {
          @page { size: A5 portrait; margin: 2mm; }
          body > *:not(.receipt-bill-overlay) { display: none !important; }
          html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
          .receipt-bill-overlay { position: static !important; display: block !important; background: none !important; padding: 0 !important; overflow: visible !important; }
          .receipt-bill-actions { display: none !important; }
          #receipt-bill-area {
            position: static;
            width: 148mm !important; min-height: 210mm !important;
            margin: 0;
            padding-right: 20px; padding-left: 5px;
            padding-top: 28mm; padding-bottom: 10mm;
            box-shadow: none !important; border-radius: 0 !important;
          }
          #receipt-bill-area .bg-gray-50, #receipt-bill-area .bg-gray-100 {
            -webkit-print-color-adjust: exact; print-color-adjust: exact;
          }
        }
      `}</style>
    </div>,
    document.body
  );
}
