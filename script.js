// ============================================
// CONFIGURATION
// ============================================

const DEFAULT_FILE = "renaissance.json";
const QUESTIONS_PER_TEST = 20;

// ============================================
// QUESTION BANK VARIABLES
// ============================================

let defaultBank = [];
let activeBank = [];
let questions = [];

let currentQuestion = 0;
let userAnswers = [];

let testStarted = false;
let testSubmitted = false;

let startTime = null;
let endTime = null;

let currentFilter = "all";
let importBusy = false;

// ============================================
// DOM ELEMENTS
// ============================================

const topicInput = document.getElementById("topicInput");
const importInput = document.getElementById("importInput");
const fileInput = document.getElementById("fileInput");

const generateBtn = document.getElementById("generateBtn");
const importBtn = document.getElementById("importBtn");

const statusMessage = document.getElementById("statusMessage");

const quizSection = document.getElementById("quizSection");
const emptyState = document.getElementById("emptyState");
const resultSection = document.getElementById("resultSection");

const questionText = document.getElementById("questionText");
const optionsContainer = document.getElementById("optionsContainer");

const questionCounter = document.getElementById("questionCounter");
const attemptedCounter = document.getElementById("attemptedCounter");
const progressBar = document.getElementById("progressBar");

const previousBtn = document.getElementById("previousBtn");
const skipBtn = document.getElementById("skipBtn");
const nextBtn = document.getElementById("nextBtn");
const submitBtn = document.getElementById("submitBtn");

const timerElement = document.getElementById("timer");
const dateTimeElement = document.getElementById("dateTime");

const answerReview = document.getElementById("answerReview");

// ============================================
// SHUFFLE ARRAY
// ============================================

function shuffleArray(array) {

    const shuffled = [...array];

    for (let i = shuffled.length - 1; i > 0; i--) {

        const j = Math.floor(
            Math.random() * (i + 1)
        );

        [shuffled[i], shuffled[j]] =
            [shuffled[j], shuffled[i]];
    }

    return shuffled;
}

// ============================================
// CLEAN TEXT
// ============================================

function cleanText(value) {

    let text = String(value);

    const broken = /Ã.|Â.|Å.|â.|ð./.test(text);

    if (!broken) {
        return text;
    }

    try {

        const bytes = new Uint8Array(
            [...text].map(character => {

                const code = character.charCodeAt(0);

                if (code > 255) {
                    throw new Error("Encoding error");
                }

                return code;
            })
        );

        const repaired = new TextDecoder(
            "utf-8",
            { fatal: true }
        ).decode(bytes);

        if (!repaired.includes("�")) {
            return repaired;
        }

    } catch (error) {
        // Preserve original text.
    }

    return text;
}

// ============================================
// NORMALIZE QUESTIONS
// ============================================

function normalizeQuestion(item, topic = "General") {

    if (!item || typeof item !== "object") {
        return null;
    }

    if (typeof item.question !== "string") {
        return null;
    }

    if (
        !Array.isArray(item.options) ||
        item.options.length !== 4
    ) {
        return null;
    }

    const question =
        cleanText(item.question).trim();

    const options =
        item.options.map(option =>
            cleanText(option).trim()
        );

    if (!question || options.some(option => !option)) {
        return null;
    }

    let answer = item.answer;

    if (typeof answer === "string") {

        const answerText =
            cleanText(answer).trim();

        // A, B, C, D

        if (/^[A-D]$/i.test(answerText)) {

            answer =
                answerText.toUpperCase()
                    .charCodeAt(0) - 65;

        }

        // Numeric index 0, 1, 2, 3

        else if (/^[0-3]$/.test(answerText)) {

            answer = Number(answerText);

        }

        // Actual answer text

        else {

            answer = options.findIndex(option =>
                option.toLowerCase() ===
                answerText.toLowerCase()
            );
        }
    }

    if (
        !Number.isInteger(answer) ||
        answer < 0 ||
        answer > 3
    ) {
        return null;
    }

    return {
        question,
        options,
        answer,
        topic: cleanText(item.topic || topic)
    };
}

// ============================================
// EXTRACT QUESTIONS FROM JSON
//
// Supports:
// Plain arrays
// questions
// easy
// medium
// hard
// Nested topic groups
// ============================================

function extractQuestions(data) {

    const extracted = [];

    function walk(value, inheritedTopic = "General") {

        if (Array.isArray(value)) {

            value.forEach(item =>
                walk(item, inheritedTopic)
            );

            return;
        }

        if (!value || typeof value !== "object") {
            return;
        }

        const topic =
            typeof value.topic === "string"
                ? value.topic
                : inheritedTopic;

        if (
            typeof value.question === "string" &&
            Array.isArray(value.options)
        ) {

            const normalized =
                normalizeQuestion(value, topic);

            if (normalized) {
                extracted.push(normalized);
            }

            return;
        }

        Object.values(value).forEach(child => {

            if (typeof child === "object") {
                walk(child, topic);
            }
        });
    }

    walk(data);

    return extracted;
}

// ============================================
// EXACT DUPLICATE KEY
//
// Ignores:
// Uppercase/lowercase
// Extra spaces
// Curly/straight apostrophes
//
// Preserves meaningful punctuation.
// ============================================

function duplicateKey(text) {

    return String(text)
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[’‘]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/\s+/g, " ")
        .trim();
}

// ============================================
// REMOVE EXACT DUPLICATES
// ============================================

function removeDuplicates(bank) {

    const seen = new Set();

    return bank.filter(item => {

        const key = duplicateKey(item.question);

        if (seen.has(key)) {
            return false;
        }

        seen.add(key);

        return true;
    });
}

// ============================================
// STATUS MESSAGE
// ============================================

function setStatus(message, type = "") {

    statusMessage.textContent = message;

    statusMessage.className =
        `status-message ${type}`;
}

// ============================================
// LOAD DEFAULT QUESTION BANK
// ============================================

async function loadDefaultBank() {

    try {

        const response = await fetch(DEFAULT_FILE, {
            cache: "no-cache"
        });

        if (!response.ok) {

            throw new Error(
                `HTTP error ${response.status}`
            );
        }

        const data = await response.json();

        defaultBank =
            removeDuplicates(
                extractQuestions(data)
            );

        if (defaultBank.length === 0) {
            throw new Error("No valid questions.");
        }

        activeBank = [...defaultBank];

        startTest(activeBank);

        setStatus(
            `${defaultBank.length} questions loaded successfully.`,
            "success"
        );

    } catch (error) {

        console.error(
            "Question bank loading error:",
            error
        );

        setStatus(
            "Default question bank could not be loaded. You can still import questions manually.",
            "error"
        );

        emptyState.hidden = false;
    }
}

// ============================================
// RANDOMIZE OPTIONS
//
// Correct answer remains correct
// after option shuffling.
// ============================================

function randomizeOptions(question) {

    const indexedOptions =
        question.options.map((option, index) => ({
            text: option,
            originalIndex: index
        }));

    const shuffledOptions =
        shuffleArray(indexedOptions);

    const newAnswer =
        shuffledOptions.findIndex(option =>
            option.originalIndex === question.answer
        );

    return {

        ...question,

        options: shuffledOptions.map(option =>
            option.text
        ),

        answer: newAnswer
    };
}

// ============================================
// START TEST
// ============================================

function startTest(bank) {

    if (!Array.isArray(bank) || bank.length === 0) {

        setStatus(
            "No questions available.",
            "error"
        );

        return;
    }

    questions = shuffleArray(bank)
        .slice(0, QUESTIONS_PER_TEST)
        .map(randomizeOptions);

    currentQuestion = 0;

    userAnswers =
        new Array(questions.length).fill(null);

    testStarted = true;
    testSubmitted = false;

    startTime = Date.now();
    endTime = null;

    currentFilter = "all";

    quizSection.hidden = false;
    emptyState.hidden = true;
    resultSection.hidden = true;

    setStatus(
        `New test started with ${questions.length} questions.`,
        "success"
    );

    renderQuestion();
}

// ============================================
// DISPLAY QUESTION
// ============================================

function renderQuestion() {

    if (!testStarted || questions.length === 0) {
        return;
    }

    const question = questions[currentQuestion];

    questionText.textContent =
        `Question ${currentQuestion + 1}: ${question.question}`;

    optionsContainer.replaceChildren();

    question.options.forEach((option, index) => {

        const button =
            document.createElement("button");

        const letter =
            document.createElement("span");

        const optionText =
            document.createElement("span");

        button.type = "button";
        button.className = "option";

        letter.className = "option-letter";
        optionText.className = "option-text";

        letter.textContent =
            `${String.fromCharCode(65 + index)}:`;

        optionText.textContent = option;

        button.append(letter, optionText);

        const selected =
            userAnswers[currentQuestion] === index;

        button.setAttribute(
            "aria-pressed",
            String(selected)
        );

        if (selected) {
            button.classList.add("selected");
        }

        button.addEventListener("click", () => {
            selectAnswer(index);
        });

        optionsContainer.appendChild(button);
    });

    previousBtn.disabled =
        currentQuestion === 0;

    nextBtn.disabled =
        currentQuestion === questions.length - 1;

    updateProgress();
}

// ============================================
// SELECT ANSWER
// ============================================

function selectAnswer(index) {

    if (testSubmitted) {
        return;
    }

    userAnswers[currentQuestion] = index;

    renderQuestion();
}

// ============================================
// UPDATE PROGRESS
// ============================================

function updateProgress() {

    const attempted =
        userAnswers.filter(
            answer => answer !== null
        ).length;

    questionCounter.textContent =
        `Question ${currentQuestion + 1} / ${questions.length}`;

    attemptedCounter.textContent =
        `Attempted: ${attempted} / ${questions.length}`;

    progressBar.style.width =
        `${((currentQuestion + 1) / questions.length) * 100}%`;
}

// ============================================
// NAVIGATION
// ============================================

function previousQuestion() {

    if (currentQuestion > 0) {

        currentQuestion--;

        renderQuestion();
    }
}

function nextQuestion() {

    if (currentQuestion < questions.length - 1) {

        currentQuestion++;

        renderQuestion();
    }
}

function skipQuestion() {

    if (currentQuestion < questions.length - 1) {

        currentQuestion++;

        renderQuestion();

    } else {

        setStatus(
            "This is the last question. You can submit your test.",
            "success"
        );
    }
}

// ============================================
// DATE AND TIME
// ============================================

function updateDateTime() {

    const now = new Date();

    const date = now.toLocaleDateString("en-IN", {

        day: "2-digit",
        month: "short",
        year: "numeric"
    });

    const time = now.toLocaleTimeString("en-IN", {

        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });

    dateTimeElement.textContent =
        `${date} | ${time}`;
}

// ============================================
// FORMAT TIMER
// ============================================

function formatTime(milliseconds) {

    const totalSeconds =
        Math.max(
            0,
            Math.floor(milliseconds / 1000)
        );

    const hours =
        Math.floor(totalSeconds / 3600);

    const minutes =
        Math.floor((totalSeconds % 3600) / 60);

    const seconds =
        totalSeconds % 60;

    return [hours, minutes, seconds]
        .map(value =>
            String(value).padStart(2, "0")
        )
        .join(":");
}

// ============================================
// UPDATE TIMER
// ============================================

function updateTimer() {

    if (!testStarted || startTime === null) {

        timerElement.textContent = "00:00:00";

        return;
    }

    const finish =
        testSubmitted ? endTime : Date.now();

    timerElement.textContent =
        formatTime(finish - startTime);
}

// ============================================
// SUBMIT TEST
// ============================================

function submitTest() {

    if (
        !testStarted ||
        testSubmitted ||
        questions.length === 0
    ) {
        return;
    }

    const attempted =
        userAnswers.filter(
            answer => answer !== null
        ).length;

    const unattempted =
        questions.length - attempted;

    const message = unattempted > 0

        ? `You have ${unattempted} unattempted question(s). Submit anyway?`

        : "Submit your test?";

    if (!window.confirm(message)) {
        return;
    }

    testSubmitted = true;

    endTime = Date.now();

    updateTimer();

    showResults();
}

// ============================================
// CALCULATE RESULTS
// ============================================

function calculateResults() {

    let correct = 0;
    let wrong = 0;
    let skipped = 0;

    questions.forEach((question, index) => {

        const userAnswer = userAnswers[index];

        if (userAnswer === null) {

            skipped++;

        } else if (userAnswer === question.answer) {

            correct++;

        } else {

            wrong++;
        }
    });

    const total = questions.length;

    const attempted = correct + wrong;

    const percentage = total > 0

        ? Math.round((correct / total) * 100)

        : 0;

    return {

        total,
        attempted,
        correct,
        wrong,
        skipped,
        percentage
    };
}

// ============================================
// DISPLAY RESULTS
// ============================================

function showResults() {

    const result = calculateResults();

    quizSection.hidden = true;
    emptyState.hidden = true;
    resultSection.hidden = false;

    document.getElementById("scorePercentage")
        .textContent = `${result.percentage}%`;

    document.getElementById("totalResult")
        .textContent = result.total;

    document.getElementById("attemptedResult")
        .textContent = result.attempted;

    document.getElementById("correctResult")
        .textContent = result.correct;

    document.getElementById("wrongResult")
        .textContent = result.wrong;

    document.getElementById("skippedResult")
        .textContent = result.skipped;

    document.getElementById("timeResult")
        .textContent = formatTime(endTime - startTime);

    document.getElementById("resultMessage")
        .textContent =
        `You answered ${result.correct} out of ${result.total} questions correctly.`;

    setStatus(
        "Test submitted successfully.",
        "success"
    );

    setReviewFilter("all");

    resultSection.scrollIntoView({

        behavior: "smooth",
        block: "start"
    });
}

// ============================================
// CREATE TEXT ELEMENT
// ============================================

function createTextElement(tag, text, className = "") {

    const element = document.createElement(tag);

    element.textContent = text;

    if (className) {
        element.className = className;
    }

    return element;
}

// ============================================
// ANSWER STATUS
// ============================================

function getAnswerStatus(question, index) {

    const userAnswer = userAnswers[index];

    if (userAnswer === null) {
        return "skipped";
    }

    if (userAnswer === question.answer) {
        return "correct";
    }

    return "wrong";
}

// ============================================
// ANSWER REVIEW
// ============================================

function renderAnswerReview(filter = "all") {

    answerReview.replaceChildren();

    let displayed = 0;

    questions.forEach((question, index) => {

        const status =
            getAnswerStatus(question, index);

        if (filter !== "all" && status !== filter) {
            return;
        }

        displayed++;

        const card =
            document.createElement("article");

        card.className = `review-card ${status}`;

        const statusLabels = {

            correct: "CORRECT",
            wrong: "WRONG",
            skipped: "UNATTEMPTED"
        };

        card.appendChild(

            createTextElement(
                "span",
                statusLabels[status],
                "review-status"
            )
        );

        card.appendChild(

            createTextElement(
                "h3",
                `${index + 1}. ${question.question}`
            )
        );

        question.options.forEach((option, optionIndex) => {

            const letter =
                String.fromCharCode(65 + optionIndex);

            const line = createTextElement(

                "div",
                `${letter}. ${option}`,
                "review-option"
            );

            if (optionIndex === question.answer) {

                line.classList.add("correct-answer");

                line.textContent += " ✓";

            } else if (optionIndex === userAnswers[index]) {

                line.classList.add("wrong-answer");

                line.textContent += " ✗";
            }

            card.appendChild(line);
        });

        const summary =
            document.createElement("div");

        summary.className = "review-summary";

        const userAnswer = userAnswers[index];

        const selectedText = userAnswer === null

            ? "Not answered"

            : question.options[userAnswer];

        summary.appendChild(

            createTextElement(

                "p",
                `Your answer: ${selectedText}`,
                status === "wrong" ? "wrong-text" : ""
            )
        );

        summary.appendChild(

            createTextElement(

                "p",
                `Correct answer: ${question.options[question.answer]}`,
                "correct-text"
            )
        );

        card.appendChild(summary);

        answerReview.appendChild(card);
    });

    if (displayed === 0) {

        answerReview.appendChild(

            createTextElement(

                "p",
                "No questions in this category.",
                "no-results"
            )
        );
    }
}

// ============================================
// REVIEW FILTER
// ============================================

function setReviewFilter(filter) {

    currentFilter = filter;

    document.querySelectorAll(".filter-btn")
        .forEach(button => {

            const active =
                button.dataset.filter === filter;

            button.classList.toggle("active", active);

            button.setAttribute(
                "aria-pressed",
                String(active)
            );
        });

    renderAnswerReview(filter);
}

// ============================================
// PARSE PASTED TEXT QUESTIONS
// ============================================

function parseTextQuestions(text) {

    const parsed = [];

    const blocks = text.trim().split(
        /(?:\r?\n){2,}/
    );

    blocks.forEach(block => {

        const lines = block.split(/\r?\n/)
            .map(line => line.trim())
            .filter(Boolean);

        let question = "";

        const options = new Array(4);

        let answer = null;
        let invalid = false;

        lines.forEach(line => {

            if (/^(?:question|q)\s*[:.)-]/i.test(line)) {

                if (question) {
                    invalid = true;
                }

                question = line.replace(

                    /^(?:question|q)\s*[:.)-]\s*/i,
                    ""
                );

            } else if (/^[A-D]\s*[.):\-]/i.test(line)) {

                const index =
                    line[0].toUpperCase()
                        .charCodeAt(0) - 65;

                if (options[index] !== undefined) {
                    invalid = true;
                }

                options[index] = line.replace(

                    /^[A-D]\s*[.):\-]\s*/i,
                    ""
                );

            } else if (/^(?:answer|correct answer)\s*[:=]/i.test(line)) {

                if (answer !== null) {
                    invalid = true;
                }

                answer = line.replace(

                    /^(?:answer|correct answer)\s*[:=]\s*/i,
                    ""
                );

            } else if (!question) {

                question = line;

            } else {

                invalid = true;
            }
        });

        if (

            !invalid &&
            question &&
            options.filter(Boolean).length === 4 &&
            answer !== null

        ) {

            const normalized = normalizeQuestion({

                question,
                options,
                answer

            }, "Imported");

            if (normalized) {
                parsed.push(normalized);
            }
        }
    });

    return parsed;
}

// ============================================
// LOCAL WEBLLM WORKER CONNECTION
// ============================================

let duplicateWorker = null;

let duplicateRequestId = 0;

const duplicatePending = new Map();

// ============================================
// CREATE AI WORKER
// ============================================

function createDuplicateWorker() {

    if (duplicateWorker) {
        return duplicateWorker;
    }

    duplicateWorker = new Worker(
        "./ai-worker.js",
        { type: "module" }
    );

    duplicateWorker.onmessage = ({ data }) => {

        // AI loading status can be displayed
        // in the browser console.

        if (
            data.type === "status" ||
            data.type === "progress" ||
            data.type === "ready"
        ) {

            console.log(
                "Local AI:",
                data.message || data.type
            );

            return;
        }

        if (
            data.type !== "result" &&
            data.type !== "error"
        ) {
            return;
        }

        const pending =
            duplicatePending.get(data.id);

        if (!pending) {
            return;
        }

        duplicatePending.delete(data.id);

        if (data.type === "error") {

            pending.reject(
                new Error(data.message)
            );

        } else {

            pending.resolve(data.result);
        }
    };

    duplicateWorker.onerror = event => {

        console.error("AI worker failed:", event);

        for (const pending of duplicatePending.values()) {

            pending.reject(
                new Error("Local AI worker failed.")
            );
        }

        duplicatePending.clear();

        duplicateWorker.terminate();

        duplicateWorker = null;
    };

    return duplicateWorker;
}

// ============================================
// SEND REQUEST TO LOCAL AI
// ============================================

function requestLocalAI(action, payload = {}) {

    return new Promise((resolve, reject) => {

        const id = ++duplicateRequestId;

        let worker;

        try {

            worker = createDuplicateWorker();

        } catch (error) {

            reject(error);

            return;
        }

        const timer = setTimeout(() => {

            duplicatePending.delete(id);

            reject(
                new Error("Local AI comparison timed out.")
            );

        }, 120000);

        duplicatePending.set(id, {

            resolve: value => {

                clearTimeout(timer);

                resolve(value);
            },

            reject: error => {

                clearTimeout(timer);

                reject(error);
            }
        });

        try {

            worker.postMessage({

                action,
                id,
                ...payload
            });

        } catch (error) {

            clearTimeout(timer);

            duplicatePending.delete(id);

            reject(error);
        }
    });
}

// ============================================
// COMPARE TWO QUESTIONS USING LOCAL AI
// ============================================

function compareWithLocalAI(a, b) {

    return requestLocalAI("compare", {

        questionA: a,
        questionB: b
    });
}

// ============================================
// WORD SIMILARITY
//
// Used only to shortlist candidates.
// Never used alone to reject questions.
// ============================================

function questionSimilarity(a, b) {

    const words = text => new Set(

        String(text)
            .normalize("NFKC")
            .toLowerCase()
            .replace(/[^\p{L}\p{N}\s]/gu, " ")
            .split(/\s+/)
            .filter(word => word.length > 2)
    );

    const x = words(a);
    const y = words(b);

    if (!x.size || !y.size) {
        return 0;
    }

    const overlap =
        [...x].filter(word => y.has(word)).length;

    return overlap / Math.max(x.size, y.size);
}

// ============================================
// FIND SIMILAR EXISTING QUESTIONS
// ============================================

function findSimilarQuestions(question, bank) {

    return bank

        .map(existing => ({

            question: existing,

            score: questionSimilarity(

                question.question,
                existing.question
            )
        }))

        .filter(item => item.score >= 0.65)

        .sort((a, b) => b.score - a.score)

        .slice(0, 3);
}

// ============================================
// IMPORT QUESTIONS
//
// Rules:
// 1. Exact duplicates are rejected.
// 2. Similar questions are sent to local AI.
// 3. AI results are advisory.
// 4. Uncertain questions are retained.
// 5. New questions are merged with active bank.
// ============================================

async function importQuestions() {

    if (importBusy) {
        return;
    }

    importBusy = true;

    importBtn.disabled = true;

    try {

        let importedQuestions = [];

        const selectedFile =
            fileInput.files[0];

        const pastedText =
            importInput.value.trim();

        // JSON FILE

        if (selectedFile) {

            const fileText =
                await selectedFile.text();

            const jsonData =
                JSON.parse(fileText);

            importedQuestions =
                extractQuestions(jsonData);
        }

        // PASTED JSON OR TEXT

        else if (pastedText) {

            try {

                const jsonData =
                    JSON.parse(pastedText);

                importedQuestions =
                    extractQuestions(jsonData);

            } catch (jsonError) {

                importedQuestions =
                    parseTextQuestions(pastedText);
            }
        }

        // NOTHING PROVIDED

        else {

            setStatus(

                "Paste your questions or select a JSON file first.",

                "error"
            );

            return;
        }

        if (importedQuestions.length === 0) {

            throw new Error("No valid questions found.");
        }

        // IMPORTANT:
        // Existing bank is copied BEFORE processing.
        // Incoming questions are not compared
        // against themselves.

        const existing = [...activeBank];

        const known = new Set(

            existing.map(question =>
                duplicateKey(question.question)
            )
        );

        const added = [];

        const advisory = [];

        let duplicates = 0;

        let reviewFlags = 0;

        let aiChecks = 0;

        const MAX_AI_CHECKS = 10;

        for (const incoming of importedQuestions) {

            const key =
                duplicateKey(incoming.question);

            // Exact duplicate check.

            if (known.has(key)) {

                duplicates++;

                continue;
            }

            // Compare only with questions
            // already present or accepted earlier.

            const references = [

                ...existing,
                ...added
            ];

            const candidates =
                findSimilarQuestions(

                    incoming,
                    references
                );

            // Local AI advisory comparison.

            for (const candidate of candidates) {

                if (aiChecks >= MAX_AI_CHECKS) {

                    reviewFlags++;

                    advisory.push({

                        incoming: incoming.question,

                        matched: candidate.question.question,

                        result: "Not AI checked (limit)"
                    });

                    continue;
                }

                aiChecks++;

                setStatus(

                    `Checking similar questions with local AI (${aiChecks}/${MAX_AI_CHECKS})...`,

                    ""
                );

                try {

                    const result =
                        await compareWithLocalAI(

                            incoming.question,

                            candidate.question.question
                        );

                    if (

                        result.result === "duplicate" ||

                        result.result === "uncertain"

                    ) {

                        reviewFlags++;

                        advisory.push({

                            incoming: incoming.question,

                            matched: candidate.question.question,

                            result: result.result
                        });
                    }

                } catch (error) {

                    reviewFlags++;

                    advisory.push({

                        incoming: incoming.question,

                        matched: candidate.question.question,

                        result: "AI unavailable"
                    });
                }
            }

            // Only exact duplicates are rejected.
            // Semantic AI flags remain available
            // for manual review.

            known.add(key);

            added.push(incoming);
        }

        console.table(advisory);

        if (added.length > 0) {

            activeBank = [

                ...existing,
                ...added
            ];

            startTest(activeBank);
        }

        setStatus(

            `${added.length} added, ${duplicates} exact duplicate(s), ${reviewFlags} review flag(s). AI flags were retained. See browser console for details.`,

            added.length > 0 ? "success" : "error"
        );

    } catch (error) {

        console.error("Import error:", error);

        setStatus(

            "Import failed. Check your question format, answer indexes and JSON syntax.",

            "error"
        );

    } finally {

        importBusy = false;

        importBtn.disabled = false;
    }
}

// ============================================
// NORMALIZE SEARCH
// ============================================

function normalizeSearch(text) {

    return cleanText(text)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
}

// ============================================
// SEARCH TOPICS
// ============================================

function generateQuestions() {

    const search =
        normalizeSearch(topicInput.value);

    if (!search) {

        if (defaultBank.length === 0) {

            setStatus(

                "Default question bank is unavailable. Import questions instead.",

                "error"
            );

            return;
        }

        activeBank = [...defaultBank];

        startTest(activeBank);

        return;
    }

    const words = search.split(" ");

    const matched = defaultBank.filter(question => {

        const searchableText = normalizeSearch(

            `${question.topic} ${question.question} ${question.options.join(" ")}`
        );

        return words.every(word =>
            searchableText.includes(word)
        );
    });

    if (matched.length === 0) {

        setStatus(

            `No questions found for "${topicInput.value}". Try Renaissance, Leonardo, Michelangelo, perspective or painting.`,

            "error"
        );

        return;
    }

    activeBank = matched;

    startTest(activeBank);

    setStatus(

        `${matched.length} matching questions found. Test contains ${questions.length} questions.`,

        "success"
    );
}

// ============================================
// RESTART TEST
// ============================================

function restartTest() {

    if (activeBank.length === 0) {

        activeBank = [...defaultBank];
    }

    if (activeBank.length > 0) {

        startTest(activeBank);

        quizSection.scrollIntoView({

            behavior: "smooth",
            block: "start"
        });

    } else {

        setStatus(

            "No question bank available.",

            "error"
        );
    }
}

// ============================================
// EVENT LISTENERS
// ============================================

generateBtn.addEventListener(

    "click",
    generateQuestions
);

importBtn.addEventListener(

    "click",
    importQuestions
);

previousBtn.addEventListener(

    "click",
    previousQuestion
);

nextBtn.addEventListener(

    "click",
    nextQuestion
);

skipBtn.addEventListener(

    "click",
    skipQuestion
);

submitBtn.addEventListener(

    "click",
    submitTest
);

document.getElementById("restartBtn")

    .addEventListener("click", restartTest);

document.querySelectorAll(".filter-btn")

    .forEach(button => {

        button.addEventListener("click", () => {

            setReviewFilter(button.dataset.filter);
        });
    });

// ============================================
// INITIALIZE WEBSITE
// ============================================

updateDateTime();

updateTimer();

setInterval(updateDateTime, 1000);

setInterval(updateTimer, 250);

loadDefaultBank();
