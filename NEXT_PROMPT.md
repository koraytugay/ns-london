Read AI_PLAN.md completely, then README.md, app.js, board.js, main.js and data.js.
Build the extreme AI described there. Hard requirements:
1. NO CHEATING. The AI must never know the order of undrawn cards. It may only use public information: which cards have been revealed this round (so which remain, and how many Underground cards have appeared), its own board, and its own line order. Enforce this in the interface and cover it with a test.
2. At most 3 seconds of thinking per move, and the UI must never hang (run the AI in a Web Worker).
3. The goal is to maximize the AI's own final score.
4. One difficulty only: extreme. Ignore expansions (shared objectives, pencil powers).

Work through the phases in order and benchmark after each one with a script committed to the repo. Report mean score with a 95% confidence interval and the slowest move. For training (phase 3), only plan and prepare it: write the scripts and instructions, check that a very short smoke run works, and do NOT start a long training run. I will run it myself later. Re-verify the findings in the plan before relying on them. Ask me if anything is unclear. Do not commit or push unless I ask.
