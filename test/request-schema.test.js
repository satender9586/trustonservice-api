const test = require("node:test");
const assert = require("node:assert/strict");
const { validateRequest } = require("../src/validators/request-schema");
const response = () => ({ statusCode: 200, status(code) { this.statusCode=code; return this; }, json(body) { this.body=body; return this; } });
test("request schema allows a valid body and calls next", () => { const req={body:{note:"Reached customer",count:2}}; const res=response(); let called=false; validateRequest({body:{note:{type:"string",required:true,min:2,max:50},count:{type:"number",min:0}}})(req,res,()=>{called=true;}); assert.equal(called,true); assert.equal(res.statusCode,200); });
test("request schema rejects unknown fields and invalid values", () => { const req={body:{note:"",extra:true}}; const res=response(); validateRequest({body:{note:{type:"string",required:true,min:2,max:50}}})(req,res,()=>assert.fail("next must not run")); assert.equal(res.statusCode,400); assert.equal(res.body.success,false); });
