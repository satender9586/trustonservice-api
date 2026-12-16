class ApiError extends Error {
    constructor(statusCode, message = "Something went wrong", error = []) {
        super(message);
        this.name = "ApiError";
        this.statusCode = statusCode;
        this.error = error;
        this.success = false;
    }

    toJSON() {
        return {
            statusCode: this.statusCode,
            message: this.message,
            success: this.success,
            error: this.error,
        };
    }
}

module.exports = ApiError;
