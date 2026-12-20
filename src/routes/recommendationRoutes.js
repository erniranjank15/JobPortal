
import express, { Router } from "express";

import {
    getJobRecommendations,
} from "../controllers/recommendation.controller.js";

import {
    authMiddleware,
    authorizeRoles
} from "../middlewares/authMiddleware.js";

import {
    recommendationLimiter
} from "../middlewares/rateLimiter.js";

const router = Router();

// AI-powered candidate recommendations for a job (recruiter / admin only)
router.get(
    "/:jobId",
    authMiddleware,
    authorizeRoles("recruiter", "admin"),
    recommendationLimiter,
    getJobRecommendations
);

export default router;
