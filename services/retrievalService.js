const pool = require("../db");
async function getDocumentChunks(documentId){
    const result = await pool.query(`SELECT content
                    FROM document_chunks
                    WHERE document_id=$1
                    ORDER BY chunk_no`,
                    [documentId]);
    return result.rows.map(row => row.content);
}
function searchChunks(chunks, question){
    const stopWords = ["what","which","where","when","is","the","a","an","of","to","for"];
    const keywords = question.toLowerCase().replace(/[^\w\s]/g,'').split(' ').filter(word=>!stopWords.includes(word));
    /*-----------return all match----------*/
    /*const matchingChunks = chunks.filter(chunk=>{
        const lowerChunk = chunk.toLowerCase();
        return keywords.some(keyword=>lowerChunk.includes(keyword));
    });
    console.log(matchingChunks);
    return matchingChunks;*/
    /*----------return only top matching chunk instead of all-----------*/
    console.log("Keywords :", keywords);
    const scoredChunks = [];
    for (const chunk of chunks) {
        const lowerChunk = chunk.toLowerCase();
        let score = 0;
        for (const keyword of keywords) {
            if (lowerChunk.includes(keyword)) {
                score++;
            }
        }
        if (score > 0) {
            scoredChunks.push({
                content: chunk,
                score
            });
        }
    }
    scoredChunks.sort((a, b) => b.score - a.score);
    console.log("Top Matching Chunks");
    console.table(scoredChunks);
    return scoredChunks.slice(0, 3).map(item => item.content);
}
async function getRelevantChunks(documentId,question){
    const chunks = await getDocumentChunks(documentId);
    console.log(chunks);
    if(chunks.length===0){
        return [];
    }
    const matchingChunks = searchChunks(chunks,question);
    return matchingChunks;
}
module.exports={getRelevantChunks};