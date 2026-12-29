import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
OFFICIAL = (
    'Você recebeu aqui conteúdo de qualidade, do tipo que normalmente custaria alto. '
    'Nós disponibilizamos para você crescer, com o EU+ ao seu lado, sem colocar preço no valor do seu desenvolvimento. '
    'Se a gratidão pelo que aprendeu te move, faça uma contribuição voluntária pelo link. '
    'E compartilhe e divulgue nossas trilhas de formação, para que outras pessoas também recebam.'
)


class ContributionInvitationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = (ROOT / 'app.js').read_text(encoding='utf-8')
        cls.css = (ROOT / 'styles.css').read_text(encoding='utf-8')

    def test_official_copy_is_exact_and_appears_once_in_source(self):
        self.assertEqual(1, self.app.count(OFFICIAL))

    def test_invitation_is_shown_after_a_passed_mini_exam(self):
        self.assertIn('function renderAssessmentInvitation(panel, passed)', self.app)
        self.assertIn('if (passed !== true) return;', self.app)
        self.assertIn('const officialPassed = response?.submitted === true && response?.passed === true && Number.isFinite(response?.score) && response.score >= 70 && response.score <= 100;', self.app)
        self.assertIn('renderAssessmentInvitation(panel, officialPassed);', self.app)
        self.assertIn("invitation.classList.add('assessment-contribution-invitation')", self.app)

    def test_prepared_certificate_includes_printable_learning_record_and_actions(self):
        self.assertIn('certificate-learning', self.app)
        self.assertIn('paper.appendChild(learning)', self.app)
        self.assertIn('wrap.append(paper, printActions, contributionInvitation())', self.app)
        self.assertIn("link('Contribuição voluntária', CONTRIBUTION_URL", self.app)
        self.assertIn("actionButton('Compartilhar esta trilha', 'button button-primary'", self.app)
        self.assertIn('.certificate-learning .contribution-actions .button{display:inline-flex!important}', self.css)
        self.assertIn('break-before:page', self.css)

    def test_contribution_and_sharing_have_equal_visual_weight(self):
        self.assertIn('.contribution-actions .button{width:100%', self.css)
        self.assertIn("link('Contribuição voluntária', CONTRIBUTION_URL", self.app)
        self.assertIn("actionButton('Compartilhar esta trilha', 'button button-primary'", self.app)

    def test_contribution_destination_is_authorized_and_never_gates_completion(self):
        self.assertIn('https://www.asaas.com/000/c/sn1pse2obv3fpi7w', self.app)
        self.assertNotIn('donationRequired', self.app)
        self.assertNotIn('pixKey', self.app)
        self.assertNotIn('contribute.disabled = true', self.app)


if __name__ == '__main__':
    unittest.main()
