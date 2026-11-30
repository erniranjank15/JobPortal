
import express, { Router } from "express";

import {
    createJob,
    getAllJobs,
    getJobById,
    updateJob,
    deleteJob,
    searchJob,
} from "../controllers/Job.controller.js";

import {
    authMiddleware,
    authorizeRoles
} from "../middlewares/authMiddleware.js";

import {
    createJobLimiter,
    searchJobLimiter,
    getJobsLimiter,
    updateJobLimiter,
    deleteJobLimiter
} from "../middlewares/rateLimiter.js";

const router = Router();

// Create job - Recruiter only
router.post(
    "/create",
    authMiddleware,
    authorizeRoles("recruiter"),
    createJobLimiter,
    createJob
);

// Get all jobs - Public
router.get("/all", getJobsLimiter, getAllJobs);

// Search jobs - Public
router.get("/search", searchJobLimiter, searchJob);

// Get single job - Public (global limiter applies)
router.get("/:id", getJobById);

// Update job - Recruiter and Admin
router.put(
    "/update/:id",
    authMiddleware,
    authorizeRoles("recruiter", "admin"),
    updateJobLimiter,
    updateJob
);

// Delete job - Recruiter and Admin
router.delete(
    "/delete/:id",
    authMiddleware,
    authorizeRoles("recruiter", "admin"),
    deleteJobLimiter,
    deleteJob
);

export default router;
