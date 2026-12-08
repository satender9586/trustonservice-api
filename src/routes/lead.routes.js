const app = require("express")
const router = app.Router()
const { createLead,
    //  getAllLeads, getLeadById, updateLead, deleteLead 
    } = require("../controllers/lead.controllers");
const authMiddleware = require("../middlewares/auth.middleware");

router.post("/", createLead);
// router.get("/", authMiddleware, getAllLeads);
// router.get("/:id", authMiddleware, getLeadById);
// router.put("/:id", authMiddleware, updateLead);
// router.delete("/:id", authMiddleware, deleteLead);

module.exports = router;