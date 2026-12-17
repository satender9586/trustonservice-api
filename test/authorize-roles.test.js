const test = require("node:test");
const assert = require("node:assert/strict");
const authorizeRoles = require("../src/middlewares/authorizeRoles.middleware");
const res = () => ({ statusCode:200,status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;} });
test("role middleware rejects missing users",()=>{const out=res();let next=false;authorizeRoles("admin")({},out,()=>{next=true;});assert.equal(out.statusCode,401);assert.equal(next,false);});
test("role middleware rejects disallowed roles and allows configured role",()=>{let out=res(),next=false;authorizeRoles("admin")({user:{role:"employee"}},out,()=>{next=true;});assert.equal(out.statusCode,403);assert.equal(next,false);out=res();authorizeRoles("employee")({user:{role:"employee"}},out,()=>{next=true;});assert.equal(next,true);});
