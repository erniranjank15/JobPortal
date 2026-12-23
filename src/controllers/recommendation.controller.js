import mongoose from "mongoose";
import { Job } from "../models/Job.js"
import { User } from "../models/User.js"
import { Application } from "../models/Application.js"
import { asyncHandler } from "../utils/asyncHandler.js"
import ApiError from "../utils/ApiError.js"
import ApiResponse from "../utils/ApiResponse.js"
import { generateRecommendations } from "../services/aiRecommendationService.js";
import { extractResumeTextFromUrl } from "../utils/resumeParser.js";

// Get AI-powered candidate recommendations for a job
// Recruiter can only get recommendations for jobs they posted; admin can see all.
const getJobRecommendations = asyncHandler(async (req, res) => {
    const { jobId } = req.params;

    if (!jobId || !mongoose.Types.ObjectId.isValid(jobId)) {
        throw new ApiError(400, "Valid Job ID is required");
    }

    const job = await Job.findById(jobId);
    if (!job) {
        throw new ApiError(404, "Job not found");
    }

    // Authorization: recruiter must own the job; admin can view any
    if (req.user.role === "recruiter" && job.postedBy?.toString() !== req.user.id.toString()) {
        throw new ApiError(403, "Access denied. You can only get recommendations for your own jobs.");
    }

    const applications = await Application.find({ job: jobId })
        .populate("applicant", "name email resume resumeText")
        .sort({ createdAt: -1 });

    if (applications.length === 0) {
        return res.status(200).json(
            new ApiResponse(
                200,
                {
                    jobId: job._id,
                    jobTitle: job.title,
                    company: job.company,
                    totalApplications: 0,
                    evaluated: 0,
                    recommendations: [],
                },
                "No applications found for this job"
            )
        );
    }

    const applicants = applications.map((app) => app.applicant).filter(Boolean);

    // Backfill missing resumeText from Cloudinary PDF URLs for existing applicants
    await Promise.all(
        applicants.map(async (applicant) => {
            if ((!applicant.resumeText || !applicant.resumeText.trim()) && applicant.resume) {
                const extracted = await extractResumeTextFromUrl(applicant.resume);
                if (extracted) {
                    applicant.resumeText = extracted;
                    await User.findByIdAndUpdate(applicant._id, { resumeText: extracted }).catch(() => {});
                }
            }
        })
    );

    const jobContext = [
        `Title: ${job.title}`,
        job.company ? `Company: ${job.company}` : "",
        Array.isArray(job.skills) && job.skills.length ? `Required Skills: ${job.skills.join(", ")}` : "",
        `Description: ${job.description}`,
    ]
        .filter(Boolean)
        .join("\n");

    const recommendations = await generateRecommendations(jobContext, applicants, job.skills || []);

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                jobId: job._id,
                jobTitle: job.title,
                company: job.company,
                totalApplications: applications.length,
                evaluated: recommendations.length,
                recommendations,
            },
            "Candidate recommendations generated successfully"
        )
    );
});

export { getJobRecommendations };
