import json
import pathlib
import unittest
from urllib.parse import urlparse

ROOT = pathlib.Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / 'data' / 'cursos.json').read_text(encoding='utf-8'))


def load_courses():
    courses = []
    for entry in MANIFEST:
        course = {key: value for key, value in entry.items() if key != 'module_files'}
        course['modules'] = [
            json.loads((ROOT / 'data' / module_file).read_text(encoding='utf-8'))
            for module_file in entry['module_files']
        ]
        courses.append(course)
    return courses


COURSES = load_courses()


class CurriculumIntegrityTests(unittest.TestCase):
    def test_exactly_ten_courses(self):
        self.assertEqual(10, len(COURSES))
        self.assertEqual(10, len({course['course_id'] for course in COURSES}))

    def test_each_course_has_seven_ordered_modules(self):
        for course in COURSES:
            with self.subTest(course=course['course_id']):
                modules = course['modules']
                self.assertEqual(7, len(modules))
                self.assertEqual(list(range(1, 8)), [module['number'] for module in modules])
                self.assertTrue(all(module['title'].strip() for module in modules))
                self.assertTrue(all(module['lesson'].strip() for module in modules))
                self.assertTrue(all(module['activity'].strip() for module in modules))
                self.assertTrue(all(module['outcome'].strip() for module in modules))
                self.assertTrue(all(module['book_prompt'].strip() for module in modules))

    def test_each_module_has_an_independent_file(self):
        module_files = [path for course in MANIFEST for path in course['module_files']]
        self.assertEqual(70, len(module_files))
        self.assertEqual(70, len(set(module_files)))
        for course in MANIFEST:
            with self.subTest(course=course['course_id']):
                self.assertEqual(7, len(course['module_files']))
                for number, module_file in enumerate(course['module_files'], start=1):
                    self.assertTrue((ROOT / 'data' / module_file).is_file())
                    module = json.loads((ROOT / 'data' / module_file).read_text(encoding='utf-8'))
                    self.assertEqual(number, module['number'])

    def test_every_module_has_four_answer_quiz(self):
        for course in COURSES:
            for module in course['modules']:
                with self.subTest(course=course['course_id'], module=module['number']):
                    quiz = module['quiz']
                    self.assertTrue(quiz['question'].strip())
                    self.assertEqual(4, len(quiz['options']))
                    self.assertEqual(4, len(set(quiz['options'])))
                    self.assertIn(quiz['answer_index'], range(4))
                    self.assertTrue(quiz['explanation'].strip())

    def test_first_module_book_prompt_is_unique_for_each_course(self):
        prompts = [course['modules'][0]['book_prompt'] for course in COURSES]
        self.assertEqual(10, len(set(prompts)))
        prompt = prompts[0].casefold()
        for required in ['ideia', 'público', 'estágio', 'evidências', 'recursos', 'limites', 'hipóteses', '7 dias', 'sinal observável']:
            with self.subTest(field=required):
                self.assertIn(required, prompt)

    def test_sensitive_modules_have_official_https_references(self):
        checks = [(8, 1), (9, 1), (10, 1), (10, 7)]
        for course_no, module_no in checks:
            module = COURSES[course_no - 1]['modules'][module_no - 1]
            references = module.get('references', [])
            with self.subTest(course=course_no, module=module_no):
                self.assertTrue(references)
                self.assertTrue(all(item['label'].strip() and item['description'].strip() for item in references))
                self.assertTrue(all(urlparse(item['url']).scheme == 'https' for item in references))

    def test_course_nine_teaches_context_and_specialist_support(self):
        course = COURSES[8]
        all_text = ' '.join([course['summary'], course['objective']] + [module['lesson'] for module in course['modules']]).casefold()
        self.assertIn('varia', all_text)
        self.assertTrue(any(word in all_text for word in ['profissional habilitado', 'profissionais habilitados', 'apoio especializado']))


class StaticApplicationTests(unittest.TestCase):
    def test_index_uses_relative_static_assets(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertIn('src="app.js?v=20261224a"', html)
        self.assertIn('src="integrada/euplus-sync-ui.js?v=20261219-c0a1277"', html)
        self.assertIn('href="styles.css?v=20261224a"', html)
        self.assertIn('id="app"', html)

    def test_no_backend_or_registration_is_wired_and_storage_key_is_unchanged(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8').casefold()
        self.assertIn('euplus.empreender.progress.v1', app)
        self.assertIn('localstorage', app)
        self.assertNotIn('google.script.run', app)
        self.assertNotIn("fetch('https://", app)
        self.assertNotIn('syncenabled', app)

    def test_open_access_has_no_executable_email_or_expiry_gate(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertIn("let accessMode = 'temporary';", app)
        self.assertNotIn("accessMode === 'locked'", app)
        self.assertNotIn('Confirme seu e-mail para acessar', app)
        self.assertIn('Conteúdo aberto diretamente, inclusive por rotas profundas.', html)
        self.assertIn('sem código de e-mail ou passe com prazo', html)

    def test_certificate_requires_explicit_consent_but_stays_blocked_without_validation_backend(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        self.assertIn('Li e concordo com', app)
        self.assertIn('const CERTIFICATE_VALIDATION_ENABLED = false;', app)
        self.assertIn('A solicitação e a emissão de certificados ainda não estão disponíveis.', app)
        self.assertIn('if (progress.complete && CERTIFICATE_VALIDATION_ENABLED)', app)
        self.assertIn('if (CERTIFICATE_VALIDATION_ENABLED && savedCertificate?.prepared', app)

    def test_certificate_requires_quizzes_books_and_assessment(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        progress = (ROOT / 'progress.js').read_text(encoding='utf-8')
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertIn('return EUPlusProgress.courseProgress(course, state);', app)
        self.assertIn('passedModules === modules.length', progress)
        self.assertIn('completedBooks === modules.length', progress)
        self.assertIn('&& assessment', progress)
        self.assertLess(html.index('src="progress.js"'), html.index('src="app.js?v=20261224a"'))

    def test_mini_prova_requires_written_submission_justification_and_rubric(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        self.assertIn('ASSESSMENT_MIN_CHARS', app)
        self.assertIn('ASSESSMENT_JUSTIFICATION_MIN_CHARS', app)
        self.assertIn('checks.some((input) => !input.checked)', app)

    def test_quiz_shuffle_retains_original_answer_index_and_feedback(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        self.assertIn('shuffleOptionOrder', app)
        self.assertIn('selected === module.quiz.answer_index', app)
        self.assertIn('module.quiz.explanation', app)

    def test_invalid_route_has_catalog_fallback(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        self.assertIn('Página não encontrada', app)
        self.assertIn('Voltar ao catálogo de cursos', app)
        self.assertEqual(2, app.count("['#euplus-sync-root', '#acesso'].includes(location.hash)"))

    def test_course_workloads_are_estimates_with_a_consistent_sum(self):
        minutes = [course['estimated_minutes'] for course in MANIFEST]
        self.assertEqual([290, 365, 425, 340, 340, 340, 310, 370, 345, 345], minutes)
        self.assertEqual(3470, sum(minutes))
        self.assertTrue(all(isinstance(value, int) and value > 0 for value in minutes))
        self.assertIn('courseWorkload(course)', (ROOT / 'app.js').read_text(encoding='utf-8'))

    def test_footer_has_ecosystem_link_and_institutional_signature(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertIn('https://www.eumaisempresa.com.br', html)
        self.assertIn('https://trilhas.eumaisempresa.com.br/empreender/', html)
        self.assertIn('https://trilhas.eumaisempresa.com.br/negocio/', html)
        self.assertIn('https://trilhas.eumaisempresa.com.br/gestor/', html)
        self.assertIn('https://trilhas.eumaisempresa.com.br/vida/', html)
        self.assertIn('https://trilhas.eumaisempresa.com.br/missao/', html)
        self.assertIn('>EU+ Empreender<', html)
        self.assertIn('>EU+ Negócio<', html)
        self.assertIn('>EU+ Gestor<', html)
        self.assertIn('Responsável pela formação: Bruno Vieira', html)
        self.assertIn('https://eumaisempresa.com.br/faleconosco/', html)
        self.assertIn('mailto:eumaisempresa@gmail.com', html)
        self.assertIn('https://ails.eumaisempresa.com.br/privacidade/', html)
        self.assertIn('Bruno Vieira', html)
        self.assertIn('CRA-ES 28692', html)
        self.assertIn('registro em 22/09/2020', html)
        self.assertNotIn('EU+ Empresa ·', html)
        self.assertNotIn('CRA: __________________', html)

    def test_pages_workflow_runs_integrity_checks(self):
        workflow = (ROOT / '.github' / 'workflows' / 'pages.yml').read_text(encoding='utf-8')
        self.assertIn('python3 -m unittest discover -s tests -v', workflow)
        self.assertIn('node --test tests/test_progress.js', workflow)
        self.assertIn('node --check app.js', workflow)
        self.assertIn('actions/deploy-pages', workflow)


if __name__ == '__main__':
    unittest.main()
