const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const authorizeRoles = require("../middlewares/authorizeRoles.middleware");
const controller = require("../controllers/catalog.controller");

const createCatalogRouter = ({ type }) => {
    const router = express.Router();
    const category = type === "categories";
    const handlers = category
        ? { list: controller.listCategories, adminList: controller.listAdminCategories, get: controller.getCategory, adminGet: controller.getAdminCategory, create: controller.createCategory, update: controller.updateCategory, active: controller.setCategoryActive, remove: controller.deleteCategory }
        : { list: controller.listServices, adminList: controller.listAdminServices, get: controller.getService, adminGet: controller.getAdminService, create: controller.createService, update: controller.updateService, active: controller.setServiceActive, remove: controller.deleteService };

    router.get("/", handlers.list);
    router.get("/admin", authMiddleware, authorizeRoles("admin", "manager"), handlers.adminList);
    router.get("/admin/:id", authMiddleware, authorizeRoles("admin", "manager"), handlers.adminGet);
    router.get("/:id", handlers.get);
    router.post("/", authMiddleware, authorizeRoles("admin", "manager"), handlers.create);
    router.patch("/:id", authMiddleware, authorizeRoles("admin", "manager"), handlers.update);
    router.patch("/:id/status", authMiddleware, authorizeRoles("admnpm in", "manager"), handlers.active);
    router.delete("/:id", authMiddleware, authorizeRoles("admin", "manager"), handlers.remove);
    return router;
};

module.exports = { categories: createCatalogRouter({ type: "categories" }), services: createCatalogRouter({ type: "services" }) };
