const { Pool } = require("pg");
const pool = new Pool({
    user: "postgres",
    host: "localhost",
    database: "ai_career",
    password: "root",
    port: 5432
});
module.exports = pool;