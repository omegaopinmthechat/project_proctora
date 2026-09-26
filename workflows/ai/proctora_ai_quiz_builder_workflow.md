# Proctora AI Quiz Builder — Final Workflow

## 1. Purpose

The Proctora AI service is a conversational quiz-building agent.

A user should be able to create, modify, regenerate, and publish quizzes through natural-language conversation. The AI uses Gemini as the LLM and LangGraph to manage the stateful workflow.

The AI does **not** directly access Supabase. It uses controlled tools that call the existing Proctora backend/API. The existing API remains responsible for authentication, authorization, validation, business logic, and database operations.

---

## 2. Recommended Technology Stack

- **Frontend:** Next.js / React
- **Main backend:** Existing Node.js / Express API
- **AI Service:** Python
- **AI API framework:** FastAPI
- **Agent orchestration:** LangGraph for Python
- **LLM:** Google Gemini API
- **Output validation:** Pydantic
- **Application API:** Existing Express API
- **Database:** Supabase / PostgreSQL
- **Future:** RAG/vector database for quizzes based on uploaded documents
- **Future:** MCP if Proctora wants external AI clients to interact with its quiz platform

MCP is **not required for the first implementation**. Native Gemini tool/function calling through the LangGraph agent is sufficient.

The important architectural decision is that the **main Proctora backend stays Node.js**, while the **AI orchestration runs as a separate Python service**. This lets the AI side use Python's LangGraph ecosystem without forcing the rest of Proctora to move away from Node.js.

---

# 3. Core Architecture

```text
                         PROCTORA WEBSITE
                              |
                              v
                    +--------------------+
                    |    AI Chat UI      |
                    |      Next.js       |
                    +---------+----------+
                              |
                         POST /ai/chat
                              |
                              v
                    +--------------------+
                    |   Node.js/Express  |
                    |   Main Backend     |
                    |                    |
                    | Auth / Session     |
                    | API Gateway        |
                    +---------+----------+
                              |
                     HTTP / HTTPS request
                              |
                              v
                    +--------------------+
                    |   Python AI Service|
                    |      FastAPI       |
                    |                    |
                    |     LangGraph      |
                    +---------+----------+
                              |
                              v
                    +--------------------+
                    |      Gemini        |
                    |       LLM          |
                    +---------+----------+
                              |
                     tool / function call
                              |
                              v
                    +--------------------+
                    | Python AI Tools    |
                    |                    |
                    | createQuiz()       |
                    | updateQuiz()       |
                    | getQuiz()          |
                    | addQuestions()     |
                    | updateQuestion()   |
                    | deleteQuestion()   |
                    | publishQuiz()      |
                    +---------+----------+
                              |
                       HTTP / HTTPS request
                              |
                              v
                    +--------------------+
                    |   Node.js/Express  |
                    | Existing Quiz APIs |
                    +---------+----------+
                              |
                              v
                         Supabase
```

## 3.1 What each layer does

### Next.js

The frontend provides the chat interface.

It sends messages to the Proctora backend rather than directly managing Gemini or Supabase.

```text
Next.js
   |
   v
POST /ai/chat
```

### Node.js / Express

The existing Node.js backend remains the **main application backend and security boundary**.

It handles:

- Authentication
- Session/user identity
- Authorization
- Quiz ownership
- Business rules
- Existing quiz APIs
- Database access
- Communication with the Python AI service

Your existing modular Node.js architecture can remain exactly as it is. This document intentionally does **not** prescribe a Node.js file structure.

### Python AI Service

The Python service is a separate internal service.

It handles:

- Gemini API calls
- LangGraph workflow
- Conversation state
- QuizDraft state
- Requirement collection
- Question generation
- Question validation
- Natural-language intent understanding
- Tool/function calling
- Calling the existing Node.js APIs

### Supabase

Supabase remains the database layer.

The Python AI service should preferably **not** connect directly to Supabase for quiz operations.

---

# 3.2 Gemini Does Not "Know About HTTP"

An important distinction is that Gemini itself does not magically know how to call your Express endpoints.

Gemini is an LLM. It generates text and, when using function/tool calling, produces a **structured request saying which tool it wants to use and with what arguments**.

For example, Gemini may decide:

```json
{
  "tool": "updateQuiz",
  "arguments": {
    "quizId": "quiz_123",
    "title": "OS Quiz 2",
    "durationSeconds": 3600
  }
}
```

Gemini has no direct connection to:

```text
https://api.proctora.com/...
```

The Python AI service is what actually understands how to execute that tool.

The flow is:

```text
User:
"Make this quiz 60 minutes."

        |
        v

Python AI Service
        |
        v
LangGraph
        |
        v
Gemini
        |
        |  decides to call updateQuiz()
        v
Python tool implementation
        |
        |  HTTP request
        v
Node.js / Express API
        |
        v
Supabase
```

So the Python tool might conceptually do:

```python
async def update_quiz(...):
    response = await http_client.patch(
        f"{NODE_API_URL}/quizzes/{quiz_id}",
        json=changes,
        headers=auth_headers
    )

    return response.json()
```

Gemini never needs to know that this implementation uses HTTP.

It only knows:

```text
Tool:
updateQuiz
```

with a defined schema describing its arguments.

The Python service acts as the **bridge between Gemini's tool call and your HTTP API**.

---

# 3.3 Why Keep Node.js as the API Boundary?

This gives Proctora a clean separation:

```text
              AI responsibility
                    |
                    v
        +------------------------+
        | Python + LangGraph     |
        | Gemini                 |
        | Quiz reasoning         |
        | Conversation state     |
        +-----------+------------+
                    |
                    | HTTP
                    v
        +------------------------+
        | Node.js / Express      |
        |                        |
        | Auth                   |
        | Authorization          |
        | Business rules         |
        | Quiz APIs              |
        +-----------+------------+
                    |
                    v
                 Supabase
```

The AI service does **not** become a second database backend.

Node remains the source of truth for Proctora's application data and permissions.

This also means that if later you replace Gemini with another model, the underlying Proctora API does not need to change.

---

# 3.4 Authentication Between Python and Node

The Python service should not invent or trust a `userId` supplied by Gemini.

A request should carry authenticated context from the original user session.

A practical flow is:

```text
Browser
   |
   | authenticated request
   v
Node.js
   |
   | verifies user
   |
   | sends trusted user/auth context
   v
Python AI Service
   |
   | tool call
   v
Node.js API
   |
   | verifies authorization again
   v
Supabase
```

The exact token propagation mechanism can depend on your existing authentication system.

The important rule is:

> Gemini is never the authority for user identity or quiz ownership.

Node must verify that the authenticated user is allowed to perform the requested operation.

---

# 3.5 Internal HTTP Communication

In development you might have:

```text
Node.js:
http://localhost:3000

Python AI service:
http://localhost:8000
```

Node receives:

```text
POST /ai/chat
```

and forwards the AI request to:

```text
POST http://localhost:8000/chat
```

The Python service runs the LangGraph workflow.

When Gemini decides to use a quiz tool, the Python service calls the Node API:

```text
Python
   |
   | PATCH http://localhost:3000/api/quizzes/123
   v
Node
   |
   v
Supabase
```

In production, these become deployed service URLs.

For example:

```text
Next.js
   |
   v
Node API
   |
   v
Python AI service
   |
   v
Gemini
```

and:

```text
Python AI service
   |
   v
Node API
   |
   v
Supabase
```

Keep the Python service endpoint private/internal where your deployment setup allows it. If it must be publicly reachable, protect it with service-to-service authentication.

---

# 4. QuizDraft State

During the conversation, LangGraph maintains a temporary `QuizDraft`.

Example:

```ts
interface QuizDraft {
  quizId?: string;

  title?: string;
  description?: string;

  topic?: string;
  subtopics?: string[];

  questionCount?: number;

  questionSource?:
    | "user_provided"
    | "ai_generated";

  difficulty?:
    | "easy"
    | "medium"
    | "hard";

  timed?: boolean;

  // IMPORTANT:
  // duration must NEVER have an automatic fixed default.
  durationSeconds?: number;

  questions?: Question[];

  status:
    | "collecting_requirements"
    | "collecting_questions"
    | "generating_questions"
    | "validating_questions"
    | "review"
    | "ready"
    | "published";
}
```

---

# 5. Critical Timing Rule

## The AI must ask about time every time a quiz is created or its timing configuration is changed.

There must be **NO automatic fixed duration**.

For example, the system must never silently do:

```text
10 questions -> automatically 10 minutes
```

or:

```text
20 questions -> automatically 30 minutes
```

The duration must be explicitly established during the conversation.

### AI may recommend a duration

The AI may say:

> "For 10 medium-difficulty questions, I would recommend around 15 minutes. Would you like to use 15 minutes?"

But this recommendation is **not automatically accepted**.

The user must confirm or provide another duration.

Valid:

```text
AI: I recommend 15 minutes. Would you like to use that?

User: Yes.
```

Then:

```text
durationSeconds = 900
```

Also valid:

```text
AI: I recommend 15 minutes. Would you like to use that?

User: No, make it 20 minutes.
```

Then:

```text
durationSeconds = 1200
```

Invalid behavior:

```text
AI: I recommend 15 minutes.
```

and then silently setting:

```text
durationSeconds = 900
```

---

# 6. Initial Quiz Creation Flow

The AI should **not create the quiz immediately after learning the question count**.

The conversation should collect enough information first.

Example:

```text
Human:
I want to create a quiz.

AI:
Sure! What would you like the quiz to be about?

Human:
Operating Systems.

AI:
How many questions would you like?

Human:
10.

AI:
Would you like to provide the questions yourself, or should I generate them?

If you provide the questions, you can mention all the questions with their
options and correct options. If you want, you can also provide only the
correct option and I can create the remaining options based on the question.

If I generate the questions myself, what difficulty would you like:
Easy, Medium, or Hard?

Human:
I want to provide the questions.

AI:
Great. Please provide the questions with their options and correct answers.
You can send all 10 at once or provide them in multiple messages.

Human:
Q1. What is a process?
A. ...
B. ...
C. ...
D. ...
Correct: B

Q2. ...

...

AI:
I've received the questions. Would you like the quiz to be timed?

Human:
Yes.

AI:
How much time should users have for the quiz?

Human:
30 minutes.
```

Only after the required information is collected and validated should the quiz move toward creation.

---

# 7. User-Provided Questions

The user can provide questions in different levels of completeness.

## Case A — Full question

```text
Q1. What is a process?

A. ...
B. ...
C. ...
D. ...

Correct: B
```

The AI should preserve the question and options, while validating the structure.

---

## Case B — Question + correct answer only

Example:

```text
Q1. What is a process?

Correct answer: B
```

The AI can generate the missing distractor options.

It must then validate that:

- There are exactly four options.
- The supplied correct answer remains correct.
- The generated distractors are plausible.
- There is exactly one correct answer.
- The options are relevant to the question.

---

## Case C — Multiple questions in one message

The user can provide:

```text
Q1 ...
Q2 ...
Q3 ...
...
Q10 ...
```

The AI should parse the message into the `questions[]` state.

It should not require one API call per user message.

---

## Case D — Questions provided across multiple messages

Example:

```text
Human:
Here are Q1-Q5.

AI:
Received Q1-Q5. Please send the remaining questions.

Human:
Here are Q6-Q10.
```

LangGraph should maintain the existing questions and append the new ones.

---

# 8. AI-Generated Questions

If the user chooses AI generation, the AI must ask for difficulty.

Example:

```text
AI:
Would you like to provide the questions yourself, or should I generate them?

Human:
Generate them.

AI:
What difficulty should they be?
Easy, Medium, or Hard?

Human:
Hard.
```

The AI then generates the requested number of questions.

It should not assume a difficulty if the user has not provided one.

---

# 9. Timing Configuration

Timing should be handled independently from question generation.

Example:

```text
AI:
Would you like the quiz to be timed?

Human:
Yes.

AI:
How much time should users have?

Human:
30 minutes.
```

State:

```json
{
  "timed": true,
  "durationSeconds": 1800
}
```

If the user says:

```text
Human:
No, I don't want it timed.
```

State:

```json
{
  "timed": false
}
```

No duration should be invented.

---

# 10. Timing Recommendation

The AI may recommend a duration, but the recommendation requires validation.

Example:

```text
AI:
For 10 hard questions, I recommend 20 minutes.
Would you like to use 20 minutes?

Human:
Yes.
```

Only now:

```json
{
  "timed": true,
  "durationSeconds": 1200
}
```

Another example:

```text
AI:
For 10 hard questions, I recommend 20 minutes.
Would you like to use 20 minutes?

Human:
Make it 30 minutes.
```

Result:

```json
{
  "timed": true,
  "durationSeconds": 1800
}
```

The recommendation itself must never silently modify the quiz.

---

# 11. Quiz Creation Should Be a Deliberate Step

Even after the AI has enough information, it should not blindly publish a quiz.

Recommended flow:

```text
Collect requirements
        |
        v
Collect / generate questions
        |
        v
Validate questions
        |
        v
Create quiz draft
        |
        v
Show preview
        |
        v
User confirms
        |
        v
Publish quiz
```

The initial database operation should create a **draft**, not immediately publish it.

---

# 12. Validation

Before calling the API, validate AI-generated or user-provided data.

Example Zod schema:

```ts
const QuestionSchema = z.object({
  question: z.string().min(1),
  options: z.array(z.string().min(1)).length(4),
  correctAnswer: z.number().int().min(0).max(3),
  explanation: z.string().optional()
});
```

Quiz:

```ts
const QuizSchema = z.object({
  title: z.string().min(1),
  questionCount: z.number().int().positive(),
  timed: z.boolean(),
  durationSeconds: z.number().int().positive().optional(),
  questions: z.array(QuestionSchema)
});
```

Additional business validation should ensure:

- Question count matches the actual number of questions.
- Exactly four options exist.
- Exactly one option is correct.
- No required field is missing.
- Timed quizzes have an explicitly confirmed duration.
- Untimed quizzes do not receive an invented duration.
- The user's provided correct answer is preserved.
- Generated questions meet the requested difficulty.
- Generated distractors are plausible.
- No malformed question is sent to the production API.

---

# 13. Question Quality Validation

For AI-generated questions:

```text
Gemini
  |
  v
Generate questions
  |
  v
Schema validation
  |
  v
Question quality validation
  |
  +---- Invalid ----> Regenerate question
  |
  +---- Valid ------> Continue
```

A quality check should look for:

```text
- Ambiguous wording
- Multiple correct answers
- No correct answer
- Bad distractors
- Wrong topic
- Wrong difficulty
- Duplicate questions
- Unsupported factual claims
```

The system should regenerate only the problematic questions when practical rather than regenerating the entire quiz.

---

# 14. Preview Stage

After validation, show the user a quiz preview.

Example:

```text
Quiz: Operating Systems

Questions: 10
Difficulty: Hard
Timed: Yes
Duration: 30 minutes

Q1. ...
A. ...
B. ...
C. ...
D. ...

Q2. ...
...

[Edit] [Regenerate] [Create Quiz]
```

The user can then interact naturally with the AI.

---

# 15. Editing an Existing Quiz

The AI must support quiz modification after creation.

Example:

```text
Human:
Change the quiz name to OS Quiz 2 and make the time 60 minutes.
```

The AI should interpret:

```json
{
  "intent": "update_quiz",
  "quizId": "...",
  "changes": {
    "title": "OS Quiz 2",
    "timed": true,
    "durationSeconds": 3600
  }
}
```

Then call the appropriate tools.

However, the timing rule still applies.

If the user explicitly says:

> make the time 60 minutes

then the 60-minute duration is explicitly validated by the user's instruction.

The AI does not need to ask again whether 60 minutes is acceptable.

---

# 16. Important Rule for Timing Updates

If a user changes anything that affects timing, the AI must ensure the timing configuration is explicitly established.

Examples:

### User explicitly specifies time

```text
Human:
Make it 60 minutes.
```

Valid:

```text
durationSeconds = 3600
```

### User asks to enable timing but gives no duration

```text
Human:
Make the quiz timed.
```

AI must ask:

```text
How much time would you like to give users?
```

It may recommend a duration, but must get confirmation.

### User changes question count

```text
Human:
Change it from 10 questions to 20.
```

The AI should not automatically recalculate the duration.

If the existing quiz already has an explicitly established duration, the existing duration can remain unless the user asks to change it.

If timing has not yet been established for the quiz, the AI must ask about timing before finalizing the quiz.

---

# 17. Editing Questions

The user should be able to say:

```text
Make question 7 harder.
```

or:

```text
Replace question 4 with a question about semaphores.
```

or:

```text
Change the correct answer of Q3 to option C.
```

The agent determines the operation and uses the appropriate tool.

Example:

```text
update_question({
  quizId,
  questionId,
  changes
})
```

After changing a question, the AI should validate the resulting question.

---

# 18. Adding Questions

User:

```text
Add 5 more questions about deadlocks.
```

Flow:

```text
User request
    |
    v
Gemini understands intent
    |
    v
Generate 5 questions
    |
    v
Validate
    |
    v
addQuestions()
    |
    v
Existing Quiz API
```

The AI should not silently change the existing questions.

---

# 19. Removing Questions

User:

```text
Remove questions 3 and 7.
```

The AI can call:

```text
deleteQuestion()
```

Then update the quiz's question count through the appropriate backend operation.

---

# 20. Regenerating Questions

User:

```text
Regenerate Q5.
```

The AI should:

```text
get current Q5
     |
     v
understand what needs to remain
     |
     v
generate replacement
     |
     v
validate replacement
     |
     v
updateQuestion()
```

If the user says:

```text
Regenerate Q5 but make it harder.
```

the replacement should preserve the quiz topic while increasing the requested difficulty.

---

# 21. Publishing

Publishing should be a separate operation.

```text
Quiz Draft
    |
    v
User confirms
    |
    v
publishQuiz()
    |
    v
Express API
    |
    v
Supabase
```

The AI should not publish simply because generation finished.

---

# 22. LangGraph Workflow

Recommended graph:

```text
START
  |
  v
understand_request
  |
  v
load_conversation_state
  |
  v
detect_intent
  |
  +-----------------------------+
  |                             |
  v                             v
create_quiz                 update_quiz
  |                             |
  v                             v
collect_requirements        understand_changes
  |                             |
  v                             v
missing_information?        validate_changes
  |                             |
  +-- YES --> ask_user          v
  |              |          update API
  |              v              |
  |           WAIT/RESUME       |
  |                             |
  +-- NO -----------------------+
  |
  v
question_source?
  |
  +--------------------+
  |                    |
  v                    v
user_provided      ai_generated
  |                    |
  v                    v
parse_questions    ask_difficulty
  |                    |
  v                    v
complete missing   generate_questions
options if needed      |
  |                    |
  +---------+----------+
            |
            v
      validate_questions
            |
       +----+----+
       |         |
     invalid    valid
       |         |
       v         v
   regenerate  create_draft
       |         |
       +-------> |
                 v
            show_preview
                 |
                 v
            user_feedback
                 |
       +---------+----------+
       |                    |
       v                    v
    modify                 approve
       |                    |
       v                    v
 update_question       publish_quiz
       |                    |
       +----> preview       v
                          END
```

---

# 23. Core AI Tools

The first version should expose controlled tools such as:

```text
createQuiz()
updateQuiz()
getQuiz()
deleteQuiz()

addQuestions()
updateQuestion()
deleteQuestion()
regenerateQuestion()

publishQuiz()

getUserQuizzes()
```

Later:

```text
searchUserDocuments()
getUserNotes()
getQuizResults()
getQuestionStatistics()
```

---

# 24. API Boundary

The AI service should not directly write to Supabase.

Use:

```text
Gemini
   |
   v
LangGraph
   |
   v
AI Tool
   |
   v
Express API
   |
   +-- Authentication
   +-- Authorization
   +-- Business rules
   +-- Validation
   |
   v
Supabase
```

Never:

```text
Gemini -> Supabase
```

The API remains the security boundary.

---

# 25. Authentication and Authorization

The AI must never be trusted to determine ownership.

Do not allow Gemini to freely provide:

```json
{
  "userId": "some-user"
}
```

Instead:

```text
Authenticated user
       |
       v
AI endpoint
       |
       v
server determines authenticated user
       |
       v
LangGraph
       |
       v
Tools
       |
       v
Express API
```

The backend must verify that the authenticated user owns the quiz being modified.

---

# 26. Conversation Persistence

Every AI conversation should have a `conversationId`.

Example:

```text
POST /ai/chat

{
  "conversationId": "abc123",
  "message": "Create a quiz about DBMS"
}
```

LangGraph uses this ID to recover the current state.

Example state:

```json
{
  "conversationId": "abc123",
  "intent": "create_quiz",
  "quizDraft": {
    "topic": "DBMS",
    "questionCount": 10,
    "questionSource": "ai_generated",
    "difficulty": "hard",
    "timed": true,
    "durationSeconds": 1800
  }
}
```

This allows the user to leave and return to the conversation.

---

# 27. Example Complete Conversation

```text
Human:
Create a quiz.

AI:
Sure! What topic should it cover?

Human:
Operating Systems.

AI:
How many questions would you like?

Human:
10.

AI:
Would you like to provide the questions yourself, or should I generate them?

If you provide them, mention the questions with their options and correct
answers. You can also provide just the correct answer and I can create the
remaining options.

If I generate them, what difficulty would you like: Easy, Medium, or Hard?

Human:
Generate them. Hard.

AI:
Great. Would you like the quiz to be timed?

Human:
Yes.

AI:
For 10 hard questions, I recommend 20 minutes. Would you like to use
20 minutes?

Human:
Make it 30 minutes.

AI:
Understood. I'll use 30 minutes.

[Generate questions]

[Validate questions]

[Create draft]

AI:
I've prepared the quiz with 10 hard Operating Systems questions and a
30-minute time limit. Please review it.

Human:
Change Q4. Make it about deadlocks.

AI:
[Generate replacement Q4]

[Validate Q4]

[Update Q4]

AI:
Q4 has been replaced. Anything else you'd like to change?

Human:
Change the name to OS Quiz 2 and make the time 60 minutes.

AI:
[Update title]
[Update duration]

AI:
The quiz is now named "OS Quiz 2" with a 60-minute time limit.
Would you like me to publish it?

Human:
Yes.

AI:
[Publish quiz]

AI:
Your quiz has been published.
```

---

# 28. Natural Language Updates

The user should not need to know your API syntax.

All of these should map to the appropriate tools:

```text
"Rename this to OS Quiz 2"
        -> updateQuiz()

"Make it 60 minutes"
        -> updateQuiz()

"Turn timing off"
        -> updateQuiz()

"Add five questions"
        -> addQuestions()

"Remove Q4"
        -> deleteQuestion()

"Make Q7 harder"
        -> updateQuestion() / regenerateQuestion()

"Replace Q3"
        -> regenerateQuestion()

"Show me the quiz"
        -> getQuiz()

"Publish it"
        -> publishQuiz()
```

---

# 29. Python AI Service Project Structure

The AI service should be a **separate Python project** from the main Node.js backend.

A practical structure is:

```text
ai-service/
│
├── app/
│   ├── main.py
│   │
│   ├── graph/
│   │   ├── __init__.py
│   │   ├── state.py
│   │   ├── graph.py
│   │   │
│   │   └── nodes/
│   │       ├── __init__.py
│   │       ├── understand_request.py
│   │       ├── collect_requirements.py
│   │       ├── generate_questions.py
│   │       ├── validate_questions.py
│   │       ├── update_quiz.py
│   │       └── publish_quiz.py
│   │
│   ├── ai/
│   │   ├── __init__.py
│   │   ├── gemini.py
│   │   ├── prompts.py
│   │   └── schemas.py
│   │
│   ├── tools/
│   │   ├── __init__.py
│   │   ├── create_quiz.py
│   │   ├── update_quiz.py
│   │   ├── get_quiz.py
│   │   ├── add_questions.py
│   │   ├── update_question.py
│   │   ├── delete_question.py
│   │   ├── regenerate_question.py
│   │   └── publish_quiz.py
│   │
│   ├── api/
│   │   ├── __init__.py
│   │   └── node_api_client.py
│   │
│   └── persistence/
│       ├── __init__.py
│       └── checkpointer.py
│
├── requirements.txt
├── vercel.json
├── .python-version
└── README.md
```

## Responsibilities

### `app/main.py`

FastAPI entry point.

Example endpoints conceptually:

```text
POST /chat
GET  /health
```

The `/chat` endpoint receives:

```json
{
  "conversationId": "abc123",
  "message": "Create a quiz about operating systems"
}
```

and starts/resumes the LangGraph workflow.

### `app/graph/`

Contains the LangGraph implementation.

`state.py` defines the state that moves through the graph.

`graph.py` builds and compiles the graph.

`nodes/` contains the individual workflow nodes.

### `app/ai/`

Contains Gemini configuration, prompts, and model-facing schemas.

### `app/tools/`

Contains the tools exposed to Gemini/LangGraph.

These tools do **not** directly modify Supabase.

Instead:

```text
Gemini
   |
   v
Python tool
   |
   v
Node API
   |
   v
Supabase
```

### `app/api/node_api_client.py`

This is the HTTP client used by the Python service to communicate with the existing Node.js backend.

For example:

```python
async def update_quiz(
    quiz_id: str,
    changes: dict,
    auth_token: str
):
    ...
```

The client handles:

- Node API base URL
- HTTP requests
- Authentication headers
- Timeouts
- Error handling
- Response parsing

### `app/persistence/`

Contains the LangGraph checkpointer/persistence implementation.

Do not rely on Python process memory for conversation state because serverless instances can be created and destroyed.

The conversation state should be stored in a persistent backend.

---

# 29.1 Python Dependencies

A starting dependency set can look like:

```text
fastapi
uvicorn
langgraph
google-genai
pydantic
httpx
```

Add a persistent LangGraph checkpointer/storage dependency based on the persistence backend you choose.

Pin versions in production rather than relying on floating versions.

---

# 30. Final Technology Decision

## Use now

```text
Next.js
   +
Node.js / Express
   +
Python / FastAPI
   +
LangGraph
   +
Gemini
   +
Pydantic
   +
Existing Proctora APIs
   +
Supabase
```

The responsibility split is:

```text
Node.js
  -> application backend
  -> authentication
  -> authorization
  -> business logic
  -> database access

Python
  -> AI service
  -> Gemini
  -> LangGraph
  -> conversation state
  -> QuizDraft
  -> question generation
  -> validation
  -> tool orchestration

Supabase
  -> persistent application data
```

## Do not add initially

```text
MCP
LangChain as an additional abstraction layer
Multiple agents
Vector DB
```

LangGraph is the main orchestration layer. There is no need to add LangChain separately unless specific LangChain components become useful.

---

# 31. Deploying the Python AI Service on Vercel

Because Proctora is using Vercel, the Python AI service can also be deployed on Vercel as a **Python Function**. Vercel currently supports Python runtimes and FastAPI deployments. Python Functions also support streaming, which is useful for AI responses. Vercel's current Python runtime supports Python 3.12, 3.13, and 3.14; specifying a version explicitly is recommended for reproducible deployments.

```text
Vercel
├── Proctora frontend / Node backend
│
└── Python AI Function
       |
       +-- FastAPI
       +-- LangGraph
       +-- Gemini
       +-- HTTP client
```

You can either keep the Python AI service in its own repository/Vercel project or use a monorepo.

A clean separation is:

```text
proctora-web
    -> Vercel project
    -> Next.js / Node backend

proctora-ai
    -> Vercel project
    -> Python / FastAPI / LangGraph
```

This keeps deployments independent.

## 31.1 Python Vercel Project

The Python project can contain:

```text
ai-service/
├── api/
│   └── index.py
│
├── app/
│   ├── graph/
│   ├── ai/
│   ├── tools/
│   ├── api/
│   └── persistence/
│
├── requirements.txt
├── vercel.json
└── .python-version
```

The Vercel Python function is the public HTTP entry point and imports your FastAPI application.

Conceptually:

```text
POST /api/chat
       |
       v
Vercel Python Function
       |
       v
FastAPI
       |
       v
LangGraph
       |
       v
Gemini
```

## 31.2 Environment Variables

Configure the Python service environment variables in Vercel:

```text
GEMINI_API_KEY=...
NODE_API_URL=https://your-node-api.example.com
AI_SERVICE_SECRET=...
```

Do not put the Gemini API key in:

- Next.js client code
- Browser code
- Public environment variables
- Git

The Python service is the place where the Gemini key is used.

The Node API URL should point to your deployed Node backend.

---

# 31.3 Python -> Node in Production

After deployment the architecture becomes:

```text
                         Vercel
                           |
             +-------------+-------------+
             |                           |
             v                           v
      Next.js / Node API          Python AI Function
             ^                           |
             |                           |
             +------ HTTPS --------------+
                         |
                         v
                    Supabase
```

More specifically:

```text
User
 |
 v
Next.js
 |
 v
Node.js API
 |
 | HTTPS
 v
Python AI Service
 |
 +--> Gemini
 |
 +--> Node.js API
        |
        v
     Supabase
```

The Python service can call the Node backend using its deployed HTTPS URL.

For example:

```text
NODE_API_URL=https://api.proctora.example
```

The Python HTTP client then calls:

```text
https://api.proctora.example/api/quizzes/...
```

The exact route names depend on your existing modular Node API.

---

# 31.4 Service-to-Service Security

Do not expose an unrestricted Python service that anyone can use to invoke your Proctora APIs.

Use service-to-service authentication.

For example:

```text
Python AI Service
        |
        | Authorization: Bearer <internal-service-token>
        v
Node API
```

The Node backend should verify the service credential.

At the same time, the Python service should carry the authenticated user's context so that Node can verify the user's permissions.

A useful model is:

```text
User authentication
        |
        v
Node
        |
        | trusted AI request
        v
Python
        |
        | user context + service authentication
        v
Node API
        |
        v
authorization check
        |
        v
Supabase
```

The service credential proves:

> "This request came from the Proctora AI service."

The user authentication context proves:

> "This action is being performed on behalf of this authenticated Proctora user."

Both concerns should remain separate.

---

# 31.5 Vercel Function Duration

AI workflows can involve multiple Gemini calls and API calls, so execution time matters.

Vercel currently allows Python Functions to run for several minutes depending on the plan/configuration, and current Pro/Enterprise configurations can support substantially longer executions with Fluid Compute. Configure `maxDuration` when a workflow genuinely needs a longer execution time.

For example:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "functions": {
    "api/index.py": {
      "maxDuration": 300
    }
  }
}
```

For a normal conversational quiz-building request, try to keep each request reasonably short.

Do not design the system around one Python invocation running indefinitely.

The graph should complete one interaction and persist its state.

```text
User message
     |
     v
one Python invocation
     |
     v
run/resume graph
     |
     v
save state
     |
     v
return response
     |
     v
Function ends
```

When the user sends the next message:

```text
new request
     |
     v
load conversation state
     |
     v
resume graph
```

This is especially important in a serverless environment.

---

# 31.6 Persistent LangGraph State on Vercel

Do **not** depend on:

```python
global_state = {}
```

or an in-memory Python dictionary.

That state can disappear when the serverless instance ends.

Instead:

```text
LangGraph
    |
    v
Persistent checkpointer
    |
    v
Database / persistent storage
```

The `conversationId` becomes the key for recovering the graph state.

Example:

```text
conversationId = "abc123"

User message 1
     |
     v
Graph runs
     |
     v
checkpoint saved

User message 2
     |
     v
load "abc123"
     |
     v
resume graph
```

This makes the architecture compatible with Vercel's serverless execution model.

---

# 31.7 Recommended Vercel Deployment Model

For the initial Proctora implementation:

```text
                 VERCEL
                   |
       +-----------+-----------+
       |                       |
       v                       v
 Proctora Backend         Proctora AI
 Node.js / Express        Python / FastAPI
       |                       |
       |                       |
       +----------HTTPS--------+
                   |
                   v
               Supabase
```

Keep the two services independently deployable.

### Proctora Backend

Responsible for:

```text
Auth
Quiz API
Authorization
Business Logic
Supabase
```

### Proctora AI

Responsible for:

```text
Gemini
LangGraph
Conversation state
QuizDraft
Question generation
Question validation
Tool orchestration
```

This avoids mixing Python AI logic into the Node.js application while still allowing the whole system to run on Vercel.

---

# 31.8 Alternative for Later: Dedicated Python Hosting

If the AI service eventually becomes a heavier, continuously running workload, you can move only the Python service to a dedicated container/server platform without changing the overall architecture.

The interface stays:

```text
Node.js
   |
   | HTTPS
   v
Python AI Service
```

Only the Python deployment location changes.

Therefore:

```text
Vercel Python Function
```

can later become:

```text
Docker container
```

or another Python hosting environment without changing Gemini, LangGraph, or your Node API contract.

The important architectural boundary is the HTTP API between Node and Python, not where the Python process is hosted.

---

# 32. Deployment Summary

Recommended first deployment:

```text
Frontend
  -> Vercel

Node.js backend
  -> Vercel

Python AI service
  -> Vercel Python Function

Gemini
  -> Google Gemini API

Database
  -> Supabase

Conversation/graph persistence
  -> Persistent database/checkpointer
```

Request flow:

```text
Browser
   |
   v
Node /ai/chat
   |
   | HTTPS
   v
Python /api/chat
   |
   v
LangGraph
   |
   v
Gemini
   |
   | tool call
   v
Python tool
   |
   | HTTPS
   v
Node quiz API
   |
   v
Supabase
```

The key idea is:

> **Gemini does not call your HTTP APIs directly. Gemini requests a tool; the Python AI service implements that tool; the tool makes the HTTP request to your Node.js backend.**

This gives Proctora a clean Python AI layer while preserving the existing Node.js modular backend and keeping Supabase behind the existing API boundary.

# 30. Final Technology Decision

## Use now

```text
Gemini
   +
LangGraph
   +
Native Gemini tool/function calling
   +
Zod
   +
Existing Express API
   +
Supabase
```

## Do not add initially

```text
MCP
LangChain as an additional abstraction layer
Multiple agents
Vector DB
```

LangGraph is the main orchestration layer. There is no need to add LangChain separately unless specific LangChain components become useful.

---

# 31. Future RAG Workflow

When users can upload notes/PDFs:

```text
User document
      |
      v
Text extraction
      |
      v
Chunking
      |
      v
Embeddings
      |
      v
Vector database
      |
      v
LangGraph
      |
      v
Retrieve relevant content
      |
      v
Gemini
      |
      v
Generate questions
      |
      v
Validate
      |
      v
Quiz API
```

Example:

```text
"Create a 15-question quiz from my OS Unit 3 notes."
```

The AI can retrieve the relevant material and generate questions grounded in it.

---

# 32. Future MCP Workflow

MCP becomes useful if Proctora wants external AI systems to interact with its platform.

For example:

```text
ChatGPT
Claude
Gemini
Other AI clients
       |
       v
   MCP Server
       |
       v
Proctora API
       |
       v
Supabase
```

The MCP server could expose:

```text
create_quiz
get_quiz
update_quiz
add_questions
update_question
delete_question
publish_quiz
get_user_quizzes
```

For the Proctora website's own Gemini AI, MCP is not necessary.

---

# 33. Final Design Principle

The Proctora AI should behave like a **conversational quiz-builder assistant**, not like a simple "generate quiz" button.

It should:

1. Understand the user's intent.
2. Maintain a QuizDraft.
3. Identify missing information.
4. Ask only the necessary questions.
5. Never assume a fixed quiz duration.
6. Always establish timing explicitly when timing is relevant.
7. Be allowed to recommend a duration, but require user validation before applying the recommendation.
8. Ask whether questions are user-provided or AI-generated.
9. If user-provided, accept complete questions or questions with only the correct answer and generate missing distractors.
10. If AI-generated, ask for difficulty.
11. Generate questions.
12. Validate every question.
13. Create a quiz as a draft.
14. Show a preview.
15. Allow natural-language editing.
16. Allow the user to add/remove/regenerate questions.
17. Allow the user to update quiz settings later.
18. Require explicit user confirmation before publishing.
19. Use the existing API for all database operations.
20. Keep authentication and authorization outside the LLM.
21. Persist conversation and QuizDraft state so the workflow can pause and resume.

This gives Proctora a foundation that can start simple but evolve into a full AI-powered quiz creation and management agent.

---

# 33. Current Vercel Notes

The deployment section above reflects Vercel's current Python/Functions model. Vercel documents Python Functions and FastAPI deployments, and Python Functions support streaming responses. Vercel also currently supports longer execution durations for eligible Node.js/Python Functions with Fluid Compute.

For Proctora, the important practical constraints are:

- Keep each chat turn as a bounded request.
- Persist LangGraph state externally.
- Do not rely on process memory for conversations.
- Keep Gemini credentials server-side.
- Protect Python-to-Node communication.
- Monitor function duration and package size as the AI dependency set grows.

If the Python dependency bundle becomes large, Vercel's current Large Functions support can accommodate larger Python deployments when the relevant Fluid Compute configuration is enabled.
