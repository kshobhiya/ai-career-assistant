const semanticSearchService =require("./semanticSearchService");
const keywordSearchService =require("./keywordSearchService");
async function search(documentId, question) {
    const semantic = await semanticSearchService.search(documentId,question);
    const keyword = await keywordSearchService.search(documentId,question);
    const map = new Map();
    for (const item of semantic) {
        map.set(item.chunkNo, {
            chunkNo: item.chunkNo,
            content: item.content,
            score: item.score,
            documentId: item.documentId
        });
    }
    for (const item of keyword) {
        if (map.has(item.chunkNo)) {
            map.get(item.chunkNo).score += item.score;
        }else {
            map.set(item.chunkNo, {
                chunkNo: item.chunkNo,
                content: item.content,
                score: item.score,
                documentId: item.documentId
            });
        }
    }
    const merged = [...map.values()].sort((a, b) => b.score - a.score).slice(0, 5);
    return merged;
}
module.exports = {search};