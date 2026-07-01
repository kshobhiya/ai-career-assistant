const pool = require("../db");
async function search(documentId, question) {
    const result = await pool.query(`SELECT chunk_no, content
    FROM document_chunks
    WHERE document_id = $1`,[documentId]);
    const stopWords = [
        "what",
        "which",
        "where",
        "when",
        "is",
        "are",
        "the",
        "a",
        "an",
        "of",
        "to",
        "for",
        "in",
        "on"
    ];
    const keywords = question.toLowerCase().replace(/[^\w\s]/g, "").split(" ").filter(word => !stopWords.includes(word));
    const ranked = [];
    for (const row of result.rows) {
        let score = 0;
        const lower = row.content.toLowerCase();
        for (const keyword of keywords) {
            if (lower.includes(keyword)) {
                score++;
            }
        }
        if (score > 0) {
            ranked.push({
                chunkNo: row.chunk_no,
                content: row.content,
                score,
                documentId
            });
        }
    }
    ranked.sort((a, b) => b.score - a.score);
    return ranked;
}
module.exports = {search};