
import express, { Router } from "express";

import {
    applyJob,
    getJobApplications,
    getUserApplications,
    applicationStatus,
} from "../controllers/Application.controller.js";

import {
    authMiddleware,
    authorizeRoles
} from "../middlewares/authMiddleware.js";

import {
    applyJobLimiter,
    myApplicationsLimiter,
    getJobApplicationsLimiter,
    applicationStatusLimiter
} from "../middlewares/rateLimiter.js";

const router = Router();

// Applicant views own applications
router.get(
    "/my-applications",
    authMiddleware,
    authorizeRoles("applicant"),
    myApplicationsLimiter,
    getUserApplications
);

// Applicant applies for job
router.post(
    "/apply/:jobId",
    authMiddleware,
    authorizeRoles("applicant"),
    applyJobLimiter,
    applyJob
);

// Recruiter views applications for a job
router.get(
    "/job/:jobId",
    authMiddleware,
    authorizeRoles("recruiter", "admin"),
    getJobApplicationsLimiter,
    getJobApplications
);

// Recruiter updates application status
router.put(
    "/status/:applicationId",
    authMiddleware,
    authorizeRoles("recruiter", "admin"),
    applicationStatusLimiter,
    applicationStatus
);

export default router;
