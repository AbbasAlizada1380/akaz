// routes/reportRoutes.js
import express from 'express';
import { getReports } from '../Controllers/ReportController.js';
import { getAnnualReport } from '../Controllers/AnnualReportController.js';

const ReportRoute = express.Router();

// GET /api/reports – fetch financial reports with optional filters
ReportRoute.get('/', getReports);

// GET /report/annual?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD – year-end report (راپور آخر سال)
ReportRoute.get('/annual', getAnnualReport);

export default ReportRoute;