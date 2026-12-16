const mongoose = require("mongoose");
const Category = require("../models/category.model");
const Service = require("../models/service.model");
const ApiError = require("../utils/ApiError");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const categoryFields = ["categoryname", "slug", "description", "image", "sortorder"];
const serviceFields = ["servicename", "category", "slug", "description", "image", "sortorder", "startingPrice", "staringPrice", "durationMinutes", "warrantyDays"];

const pageOptions = ({ page = 1, limit = 20 } = {}) => ({ page, limit, skip: (page - 1) * limit });
const listCategories = async ({ includeInactive = false, search, page = 1, limit = 20 } = {}) => {
    const { skip } = pageOptions({ page, limit });
    const filter = { isDeleted: false, ...(includeInactive ? {} : { isActive: true }) };
    if (search) filter.categoryname = new RegExp(escapeRegex(search), "i");
    const [items, total] = await Promise.all([
        Category.find(filter).sort({ sortorder: 1, categoryname: 1 }).skip(skip).limit(limit).lean(),
        Category.countDocuments(filter),
    ]);
    return { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
};

const getCategory = async (id, { includeInactive = false } = {}) => {
    const filter = { _id: id, isDeleted: false, ...(includeInactive ? {} : { isActive: true }) };
    const category = await Category.findOne(filter);
    if (!category) throw new ApiError(404, "Category not found");
    return category;
};

const createCategory = async (input) => Category.create(input);

const updateCategory = async (id, input) => {
    const category = await Category.findOne({ _id: id, isDeleted: false });
    if (!category) throw new ApiError(404, "Category not found");
    for (const field of categoryFields) if (input[field] !== undefined) category[field] = input[field];
    await category.save();
    return category;
};

const setCategoryActive = async (id, isActive) => {
    const category = await Category.findOneAndUpdate({ _id: id, isDeleted: false }, { $set: { isActive } }, { new: true, runValidators: true });
    if (!category) throw new ApiError(404, "Category not found");
    return category;
};

const deleteCategory = async (id) => {
    const category = await Category.findOne({ _id: id, isDeleted: false });
    if (!category) throw new ApiError(404, "Category not found");
    if (await Service.exists({ category: id, isDeleted: false, isActive: true })) throw new ApiError(409, "Deactivate or remove active services in this category before deleting it");
    category.isDeleted = true;
    category.isActive = false;
    category.deletedAt = new Date();
    await category.save();
    return category;
};

const categoryFilter = async (categoryId, includeInactive) => {
    if (categoryId && !mongoose.isObjectIdOrHexString(categoryId)) throw new ApiError(400, "Invalid categoryId");
    const filter = { isDeleted: false, ...(includeInactive ? {} : { isActive: true }) };
    if (categoryId) {
        const category = await Category.findOne({ _id: categoryId, isDeleted: false, ...(includeInactive ? {} : { isActive: true }) }).select("_id");
        if (!category) throw new ApiError(404, "Category not found or inactive");
        filter.category = category._id;
    } else {
        const categories = await Category.find({ isDeleted: false, ...(includeInactive ? {} : { isActive: true }) }).distinct("_id");
        filter.category = { $in: categories };
    }
    return filter;
};

const listServices = async ({ includeInactive = false, categoryId, search, page = 1, limit = 20 } = {}) => {
    const filter = await categoryFilter(categoryId, includeInactive);
    const { skip } = pageOptions({ page, limit });
    if (search) filter.servicename = new RegExp(escapeRegex(search), "i");
    const [items, total] = await Promise.all([
        Service.find(filter).populate("category", "categoryname slug isActive").sort({ sortorder: 1, servicename: 1 }).skip(skip).limit(limit),
        Service.countDocuments(filter),
    ]);
    return { items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
};

const getService = async (id, { includeInactive = false } = {}) => {
    const filter = { _id: id, isDeleted: false, ...(includeInactive ? {} : { isActive: true }) };
    const service = await Service.findOne(filter).populate("category", "categoryname slug isActive");
    if (!service || (!includeInactive && (!service.category || !service.category.isActive))) throw new ApiError(404, "Service not found");
    return service;
};

const validateServiceCategory = async (categoryId, includeInactive = false) => {
    if (!mongoose.isObjectIdOrHexString(String(categoryId))) throw new ApiError(400, "A valid category id is required");
    const category = await Category.findOne({ _id: categoryId, isDeleted: false, ...(includeInactive ? {} : { isActive: true }) });
    if (!category) throw new ApiError(400, "Service must belong to an existing active category");
    return category;
};

const createService = async (input) => {
    await validateServiceCategory(input.category);
    return Service.create(input);
};

const updateService = async (id, input) => {
    const service = await Service.findOne({ _id: id, isDeleted: false });
    if (!service) throw new ApiError(404, "Service not found");
    if (input.category !== undefined) await validateServiceCategory(input.category);
    for (const field of serviceFields) {
        if (input[field] === undefined) continue;
        service[field === "startingPrice" ? "staringPrice" : field] = input[field];
    }
    await service.save();
    return Service.findById(service._id).populate("category", "categoryname slug isActive");
};

const setServiceActive = async (id, isActive) => {
    const service = await Service.findOne({ _id: id, isDeleted: false });
    if (!service) throw new ApiError(404, "Service not found");
    if (isActive) await validateServiceCategory(service.category);
    service.isActive = isActive;
    await service.save();
    return Service.findById(service._id).populate("category", "categoryname slug isActive");
};

const deleteService = async (id) => {
    const service = await Service.findOneAndUpdate({ _id: id, isDeleted: false }, { $set: { isDeleted: true, isActive: false, deletedAt: new Date() } }, { new: true, runValidators: true });
    if (!service) throw new ApiError(404, "Service not found");
    return service;
};

module.exports = { listCategories, getCategory, createCategory, updateCategory, setCategoryActive, deleteCategory, listServices, getService, createService, updateService, setServiceActive, deleteService };
