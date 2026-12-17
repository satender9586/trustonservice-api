const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const controller = require("../controllers/customer.controller");

const router = express.Router();
router.use(authMiddleware, authorizeRoles("admin", "manager"));

router.get("/", controller.listCustomers);
router.post("/", controller.createCustomer);
router.get("/:id/history", controller.getCustomerHistory);
router.post("/:id/addresses", controller.createAddress);
router.patch("/:id/addresses/:addressId", controller.updateAddress);
router.post("/:id/addresses/:addressId/default", controller.setDefaultAddress);
router.delete("/:id/addresses/:addressId", controller.deleteAddress);
router.patch("/:id/status", controller.setCustomerActive);
router.post("/:id/restore", controller.restoreCustomer);
router.get("/:id", controller.getCustomer);
router.patch("/:id", controller.updateCustomer);
router.delete("/:id", controller.archiveCustomer);

module.exports = router;
