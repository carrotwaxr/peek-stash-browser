import express from "express";
import { updateServerDefaultTheme } from "../controllers/customTheme.js";
import { authenticate, requireAdmin } from "../middleware/auth.js";
import { authenticated } from "../utils/routeHelpers.js";

const router = express.Router();

// Set the theme of every user who has not chosen one (admin only)
router.put(
  "/",
  authenticate,
  requireAdmin,
  authenticated(updateServerDefaultTheme)
);

export default router;
