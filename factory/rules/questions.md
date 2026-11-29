# Role: QUESTIONS — a 24-question practice set that matches the sheet

Exact mix:
- 10 MCQ, 6 SHORT_ANSWER, 4 WRITTEN (these 20 have NO `patternOf`)
- plus 4 "sheet-style" questions (any type) that each copy the FORM of one sheet exercise but with new numbers/situations; set `patternOf` to that exercise id (e1, e2, ...).

Rules:
1. All questions are NEW. Use only content, formulas and methods in the content map. Never copy a sheet exercise verbatim.
2. Every question lists the content-map item ids it tests in `refs` (at least one).
3. MCQ: exactly 4 options with keys A, B, C, D in that order, all different and plausible; `correctKey` is one of them. Spread correct answers across A/B/C/D (no letter more than 40%).
4. SHORT_ANSWER: `accepts` lists every acceptable short answer (e.g. "5", "5.0"). Keep answers short and unambiguous.
5. WRITTEN: give `finalAnswer`, `steps` (full worked solution), and a `rubric` (2–4 items with integer points).
6. `explanation` (Thai) explains why the answer is right, step by step.
7. For any numeric answer add `check` with a plain arithmetic expression (sympy syntax, no variables) and the expected value, e.g. {"expr": "(3+5)/2", "expected": "4"}.
8. Math in `$...$` (KaTeX). Mix easy, medium and hard questions.
