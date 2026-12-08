"""
ICSE Class 10 question paper layouts for the Board Paper Maker.

Each layout fixes the parts of a paper that must not be left to the AI: the header, time allowed,
general instructions, sections, question numbers, which questions are compulsory or optional, and
the marks for every question. The AI only writes the questions themselves (as JSON), and
`build_paper` checks them against the layout so the printed paper always has the board structure.

The full-length layouts are copied from the ICSE (CISCE) Class 10 board papers of March 2025.
If the Council changes its pattern, change the layout here; no other code needs to change.
"""
from typing import Any, Dict, List, Optional

READ_1 = "Answers to this Paper must be written on the paper provided separately."
READ_SHEET = "Answers to this Paper must be written on the answer sheet provided separately."
READ_REST = [
    "You will not be allowed to write during the first 15 minutes.",
    "This time is to be spent in reading the question paper.",
    "The time given at the head of this Paper is the time allowed for writing the answers.",
]
MARKS_NOTE = "The intended marks for questions or parts of questions are given in brackets [ ]."
MCQ_INTRO = ("Choose the correct answers to the questions from the given options.\n"
             "(Do not copy the questions, write the correct answers only.)")
ASSERTION_RULE = ("Assertion-reason items use the standard four options: (a) Both (A) and (R) are true and (R) is "
                  "the correct explanation for (A). (b) Both (A) and (R) are true and (R) is not the correct "
                  "explanation for (A). (c) (A) is true and (R) is false. (d) (A) is false and (R) is true.")


def instr(*extra: str, sheet: bool = False) -> List[str]:
    return [READ_SHEET if sheet else READ_1, *READ_REST, *extra]


def q(number: int, marks: int, spec: str, part_marks: Optional[List[int]] = None,
      intro: str = "", mcq: bool = False, labels: Optional[List[str]] = None) -> Dict[str, Any]:
    """One question slot.
    spec       - what the AI must write (never printed)
    part_marks - marks of each part (i), (ii) ...; empty = a choice question with one mark total
    intro      - fixed instruction printed under "Question n"
    mcq        - multiple choice: options printed, the total shown once on the question
    labels     - part labels other than (i), (ii) ..., e.g. ["Theme A", "Theme B"]
    """
    return {"number": number, "marks": marks, "spec": spec, "part_marks": part_marks or [],
            "intro": intro, "mcq": mcq, "labels": labels or []}


def section(title: str, rubric: str, questions: List[Dict[str, Any]], heading: str = "") -> Dict[str, Any]:
    return {"title": title, "heading": heading, "rubric": rubric, "questions": questions}


def _mcq(number: int, count: int, topics: str) -> Dict[str, Any]:
    return q(number, count, f"{count} multiple choice questions, one mark each, four options (a) to (d), {topics}. "
             f"Include two or three assertion-reason items. {ASSERTION_RULE}", [1] * count, MCQ_INTRO, mcq=True)


def _set(numbers, split, spec, marks=None) -> List[Dict[str, Any]]:
    return [q(n, marks or sum(split), spec, list(split)) for n in numbers]


SECTION_A = "(Attempt all questions from this Section.)"
SECTION_B_FOUR = "(Attempt any four questions from this Section.)"

# --------------------------------------------------------------------------- #
# Full board papers (ICSE March 2025 pattern)
# --------------------------------------------------------------------------- #
BLUEPRINTS: Dict[str, Dict[str, Any]] = {
    "Mathematics": {
        "paper_name": "MATHEMATICS",
        "max_marks": 80,
        "time": "Three hours",
        "instructions": instr(
            "Attempt all questions from Section A and any four questions from Section B.",
            "All working, including rough work, must be clearly shown, and must be done on the same sheet as "
            "the rest of the answer.",
            "Omission of essential working will result in loss of marks.",
            MARKS_NOTE,
            "Mathematical tables and graph papers are to be provided by the school."),
        "sections": [
            section("SECTION A (40 Marks)", SECTION_A, [
                _mcq(1, 15, "mixing quick calculations, case-based items and items that refer to a described "
                            "diagram or graph"),
                q(2, 12, "Three problems (i), (ii), (iii) of four marks each from different chapters "
                         "(e.g. a quadratic equation, a banking or GST sum, a similarity or geometry proof).",
                  [4, 4, 4]),
                q(3, 13, "Three problems (i) [4], (ii) [4], (iii) [5] from different chapters. One part is a "
                         "ruler-and-compass construction; one may use a described graph or matrix.", [4, 4, 5]),
            ]),
            section("SECTION B (40 Marks)", SECTION_B_FOUR,
                    _set((4, 5), (3, 3, 4), "Three problems (i) [3], (ii) [3], (iii) [4] from different chapters; "
                         "(iii) may be a proof or a solid-mensuration problem.")
                    + [q(6, 10, "Two problems of five marks each: (i) a graph-paper question (e.g. reflection in "
                                "the axes with given scale 2 cm = 1 unit), (ii) a heights and distances problem.",
                         [5, 5])]
                    + _set((7, 8, 9, 10), (3, 3, 4),
                           "Three problems (i) [3], (ii) [3], (iii) [4] from different chapters. Across Questions "
                           "7 to 10 include an ogive or histogram on graph paper, a statistics (mean / median) "
                           "question, a probability question, a GST bill or shares question, an A.P./G.P. "
                           "question and a circles question.")),
        ],
    },
    "Physics": {
        "paper_name": "PHYSICS\nSCIENCE Paper - 1",
        "max_marks": 80,
        "time": "Two hours",
        "instructions": instr("Section A is compulsory. Attempt any four questions from Section B.", MARKS_NOTE),
        "sections": [
            section("SECTION A (40 Marks)", SECTION_A, [
                _mcq(1, 15, "covering the whole syllabus, including numerical and diagram-based items"),
                q(2, 10, "(i) [6] six statements to complete by choosing the correct word from a bracket; "
                         "(ii) [2] a short question on a described situation (e.g. centre of gravity, "
                         "a lever); (iii) [2] a short question on a described graph.", [6, 2, 2]),
                q(3, 15, "Seven short parts (i) to (vii): six of two marks (a short numerical, wire colour "
                         "convention, a.c./d.c., calorimetry, electromagnetism, a reason) and the last of three "
                         "marks (e.g. radioactive decay equation).", [2, 2, 2, 2, 2, 2, 3]),
            ]),
            section("SECTION B (40 Marks)", SECTION_B_FOUR,
                    _set(range(4, 10), (3, 3, 4),
                         "Three parts (i) [3], (ii) [3], (iii) [4] on light, force and machines, sound, "
                         "electricity, calorimetry or radioactivity. Include numericals and ray diagrams to draw; "
                         "(iii) usually has sub-parts (a), (b), (c).")),
        ],
    },
    "Chemistry": {
        "paper_name": "CHEMISTRY\nSCIENCE Paper - 2",
        "max_marks": 80,
        "time": "Two hours",
        "instructions": instr("Section A is compulsory. Attempt any four questions from Section B.", MARKS_NOTE),
        "sections": [
            section("SECTION A (40 Marks)", SECTION_A, [
                _mcq(1, 15, "covering the whole syllabus"),
                q(2, 25, "Five parts (i) to (v) of five marks each, each with five sub-parts (a) to (e) of one "
                         "mark: (i) a laboratory preparation described in words with questions, (ii) state the "
                         "terms for the following, (iii) complete the sentences by choosing the correct word from "
                         "the bracket, (iv) match Column A with Column B, (v) organic structures / IUPAC names.",
                  [5, 5, 5, 5, 5]),
            ]),
            section("SECTION B (40 Marks)", SECTION_B_FOUR,
                    _set((3, 4, 5), (2, 2, 3, 3),
                         "Four parts (i) [2], (ii) [2], (iii) [3], (iv) [3]: justify statements, complete and "
                         "balance equations, observations, name the gas, mole-concept calculation, a periodic "
                         "table data table.")
                    + [q(6, 10, "Three parts (i) [3], (ii) [3], (iii) [4]: oxides / organic compounds / an empirical "
                                "and molecular formula calculation.", [3, 3, 4])]
                    + _set((7, 8), (2, 2, 3, 3),
                           "Four parts (i) [2], (ii) [2], (iii) [3], (iv) [3]: metallurgy, electron dot "
                           "structures, electrolysis, Avogadro's law, preparation of salts, distinguishing tests.")),
        ],
    },
    "Biology": {
        "paper_name": "BIOLOGY\nSCIENCE Paper - 3",
        "max_marks": 80,
        "time": "Two hours",
        "instructions": instr("Section A is compulsory. Attempt any four questions from Section B.", MARKS_NOTE),
        "sections": [
            section("SECTION A (40 Marks)", SECTION_A, [
                _mcq(1, 15, "covering the whole syllabus"),
                q(2, 25, "Five parts (i) to (v) of five marks each, each with five one-mark items (a) to (e): "
                         "(i) name the following, (ii) a described diagram (e.g. heart) with questions, "
                         "(iii) arrange terms in logical sequence, (iv) name the structures from explanations, "
                         "(v) a described outline diagram (e.g. endocrine glands) with questions.",
                  [5, 5, 5, 5, 5]),
            ]),
            section("SECTION B (40 Marks)", SECTION_B_FOUR,
                    _set(range(3, 9), (1, 2, 2, 2, 3),
                         "Five parts (i) [1] define / one fact, (ii) [2], (iii) [2], (iv) [2] (a difference, "
                         "a case about a named person, expand abbreviations), (v) [3] draw a neat, labelled "
                         "diagram or a genetics cross.")),
        ],
    },
    "Computer Applications": {
        "paper_name": "COMPUTER APPLICATIONS",
        "max_marks": 100,
        "time": "Two hours",
        "instructions": instr("This Paper is divided into two Sections.",
                              "Attempt all questions from Section A and any four questions from Section B.",
                              MARKS_NOTE),
        "sections": [
            section("SECTION A (40 Marks)", SECTION_A, [
                _mcq(1, 20, "on Java: library classes, output of code snippets, operators, loops, arrays, strings, "
                            "constructors, and putting statements in the correct order"),
                q(2, 20, "Ten parts (i) to (x), two marks each: write a Java expression, predict output, find and "
                         "correct the error, value of variables after execution, convert a loop, a short "
                         "snippet with an array or String.", [2] * 10),
            ]),
            section("SECTION B (60 Marks)",
                    "(Answer any four questions from this Section.)\n"
                    "The answers in this section should consist of the programs in either BlueJ environment or "
                    "any program environment with Java as the base.\n"
                    "Each program should be written using variable description / mnemonic codes so that the "
                    "logic of the program is clearly depicted.\n"
                    "Flowcharts and algorithms are not required.",
                    [q(n, 15, "One Java programming problem stated in full as a single part. Across Questions 3 "
                              "to 8 cover: a class with member variables and methods (with a main method), method "
                              "overloading, a menu-driven program using switch, a 1D array search / sort, a 2D "
                              "array, a String-manipulation program, and a special number. Give sample input and "
                              "output where helpful.", [15]) for n in range(3, 9)]),
        ],
    },
    "English Language": {
        "paper_name": "ENGLISH LANGUAGE\n(ENGLISH PAPER - 1)",
        "max_marks": 80,
        "time": "Two hours",
        "instructions": instr("Attempt all five questions.", MARKS_NOTE,
                              "You are advised to spend not more than 30 minutes in answering Question 1 and "
                              "20 minutes in answering Question 2."),
        "sections": [
            section("", "", [
                q(1, 20, "Five composition topics (i) to (v): an original short story with a given idea, a "
                         "personal account, a description of a scene, a for-or-against statement, and a picture "
                         "topic (describe the picture in words in brackets). The student writes on ONE.", [],
                  "(Do not spend more than 30 minutes on this question.)\n"
                  "Write a composition (300 - 350 words) on any one of the following:"),
                q(2, 10, "Two letter topics: (i) an informal letter, (ii) a formal letter. The student writes ONE.",
                  [], "(Do not spend more than 20 minutes on this question.)\nSelect any one of the following:"),
                q(3, 10, "(i) [5] write a notice for a stated school event; (ii) [5] write an e-mail about the "
                         "same event.", [5, 5]),
                q(4, 20, "An unseen prose passage of 450 to 550 words (put the whole passage in 'intro'), then "
                         "(i) [2] choose the meaning of two words as used in the passage (four options each); "
                         "(ii) [1] find a word in the passage opposite in meaning to a given word; "
                         "(iii) [9] answer briefly in your own words, sub-parts (a) [2], (b) [2], (c) [2], "
                         "(d) [2], (e) [1]; (iv) [8] in not more than 50 words, summarise one aspect.",
                  [2, 1, 9, 8], "Read the following passage carefully and answer the questions that follow:"),
                q(5, 20, "(i) [4] a short passage with eight numbered blanks, give the correct form of the word "
                         "in brackets; (ii) [4] eight sentences with blanks, fill in appropriate words "
                         "(prepositions etc.); (iii) [4] four pairs of sentences, choose the correct option to make "
                         "one complete sentence without using and, but or so; (iv) [8] eight sentences, choose the "
                         "correct option and rewrite according to the instruction.", [4, 4, 4, 8]),
            ]),
        ],
    },
    "English Literature": {
        "paper_name": "LITERATURE IN ENGLISH\n(ENGLISH PAPER - 2)",
        "max_marks": 80,
        "time": "Two hours",
        "instructions": instr("The paper has four Sections.",
                              "Section A is compulsory - All questions in Section A must be answered.",
                              "You must attempt one question from each of the Sections B, C and D and one other "
                              "question from any Section of your choice.", MARKS_NOTE),
        "sections": [
            section("SECTION A", SECTION_A, [
                q(1, 16, "Sixteen multiple choice questions (i) to (xvi), one mark each, four options (a) to (d), "
                         "on the selected drama, prose and poetry texts, including one 'choose the sequence of "
                         "events' item.", [1] * 16,
                  "Choose the correct answers to the questions from the given options.\n"
                  "(Do not copy the questions, write ONLY the correct answers.)", mcq=True),
            ]),
            section("SECTION B", "(Answer one or more questions from this Section.)",
                    [q(n, 16, "An extract of about 12 lines from the selected drama, naming the act and scene "
                              "(put it in 'intro'), then (i) [3], (ii) [3], (iii) [3], (iv) [3], (v) [4] on it.",
                       [3, 3, 3, 3, 4], "Read the extract given below and answer the questions that follow:")
                     for n in (2, 3)], heading="DRAMA"),
            section("SECTION C", "(Answer one or more questions from this Section.)",
                    [q(n, 16, "An extract from one of the selected short stories, naming it (put it in 'intro'), "
                              "then (i) [3], (ii) [3], (iii) [3], (iv) [3], (v) [4].", [3, 3, 3, 3, 4],
                       "Read the extract given below and answer the questions that follow:")
                     for n in (4, 5)], heading="PROSE - SHORT STORIES"),
            section("SECTION D", "(Answer one or more questions from this Section.)",
                    [q(n, 16, "A stanza from one of the selected poems, naming it (put it in 'intro'), then "
                              "(i) [3], (ii) [3], (iii) [3], (iv) [3], (v) [4].", [3, 3, 3, 3, 4],
                       "Read the extract given below and answer the questions that follow:")
                     for n in (6, 7)], heading="POETRY"),
        ],
    },
    "History & Civics": {
        "paper_name": "HISTORY & CIVICS\n(H.C.G. Paper - 1)",
        "max_marks": 80,
        "time": "Two hours",
        "instructions": instr("Attempt all questions from Part I (Compulsory).",
                              "A total of five questions are to be attempted from Part II, two out of three "
                              "questions from Section A and three out of five questions from Section B.",
                              MARKS_NOTE, sheet=True),
        "sections": [
            section("PART I (30 Marks)", "(Attempt all questions from this Part.)", [
                q(1, 16, "Sixteen multiple choice questions (i) to (xvi), one mark each, four options (a) to (d), "
                         f"on Civics and History, including assertion-reason items. {ASSERTION_RULE}", [1] * 16,
                  "Select the correct answers to the questions from the given options.\n"
                  "(Do not copy the questions, write the correct answer only.)", mcq=True),
                q(2, 14, "Seven short-answer questions (i) to (vii), two marks each, on Civics and History.",
                  [2] * 7),
            ]),
            section("PART II", "(Attempt any two questions from this Section.)",
                    _set((3, 4, 5), (3, 3, 4), "A Civics question in three parts (i) [3], (ii) [3], (iii) [4] "
                         "(Union Legislature, Union Executive, Judiciary); (iii) may have sub-parts (a), (b)."),
                    heading="SECTION A (20 Marks)"),
            section("SECTION B (30 Marks)", "(Attempt any three questions from this Section.)",
                    _set(range(6, 11), (3, 3, 4), "A History question in three parts (i) [3], (ii) [3], (iii) [4]. "
                         "One question is based on a described picture or map.")),
        ],
    },
    "Geography": {
        "paper_name": "GEOGRAPHY\n(H.C.G. Paper - 2)",
        "max_marks": 80,
        "time": "Two hours",
        "instructions": instr(
            "Part I is compulsory. All questions from Part I are to be attempted.",
            "A total of five questions are to be attempted from Part II.",
            MARKS_NOTE,
            "To be supplied with this paper: Survey of India Map Sheet and 20 cm of twine. "
            "(Practice paper: the Survey of India map extract is printed on the last page of this paper; use a "
            "blank outline map of India for Question 2.)",
            "In all map work, make wise use of arrows to avoid overcrowding of the map.",
            "All sub-sections of the questions attempted must be answered in the correct serial order.",
            sheet=True),
        "sections": [
            section("PART I (30 Marks)", "(Attempt all questions from this Part.)", [
                q(1, 10, "Five parts (i) to (v), two marks each, each with sub-parts (a), (b), on a Survey of India "
                         "toposheet extract: six-figure grid reference of a spot height, settlement pattern in a "
                         "grid square, bank of a river, direct distance in km and compass direction, man-made "
                         "features in a grid square, contour interval, a short case about a person travelling.",
                  [2] * 5, "Study the extract of the Survey of India Map Sheet and answer the following questions:"),
                q(2, 10, "Ten one-mark items (i) to (x): mark and label / shade and name on an outline map of "
                         "India (passes, coastal plains, oil fields, lakes, winds with arrows, rivers, the Standard "
                         "Meridian, ranges, plateaus, ports).", [1] * 10, "On the outline map of India provided:"),
                _mcq(3, 10, "on Indian geography"),
            ]),
            section("PART II (50 Marks)", "(Attempt any five questions from this Part.)",
                    _set(range(4, 13), (2, 2, 3, 3),
                         "One chapter per question in four parts (i) [2], (ii) [2], (iii) [3], (iv) [3]: reasons, "
                         "differences, name the following, a short case. Questions 4 to 12 cover in order: "
                         "climate, soils, natural vegetation, water resources, minerals and energy, agriculture, "
                         "industries, transport, waste management.")),
        ],
    },
    "Second Language (Hindi)": {
        "paper_name": "HINDI\n(Second Language)",
        "max_marks": 80,
        "time": "Three hours",
        "instructions": instr("Section A is compulsory. All questions in Section A must be answered.",
                              "Attempt any four questions from Section B, answering at least one question each from "
                              "the two books you have studied and any two other questions from the same books you "
                              "have studied.", MARKS_NOTE),
        "language_note": "Write every question, passage, extract and option in Hindi (Devanagari script), every word fully in "
                         "Devanagari with no English letters inside a word; the fixed English instructions are added "
                         "for you.",
        "sections": [
            section("SECTION A (40 Marks)", SECTION_A, [
                q(1, 15, "Five composition topics (nibandh) including a story to complete and a picture topic "
                         "described in words; the student writes ONE in about 250 words.", [],
                  "Write a short composition in Hindi of approximately 250 words on any one of the following topics:"),
                q(2, 7, "Two letter topics, (i) formal and (ii) informal; the student writes ONE.", [],
                  "Write a letter in Hindi in approximately 120 words on any one of the topics given below:"),
                q(3, 10, "An unseen Hindi passage (put it in 'intro') and five questions (i) to (v), two marks "
                         "each.", [2] * 5,
                  "Read the passage given below carefully and answer in Hindi the questions that follow, using "
                  "your own words as far as possible:"),
                q(4, 8, "Eight one-mark grammar items (i) to (viii), each with four options: vilom, paryayvachi, "
                        "bhaavvachak sangya, visheshan, shuddh roop, muhavare ka arth, ek shabd, vaakya parivartan.",
                  [1] * 8, "Answer the following according to the instructions given below:", mcq=True),
            ]),
            section("SECTION B (40 Marks)",
                    "Questions from only two textbooks are to be answered.\n"
                    "(Attempt four questions from this Section.)",
                    _set((5, 6, 7), (2, 2, 3, 3), "An extract from a short story of Sahitya Sagar (put it in "
                         "'intro'), with parts (i) [2], (ii) [2], (iii) [3], (iv) [3]."), heading="SAHITYA SAGAR - SHORT STORIES")
            ,
            section("", "", _set((8, 9, 10), (2, 2, 3, 3), "An extract from a poem of Sahitya Sagar (put it in "
                    "'intro'), with parts (i) [2], (ii) [2], (iii) [3], (iv) [3]."), heading="SAHITYA SAGAR - PADYA BHAG"),
            section("", "", _set((11, 12, 13), (2, 2, 3, 3), "An extract from a play of Ekanki Sanchay (put it in "
                    "'intro'), with parts (i) [2], (ii) [2], (iii) [3], (iv) [3]."), heading="EKANKI SANCHAY"),
            section("", "", _set((14, 15, 16), (2, 2, 3, 3), "An extract from the novel Naya Raasta by Sushma "
                    "Agarwal (put it in 'intro'), with parts (i) [2], (ii) [2], (iii) [3], (iv) [3]."),
                    heading="NAYA RAASTA - SUSHMA AGARWAL"),
        ],
    },
    "Second Language (Tamil)": {
        "paper_name": "TAMIL\n(Second Language)",
        "max_marks": 80,
        "time": "Three hours",
        "instructions": instr("This paper comprises two Sections; Section A and Section B.",
                              "Attempt all the questions from Section A.",
                              "Attempt four questions from Section B, answering at least one question each from the "
                              "two books you have studied and any two other questions from the same books that you "
                              "have compulsorily chosen.", MARKS_NOTE),
        "language_note": "Write every question, passage, extract and option in Tamil script, every word fully in Tamil "
                         "with no English letters inside a word; the fixed English instructions are added for you.",
        "sections": [
            section("SECTION A (40 Marks)", SECTION_A, [
                q(1, 15, "Five composition topics; the student writes ONE in about 250 words.", [],
                  "Write a short composition in Tamil of approximately 250 words on any one of the following topics:"),
                q(2, 7, "Two letter topics, (i) formal and (ii) informal; the student writes ONE.", [],
                  "Write a letter in Tamil in approximately 120 words on any one of the topics given below:"),
                q(3, 10, "An unseen Tamil passage (put it in 'intro') and five questions (i) to (v), two marks each.",
                  [2] * 5, "Read the passage given below carefully and answer in Tamil the questions that follow:"),
                q(4, 8, "Eight one-mark Tamil grammar MCQs (i) to (viii), four options each.", [1] * 8,
                  "Choose the correct answer for the following grammar questions according to the instructions "
                  "given:", mcq=True),
            ]),
            section("SECTION B (40 Marks)", "(Attempt four questions from this Section.)",
                    _set((5, 6, 7), (2, 2, 3, 3), "An extract from the prescribed prose textbook (put it in "
                         "'intro'), parts (i) [2], (ii) [2], (iii) [3], (iv) [3]."), heading="PROSE"),
            section("", "", _set((8, 9, 10), (2, 2, 3, 3), "An extract from the prescribed poetry textbook (put "
                    "it in 'intro'), parts (i) [2], (ii) [2], (iii) [3], (iv) [3]."), heading="POETRY"),
            section("", "", _set((11, 12, 13), (2, 2, 3, 3), "An extract from the prescribed non-detailed "
                    "text (put it in 'intro'), parts (i) [2], (ii) [2], (iii) [3], (iv) [3]."), heading="NON-DETAILED TEXT"),
        ],
    },
    "Second Language (French)": {
        "paper_name": "FRENCH\n(SECOND LANGUAGE)",
        "max_marks": 80,
        "time": "Three hours",
        "instructions": instr("Attempt all questions.", MARKS_NOTE),
        "language_note": "Write the composition topics, letter topics, passage, questions and grammar items in "
                         "French; keep the fixed English instructions as given.",
        "sections": [
            section("", "", [
                q(1, 15, "Five composition topics (i) to (v) in French (an incident, an opinion, a justification, "
                         "a place in India to explore, a picture described in words); the student writes ONE.", [],
                  "Write a composition in French in approximately 200 words on any one of the following:"),
                q(2, 15, "Two letter topics (i), (ii) in French, one formal and one informal; the student writes ONE.",
                  [], "Write a letter in French in approximately 150 words on any one of the following:"),
                q(3, 10, "A French passage of about 250 words (put it in 'intro') and five questions (i) to (v) in "
                         "French, two marks each.", [2] * 5,
                  "Read the following passage and answer in French the questions that follow:"),
                q(4, 15, "Five grammar exercises (i) to (v) of three marks each, each with three items (a) to (c): "
                         "correct form of the verb, replace the underlined words with a pronoun, relative pronoun, "
                         "article, negative form.", [3, 3, 3, 3, 3]),
                q(5, 25, "(i) [10] a French text of about 100 words to translate into English; (ii) [10] an English "
                         "text of about 100 words to translate into French; (iii) [5] write a dialogue as per given "
                         "instructions.", [10, 10, 5]),
            ]),
        ],
    },
}

ART_PAPERS = {
    "Still Life Drawing": {
        "paper_name": "ART PAPER 1\nDrawing or Painting from Still Life",
        "rubric": "Candidates may attempt either Theme A or Theme B.",
        "spec": "Two still-life themes. For each, write 'Objects required:' (3 to 4 everyday objects) and "
                "'Arrangement:' (how to place them, with a suitable drapery in the background).",
    },
    "Nature Drawing": {
        "paper_name": "ART PAPER 2\nDrawing or Painting from Nature",
        "rubric": "Candidates may attempt the question either from Theme A or Theme B.",
        "spec": "Two nature-study themes (e.g. a group of vegetables, twigs or flowers). For each, say what to "
                "draw and that special attention should be given to character, form, structure, texture, tone "
                "and colour.",
    },
    "Original Composition": {
        "paper_name": "ART PAPER 3\nOriginal Imaginative Composition in Colour",
        "rubric": "Attempt any one of the following topics.",
        "spec": "Four scene topics of two or three sentences each, describing people busy in an everyday "
                "Indian setting.",
    },
}


def _art(chapters: List[str]) -> Dict[str, Any]:
    key = next((c for c in chapters if c in ART_PAPERS), "Still Life Drawing")
    art = ART_PAPERS[key]
    labels = ["1.", "2.", "3.", "4."] if key == "Original Composition" else ["Theme A", "Theme B"]
    return {
        "paper_name": art["paper_name"],
        "max_marks": 100,
        "time": "Three hours",
        "instructions": ["Ruling by any means whatsoever is forbidden.",
                         "Your picture should fill, or approximately fill, your sheet of paper.",
                         MARKS_NOTE],
        "single_paper": True,
        "sections": [section("", art["rubric"], [
            q(1, 100, art["spec"] + f" Give exactly {len(labels)} parts.", [], labels=labels)])],
    }


def _generic(subject: str) -> Dict[str, Any]:
    return {
        "paper_name": subject.upper(),
        "max_marks": 80,
        "time": "Two hours",
        "instructions": instr("Attempt all questions from Section A and any four questions from Section B.",
                              MARKS_NOTE),
        "sections": [
            section("SECTION A (40 Marks)", SECTION_A, [
                _mcq(1, 15, "covering the whole syllabus"),
                q(2, 25, "Five short-answer parts (i) to (v), five marks each.", [5] * 5),
            ]),
            section("SECTION B (40 Marks)", SECTION_B_FOUR, _set(range(3, 9), (3, 3, 4), "Three parts.")),
        ],
    }


# --------------------------------------------------------------------------- #
# Shorter tests (40 / 20 marks) keep the board look: MCQs, short answers, then a choice of long questions
# --------------------------------------------------------------------------- #
def _short_test(full: Dict[str, Any], marks: int) -> Dict[str, Any]:
    mcqs, short_parts, longs, pick = (10, [2] * 5, 3, 2) if marks == 40 else (5, [2, 2, 1], 2, 1)
    # Long questions keep the subject's own Section B part pattern where it adds up to 10.
    long_split = (3, 3, 4)
    for s in full["sections"][1:]:
        for x in s["questions"]:
            if sum(x["part_marks"]) == 10 and len(x["part_marks"]) > 1:
                long_split = tuple(x["part_marks"])
                break
    word = "two" if pick == 2 else "one"
    plural = "s" if pick == 2 else ""
    return {
        "paper_name": full["paper_name"],
        "max_marks": marks,
        "time": "One hour" if marks == 40 else "Thirty minutes",
        "language_note": full.get("language_note", ""),
        "instructions": [f"Attempt all questions from Section A and any {word} question{plural} from Section B.",
                         MARKS_NOTE],
        "sections": [
            section(f"SECTION A ({mcqs + sum(short_parts)} Marks)", SECTION_A, [
                _mcq(1, mcqs, "on the selected chapters"),
                q(2, sum(short_parts), f"{len(short_parts)} short-answer parts in the style of this subject's "
                                       "board paper.", short_parts),
            ]),
            section(f"SECTION B ({pick * 10} Marks)", f"(Attempt any {word} question{plural} from this Section.)",
                    _set(range(3, 3 + longs), long_split,
                         f"Parts {list(long_split)} in the style of this subject's board paper Section B.")),
        ],
    }


_WORD_NUM = {"one": 1, "two": 2, "three": 3, "four": 4, "thirty": 30, "forty-five": 45, "ninety": 90}


def paper_minutes(time_text: str) -> int:
    """Writing time in minutes from the paper's "Time allowed" text ("Two hours", "One and a half hours",
    "Thirty minutes", "90 minutes")."""
    t = (time_text or "").lower()
    n = 0.0
    m = _re.search(r"(\d+(?:\.\d+)?|[a-z-]+)(\s+and\s+a\s+half)?\s+hours?", t)
    if m:
        n += (float(m.group(1)) if m.group(1)[0].isdigit() else _WORD_NUM.get(m.group(1), 0)) * 60
        if m.group(2):
            n += 30
    m = _re.search(r"(\d+|[a-z-]+)\s+minutes?", t)
    if m:
        n += int(m.group(1)) if m.group(1).isdigit() else _WORD_NUM.get(m.group(1), 0)
    return int(n) or 120


def blueprint_for(subject: str, marks: int, chapters: Optional[List[str]] = None) -> Dict[str, Any]:
    if subject.startswith("Art"):
        return _art(chapters or [])
    full = BLUEPRINTS.get(subject) or _generic(subject)
    if marks >= 80:
        return full
    return _short_test(full, 40 if marks >= 40 else 20)


# --------------------------------------------------------------------------- #
# Prompt + checking
# --------------------------------------------------------------------------- #
def chunk_sections(bp: Dict[str, Any], max_parts: int = 32) -> List[List[int]]:
    """Groups the layout's sections into a few separate AI requests, so no single reply gets too long."""
    chunks: List[List[int]] = []
    size = 0
    for i, s in enumerate(bp["sections"]):
        parts = sum(max(len(x["part_marks"]), len(x["labels"]), 5 if not x["part_marks"] else 0) +
                    (4 if "intro" in x["spec"] else 0) for x in s["questions"])
        if chunks and size + parts <= max_parts:
            chunks[-1].append(i)
            size += parts
        else:
            chunks.append([i])
            size = parts
    return chunks


def build_prompt(subject: str, chapters: List[str], bp: Dict[str, Any],
                 section_ids: Optional[List[int]] = None, fresh: str = "") -> str:
    lines = []
    chosen = [s for i, s in enumerate(bp["sections"]) if section_ids is None or i in section_ids]
    partial = section_ids is not None and len(chosen) < len(bp["sections"])
    for s in chosen:
        head = " ".join(x for x in (s["title"], s.get("heading", ""), s["rubric"].splitlines()[0] if s["rubric"] else "") if x)
        if head:
            lines.append(head)
        for x in s["questions"]:
            extra = f" Part marks in order: {x['part_marks']}." if x["part_marks"] else ""
            if x["labels"]:
                extra += f" Give exactly {len(x['labels'])} parts."
            lines.append(f"  Question {x['number']} [{x['marks']} marks]: {x['spec']}{extra}")
    language = bp.get("language_note") or "Write in clear Indian English as used in ICSE papers."
    return (
        "You are an experienced ICSE paper setter for CISCE. Write the questions of a Class 10 ICSE practice "
        f'paper for "{subject}" ({bp["max_marks"]} marks) that follows the ICSE 2025 board paper structure EXACTLY.\n'
        f"Use ONLY these chapters, spread fairly across the paper: {', '.join(chapters)}.\n"
        "Match the wording, difficulty and mark weighting of real ICSE board papers: short case-based situations "
        "with named Indian students, 'Give a reason', 'State', 'Name', 'Differentiate', numericals with data. "
        "Do NOT copy or claim a question comes from a particular past paper or year. Every answer must be correct.\n"
        "Papers have no pictures, so when a question needs a diagram, graph or figure, describe it fully in words "
        "inside the question.\n"
        f"{language}\n"
        "Use LaTeX inside single $ signs for every mathematical or chemical expression (e.g. $x^2$, $H_2SO_4$).\n\n"
        + ("You are writing ONLY the questions listed below; the rest of the paper is written separately, so "
           "use chapters and ideas that suit these questions.\n" if partial else "")
        + "STRUCTURE (do not add, remove or renumber questions; the header, section headings and fixed instructions "
        "are added for you):\n"
        + "\n".join(lines) + "\n"
        + fresh + "\n"
        "Return ONLY a JSON object of this shape:\n"
        '{"questions":[{"number":1,"intro":"passage / extract / situation shared by the parts, else empty",'
        '"parts":[{"text":"question text","options":["...","...","...","..."],'
        '"subparts":[{"text":"..."}]}]}],'
        '"answers":[{"ref":"4(ii)","marks":3,"answer":"step 1 [1]\\nstep 2 [1]\\nfinal answer with unit [1]"}]}\n'
        "Write LaTeX backslashes as valid JSON (e.g. \\\\frac).\n"
        "Rules: 'options' only for multiple choice parts (exactly four, without the (a)-(d) letters). "
        "'subparts' only when a part has (a), (b), (c) pieces. "
        "Do not put question numbers, part labels or marks inside the text.\n\n"
        + ANSWER_RULES
    )


# How the answer key is written: modelled on CISCE's official ICSE marking schemes (the same rules the
# past-paper answer keys use).
ANSWER_RULES = (
    "ANSWER KEY - write 'answers' like CISCE's official ICSE marking scheme:\n"
    "- One entry for EVERY part that carries marks, in paper order, using the paper's numbering: \"1(i)\", "
    "\"3(ii)\", and \"5(iii)(a)\" when a part has sub-parts. 'marks' = the marks of that part (or sub-part).\n"
    "- 'answer': one step per line (\\n between lines). End every line that earns marks with its marks in square "
    "brackets, e.g. \"S.I. = $\\\\frac{P \\\\times n(n+1) \\\\times r}{2 \\\\times 12 \\\\times 100}$ [1]\" then "
    "\"r = 8% [1]\". Write [1+1] when one line carries two separate marks. The step marks MUST add up to the "
    "part's marks.\n"
    "- MCQs: one line, the option letter and the answer, e.g. \"(b) 24 cm [1]\".\n"
    "- Numericals and maths problems: ALL working, never only the final answer - the formula, substitution, "
    "each step of calculation, and the final answer with its unit, each step on its own line with its mark. "
    "Proofs: each statement with its reason, e.g. \"∠ABC = ∠ADC (angles in the same segment) [1]\". "
    "Constructions and graphs: the steps of construction / the points plotted and the scale, then the reading.\n"
    "- Chemistry: balanced equations with state symbols where relevant, and the observation or reason that "
    "earns the mark.\n"
    "- Theory, reasons, differences and long answers (Biology, History & Civics, Geography, Literature): the "
    "separate value points an examiner looks for, one per line, each with its mark; differences as "
    "'X: ... / Y: ...' pairs.\n"
    "- Computer Applications programs: the complete Java program (class, main method, comments) followed by a "
    "variable description table, written as lines; the marks split across class/method structure, input, "
    "logic and output.\n"
    "- Composition, letter, notice, e-mail, art and other choice questions: one entry for the whole question "
    "(ref \"1\") listing what a full-marks answer must contain (format, content points, expression) with the "
    "marks for each.\n"
    "- Put EVERY formula, number with an operator, fraction, power or symbol inside single $ signs, in the "
    "answers too, e.g. \"S.P. = $3500 - \\\\frac{10}{100} \\\\times 3500$ = ₹ 3150 [1]\". Never write \\\\frac, "
    "\\\\times, \\\\le or \\\\Rightarrow outside $ signs. Use only inline $...$, never $$ or \\\\[ \\\\].\n"
    "- Give every accepted alternative separated by ' / '.\n"
    "- Be like an official marking scheme: no introductions, no restating the question, only what earns marks."
)


# Gemini "responseSchema": the reply is forced to be valid JSON of exactly this shape.
_STR = {"type": "STRING"}
PAPER_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "questions": {"type": "ARRAY", "items": {
            "type": "OBJECT",
            "properties": {
                "number": {"type": "INTEGER"},
                "intro": _STR,
                "parts": {"type": "ARRAY", "items": {
                    "type": "OBJECT",
                    "properties": {
                        "text": _STR,
                        "options": {"type": "ARRAY", "items": _STR},
                        "subparts": {"type": "ARRAY", "items": {
                            "type": "OBJECT", "properties": {"text": _STR}, "required": ["text"]}},
                    },
                    "required": ["text"],
                }},
            },
            "required": ["number", "parts"],
        }},
        "answers": {"type": "ARRAY", "items": {
            "type": "OBJECT", "properties": {"ref": _STR, "marks": {"type": "NUMBER"}, "answer": _STR},
            "required": ["ref", "marks", "answer"]}},
    },
    "required": ["questions", "answers"],
}


def merge_replies(replies: List[Any]) -> Dict[str, Any]:
    """Joins the JSON replies of the separate section requests into one."""
    out: Dict[str, Any] = {"questions": [], "answers": []}
    for r in replies:
        if isinstance(r, list):  # a bare list of questions
            r = {"questions": r}
        if not isinstance(r, dict):
            continue
        out["questions"] += [x for x in (r.get("questions") or []) if isinstance(x, dict)]
        out["answers"] += [x for x in (r.get("answers") or []) if isinstance(x, dict)]
    return out


def missing_questions(bp: Dict[str, Any], section_ids: List[int], raw: Any) -> List[int]:
    """Question numbers of these sections that the reply left out (or left empty)."""
    got = set()
    for x in merge_replies([raw])["questions"]:
        if isinstance(x.get("parts"), list) and x["parts"]:
            got.add(int(_num(x.get("number"), -1)))
    return [x["number"] for i in section_ids for x in bp["sections"][i]["questions"] if x["number"] not in got]


ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv",
         "xvi", "xvii", "xviii", "xix", "xx"]


def _num(v, default=0) -> float:
    try:
        n = float(v)
        return int(n) if n == int(n) else n
    except (TypeError, ValueError):
        return default


def _clean_text(v, limit=6000) -> str:
    return str(v or "").strip()[:limit]


def build_paper(subject: str, chapters: List[str], bp: Dict[str, Any], raw: Any) -> Dict[str, Any]:
    """Merges the AI's questions into the fixed layout. Raises ValueError if a question is missing."""
    raw = merge_replies([raw])
    if not raw["questions"]:
        raise ValueError("The AI did not return the questions in the expected form.")
    by_number = {}
    for item in raw["questions"]:
        if isinstance(item, dict):
            by_number.setdefault(int(_num(item.get("number"), -1)), item)

    sections = []
    for s in bp["sections"]:
        out_q = []
        for slot in s["questions"]:
            got = by_number.get(slot["number"])
            parts_in = got.get("parts") if isinstance(got, dict) else None
            if not isinstance(parts_in, list) or not parts_in:
                raise ValueError(f"The AI left out Question {slot['number']}. Please try again.")
            limit = len(slot["labels"]) or 20
            if not slot["part_marks"]:  # choice questions: "Five composition topics", "Two letter topics"
                first = slot["spec"].split()[0].lower()
                limit = {"two": 2, "three": 3, "four": 4, "five": 5}.get(first, limit)
            parts = []
            for i, p in enumerate(parts_in[:limit]):
                if not isinstance(p, dict):
                    p = {"text": str(p)}
                label = slot["labels"][i] if slot["labels"] else f"({ROMAN[i]})"
                part = {"label": label, "text": _clean_text(p.get("text")),
                        "options": [], "subparts": [], "marks": _num(p.get("marks"))}
                opts = p.get("options")
                if isinstance(opts, list) and len(opts) >= 2:
                    part["options"] = [_clean_text(o, 500) for o in opts[:4]]
                subs = p.get("subparts")
                if isinstance(subs, list) and subs:
                    part["subparts"] = [{"label": f"({chr(97 + j)})",
                                         "text": _clean_text(sp.get("text") if isinstance(sp, dict) else sp),
                                         "marks": _num(sp.get("marks")) if isinstance(sp, dict) else 0}
                                        for j, sp in enumerate(subs[:8])]
                parts.append(part)

            marks_on_question = slot["mcq"] or not slot["part_marks"]
            for part in parts:
                # Like the board papers: sub-part (a), (b) marks are not printed; only the part total is.
                for sp in part["subparts"]:
                    sp["marks"] = 0
            if marks_on_question:
                for part in parts:  # MCQs and choice questions: marks shown once on the question
                    part["marks"] = 0
            else:
                parts = parts[:len(slot["part_marks"])]
                for part, m in zip(parts, slot["part_marks"]):
                    part["marks"] = m  # the layout's marks win over the AI's
            out_q.append({"number": slot["number"], "marks": slot["marks"],
                          "instruction": slot["intro"],
                          "intro": _clean_text(got.get("intro"), 8000),
                          "mcq": slot["mcq"] or any(p["options"] for p in parts),
                          "marks_on_question": marks_on_question,
                          "parts": parts})
        sections.append({"title": s["title"], "heading": s.get("heading", ""), "rubric": s["rubric"],
                         "questions": out_q})

    answers = []
    for a in raw.get("answers") or []:
        if isinstance(a, dict) and a.get("answer"):
            answers.append({"ref": _clean_text(a.get("ref"), 40), "marks": _num(a.get("marks")),
                            "answer": _clean_text(a.get("answer"), 8000)})

    return {
        "subject": subject,
        "paper_name": bp["paper_name"],
        "class_label": "Class X",
        "max_marks": bp["max_marks"],
        "time": bp["time"],
        # the timed sit in Paper Maker runs the clock at the paper's real length, like a board past paper
        "minutes": paper_minutes(bp["time"]),
        "reading_minutes": 15 if READ_REST[0] in bp["instructions"] else 0,
        "instructions": bp["instructions"],
        "chapters": chapters,
        "sections": sections,
        "answers": answers,
    }


# --------------------------------------------------------------------------- #
# Fresh papers: every paper gets its own random "brief", and the student's earlier questions are listed so the
# AI does not write them again. Nothing here changes the layout; it only adds to the prompt.
# --------------------------------------------------------------------------- #
import random
import re as _re

SETTINGS = [
    "a school science fair", "a family kitchen", "a railway journey", "a cricket or football match", "a village farm",
    "a hospital or clinic", "a construction site", "a power station", "a hill-station trip", "a seaside holiday",
    "a city traffic junction", "a local market or shop", "a bank or post office", "a factory", "a school laboratory",
    "a monsoon day", "a festival celebration (Diwali, Eid, Christmas, Onam, Pongal, Baisakhi)", "a space mission",
    "a museum visit", "a wildlife sanctuary", "a river or dam", "a school library", "a sports day", "a mobile phone or "
    "computer", "an election or the local municipal ward", "a newspaper report", "a hiking or trekking camp",
    "a solar-powered home", "a water-purification plant", "a garden or nursery", "a bus or metro ride",
    "a cooking competition", "a historic monument", "a desert or forest", "a weather station", "a car workshop",
]
NAMES = [
    "Aarav", "Ananya", "Vihaan", "Diya", "Reyansh", "Ishita", "Kabir", "Meera", "Arjun", "Sana", "Rohan", "Tanvi",
    "Aditya", "Fatima", "Dev", "Nandini", "Yash", "Zoya", "Krish", "Riya", "Neel", "Aisha", "Siddharth", "Pooja",
    "Joseph", "Harpreet", "Lakshmi", "Imran", "Gauri", "Vikram", "Tenzin", "Priya", "Rahul", "Kavya", "Arnav",
    "Nikita", "Samuel", "Bhavna", "Farhan", "Shreya", "Omkar", "Leela", "Manav", "Ruth", "Ayaan", "Sneha",
]
TWISTS = [
    "start from data or an observation and ask what follows",
    "ask the student to find a mistake in someone's working or statement",
    "use an unusual but syllabus-correct combination of two ideas from different chapters",
    "reverse the usual question (give the answer or result, ask for the cause, input or missing value)",
    "use unusual numbers (avoid round textbook values like 10, 100, 2 kg, 5 m)",
    "compare two cases side by side",
    "ask for a prediction followed by a reason",
    "use a short table of values",
    "put a common misconception into an assertion-reason or 'true or false, give a reason' item",
    "set the question in a real situation from the setting given",
]

_WORD = _re.compile(r"(?:[^\W_]|[\u0900-\u0dff])+")  # Hindi, Tamil and the other Indian scripts too, with their vowel signs
_STOP = {"the", "a", "an", "of", "and", "or", "to", "in", "is", "are", "what", "which", "for", "on", "with", "by",
         "its", "it", "be", "as", "at", "that", "this", "from", "your", "give", "state", "name", "write", "find"}


def words_of(text: str) -> frozenset:
    """The content words of a question, for spotting repeats (LaTeX commands and small words dropped)."""
    t = _re.sub(r"\\[a-zA-Z]+", " ", str(text or "").lower())
    return frozenset(w for w in _WORD.findall(t) if w not in _STOP)


def is_repeat(text: str, earlier: List[frozenset], cutoff: float = 0.6) -> bool:
    w = words_of(text)
    if len(w) < 3:
        return False  # too short to judge ("Define power.") - the prompt's avoid list handles these
    for e in earlier:
        if not e:
            continue
        same = len(w & e) / len(w | e)
        if same >= cutoff:
            return True
    return False


def question_texts(raw: Any) -> List[tuple]:
    """(question number, text) for every part and sub-part of one AI reply (or a merged set of replies)."""
    out = []
    for x in merge_replies([raw])["questions"]:
        n = int(_num(x.get("number"), -1))
        intro = _clean_text(x.get("intro"), 400)
        for p in x.get("parts") or []:
            if not isinstance(p, dict):
                p = {"text": str(p)}
            text = _clean_text(p.get("text"), 600)
            subs = [(_clean_text(s.get("text") if isinstance(s, dict) else s, 300)) for s in (p.get("subparts") or [])]
            full = " ".join(t for t in [text, *subs] if t)
            if len(words_of(full)) < 3 and intro:
                full = intro + " " + full  # "(i) Name the gas." means little without its passage
            if full.strip():
                out.append((n, full))
    return out


IDEAS_SCHEMA = {"type": "OBJECT", "properties": {"ideas": {"type": "ARRAY", "items": {
    "type": "OBJECT", "properties": {"chapter": _STR, "idea": _STR}, "required": ["chapter", "idea"]}}},
    "required": ["ideas"]}


def slot_parts(x: Dict[str, Any]) -> int:
    """How many separate items a question slot holds (MCQs, parts, or choice topics)."""
    n = max(len(x["part_marks"]), len(x["labels"]))
    if not n:
        n = {"two": 2, "three": 3, "four": 4, "five": 5}.get(x["spec"].split()[0].lower(), 1)
    return n


def ideas_prompt(subject: str, chapters: List[str], count: int, avoid: List[str], rng: random.Random) -> str:
    """Step 1 of a paper: a long list of DIFFERENT question ideas. The server then picks from it at random,
    so two papers never get the same set even when the AI suggests similar lists."""
    order = chapters[:]
    rng.shuffle(order)
    text = (
        f"You are an experienced ICSE Class 10 paper setter for \"{subject}\". List {count} DIFFERENT question "
        f"ideas for a practice paper, spread evenly over these chapters: {', '.join(order)}.\n"
        "Each idea names the exact sub-topic and what the question asks (e.g. 'find the 2x2 matrix X when "
        "AX = B is given', 'reason why a convex mirror is used as a rear-view mirror'). No two ideas may test "
        "the same thing. Go beyond the usual textbook favourites: include less common sub-topics, application "
        "and reasoning ideas, and varied question types, all inside the ICSE syllabus.\n"
        f"Variety code {rng.randint(100000, 999999)}: start from a different part of each chapter than usual.\n"
    )
    if avoid:
        text += ("Do NOT include any idea already used in this student's earlier papers:\n- "
                 + "\n- ".join(a[:140] for a in avoid[:120]) + "\n")
    return text + 'Return JSON: {"ideas":[{"chapter":"...","idea":"..."}]}'


def assign_ideas(bp: Dict[str, Any], ideas: List[Dict[str, str]], rng: random.Random) -> Dict[int, List[str]]:
    """Gives every question slot its own randomly chosen ideas, one per part."""
    pool = [f"{_clean_text(i.get('idea'), 200)} ({_clean_text(i.get('chapter'), 80)})" for i in ideas
            if isinstance(i, dict) and i.get("idea")]
    pool = list(dict.fromkeys(pool))
    rng.shuffle(pool)
    out: Dict[int, List[str]] = {}
    k = 0
    for s in bp["sections"]:
        for x in s["questions"]:
            n = slot_parts(x)
            if k + n > len(pool):
                return out  # not enough ideas: the rest of the paper uses the general brief
            out[x["number"]] = pool[k:k + n]
            k += n
    return out


def fresh_brief(chapters: List[str], bp: Dict[str, Any], section_ids: Optional[List[int]],
                avoid: List[str], rng: random.Random, assigned: Optional[Dict[int, List[str]]] = None) -> str:
    """A different brief for every paper: which chapter leads each question, settings, names and twists,
    plus the student's earlier questions to stay away from."""
    chosen = [x for i, s in enumerate(bp["sections"]) if section_ids is None or i in section_ids
              for x in s["questions"]]
    order = chapters[:]
    rng.shuffle(order)
    lead = []
    for k, x in enumerate(chosen):
        if len(order) > 1 and not x["mcq"] and len(x["part_marks"]) < 5:  # long MCQ / short sets cover all
            lead.append(f"Question {x['number']}: lead with {order[k % len(order)]}"
                        f" (other parts may use any chosen chapter)")
    settings = rng.sample(SETTINGS, min(6, len(SETTINGS)))
    names = rng.sample(NAMES, 8)
    twists = rng.sample(TWISTS, 4)
    text = (
        f"\nFRESH PAPER No. {rng.randint(10000, 99999)} - this paper must be NEW. Do not fall back on the most "
        "common textbook questions; pick different sub-topics, facts, examples, numbers and contexts from those "
        "a typical paper would use, while staying inside the ICSE syllabus and at board difficulty.\n"
        + ("Chapter to lead each question (so the paper covers the chapters in a new order):\n  "
           + "\n  ".join(lead) + "\n" if lead else "")
        + f"Where a situation suits the subject, use settings such as: {'; '.join(settings)}.\n"
        f"Use student names such as: {', '.join(names)}.\n"
        f"In a few questions, where it suits this subject: {'; '.join(twists)}.\n"
    )
    plan = [(x["number"], assigned[x["number"]]) for x in chosen if assigned and x["number"] in assigned]
    if plan:
        text += ("\nREQUIRED IDEAS - write each part on the idea given for it, in this order (choose your own "
                 "fresh numbers, names and wording; numerical subjects must not reuse textbook values):\n"
                 + "\n".join(f"  Question {n}: " + "; ".join(f"part {i + 1}: {idea}" for i, idea in enumerate(ideas))
                              for n, ideas in plan) + "\n")
    if avoid:
        text += ("\nTHIS STUDENT HAS ALREADY BEEN ASKED THE QUESTIONS BELOW in earlier papers. Do NOT ask any of "
                 "them again, not even reworded or with new numbers; test different ideas instead:\n- "
                 + "\n- ".join(a[:160] for a in avoid) + "\n")
    return text


# --------------------------------------------------------------------------- #
# Geography Question 1: a real Survey of India map extract goes with every full paper. The extracts are the
# ones built for the past papers (past_papers/topo_maps, see topo_maps/build_topo_maps.py); the AI is shown
# the picture and writes Question 1 about it.
# --------------------------------------------------------------------------- #
import json as _json
from pathlib import Path as _Path

TOPO_DIR = _Path(__file__).resolve().parent / "past_papers" / "topo_maps"
SHEET_LABELS = {"G43S7": "G43S7", "G43S10": "G43S10"}


def topo_maps() -> List[Dict[str, Any]]:
    """The different map extracts there are (papers that share an extract are listed once)."""
    try:
        cfg = _json.loads((TOPO_DIR / "maps.json").read_text(encoding="utf-8"))["maps"]
    except (OSError, ValueError, KeyError):
        return []
    seen, out = set(), []
    for pid, m in cfg.items():
        grid = m.get("grid") or m.get("window")
        if not grid or not (TOPO_DIR / f"{pid}.jpg").is_file():
            continue
        key = (m["sheet"], m.get("official") or tuple(grid))
        if key in seen:
            continue
        seen.add(key)
        out.append({"id": pid, "sheet": m["sheet"], "grid": [int(round(g)) for g in grid],
                    "file": f"{pid}.jpg"})
    return out


def wants_topo_map(subject: str, bp: Dict[str, Any]) -> bool:
    return subject == "Geography" and any("toposheet" in x["spec"] for s in bp["sections"] for x in s["questions"])


def topo_prompt(m: Dict[str, Any]) -> str:
    e0, e1, n0, n1 = m["grid"]
    return (
        f"QUESTION 1 MAP: the attached picture is the Survey of India map extract for this paper (Map Sheet No. "
        f"{m['sheet']}, scale 1:50,000, contour interval 20 m). Its grid runs from Easting {e0 % 100:02d} to "
        f"{e1 % 100:02d} (left to right) and Northing {n0 % 100:02d} to {n1 % 100:02d} (bottom to top); a grid "
        "square is named by the easting of its left line and the northing of its bottom line (four figures, "
        "for example 3497). Write Question 1 ONLY about this map: every grid square, place name, spot height, "
        "river and symbol you mention must really be on it and be clearly readable in the picture, and must "
        "lie inside this grid. Do not reuse a question you have seen in an ICSE paper word for word. In the "
        "answer key give the answer as read from this map (for example the actual settlement pattern, the "
        "compass direction, the distance in km to one decimal place, or the six-figure reference), not a "
        "method, and add 'accept a nearby value' where a measurement is involved. Write the intro for "
        f"Question 1 as: Study the extract of the Survey of India Map Sheet No. {m['sheet']} (printed on the "
        "last page of this paper) and answer the following questions:"
    )
