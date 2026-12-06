class ApiResponse{
    constructor(statusCode, message="Success", data={}){
        this.statusCode = statusCode < 400 ? 200 : statusCode;
        this.message = message;
        this.data = data;
        this.success = true;
    }
}

module.exports = ApiResponse;