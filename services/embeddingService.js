const { pipeline } = require("@xenova/transformers");
let extractor = null;

/**
 * Load model only once
 */
async function loadModel() {
    if (!extractor) {
        console.log("Loading embedding model...");
        extractor = await pipeline(
            "feature-extraction",
            "Xenova/all-MiniLM-L6-v2"
        );
        console.log("Embedding model loaded.");
    }
    return extractor;
}

/**
 * Generate embedding for text
 */
async function getEmbedding(text) {
    const model = await loadModel();
    const output = await model(text, {
        pooling: "mean",
        normalize: true
    });
    return Array.from(output.data);
}
module.exports = {getEmbedding};