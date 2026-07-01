require("dotenv").config();
const express = require("express");
const pool = require("./db");
const retrievalService = require("./services/retrievalService");
const chatService = require("./services/chatService");
const embeddingService = require("./services/embeddingService");
const similarityService = require("./services/similarityService");
const semanticSearchService= require("./services/semanticSearchService");
const hybridSearchService = require("./services/hybridSearchService");
const crypto = require("crypto");
//const { GoogleGenAI } = require("@google/genai");
const marked = require('marked');
const Groq = require("groq-sdk");
const multer = require('multer');
const fs = require('fs');
const { extractText } = require('./utils/pdfReader');
const { splitText } = require('./utils/chunker');
const path = require('path');
const app = express();
const upload = multer({dest: 'uploads/'});
app.use(express.json());
//app.use(express.static("public"));
const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY
});
let documents = {};
let chatHistory = [];
let interviewSessions = {};
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});
app.post("/ask-ai", async (req, res) => {
    try {
        const prompt = req.body.prompt;
        chatHistory.push({
            role: "user",
            content: req.body.prompt
        });
        /*const response = await ai.models.generateContent({
            model: "openai/gpt-oss-120b",
            contents: chatHistory
        });*/
        const completion =await groq.chat.completions.create({
                /*messages: [
                    {
                        role: "user",
                        content: prompt
                    }
                ],*/
                messages: chatHistory,
                model: "llama-3.3-70b-versatile"
            });
        res.json({
            success: true,
            response: completion.choices[0].message.content
        });
        chatHistory.push({
            role: "assistant",
            content: completion.choices[0].message.content
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});
app.post("/clear-chat", (req, res) => {
    chatHistory = [];
    res.json({
        success: true
    });
});
app.listen(3000, () => {
    console.log("Server running at http://localhost:3000");
});
app.post('/upload-resume',upload.single('document'),async (req, res) => {
    try {
        const text = await extractText(req.file.path);
        const chunks = splitText(text);
        const documentId = Date.now().toString();
        documents[req.file.filename] = {
            originalName:req.file.originalname,
            chunks:chunks
        };
        /*documents[req.file.filename] = {
            originalName:req.file.originalname,
            content:text
        };
        console.log(text.substring(0, 500));*/
        res.json({
            success: true,
            documentId:req.file.filename,
            originalName:req.file.originalname,
            totalChunks: chunks.length
        });
    } catch(error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message:error.message
        });
    }
});
app.post('/upload',upload.single('document'),async (req, res) => {
    try{
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "No file uploaded."
            });
        }
        //const documentId = Date.now().toString();
        const buffer = fs.readFileSync(req.file.path);
        const fileHash = crypto.createHash("sha256").update(buffer).digest("hex");
        const existingDocument = await pool.query(`SELECT id FROM documents WHERE file_hash=$1`,[fileHash]);
        let isNewDocument = false;
        if(existingDocument.rows.length){
            documentId = existingDocument.rows[0].id;
            const existingDocumentEmbedding = await pool.query(`SELECT id FROM document_chunks WHERE document_id=$1`,[documentId]);
            if(existingDocumentEmbedding.rows.length == 0){
                const text = await extractText(req.file.path);
                const chunks = splitText(text);
                for (let i = 0; i < chunks.length; i++) {
                    /*await pool.query(`INSERT INTO document_chunks(document_id,chunk_no,content)
                            VALUES($1,$2,$3)`,[documentId,i,chunks[i]]);*/
                    const embedding = await embeddingService.getEmbedding(chunks[i]);
                    await pool.query(`INSERT INTO document_chunks(document_id,chunk_no,content,
                            embedding
                        )
                        VALUES
                        (
                            $1,
                            $2,
                            $3,
                            $4
                        )
                        `,
                        [
                            documentId,
                            i,
                            chunks[i],
                            JSON.stringify(embedding)
                        ]
                    );
                }
            }
        }else{
            isNewDocument = true;
        }
        /*documents[req.file.filename] = {
            originalName:req.file.originalname,
            content:text
        };
        console.log(text.substring(0, 500));*/
        if(isNewDocument){
            const text = await extractText(req.file.path);
            const chunks = splitText(text);
            const documentResult = await pool.query(`INSERT INTO documents(original_name,file_hash)
                                    VALUES($1,$2)
                                    RETURNING id`,
                                    [req.file.originalname,fileHash]);
            documentId = documentResult.rows[0].id;
            for (let i = 0; i < chunks.length; i++) {
                /*await pool.query(`INSERT INTO document_chunks(document_id,chunk_no,content)
                        VALUES($1,$2,$3)`,[documentId,i,chunks[i]]);*/
                 const embedding = await embeddingService.getEmbedding(chunks[i]);
                await pool.query(`INSERT INTO document_chunks(document_id,chunk_no,content,
                        embedding
                    )
                    VALUES
                    (
                        $1,
                        $2,
                        $3,
                        $4
                    )
                    `,
                    [
                        documentId,
                        i,
                        chunks[i],
                        JSON.stringify(embedding)
                    ]
                );
            }
        }
        const sessionId = await chatService.createSession(documentId,req.file.originalname);
        res.json({
            success: true,
            documentId,
            sessionId,
            fileName: req.file.originalname,
            alreadyExists: !isNewDocument
        });
    } catch(error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message:error.message
        });
    }
});
app.get("/documents", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                id,
                original_name,
                created_at
            FROM documents
            ORDER BY created_at DESC
        `);
        res.json({
            success: true,
            documents: result.rows
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
});
app.get("/documents/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const result = await pool.query(`
            SELECT id,original_name
            FROM documents
            WHERE id=$1
        `,[id]);
        if(result.rows.length===0){
            return res.status(404).json({
                success:false,
                message:"Document not found"
            });
        }
        const sessionId = await chatService.createSession(
            id,
            result.rows[0].original_name
        );
        res.json({
            success:true,
            documentId:id,
            sessionId,
            fileName:result.rows[0].original_name
        });
    } catch(err){
        console.error(err);
        res.status(500).json({
            success:false,
            message:err.message
        });
    }
});
app.delete("/documents/:id", async (req, res) => {
    try {
        const { id } = req.params;
        // Delete messages
        await pool.query(`
            DELETE FROM chat_messages
            WHERE session_id IN (
                SELECT id
                FROM chat_sessions
                WHERE document_id = $1
            )
        `, [id]);
        // Delete sessions
        await pool.query(`
            DELETE FROM chat_sessions
            WHERE document_id = $1
        `, [id]);
        // Delete chunks
        await pool.query(`
            DELETE FROM document_chunks
            WHERE document_id = $1
        `, [id]);
        // Delete document
        await pool.query(`
            DELETE FROM documents
            WHERE id = $1
        `, [id]);
        res.json({
            success: true
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
});
app.post('/ask-document-chunk', async (req, res) => {
    try {
        /*---------------get from sql below-----------*/
        /*const document = documents[req.body.documentId];
        console.log(document);
        if (!document) {
            return res.status(404).json({
                success: false,
                message: 'Document not found'
            });
        }
        const chunks = document.chunks;*/
        /*---------------get from retrievalservice-----------*/
        /*const result = await pool.query(`SELECT content
                        FROM document_chunks
                        WHERE document_id = $1
                        ORDER BY chunk_no`,
                     [req.body.documentId]);
        const chunks = result.rows.map(row => row.content);
        console.log(chunks);
        if (chunks.length === 0) {
            return res.status(404).json({
                success:false,
                message:"Document not found"
            });
        }
        const question = req.body.question;
        const lowerQuestion =question.toLowerCase();
        const stopWords = ["what","which","where","when","are","the","is","a","an","of","to","for"];
        const keywords = lowerQuestion.replace(/[^\w\s]/g, '').split(' ').filter(word =>!stopWords.includes(word));
        console.log("Keywords:", keywords);
        const matchingChunks = chunks.filter(chunk => {
            const lowerChunk = chunk.toLowerCase();
            return keywords.some(keyword =>lowerChunk.includes(keyword));
        });*/
        const matchingChunks = await retrievalService.getRelevantChunks(req.body.documentId,req.body.question);
        const question = req.body.question;
        const questionEmbedding = await embeddingService.getEmbedding(question);
        const sessionId = req.body.sessionId;
        console.log("Matching Chunks:",matchingChunks.length);
        const history = await chatService.getHistory(sessionId);
        if (matchingChunks.length === 0) {
            return res.json({
                success: false,
                message:'No relevant content found'
            });
        }
        /*const prompt = `Answer only using the information below.${matchingChunks.join('\n')}
                        Question:${question}`;*/
        const prompt = `You are an AI assistant.
                        Answer ONLY using the information provided below.
                        If the answer is not available in the document, reply:
                        "I couldn't find this information in the uploaded document."
                        Document Context:${matchingChunks.join("\n\n")}
                        Question:${question}`;
         const messages = [{
            role: "system",
            content: "You are an AI assistant that answers only from uploaded PDF documents."
         }];
         history.forEach(item => {
            messages.push({
                role: item.role,
                content: item.message
            });
         });
        messages.push({
            role: "user",
            content: prompt
        });
        console.log(messages);
        await chatService.saveMessage(sessionId,"user",question);
        const completion =await groq.chat.completions.create({
                messages,
                model:"llama-3.3-70b-versatile"
        });
        const answer = completion.choices[0].message.content;
        await chatService.saveMessage(sessionId,"assistant",answer);
        res.json({
            success: true,
            answer:completion.choices[0].message.content
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});
app.post('/ask-document-semantic',async (req, res)=>{
    try{
        const { documentId, question, sessionId } = req.body;
        if (!documentId) {
            return res.status(400).json({
                success: false,
                message: "Document ID is required"
            });
        }
        if (!question) {
            return res.status(400).json({
                success: false,
                message: "Question is required"
            });
        }
        const topChunks= await semanticSearchService.search(req.body.documentId,req.body.question);
        if (!topChunks || topChunks.length === 0) {
            return res.json({
                success: false,
                message: "No relevant content found."
            });
        }
        let historyText = "";
        if (sessionId) {
            const history = await chatService.getHistory(sessionId);
            historyText = history.map(chat => `${chat.role}: ${chat.message}`).join("\n");
        }
        const prompt = `You are an AI assistant.
                        Answer ONLY using the document context below.
                        If the answer is not present in the context,
                        reply:"I couldn't find that information in the uploaded document."
                        -----------------------
                        Previous Conversation
                        ${historyText}
                        -----------------------
                        Document Context
                        ${topChunks.join("\n\n")}
                        -----------------------
                        Question
                        ${question}`;
        const completion = await groq.chat.completions.create({
                model: "llama-3.3-70b-versatile",
                messages: [{
                        role: "user",
                        content: prompt
                }]
        });
        const answer = completion.choices[0].message.content;
        if (sessionId) {
            await chatService.saveMessage(sessionId,"user",question);
            await chatService.saveMessage(sessionId,"assistant",answer);
        }
        return res.json({
            success: true,
            answer,
            chunksUsed: topChunks.length
        });
    }catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
});
app.post("/ask-document-hybrid", async (req, res) => {
    try {
        const { documentId, question, sessionId } = req.body;
        const rankedChunks = await hybridSearchService.search(documentId,question);
        if (!rankedChunks.length) {
            return res.json({
                success: false,
                message: "No relevant content found"
            });
        }
        const context = rankedChunks.map(x => x.content).join("\n\n");
        let history = "";
        if (sessionId) {
            const chats = await chatService.getHistory(sessionId);
            history = chats.map(chat => `${chat.role}: ${chat.message}`).join("\n");
        }
        const prompt = `You are an AI assistant.
                        Use ONLY the document context below.
                        Previous Conversation
                        ${history}
                        Document Context
                        ${context}
                        Question
                        ${question}`;
        const completion = await groq.chat.completions.create({
                model: "llama-3.3-70b-versatile",
                messages: [{
                        role: "user",
                        content: prompt
                }]
        });
        const answer = completion.choices[0].message.content;
        if (sessionId) {
            await chatService.saveMessage(sessionId,"user",question);
            await chatService.saveMessage(sessionId,"assistant",answer);
        }
        res.json({
            success: true,
            answer
        });
    }catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});
app.post("/ask-document-stream", async (req, res) => {
    try {
        const { documentId, question, sessionId } = req.body;
        const rankedChunks = await hybridSearchService.search(documentId,question);
        if (!rankedChunks.length) {
            return res.json({
                success: false,
                message: "No relevant content found"
            });
        }
        const sources = rankedChunks.map(chunk => ({
            documentId: chunk.documentId,
            chunkNo: chunk.chunkNo,
            score: Number(chunk.score.toFixed(3)),
            preview:
                chunk.content.length > 100
                    ? chunk.content.substring(0,100) + "..."
                    : chunk.content,
            documentName: chunk.documentName
        }));
        const context = rankedChunks.map(x => x.content).join("\n\n");
        let history = "";
        if (sessionId) {
            const chats = await chatService.getHistory(sessionId);
            history = chats.map(chat => `${chat.role}: ${chat.message}`).join("\n");
            if (chats.length <= 2) {
                let title = question.trim();
                if (title.length > 40) {
                    title = title.substring(0, 40) + "...";
                }
                await chatService.updateSessionTitle(sessionId, title);
            }
        }
        const prompt = `You are an AI assistant.
                        Use ONLY the document context below.
                        Previous Conversation
                        ${history}
                        Document Context
                        ${context}
                        Question
                        ${question}`;
        res.setHeader("Content-Type","text/event-stream");
        res.setHeader("Cache-Control","no-cache");
        res.setHeader("Connection","keep-alive");
        let fullAnswer="";
        const stream = await groq.chat.completions.create({
                model: "llama-3.3-70b-versatile",
                stream:true,
                messages: [{
                        role: "user",
                        content: prompt
                }]
        });
        for await(const chunk of stream){
            const token = chunk.choices?.[0]?.delta?.content || "";
            if(token){
                fullAnswer += token;
                res.write(`data:${JSON.stringify({
                    type: "token",
                    token
                })}\n\n`);
            }
        }
        if (sessionId) {
            await chatService.saveMessage(sessionId,"user",question);
            await chatService.saveMessage(sessionId,"assistant",fullAnswer);
        }        
        res.write(`data:${JSON.stringify({type:"sources",sources})}\n\n`);
        res.write("data:[DONE]\n\n");
        res.end();
    }catch (error) {
        if (!res.headersSent) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
    res.end();
    }
});
app.get("/chat-history/:sessionId",async(req,res)=>{
    try{
        const messages=await chatService.getHistory(req.params.sessionId);
        res.json({
            success:true,
            messages
        });
    }catch(error){
        console.error(error);
        res.status(500).json({
            success:false,
            message:error.message
        });
    }
});
app.post("/new-chat",async(req,res)=>{
    const sessionId=await chatService.createSession(req.body.documentId);
    res.json({
        success:true,
        sessionId
    });
});
app.get("/chat-sessions/:documentId",async(req,res)=>{
    try{
        const sessions=await chatService.getSessions(req.params.documentId);
        res.json({
            success:true,
            sessions
        });
    }catch(error){
        console.error(error);
        res.status(500).json({
            success:false,
            message:error.message
        });
    }
});
app.post('/analyze-resume',async (req, res) => {
    try {
        const document = documents[req.body.documentId];
        if (!document) {
            return res.status(404).json({
                success: false,
                message:'Document not found'
            });
        }
        /*const prompt = `Analyze this resume.
                        Provide:
                        1. ATS Score (0-100)
                        2. Technical Skills
                        3. Strengths
                        4. Weaknesses
                        5. Missing Skills
                        6. Interview Readiness
                        7. Career Suggestions
                        Resume:${document.chunks.join('\n')}`;*/
                        console.log("start");
        const prompt = `You are a JSON API.
                        Return ONLY valid JSON.
                        Do not include:
                        - markdown
                        - explanation
                        - notes
                        - comments
                        - code fences
                        Output format:
                        {
                          "atsScore": 0,
                          "strengths": ["string"],
                          "weaknesses": ["string"],
                          "missingSkills": ["string"],
                          "careerSuggestions": ["string"]
                        }
                        Resume:
                        ${document.chunks.join('\n')}
                        `;
        const completion = await groq.chat.completions.create({
            messages: [{
                    role: "user",
                    content: prompt
            }],
            model:"llama-3.1-8b-instant"
           // response_format: {type: "json_object"}
        });
        console.log("complete");
        const aiResponse = completion.choices[0].message.content;
        console.log(aiResponse);
        let result;
        try {
            const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
            if (!jsonMatch) {
                throw new Error("No JSON found in AI response");
            }
            result = JSON.parse(jsonMatch[0]);
            return res.json({
                success: true,
                analysis: result
            });
        } catch(error) {
            console.error("JSON Parse Error:");
            console.error(aiResponse);
            return res.status(500).json({
                success: false,
                message: "Invalid JSON from AI"
            });
        }
    } catch(error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message:error.message
        });
    }
});
app.post('/compare-resume',async (req,res) => {
    try {
        const document = documents[req.body.documentId];
        if(!document) {
            return res.status(404).json({
                success:false,
                message:'Resume not found'
            });
        }
        const jobDescription = req.body.jobDescription;
        const resumeText = document.chunks.join('\n');
        const prompt = `You are an ATS Expert.
                        Compare Resume and Job Description.
                        Return ONLY valid JSON.
                        {
                            "matchScore":0,
                            "matchedSkills":[],
                            "missingSkills":[],
                            "recommendations":[]
                        }
                        Resume: ${resumeText}
                        Job Description:${jobDescription}`;
        const completion = await groq.chat.completions.create({
                        messages:[{
                            role:'user',
                            content:prompt
                        }],
            model:'llama-3.1-8b-instant'
        });
        const aiResponse = completion.choices[0].message.content;
        console.log(aiResponse);
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        const result = JSON.parse(jsonMatch[0]);
        return res.json({
            success:true,
            data:result
        });
    } catch(error) {
        console.error(error);
        res.status(500).json({
            success:false,
            message:error.message
        });
    }
});
app.post("/generate-interview-questions",async(req,res)=>{
    const document = documents[req.body.documentId];
    if(!document){
        return res.json({
            success:false,
            message:"Resume not found"
        });
    }
    const resumeText = document.chunks.join("\n");
    /*const prompt = `You are an experienced Technical Interviewer.
                    Read the resume carefully.
                    Generate
                    1. 10 Technical Questions
                    2. 5 HR Questions
                    3. 5 Project Questions
                    Do not answer the questions.
                    Return markdown.
                    Resume ${resumeText}`;*/
    const prompt = `You are a Senior Technical Interviewer.
                    Read the resume.
                    Generate interview questions.
                    Return ONLY valid JSON.
                    {"technical":[
                        {
                            "id":1,
                            "question":"",
                            "difficulty":"Easy"
                        }
                    ],
                    "hr":[
                        {
                            "id":1,
                            "question":""
                        }
                    ],
                    "project":[
                        {
                            "id":1,
                            "question":""
                        }
                    ]}
                    Generate:
                    - 10 technical questions
                    - 5 HR questions
                    - 5 Project questions
                    Resume:${resumeText}`;
    const completion = await groq.chat.completions.create({
        model:"llama-3.1-8b-instant",
        messages:[{
                role:"user",
                content:prompt
        }]
    });
    const questions = completion.choices[0].message.content;
    const jsonMatch = questions.match(/\{[\s\S]*\}/);
    console.log(jsonMatch);
    if (!jsonMatch) {
        return res.status(500).json({
            success: false,
            message: "No valid JSON found."
        });
    }
    const interviewQuestions = JSON.parse(jsonMatch[0]);
    const sessionId = Date.now().toString();
    console.log(interviewQuestions);
    interviewSessions[sessionId] = {
        questions: interviewQuestions,
        category: "technical",
        currentQuestion: 0,
        score: 0,
        answers: []
    };
    return res.json({
        success:true,
        sessionId,
        question:interviewQuestions.technical[0]
    });
    /*return res.json({
        success:true,
        questions
    });*/
});
app.post('/submit-answer', async (req, res) => {
    try {
        const sessionId = req.body.sessionId;
        const answer = req.body.answer;
        const session = interviewSessions[sessionId];
        if (!session) {
            return res.status(404).json({
                success: false,
                message: "Interview session not found"
            });
        }
        const currentQuestion = session.questions.technical[session.currentQuestion];
        if (!currentQuestion) {
            return res.json({
                success: true,
                completed: true,
                totalScore: session.score,
                answers: session.answers
            });
        }
        const prompt = `You are a Senior Laravel Technical Interviewer.
                        Evaluate the candidate answer.
                        Return ONLY valid JSON.
                        Do NOT return markdown.
                        Format:
                        {
                            "score":0,
                            "feedback":"",
                            "idealAnswer":""
                        }
                        Question:${currentQuestion.question}
                        Candidate Answer:${answer}`;
        const completion = await groq.chat.completions.create({
            model: "llama-3.1-8b-instant",
            response_format:{type:"json_object"},
            messages: [
                {
                    role: "user",
                    content: prompt
                }
            ]
        });
        const aiResponse = completion.choices[0].message.content;
        console.log(aiResponse);
        const jsonMatch = aiResponse.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            return res.status(500).json({
                success: false,
                message: "Invalid JSON from AI"
            });
        }
        const result = JSON.parse(jsonMatch[0]);
        session.answers.push({
            question:currentQuestion.question,
            answer:answer,
            score:result.score,
            feedback:result.feedback
        });
        session.score += Number(result.score);
        session.currentQuestion++;
        const nextQuestion = session.questions.technical[session.currentQuestion];
        if (!nextQuestion) {
            return res.json({
                success: true,
                completed: true,
                totalScore: session.score,
                answers: session.answers
            });
        }
        return res.json({
            success: true,
            completed: false,
            score: result.score,
            feedback: result.feedback,
            nextQuestion
        });
    }
    catch (error) {
        console.log(error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});