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
        self.assertIn('src="app.js?v=20270101-mobile-focus-1"', html)
        for asset in (
            'euplus-mf-config.js',
            'integrada/euplus-course-client.js',
            'integrada/euplus-sync-ui.js',
            'euplus-sync-adapter.js',
            'progress.js',
            'integrada/euplus-course-progress.js',
            'integrada/euplus-legacy-recovery.js',
        ):
            version = '?v=20270101-p0-2' if asset == 'integrada/euplus-sync-ui.js' else '?v=20261231-certificate-session-1'
            self.assertIn(f'src="{asset}{version}"', html)
        self.assertIn('href="styles.css?v=20270101-mobile-focus-1"', html)
        self.assertIn('href="integrada/euplus-sync-ui.css?v=20261231-certificate-session-1"', html)
        self.assertNotIn('20261231-readonly-availability', html)
        self.assertIn('57h50', html)
        self.assertNotIn('50–60h para toda a trilha', html)

    def test_v22_account_bridge_does_not_replace_local_storage_key(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8').casefold()
        self.assertIn('euplus.empreender.progress.v1', app)
        self.assertIn('localstorage', app)
        self.assertIn('window.euplusfrontstagingbridge', app)

    def test_open_access_has_no_executable_email_or_expiry_gate(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertIn("let accessMode = 'temporary';", app)
        self.assertNotIn("accessMode === 'locked'", app)
        self.assertNotIn('Confirme seu e-mail para acessar', app)
        self.assertIn('Você pode abrir qualquer curso diretamente ou criar uma conta opcional', html)
        self.assertIn('sem cobrança e sem bloqueio de cadastro', html)
        self.assertIn('criar uma conta opcional', html)
        self.assertIn('O Book pode ser impresso ou salvo em PDF', html)
        self.assertIn('a cópia dos dados não pode ser importada automaticamente', html)
        self.assertNotIn('O cadastro é opcional; para salvar o andamento na conta', html)

    def test_initial_document_has_one_h1_and_catalog_title_is_secondary(self):
        html = (ROOT / 'index.html').read_text(encoding='utf-8')
        self.assertEqual(1, html.count('<h1'))
        self.assertIn('<h2 id="public-course-summary-title">', html)

    def test_continue_targets_pending_learning_before_final_assessment(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        next_step = app[app.index('function nextStepForCourse'):app.index('function resumeTarget')]
        self.assertIn('for (const module of course.modules)', next_step)
        self.assertIn('moduleState(course.course_id, module.number).passed !== true', next_step)
        self.assertIn('!EUPlusProgress.hasMinimumText(bookValue(course.course_id, module.number), BOOK_MIN_CHARS)', next_step)
        self.assertIn('if (!courseProgress(course).assessment)', next_step)

    def test_disabled_certificate_ui_is_gated_and_book_is_optional(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        config = (ROOT / 'euplus-mf-config.js').read_text(encoding='utf-8')
        self.assertIn('root.EUPlusMF_CERTIFICATE_ENABLED = true;', config)
        self.assertIn('function certificateServiceEnabled()', app)
        self.assertIn("if (!certificateServiceEnabled() || !window.EUPlusCertificateClient)", app)
        self.assertIn('BOOK OPCIONAL', app)
        self.assertIn("name.required = true", app)
        self.assertIn('makeCardClickable(card', app)
        self.assertIn('Carregando os módulos do curso', app)

    def test_certificate_requires_registration_issue_consent_final_pass_and_backend_confirmation(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        certificate = app[app.index('function renderCertificate'):app.index('function renderVolume')]
        # Empreender exige cadastro, consentimento explícito de emissão, prova final aprovada
        # e confirmação do servidor; Books e quizzes de módulo são atividades de estudo.
        self.assertIn('Consentimentos separados', app)
        self.assertIn('Li e aceito os termos de emissão do certificado e autorizo, separadamente, sua emissão', app)
        self.assertIn('somente meu primeiro nome e a data do certificado; posso revogar esta autorização', app)
        self.assertIn("typeof client.setCertificateConsent !== 'function'", app)
        self.assertIn('if (!issueConsent.checked || !issueConsentConfirmed)', app)
        self.assertIn("backendConsentConfirmed(result, requestedConsent, 'certificateConsent')", app)
        self.assertIn("backendConsentConfirmed(result, requestedConsent, 'certificateDisplayConsent')", app)
        self.assertIn('aprovação na prova final deste curso com pelo menos 70%', certificate)
        self.assertIn("if (accessMode !== 'account' || !accountIdentity)", certificate)
        self.assertIn('const eligibility = await client.getCourseCertificationStatus(course.course_id);', certificate)
        self.assertIn('if (!statusAllowsIssuance(eligibility, course.course_id))', certificate)
        self.assertIn('client.issueCourseCertificate(course.course_id, printedName, true)', certificate)
        self.assertNotIn('saveCertificateEvidence', certificate)
        self.assertNotIn('bookValue(', certificate)
        self.assertIn('A certificação está desligada no momento.', certificate)
        self.assertNotIn('CERTIFICATE_VALIDATION_ENABLED', app)

    def test_course_study_progress_tracks_quizzes_books_and_assessment_separately_from_certificate(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        progress = (ROOT / 'progress.js').read_text(encoding='utf-8')
        self.assertIn('return EUPlusProgress.courseProgress(course, state);', app)
        self.assertIn('passedModules', progress)
        self.assertIn('completedBooks', progress)
        self.assertIn('complete: modules.length > 0 && assessment', progress)
        certificate = app[app.index('function renderCertificate'):app.index('function renderVolume')]
        self.assertIn('const ruleText', certificate)
        self.assertNotIn('progress.modules', certificate)
        self.assertNotIn('progress.books', certificate)

    def test_mini_prova_requires_written_submission_justification_and_rubric(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        progress = (ROOT / 'progress.js').read_text(encoding='utf-8')
        # The concrete UI behavior is covered by tests/test_local_assessment_dom.js
        # and the completion predicate by tests/test_progress.js.
        self.assertIn("const justification = typeof current.justification === 'string' ? current.justification.trim() : '';", app)
        self.assertIn('const rubricComplete = criteria.length > 0 && criteria.every((_, index) => current.rubric && current.rubric[String(index)] === true);', app)
        self.assertIn('if (answerValue.length < ASSESSMENT_MIN_CHARS || justificationValue.length < ASSESSMENT_JUSTIFICATION_MIN_CHARS || !rubricComplete)', app)
        self.assertIn('hasMinimumText(savedAssessment.text, ASSESSMENT_MIN_CHARS)', progress)
        self.assertIn('hasMinimumText(savedAssessment.justification, ASSESSMENT_JUSTIFICATION_MIN_CHARS)', progress)
        self.assertIn('criteria.every((_, index) => savedAssessment.rubric?.[String(index)] === true)', progress)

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

    def test_access_anchor_and_deep_route_return_to_home_instead_of_404(self):
        app = (ROOT / 'app.js').read_text(encoding='utf-8')
        self.assertEqual(2, app.count("['#euplus-sync-root', '#acesso'].includes(location.hash)"))
        self.assertIn("if (['#euplus-sync-root', '#acesso'].includes(location.hash))", app)
        self.assertIn('if (courses.length) renderHome();', app)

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
        self.assertIn('actions/setup-node@v4', workflow)
        self.assertIn('jsdom@22.1.0', workflow)
        self.assertIn('node --test tests/*.js', workflow)
        self.assertIn("find . -type f -name '*.js' -not -path './.git/*' -print0 | xargs -0 -n1 node --check", workflow)
        self.assertIn('actions/deploy-pages', workflow)


if __name__ == '__main__':
    unittest.main()
