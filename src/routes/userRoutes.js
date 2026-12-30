
import express from "express";

import {
    registerLimiter,
    authLimiter,
    forgotPasswordLimiter,
    resetPasswordLimiter,
    changePasswordLimiter,
    profileUpdateLimiter,
    resumeUpdateLimiter
} from "../middlewares/rateLimiter.js";

import {
    registerUser,
    loginUser,
    logoutUser,
    getCurrentUser,
    updateUser,
    changePassword,
    deleteUser,
    updateResume,
    forgotPassword,
    resetPassword,
    getAllUsers
} from "../controllers/User.controller.js";

import { authMiddleware, authorizeRoles } from "../middlewares/authMiddleware.js";
import { upload } from "../middlewares/multer.middleware.js";

const router = express.Router();

// Registration & Authentication
router.post(
    "/register",
    registerLimiter,
    upload.fields([{ name: "resume", maxCount: 2 }]),
    registerUser
);

router.post("/login", authLimiter, loginUser);

router.get("/logout", logoutUser);
router.post("/logout", logoutUser);

router.get("/me", authMiddleware, getCurrentUser);

// Profile Management
router.put(
    "/update-profile",
    authMiddleware,
    profileUpdateLimiter,
    updateUser
);

router.put(
    "/change-password",
    authMiddleware,
    changePasswordLimiter,
    changePassword
);

router.delete(
    "/delete-user/:id",
    authMiddleware,
    deleteUser
);

router.patch(
    "/update-resume",
    authMiddleware,
    resumeUpdateLimiter,
    upload.single("resume"),
    updateResume
);

// Forgot Password & Reset Password
router.post(
    "/forgot-password",
    forgotPasswordLimiter,
    forgotPassword
);

router.post(
    "/reset-password/:token",
    resetPasswordLimiter,
    resetPassword
);

// Admin
router.get(
    "/all-users",
    authMiddleware,
    authorizeRoles("admin"),
    getAllUsers
);

export default router;
