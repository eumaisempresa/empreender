import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / "data" / "cursos.json").read_text(encoding="utf-8"))


def load_courses():
    courses = []
    for entry in MANIFEST:
        course = {key: value for key, value in entry.items() if key != "module_files"}
        course["modules"] = [
            json.loads((ROOT / "data" / module_file).read_text(encoding="utf-8"))
            for module_file in entry["module_files"]
        ]
        courses.append(course)
    return courses


COURSES = load_courses()


class CurriculumIntegrityTests(unittest.TestCase):
    def test_exactly_ten_courses(self):
        self.assertEqual(10, len(COURSES))
        self.assertEqual(10, len({course["course_id"] for course in COURSES}))

    def test_each_course_has_seven_ordered_modules(self):
        for course in COURSES:
            with self.subTest(course=course["course_id"]):
                modules = course["modules"]
                self.assertEqual(7, len(modules))
                self.assertEqual(list(range(1, 8)), [module["number"] for module in modules])
                self.assertTrue(all(module["title"].strip() for module in modules))
                self.assertTrue(all(module["lesson"].strip() for module in modules))
                self.assertTrue(all(module["activity"].strip() for module in modules))
                self.assertTrue(all(module["outcome"].strip() for module in modules))
                self.assertTrue(all(module["book_prompt"].strip() for module in modules))

    def test_each_module_has_an_independent_file(self):
        module_files = [path for course in MANIFEST for path in course["module_files"]]
        self.assertEqual(70, len(module_files))
        self.assertEqual(70, len(set(module_files)))
        for course in MANIFEST:
            with self.subTest(course=course["course_id"]):
                self.assertEqual(7, len(course["module_files"]))
                for number, module_file in enumerate(course["module_files"], start=1):
                    self.assertTrue((ROOT / "data" / module_file).is_file())
                    module = json.loads((ROOT / "data" / module_file).read_text(encoding="utf-8"))
                    self.assertEqual(number, module["number"])

    def test_every_module_has_four_answer_quiz(self):
        for course in COURSES:
            for module in course["modules"]:
                with self.subTest(course=course["course_id"], module=module["number"]):
                    quiz = module["quiz"]
                    self.assertTrue(quiz["question"].strip())
                    self.assertEqual(4, len(quiz["options"]))
                    self.assertEqual(4, len(set(quiz["options"])))
                    self.assertGreaterEqual(quiz["answer_index"], 0)
                    self.assertLess(quiz["answer_index"], 4)
                    self.assertTrue(quiz["explanation"].strip())

    def test_each_course_has_applied_assessment_and_three_criteria(self):
        for course in COURSES:
            with self.subTest(course=course["course_id"]):
                assessment = course["final_assessment"]
                self.assertTrue(assessment["title"].strip())
                self.assertTrue(assessment["challenge"].strip())
                self.assertTrue(assessment["deliverable"].strip())
                self.assertEqual(3, len(assessment["rubric"]))
                self.assertTrue(all(criterion.strip() for criterion in assessment["rubric"]))

    def test_course_one_module_one_preserves_starting_point_fields(self):
        prompt = COURSES[0]["modules"][0]["book_prompt"].casefold()
        for required in ["ideia", "público", "estágio", "evidências", "recursos", "limites", "hipóteses", "7 dias", "sinal observável"]:
            with self.subTest(field=required):
                self.assertIn(required.casefold(), prompt)

    def test_course_nine_teaches_context_and_specialist_support(self):
        course = COURSES[8]
        all_text = " ".join([course["summary"], course["objective"]] + [m["lesson"] for m in course["modules"]]).casefold()
        self.assertIn("varia", all_text)
        self.assertTrue(any(word in all_text for word in ["profissional habilitado", "profissionais habilitados", "apoio especializado"]))


class StaticApplicationTests(unittest.TestCase):
    def test_index_uses_relative_static_assets(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('src="app.js"', html)
        self.assertIn('href="styles.css"', html)
        self.assertIn('id="app"', html)

    def test_no_backend_or_registration_is_wired(self):
        app = (ROOT / "app.js").read_text(encoding="utf-8").casefold()
        self.assertIn("localstorage", app)
        self.assertNotIn("google.script.run", app)
        self.assertNotIn("fetch('https://", app)
        self.assertNotIn("syncenabled", app)

    def test_certificate_requires_quizzes_books_and_assessment(self):
        app = (ROOT / "app.js").read_text(encoding="utf-8")
        progress = (ROOT / "progress.js").read_text(encoding="utf-8")
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn("return EUPlusProgress.courseProgress(course, state);", app)
        self.assertIn("passedModules === modules.length", progress)
        self.assertIn("completedBooks === modules.length", progress)
        self.assertIn("&& assessment", progress)
        self.assertLess(html.index('src="progress.js"'), html.index('src="app.js"'))

    def test_mini_prova_keeps_existing_submission_criteria(self):
        app = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("if (!text)", app)
        self.assertIn("checks.some((input) => !input.checked)", app)

    def test_pages_workflow_runs_integrity_checks(self):
        workflow = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
        self.assertIn("python3 -m unittest discover -s tests -v", workflow)
        self.assertIn("node --test tests/test_progress.js", workflow)
        self.assertIn("node --check app.js", workflow)
        self.assertIn("actions/deploy-pages", workflow)


if __name__ == "__main__":
    unittest.main()
