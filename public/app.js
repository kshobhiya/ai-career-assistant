let messages = [];
function showSection(sectionId, element){
    document.querySelectorAll(".page").forEach(page=>page.classList.add("hide"));
    document.getElementById(sectionId).classList.remove("hide");
    document.querySelectorAll(".menu-item").forEach(item=>item.classList.remove("active"));
    element.classList.add("active");
}
async function sendMessage() {
    const prompt = document.getElementById("prompt").value;
    appendMessage("user", prompt);
    messages.push({
        role: "user",
        content: prompt
    });
    localStorage.setItem("chat_history",JSON.stringify(messages));
    document.getElementById("prompt").value = "";
    const response = await fetch("/ask-ai", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({prompt})
    });
    const data = await response.json();
    appendMessage("ai", data.response);
    messages.push({
        role: "assistant",
        content: data.response
    });
    localStorage.setItem("chat_history",JSON.stringify(messages));
}
window.onload = () => {
    loadDocuments();
    messages = JSON.parse(localStorage.getItem("chat_history")) || [];
    messages.forEach(msg => {
        appendMessage(msg.role === "user" ? "user" : "ai",msg.content);
    });
};
async function loadDocuments(){
    const response = await fetch("/documents");
    const result = await response.json();
    if(!result.success){
        return;
    }
    const documents = result.documents;
    const list = document.getElementById("documentList");
    list.innerHTML = "";
    documents.forEach(doc=>{
        const card = document.createElement("div");
        card.className = "document-card";
        const title = document.createElement("h4");
        title.textContent = "📄 " + doc.original_name;
        const date = document.createElement("p");
        date.textContent ="Uploaded : " + new Date(doc.created_at).toLocaleDateString();
        const actions = document.createElement("div");
        actions.className = "document-actions";
        const openBtn = document.createElement("button");
        openBtn.className = "primary-btn";
        openBtn.textContent = "Open";
        openBtn.onclick = () =>openDocument(doc.id, doc.original_name);
        const deleteBtn = document.createElement("button");
        deleteBtn.className = "secondary-btn";
        deleteBtn.textContent = "Delete";
        deleteBtn.onclick = () =>deleteDocument(doc.id);
        actions.appendChild(openBtn);
        actions.appendChild(deleteBtn);
        card.appendChild(title);
        card.appendChild(date);
        card.appendChild(actions);
        list.appendChild(card);
    });
}
function renderDocumentList(documents){
    const div=document.getElementById("documentList");
    div.innerHTML="";
    documents.forEach(doc=>{
        div.innerHTML+=`<div class="document-card">
            <div>
                📄
                ${doc.original_name}
            </div>
            <small>
                ${new Date(doc.created_at).toLocaleDateString()}
            </small>
            <br>
            <button onclick="openDocument(${doc.id})">
                Open
            </button>
            <button onclick="deleteDocument(${doc.id})">
                Delete
            </button>
        </div>`;
    });
}
async function openDocument(id){
    const response=await fetch(`/documents/${id}`);
    const data=await response.json();
    if(!data.success){
        alert(data.message);
        return;
    }
    documentId=data.documentId;
    //chatSessionId=data.sessionId;
    loadChatHistory();
    document.getElementById("pdfChatBox").innerHTML="";
    alert(`${data.fileName} opened`);
}
async function deleteDocument(id){
    if(!confirm("Delete this document?"))
        return;
    await fetch(`/documents/${id}`,{
        method:"DELETE"
    });
    loadDocuments();
}
async function loadChatHistory(){
    const response=await fetch(`/chat-sessions/${documentId}`);
    const data=await response.json();
    const container=document.getElementById("chatHistoryList");
    container.innerHTML="";
    data.sessions.forEach(session=>{
        container.innerHTML+=`<div class="chat-history-item" onclick="openChat('${session.id}')">${session.title}</div>`;
    });
}
async function newDocumentChat(){
    const response=await fetch("/new-chat",{
        method:"POST",
        headers:{
            "Content-Type":"application/json"
        },
        body:JSON.stringify({
            documentId
        })
    });
    const data=await response.json();
    chatSessionId=data.sessionId;
    document.getElementById("pdfChatBox").innerHTML="";
    loadChatHistory();
}
async function openChat(sessionId){
    chatSessionId=sessionId;
    const response=await fetch(`/chat-history/${sessionId}`);
    const data=await response.json();
    const chat=document.getElementById("pdfChatBox");
    chat.innerHTML="";
    data.messages.forEach(message=>{
        addPdfMessage(
            message.role,
            message.message
        );
    });
}
async function clearChat() {
    await fetch("/clear-chat", {
        method: "POST"
    });
    messages = [];
    localStorage.removeItem("chat_history");
    document.getElementById("chatBox").innerHTML = "";
}
function appendMessage(type, text) {
    const chatBox = document.getElementById("chatBox");
    const div = document.createElement("div");
    div.className = type;
    div.innerHTML = `<span>${marked.parse(text || '')}</span>`;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
}
let documentId = null;
let chatSessionId = null;
async function uploadFile() {
    const file = document.getElementById('file').files[0];
    const formData = new FormData();
    formData.append('document', file);
    const response =
        await fetch('/upload-resume', {
            method: 'POST',
            body: formData
        });
    const data = await response.json();
    console.log(data);
    documentId = data.documentId;
    alert("Document uploaded successfully");
}
async function uploadPdfDocument(){
    const file = document.getElementById("pdfFile").files[0];
    if(!file){
        alert("Choose a PDF");
        return;
    }
    const formData = new FormData();
    formData.append("document",file);
    const response = await fetch("/upload",{
            method:"POST",
            body:formData
        });
    const data = await response.json();
    console.log(data);
    if(!data.success){
        alert(data.message);
        return;
    }
    documentId = data.documentId;
    loadChatHistory();
    //chatSessionId = data.sessionId;
    loadDocuments();
    document.getElementById("uploadedFileName").innerHTML = `<b>${data.fileName}</b><br><br>${data.alreadyExists? "📂 Existing document found. Reusing knowledge base.": "✅ New document uploaded successfully."}`;
}
/*async function askDocumentChunk() {
    const question = document.getElementById("documentQuestion").value;
    if (!question.trim()) return;
    addPdfMessage("user", question);
    document.getElementById("documentQuestion").value = "";
    //const response = await fetch("/ask-document-chunk", {
    //const response = await fetch("/ask-document-semantic", {
    const response = await fetch("/ask-document-hybrid", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            documentId,
            question,
            sessionId: chatSessionId
        })
    });
    const data = await response.json();
    if (!data.success) {
        addPdfMessage("ai", data.message);
        return;
    }
    addPdfMessage("ai", data.answer);
}*/
async function askDocumentChunk() {
    const question = document.getElementById("documentQuestion").value.trim();
    if (!question) return;
    addPdfMessage("user", question);
    document.getElementById("documentQuestion").value = "";
    const response = await fetch("/ask-document-stream", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            documentId,
            sessionId: chatSessionId,
            question
        })
    });
    if (!response.ok) {
        addPdfMessage("ai", "Something went wrong.");
        return;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const chat = document.getElementById("pdfChatBox");
    const div = document.createElement("div");
    div.className = "ai";
    div.innerHTML = "";
    chat.appendChild(div);
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, {
            stream: true
        });
        const lines = chunk.split("\n");
        for (const line of lines) {
            if (!line.startsWith("data:"))
                continue;
            const payload = line.replace("data:", "").trim();
            if (payload === "[DONE]"){
                loadChatHistory();
                continue;
            }
            try {
                const data = JSON.parse(payload);
                // Streaming Answer
                if (data.type === "token") {
                    div.innerHTML += data.token;
                    div.innerHTML = marked.parse(answer);
                }
                // Sources
                /*if (data.type === "sources") {
                    let html = `<hr>
                        <div class="sources-title">
                            📄 Sources
                        </div>`;
                    data.sources.forEach(source => {
                        html += `<div class="source-item">
                                    <div>
                                        <strong>Chunk ${source.chunkNo}</strong>
                                        &nbsp;
                                        (${source.score})
                                    </div>
                                    <div class="source-preview">
                                        ${source.preview}
                                    </div>
                                </div>`;
                    });
                    // Append inside same AI message
                    div.innerHTML += html;
                }*/
                chat.scrollTop = chat.scrollHeight;
            } catch (err) {
                console.error(err);
            }
        }
    }
}
function addPdfMessage(type,text){
    const chat = document.getElementById("pdfChatBox");
    const div = document.createElement("div");
    div.className= type;
    //div.innerHTML= marked.parse(text);
    div.innerHTML = text;
    chat.appendChild(div);
    chat.scrollTop=chat.scrollHeight;
}
async function analyzeResume() {
    const response = await fetch('/analyze-resume',{
        method: 'POST',
        headers: {
            'Content-Type':'application/json'
        },
        body: JSON.stringify({
            documentId:documentId
        })
    });
    const data = await response.json();
    console.log(data);
    //document.getElementById('analysisResult').innerHTML = marked.parse(data.analysis);
    const result = data.analysis;
    console.log(result);
    const strengthsHtml = (result.strengths || []).map(skill => `<li>${skill}</li>`).join('');
    const weaknessesHtml = (result.weaknesses || []).map(item => `<li>${item}</li>`).join('');
    const missingSkillsHtml = (result.missingSkills || []).map(skill => `<li>${skill}</li>`).join('');
    const suggestionsHtml = (result.careerSuggestions || []).map(item => `<li>${item}</li>`).join('');
    document.getElementById('analysisResult').innerHTML =   `<h2>ATS Score</h2>
                                                            <h1>${result.atsScore}%</h1><br>
                                                            <h2>Strengths</h2>
                                                            <ul>${strengthsHtml}</ul>
                                                            <h2>Weaknesses</h2>
                                                            <ul>${weaknessesHtml}</ul>
                                                            <h2>Missing Skills</h2>
                                                            <ul>${missingSkillsHtml}</ul>
                                                            <h2>Suggestions</h2>
                                                            <ul>${suggestionsHtml}</ul>`;
}
async function compareResume() {
    const jobDescription = document.getElementById('jobDescription').value;
    if(!jobDescription) {
        alert('Please enter Job Description');
        return;
    }
    document.getElementById('comparisonResult').innerHTML = `<h3>Comparing Resume...</h3>`;
    const response = await fetch('/compare-resume',{
          method:'POST',
          headers:{
              'Content-Type':'application/json'
          },
          body:JSON.stringify({
              documentId,
              jobDescription
          })
    });
    const data = await response.json();
    console.log(data);
    renderComparison(data.data);
}
function renderComparison(result) {
    const matchedHtml = result.matchedSkills.map(skill =>`<li>${skill}</li>`).join('');
    const missingHtml = result.missingSkills.map(skill =>`<li>${skill}</li>`).join('');
    const recommendationHtml = result.recommendations.map(item =>`<li>${item}</li>`).join('');
    document.getElementById('comparisonResult').innerHTML = `<h2>Match Score</h2>
                                                            <h1>${result.matchScore}%</h1>
                                                            <h3>Matched Skills</h3>
                                                            <ul>${matchedHtml}</ul>
                                                            <h3>Missing Skills</h3>
                                                            <ul>${missingHtml}</ul>
                                                            <h3>Recommendations</h3>
                                                            <ul>${recommendationHtml}</ul>`;
}
let interviewSessionId = "";
async function generateInterviewQuestions() {
    document.getElementById("interviewQuestions").innerHTML = "<h3>Generating Interview Questions...</h3>";
    const response = await fetch("/generate-interview-questions",{
        method:"POST",
        headers:{
            "Content-Type":"application/json"
        },
        body:JSON.stringify({
            documentId:documentId
        })
    });
    const data = await response.json();
    console.log(data);
    //document.getElementById("interviewQuestions").innerHTML=`<div class="card">${marked.parse(data.questions)}</div>`;
    interviewSessionId = data.sessionId;
    document.getElementById("interviewQuestions").innerHTML = `<div class="card">
    <h3>Technical Interview</h3>
    <p><b>Question ${data.question.id}</b></p>
    <p>${data.question.question}</p>
    <p>
        Difficulty :
        <b>${data.question.difficulty}</b>
    </p>
    <textarea id="candidateAnswer" rows="6" placeholder="Type your answer here..."></textarea>
    <br><br>
    <button onclick="submitAnswer()">Submit Answer</button></div>`;
}
async function submitAnswer() {
    const answer = document.getElementById("candidateAnswer").value;
    if (!answer.trim()) {
        alert("Please enter your answer.");
        return;
    }
    const response = await fetch("/submit-answer",{
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            sessionId: interviewSessionId,
            answer
        })
    });
    const data = await response.json();
    console.log(data);
    if (!data.success) {
        alert(data.message);
        return;
    }
    if (data.completed) {
        showFinalResult(data);
        return;
    }
    showNextQuestion(data);
}
function showNextQuestion(data) {
    document.getElementById("interviewQuestions").innerHTML = `<div class="card">
    <h2>Technical Interview</h2>
    <p>
    <b>Question ${data.nextQuestion.id}</b>
    </p>
    <p>${data.nextQuestion.question}</p>
    <p>Difficulty :${data.nextQuestion.difficulty || "Medium"}</p>
    <hr>
    <h3>Previous Question Feedback</h3>
    <p>Score :
    <b>
    ${data.score}/10
    </b>
    </p>
    <p>${data.feedback}</p>
    <textarea id="candidateAnswer" rows="6" placeholder="Write your answer..."></textarea>
    <br><br>
    <button onclick="submitAnswer()">Submit Answer</button></div>`;
}
function showFinalResult(data) {
    let rows = "";
    data.answers.forEach(item => {
        rows += `<tr>
        <td>${item.question}</td>
        <td>${item.score}</td>
        <td>${item.feedback}</td>
        </tr>`;
    });
    document.getElementById("interviewQuestions"
    ).innerHTML = `<div class="card">
                    <h1>Interview Completed</h1>
                    <h2>Total Score</h2>
                    <h1>${data.totalScore}</h1>
                    <table border="1" cellpadding="10">
                    <tr>
                    <th>Question</th>
                    <th>Score</th>
                    <th>Feedback</th>
                    </tr>${rows}
                    </table>
                    </div>`;
}