
const express = require("express");
const router = express.Router();

const {
  getUserProfile,
  updateUserProfile,
  changePassword,
  requestEmailChange
} = require("../controllers/userController");

const { protect } = require("../middleware/authMiddleware");

router.use(protect);

router.get("/profile", getUserProfile);
router.put("/profile", updateUserProfile);
router.patch("/change-password", changePassword);
router.post("/email-change/request", requestEmailChange);

module.exports = router;
