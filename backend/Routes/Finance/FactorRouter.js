// routes/factorRouter.js
import express from 'express';
import {
  getAllFactors,
  getFactorById,
  getFactorsByDateRange,
  getFactorsBySeller
} from '../../Controllers/Finance/FactorController.js';

const FactorRouter = express.Router();

// GET all factors (with pagination)
FactorRouter.get('/', getAllFactors);

// GET factors by date range (query params: from, to, sellerId optional)
// NOTE: must be registered BEFORE '/:id', otherwise "range" is treated as an id
FactorRouter.get('/range', getFactorsByDateRange);

// GET factor by ID
FactorRouter.get('/:id', getFactorById);

// GET factors by seller ID
FactorRouter.get('/seller/:sellerId', getFactorsBySeller);

export default FactorRouter;