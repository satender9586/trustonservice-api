const LeadSchema = require("../models/lead.model");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");

// create lead
const createLead = async (req, res) => {
    const { firstname, lastname, email, phone, category, services, description } = req.body;

    try {
        // check required field are exists
        const isAllFieldsPresent = [firstname, email, phone, category, services].every(field => field && field.toLowerCase().trim() != "")
 
        if(!isAllFieldsPresent){
            return res.status(400).json(new ApiError(400, "All required fields are not provided", []));
        }

        const lead = new LeadSchema({
            firstname,
            lastname,
            email,
            phone,
            category,
            services,
            description
        });

        const savedLead = await lead.save();
        return res.status(201).json(new ApiResponse(201, "Lead created successfully", savedLead));
        
    }
    catch (error) {
        return res.status(400).json(new ApiError(400, "Failed to create lead", [error.message]));
    }

}

// get all leads
const getAllLeads = async (req, res) => {
    try {

        // get all leads
        const leads = await LeadSchema.find()
        if(!leads){
            return res.status(404).json(new ApiError(400, "Leads does not exists", [error.message]));
        }

        return res.status(200).json(new ApiResponse(200, "leads retrive successfully!", leads))

    }catch (error){
         return res.status(400).json(new ApiError(400, "Failed to retrive all leads", [error.message]));
    }
}

module.exports = { createLead , getAllLeads };