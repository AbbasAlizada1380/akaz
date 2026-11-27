import express from "express";
import {
  createStockDamage,
  getAllStockDamage,
  deleteStockDamage,
} from "../../Controllers/Stock/StockDamageController.js";

const StockDamageRoute = express.Router();

StockDamageRoute.post("/", createStockDamage);
StockDamageRoute.get("/", getAllStockDamage);
StockDamageRoute.delete("/:id", deleteStockDamage);

export default StockDamageRoute;
