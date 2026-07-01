const { randomUUID } = require("crypto");
const pool = require("../db");
async function createSession(document_id,title="New Chat"){
    const sessionId = randomUUID();
    await pool.query(`INSERT INTO chat_sessions(id, document_id,title)
        VALUES($1,$2,$3)`,
        [sessionId,document_id,title]);
    return sessionId;
}
async function saveMessage(sessionId,role,message){
    await pool.query(`INSERT INTO chat_messages(session_id,role,message)
                VALUES($1,$2,$3)`,
                [sessionId,role,message]);
}
async function getHistory(sessionId){
    const result = await pool.query(`SELECT role,message
    FROM chat_messages
    WHERE session_id=$1
    ORDER BY id`,
    [sessionId]);
    return result.rows;
}
async function getSessions(documentId){
    const result = await pool.query(`SELECT id,title,created_at
        FROM chat_sessions
        WHERE document_id=$1
        ORDER BY created_at DESC`,[documentId]);
    return result.rows;
}
async function updateSessionTitle(sessionId, title) {
    await pool.query(`UPDATE chat_sessions SET title = $1 WHERE id = $2`,[title, sessionId]);
}
module.exports={createSession,saveMessage,getHistory,getSessions,updateSessionTitle};