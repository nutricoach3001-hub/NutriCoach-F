import DietPlan from '../models/DietPlan.js';
import Client from '../models/Client.js';
import Notification from '../models/Notification.js';
import { uploadToCloudinary, deleteFromCloudinary } from '../services/cloudinaryService.js';

const assertClientAccess = async (clientId, user, res) => {
  const client = await Client.findById(clientId);
  if (!client) {
    res.status(404);
    throw new Error('Client not found');
  }
  if (user.role === 'coach' && (!client.coach || client.coach.toString() !== user._id.toString())) {
    res.status(403);
    throw new Error('Not authorized. This client does not belong to you.');
  }
  return client;
};

const parseArrayField = (value, fieldName, res) => {
  if (value === undefined) return undefined;
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      res.status(400);
      throw new Error(`Invalid JSON format for ${fieldName}`);
    }
  }
  if (!Array.isArray(parsed)) {
    res.status(400);
    throw new Error(`${fieldName} must be an array`);
  }
  return parsed;
};

const sanitizeRows = (rows) =>
  rows
    .map((r) => ({
      time: String(r?.time ?? '').trim(),
      meal: String(r?.meal ?? '').trim(),
      foodItem: String(r?.foodItem ?? '').trim(),
      suggestedQuantity: String(r?.suggestedQuantity ?? '').trim()
    }))
    .filter((r) => r.time || r.meal || r.foodItem || r.suggestedQuantity);

const sanitizePrinciples = (principles) =>
  principles.map((p) => String(p ?? '').trim()).filter(Boolean);

// @desc    Get diet plan for a specific client
// @route   GET /api/diet-plans/client/:clientId
// @access  Private (Coach, Admin)
export const getClientDietPlan = async (req, res, next) => {
  const { clientId } = req.params;

  try {
    await assertClientAccess(clientId, req.user, res);
    const dietPlan = await DietPlan.findOne({ client: clientId }).sort({ createdAt: -1 });

    res.json({
      success: true,
      data: dietPlan || null
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create or update diet plan for a client
// @route   POST /api/diet-plans/upload
// @access  Private (Coach, Admin)
export const uploadDietPlan = async (req, res, next) => {
  const {
    clientId,
    title,
    rows,
    hydration,
    caution,
    principles,
    beginner,
    intermediate,
    advanced,
    weightLoss
  } = req.body;
  const userId = req.user._id;

  try {
    if (!clientId) {
      res.status(400);
      throw new Error('clientId is required. Diet plans must belong to a specific client.');
    }

    const client = await assertClientAccess(clientId, req.user, res);
    let dietPlan = await DietPlan.findOne({ client: clientId });

    const parsedRows = parseArrayField(rows, 'rows', res);
    const cleanedRows = parsedRows !== undefined ? sanitizeRows(parsedRows) : undefined;
    const parsedPrinciples = parseArrayField(principles, 'principles', res);
    const cleanedPrinciples = parsedPrinciples !== undefined ? sanitizePrinciples(parsedPrinciples) : undefined;

    let fileUrl = null;
    if (req.file) {
      // Delete old file from Cloudinary if exists
      if (dietPlan && dietPlan.fileUrl && dietPlan.fileUrl.public_id) {
        await deleteFromCloudinary(dietPlan.fileUrl.public_id, 'raw');
      }
      const uploadResult = await uploadToCloudinary(req.file.path, 'diets');
      fileUrl = {
        secure_url: uploadResult.secure_url,
        public_id: uploadResult.public_id
      };
    }

    const nextTitle = title !== undefined ? String(title).trim() : (dietPlan?.title || '');
    const nextHydration = hydration !== undefined ? String(hydration).trim() : (dietPlan?.hydration || '');
    const nextCaution = caution !== undefined ? String(caution).trim() : (dietPlan?.caution || '');
    const nextRows = cleanedRows !== undefined ? cleanedRows : (dietPlan?.rows || []);
    const nextPrinciples = cleanedPrinciples !== undefined ? cleanedPrinciples : (dietPlan?.principles || []);
    const nextBeginner = beginner !== undefined ? beginner : (dietPlan?.beginner || '');
    const nextIntermediate = intermediate !== undefined ? intermediate : (dietPlan?.intermediate || '');
    const nextAdvanced = advanced !== undefined ? advanced : (dietPlan?.advanced || '');
    const nextWeightLoss = weightLoss !== undefined ? weightLoss : (dietPlan?.weightLoss || '');
    const hasFile = Boolean(fileUrl?.secure_url || dietPlan?.fileUrl?.secure_url);

    const hasContent = Boolean(
      hasFile ||
      nextTitle ||
      nextHydration ||
      nextCaution ||
      nextRows.length > 0 ||
      nextPrinciples.length > 0 ||
      nextBeginner.trim() ||
      nextIntermediate.trim() ||
      nextAdvanced.trim() ||
      nextWeightLoss.trim()
    );

    if (!hasContent) {
      res.status(400);
      throw new Error('Please add at least one diet plan entry before saving.');
    }

    if (dietPlan) {
      dietPlan.title = nextTitle;
      dietPlan.rows = nextRows;
      dietPlan.hydration = nextHydration;
      dietPlan.caution = nextCaution;
      dietPlan.principles = nextPrinciples;
      dietPlan.beginner = nextBeginner;
      dietPlan.intermediate = nextIntermediate;
      dietPlan.advanced = nextAdvanced;
      dietPlan.weightLoss = nextWeightLoss;
      dietPlan.approved = true;
      if (fileUrl) dietPlan.fileUrl = fileUrl;
      await dietPlan.save();
    } else {
      dietPlan = await DietPlan.create({
        client: clientId,
        coach: client.coach || userId,
        title: nextTitle,
        rows: nextRows,
        hydration: nextHydration,
        caution: nextCaution,
        principles: nextPrinciples,
        beginner: nextBeginner,
        intermediate: nextIntermediate,
        advanced: nextAdvanced,
        weightLoss: nextWeightLoss,
        approved: true,
        fileUrl: fileUrl || { secure_url: null, public_id: null }
      });
    }

    // Send Notification to Client
    await Notification.create({
      recipientType: 'client',
      recipientId: clientId,
      text: 'Your diet plan has been uploaded or updated by your coach.',
      type: 'diet_uploaded'
    });

    res.status(201).json({
      success: true,
      message: 'Diet plan saved successfully',
      data: dietPlan
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get diet plan for logged in client
// @route   GET /api/diet-plans/my-plan
// @access  Private (Client)
export const getMyDietPlan = async (req, res, next) => {
  const clientId = req.user._id;

  try {
    const dietPlan = await DietPlan.findOne({ client: clientId }).sort({ createdAt: -1 });

    if (!dietPlan) {
      return res.json({
        success: true,
        message: 'No diet plan assigned yet.',
        data: null
      });
    }

    res.json({
      success: true,
      data: dietPlan
    });
  } catch (error) {
    next(error);
  }
};
