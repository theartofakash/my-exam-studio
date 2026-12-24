// ============================================
// EXAM STUDIO
// PERMANENT QUESTION BANK UPDATER
// ============================================

(() => {

    "use strict";


    // ========================================
    // CONFIGURATION
    // ========================================

    const CONFIG = {

        owner: "theartofakash",

        repository: "my-exam-studio",

        branch: "main",

        file: "renaissance.json",

        password: "8004",

        batchSize: 4

    };


    // ========================================
    // DOM ELEMENTS
    // ========================================

    const fileInput =
        document.getElementById(
            "bankUpdateFile"
        );

    const passwordInput =
        document.getElementById(
            "bankUpdatePassword"
        );

    const tokenInput =
        document.getElementById(
            "bankUpdateToken"
        );

    const uploadButton =
        document.getElementById(
            "bankUpdateBtn"
        );

    const statusElement =
        document.getElementById(
            "bankUpdateStatus"
        );


    if (
        !fileInput ||
        !passwordInput ||
        !tokenInput ||
        !uploadButton ||
        !statusElement
    ) {

        console.error(
            "Question bank updater elements missing."
        );

        return;

    }


    // ========================================
    // STATUS MESSAGE
    // ========================================

    function setStatus(
        message,
        type = ""
    ) {

        statusElement.textContent =
            message;

        statusElement.className =
            `status-message ${type}`;

    }


    // ========================================
    // NORMALIZE TEXT
    // ========================================

    function normalizeText(text) {

        return String(text)
            .toLowerCase()
            .normalize("NFKC")
            .replace(
                /[^\p{L}\p{N}\s]/gu,
                " "
            )
            .replace(/\s+/g, " ")
            .trim();

    }


    // ========================================
    // VALIDATE QUESTION
    // ========================================

    function validateQuestion(item) {

        if (
            !item ||
            typeof item !== "object"
        ) {

            return null;

        }

        if (
            typeof item.question
                !== "string" ||

            !item.question.trim()
        ) {

            return null;

        }

        if (
            !Array.isArray(item.options) ||

            item.options.length !== 4
        ) {

            return null;

        }

        const options =
            item.options.map(option => {

                if (
                    typeof option !== "string"
                ) {

                    return "";

                }

                return option.trim();

            });

        if (
            options.some(option => !option)
        ) {

            return null;

        }

        let answer = item.answer;

        if (typeof answer === "string") {

            const value =
                answer.trim();

            // A, B, C, D

            if (/^[A-D]$/i.test(value)) {

                answer =

                    value.toUpperCase()
                        .charCodeAt(0) - 65;

            }

            // 0, 1, 2, 3

            else if (/^[0-3]$/.test(value)) {

                answer = Number(value);

            }

            // Exact answer text

            else {

                answer =
                    options.findIndex(

                        option =>

                            option.toLowerCase()
                            ===

                            value.toLowerCase()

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

            question:
                item.question.trim(),

            options,

            answer

        };

    }


    // ========================================
    // EXTRACT INCOMING QUESTIONS
    //
    // Supported:
    // Plain arrays
    // {questions:[...]}
    // {easy:[...],hard:[...]}
    // Renaissance-style JSON
    // ========================================

    function extractIncoming(data) {

        const extracted = [];

        let invalidCount = 0;

        function walk(
            value,
            difficulty = "easy"
        ) {

            if (Array.isArray(value)) {

                value.forEach(item => {

                    walk(
                        item,
                        difficulty
                    );

                });

                return;

            }

            if (
                !value ||
                typeof value !== "object"
            ) {

                return;

            }

            if (
                "question" in value ||
                "options" in value ||
                "answer" in value
            ) {

                const question =
                    validateQuestion(value);

                if (!question) {

                    invalidCount++;

                    return;

                }

                extracted.push({

                    ...question,

                    difficulty

                });

                return;

            }

            for (
                const [key, child]
                of Object.entries(value)
            ) {

                if (
                    key === "medium" &&
                    Array.isArray(child) &&
                    child.length > 0
                ) {

                    throw new Error(

                        "Your Renaissance bank " +
                        "currently has only easy " +
                        "and hard groups. Please " +
                        "use easy or hard."

                    );

                }

                if (key === "easy") {

                    walk(child, "easy");

                }

                else if (key === "hard") {

                    walk(child, "hard");

                }

                else if (
                    typeof child === "object"
                ) {

                    walk(
                        child,
                        difficulty
                    );

                }

            }

        }

        walk(data);

        return {

            questions: extracted,

            invalidCount

        };

    }


    // ========================================
    // GITHUB API URL
    // ========================================

    function getApiUrl() {

        return (

            "https://api.github.com/repos/" +

            CONFIG.owner +

            "/" +

            CONFIG.repository +

            "/contents/" +

            CONFIG.file

        );

    }


    // ========================================
    // GITHUB API REQUEST
    // ========================================

    async function githubRequest(
        method,
        token,
        body = null
    ) {

        const url =
            method === "GET"

                ? getApiUrl() +

                  "?ref=" +

                  encodeURIComponent(
                      CONFIG.branch
                  )

                : getApiUrl();

        const options = {

            method,

            headers: {

                "Accept":
                    "application/vnd.github+json",

                "Authorization":
                    `Bearer ${token}`,

                "X-GitHub-Api-Version":
                    "2022-11-28"

            }

        };

        if (body) {

            options.headers[
                "Content-Type"
            ] = "application/json";

            options.body =
                JSON.stringify(body);

        }

        const response =
            await fetch(url, options);

        let result = {};

        try {

            result =
                await response.json();

        } catch (error) {

            throw new Error(
                "GitHub returned an invalid response."
            );

        }

        if (!response.ok) {

            if (response.status === 401) {

                throw new Error(
                    "GitHub authentication failed. Check your access token."
                );

            }

            if (response.status === 403) {

                throw new Error(
                    "The GitHub token does not have permission to update this file."
                );

            }

            if (response.status === 409) {

                throw new Error(
                    "The repository changed during verification. Upload again to compare against the latest bank."
                );

            }

            throw new Error(

                `GitHub error ${response.status}: ` +

                (result.message || "Request failed.")

            );

        }

        return result;

    }


    // ========================================
    // UTF-8 BASE64 DECODER
    // ========================================

    function decodeBase64(content) {

        const binary = atob(

            content.replace(/\s/g, "")

        );

        const bytes =
            new Uint8Array(binary.length);

        for (
            let i = 0;
            i < binary.length;
            i++
        ) {

            bytes[i] =
                binary.charCodeAt(i);

        }

        return new TextDecoder(

            "utf-8",

            { fatal: true }

        ).decode(bytes);

    }


    // ========================================
    // UTF-8 BASE64 ENCODER
    // ========================================

    function encodeBase64(text) {

        const bytes =
            new TextEncoder().encode(text);

        let binary = "";

        const chunkSize = 8192;

        for (
            let i = 0;
            i < bytes.length;
            i += chunkSize
        ) {

            binary += String.fromCharCode(

                ...bytes.subarray(

                    i,

                    i + chunkSize

                )

            );

        }

        return btoa(binary);

    }


    // ========================================
    // READ CURRENT GITHUB QUESTION BANK
    // ========================================

    async function readBank(token) {

        setStatus(
            "Reading the current Renaissance question bank from GitHub..."
        );

        const response =
            await githubRequest(

                "GET",

                token

            );

        if (
            !response.content ||
            !response.sha
        ) {

            throw new Error(
                "GitHub did not return the expected question bank."
            );

        }

        const jsonText =
            decodeBase64(
                response.content
            );

        const bank =
            JSON.parse(jsonText);

        if (
            !bank ||
            !Array.isArray(bank.easy) ||
            !Array.isArray(bank.hard)
        ) {

            throw new Error(
                "Unexpected Renaissance JSON structure."
            );

        }

        return {

            bank,

            sha: response.sha

        };

    }


    // ========================================
    // LOCAL AI WORKER MANAGER
    // ========================================

    function createAIWorker() {

        const worker =

            new Worker(

                "ai-worker.js",

                {

                    type: "module"

                }

            );

        const pending = new Map();

        let sequence = 0;

        worker.onmessage = event => {

            const data = event.data;

            if (
                data.type === "status" ||
                data.type === "progress"
            ) {

                setStatus(data.message);

                return;

            }

            if (data.type === "ready") {

                setStatus(data.message);

                return;

            }

            if (data.type === "result") {

                const request =
                    pending.get(data.id);

                if (request) {

                    request.resolve(
                        data.result
                    );

                    pending.delete(data.id);

                }

            }

            if (data.type === "error") {

                const request =
                    pending.get(data.id);

                if (request) {

                    request.reject(

                        new Error(data.message)

                    );

                    pending.delete(data.id);

                }

            }

        };

        worker.onerror = event => {

            const error = new Error(

                event.message ||

                "The local AI worker failed."

            );

            for (
                const request
                of pending.values()
            ) {

                request.reject(error);

            }

            pending.clear();

        };


        function request(
            action,
            payload = {}
        ) {

            return new Promise(

                (resolve, reject) => {

                    const id = ++sequence;

                    pending.set(id, {

                        resolve,

                        reject

                    });

                    worker.postMessage({

                        action,

                        id,

                        ...payload

                    });

                }

            );

        }


        return {

            initialize() {

                return request(
                    "initialize"
                );

            },

            compareBatch(
                candidate,
                existing
            ) {

                return request(

                    "compareBatch",

                    {

                        candidate,

                        existing

                    }

                );

            },

            terminate() {

                worker.terminate();

                pending.clear();

            }

        };

    }


    // ========================================
    // VERIFY NEW QUESTIONS
    // ========================================

    async function verifyQuestions(

        incoming,

        bank

    ) {

        const existing = [

            ...bank.easy,

            ...bank.hard

        ];

        const accepted = [];

        let duplicateCount = 0;

        let uncertainCount = 0;


        // Exact comparison first.
        // No AI needed for exact duplicates.

        const knownQuestions =
            new Set(

                existing.map(question =>

                    normalizeText(
                        question.question
                    )

                )

            );

        const candidates = [];


        for (const question of incoming) {

            const key = normalizeText(
                question.question
            );

            if (
                !key ||
                knownQuestions.has(key)
            ) {

                duplicateCount++;

                continue;

            }

            knownQuestions.add(key);

            candidates.push(question);

        }


        if (candidates.length === 0) {

            return {

                accepted,

                duplicateCount,

                uncertainCount

            };

        }


        // AI starts ONLY here.
        // Opening the website or using the
        // original Import section does not
        // initialize WebLLM.

        const ai = createAIWorker();

        try {

            setStatus(
                "Starting local WebLLM..."
            );

            await ai.initialize();


            for (
                let index = 0;
                index < candidates.length;
                index++
            ) {

                const candidate =
                    candidates[index];

                // Compare against original bank
                // and questions already accepted
                // in this upload.

                const comparisonPool = [

                    ...existing,

                    ...accepted

                ];

                let isDuplicate = false;

                let isUncertain = false;


                for (

                    let offset = 0;

                    offset < comparisonPool.length;

                    offset += CONFIG.batchSize

                ) {

                    const batch =

                        comparisonPool.slice(

                            offset,

                            offset + CONFIG.batchSize

                        );


                    setStatus(

                        `Checking question ` +

                        `${index + 1}/${candidates.length}. ` +

                        `Comparing with ` +

                        `${offset + 1}-` +

                        `${offset + batch.length} ` +

                        `of ${comparisonPool.length} ` +

                        `existing questions.`

                    );


                    const result =

                        await ai.compareBatch(

                            candidate.question,

                            batch.map(

                                item => item.question

                            )

                        );


                    if (
                        !result ||
                        !Array.isArray(
                            result.duplicates
                        ) ||
                        typeof result.uncertain
                            !== "boolean"
                    ) {

                        isUncertain = true;

                        break;

                    }


                    if (
                        result.duplicates.length > 0
                    ) {

                        isDuplicate = true;

                        break;

                    }


                    if (result.uncertain) {

                        isUncertain = true;

                        break;

                    }

                }


                if (isDuplicate) {

                    duplicateCount++;

                }

                else if (isUncertain) {

                    uncertainCount++;

                }

                else {

                    accepted.push(candidate);

                }

            }

        } finally {

            ai.terminate();

        }


        return {

            accepted,

            duplicateCount,

            uncertainCount

        };

    }


    // ========================================
    // SAVE ACCEPTED QUESTIONS TO GITHUB
    // ========================================

    async function saveBank(

        bank,

        sha,

        token,

        accepted

    ) {

        for (const question of accepted) {

            const formattedQuestion = {

                question:
                    question.question,

                options:
                    question.options,

                answer:
                    question.answer

            };


            if (
                question.difficulty === "hard"
            ) {

                bank.hard.push(
                    formattedQuestion
                );

            }

            else {

                bank.easy.push(
                    formattedQuestion
                );

            }

        }


        // Preserve the original JSON
        // structure and UTF-8 text.

        const updatedJSON =

            JSON.stringify(
                bank,
                null,
                2
            ) + "\n";


        setStatus(

            `Saving ${accepted.length} ` +

            `accepted questions permanently ` +

            `to GitHub...`

        );


        const response =
            await githubRequest(

                "PUT",

                token,

                {

                    message:

                        `Add ${accepted.length} ` +

                        `locally checked questions ` +

                        `to Renaissance bank`,

                    content:

                        encodeBase64(
                            updatedJSON
                        ),

                    sha,

                    branch:
                        CONFIG.branch

                }

            );


        if (!response.commit) {

            throw new Error(
                "GitHub did not confirm the commit."
            );

        }

        return response;

    }


    // ========================================
    // MAIN UPLOAD FUNCTION
    // ========================================

    async function increaseQuestionBank() {

        // Check password before any AI
        // or repository operation.

        if (
            passwordInput.value !==
            CONFIG.password
        ) {

            setStatus(

                "Incorrect password.",

                "error"

            );

            return;

        }


        const selectedFile =
            fileInput.files[0];

        if (!selectedFile) {

            setStatus(

                "Please select a JSON file.",

                "error"

            );

            return;

        }


        const token =
            tokenInput.value.trim();

        if (!token) {

            setStatus(

                "Please enter an authorized GitHub access token.",

                "error"

            );

            return;

        }


        uploadButton.disabled = true;

        uploadButton.textContent =
            "CHECKING...";


        try {

            // STEP 1
            // Read incoming JSON.

            setStatus(
                "Reading uploaded JSON..."
            );

            const fileText =
                await selectedFile.text();

            const incomingJSON =
                JSON.parse(fileText);


            // STEP 2
            // Validate incoming questions.

            const extracted =
                extractIncoming(
                    incomingJSON
                );

            if (
                extracted.invalidCount > 0
            ) {

                throw new Error(

                    `${extracted.invalidCount} ` +

                    `invalid question(s) found. ` +

                    `Check the question text, ` +

                    `four options and answer indexes.`

                );

            }

            if (
                extracted.questions.length
                    === 0
            ) {

                throw new Error(
                    "No valid questions found in the uploaded JSON."
                );

            }


            // STEP 3
            // Retrieve latest GitHub bank.

            const current =
                await readBank(token);


            // STEP 4
            // Local AI duplicate checking.

            const verified =
                await verifyQuestions(

                    extracted.questions,

                    current.bank

                );


            // STEP 5
            // Stop if nothing was accepted.

            if (
                verified.accepted.length
                    === 0
            ) {

                setStatus(

                    "No questions added. " +

                    `${verified.duplicateCount} duplicate(s), ` +

                    `${verified.uncertainCount} uncertain.`

                );

                return;

            }


            // STEP 6
            // Permanently update GitHub.

            await saveBank(

                current.bank,

                current.sha,

                token,

                verified.accepted

            );


            // STEP 7
            // Report confirmed commit.

            setStatus(

                "Successfully saved to GitHub! " +

                `${verified.accepted.length} added, ` +

                `${verified.duplicateCount} duplicates, ` +

                `${verified.uncertainCount} uncertain. ` +

                "GitHub Pages may take a moment to redeploy.",

                "success"

            );


            fileInput.value = "";

            passwordInput.value = "";

            tokenInput.value = "";


        } catch (error) {

            console.error(

                "Question bank update failed:",

                error

            );

            setStatus(

                error.message ||

                "Question bank update failed.",

                "error"

            );


        } finally {

            uploadButton.disabled = false;

            uploadButton.textContent =
                "UPLOAD";

        }

    }


    // ========================================
    // ACTIVATE ONLY WHEN UPLOAD IS CLICKED
    // ========================================

    uploadButton.addEventListener(

        "click",

        increaseQuestionBank

    );

})();
