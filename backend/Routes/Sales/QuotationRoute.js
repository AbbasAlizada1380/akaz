import express from "express";
import {
  createQuotation,
  getQuotations,
  getQuotationById,
  updateQuotation,
  setQuotationStatus,
  deleteQuotation,
} from "../../Controllers/Sales/QuotationController.js";

const QuotationRoute = express.Router();

// To convert a quotation into an invoice, POST /sells with { ...sale payload, quotationId }
QuotationRoute.post("/", createQuotation);
QuotationRoute.get("/", getQuotations);
QuotationRoute.get("/:id", getQuotationById);
QuotationRoute.put("/:id", updateQuotation);
QuotationRoute.patch("/:id/status", setQuotationStatus);
QuotationRoute.delete("/:id", deleteQuotation);

export default QuotationRoute;
