const pool = require("../db");
const embeddingService =require("./embeddingService");
const similarityService =require("./similarityService");
async function search(documentId, question) {
	const result = await pool.query(`SELECT chunk_no,content,embedding FROM document_chunks WHERE document_id=$1`,[documentId]);
	const questionEmbedding = await embeddingService.getEmbedding(question);
	const ranked=[];
	for(const row of result.rows){
		const similarity=similarityService.cosineSimilarity(questionEmbedding,row.embedding);
		ranked.push({
			chunkNo:row.chunk_no,
			content:row.content,
			score:similarity,
			documentId
		});
	}
	ranked.sort((a,b)=>b.score-a.score);
	//const topChunks = ranked.slice(0,3).map(x=>x.content);
	return ranked.slice(0,5);
	//return topChunks;
}
module.exports = {search};