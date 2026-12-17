const express=require("express");
const authMiddleware=require("../middlewares/auth.middleware");
const authorizeRoles=require("../middlewares/authorizeRoles.middleware");
const {listAuditEvents}=require("../controllers/audit.controller");
const router=express.Router(); router.use(authMiddleware,authorizeRoles("admin")); router.get("/",listAuditEvents); module.exports=router;
