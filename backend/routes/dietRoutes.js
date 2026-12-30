import express from 'express';
import { uploadDietPlan, getClientDietPlan, getMyDietPlan } from '../controllers/dietController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';
import upload from '../middleware/uploadMiddleware.js';

const router = express.Router();

router.use(protect);

router.get(
  '/client/:clientId',
  authorize('coach', 'admin'),
  getClientDietPlan
);

router.post(
  '/upload',
  authorize('coach', 'admin'),
  upload.single('dietFile'),
  uploadDietPlan
);

router.get('/my-plan', authorize('client'), getMyDietPlan);

export default router;
