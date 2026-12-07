const bcrypt = require("bcrypt")

const hashPasswordGenerator = async (incomeingPassword) => {
    try{
        const hashPassword = bcrypt.hash(incomeingPassword,10) 
        return hashPassword;
    }catch(error){
        throw new Error("Hash password generate fail ", error)
    }
}

const comparePassword = async (incomeingPassword, hashedPassword) => {
    try{
        const isPasswordMatch = await bcrypt.compare(incomeingPassword, hashedPassword);
        return isPasswordMatch;
    }catch(error){
        throw new Error("Compare password fail ", error)
    }
}


module.exports = { hashPasswordGenerator,comparePassword }