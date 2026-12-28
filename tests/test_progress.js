const assert = require('node:assert/strict');
const test = require('node:test');
const {
  BOOK_MIN_CHARS,
  ASSESSMENT_MIN_CHARS,
  ASSESSMENT_JUSTIFICATION_MIN_CHARS,
  hasMinimumText,
  shuffleOptionOrder,
  shuffleQuizOptions,
  courseProgress,
} = require('../progress.js');

const course = {
  course_id: 'curso-teste',
  modules: Array.from({ length: 7 }, (_, index) => ({ number: index + 1 })),
  final_assessment: { rubric: ['critério 1', 'critério 2', 'critério 3'] },
};
const longText = (length) => 'x'.repeat(length);

function completeState() {
  return {
    modules: {
      [course.course_id]: Object.fromEntries(course.modules.map((module) => [String(module.number), { passed: true }])),
    },
    books: {
      [course.course_id]: Object.fromEntries(course.modules.map((module) => [String(module.number), longText(BOOK_MIN_CHARS)])),
    },
    assessments: {
      [course.course_id]: {
        text: longText(ASSESSMENT_MIN_CHARS),
        justification: longText(ASSESSMENT_JUSTIFICATION_MIN_CHARS),
        rubric: { '0': true, '1': true, '2': true },
        completed: true,
      },
    },
  };
}

test('curso vazio não libera certificado', () => {
  const progress = courseProgress(course, {});
  assert.equal(progress.complete, false);
  assert.equal(progress.modules, 0);
  assert.equal(progress.books, 0);
  assert.equal(progress.assessment, false);
});

test('respostas do Book precisam atingir o mínimo de caracteres', () => {
  const state = completeState();
  state.books[course.course_id]['4'] = longText(BOOK_MIN_CHARS - 1);
  assert.equal(courseProgress(course, state).books, 6);
  state.books[course.course_id]['4'] = `  ${longText(BOOK_MIN_CHARS)}  `;
  assert.equal(courseProgress(course, state).books, 7);
});

test('mini-prova exige entrega, justificativa e todos os critérios', () => {
  const state = completeState();
  assert.equal(courseProgress(course, state).assessment, true);
  state.assessments[course.course_id].justification = longText(ASSESSMENT_JUSTIFICATION_MIN_CHARS - 1);
  assert.equal(courseProgress(course, state).assessment, false);
  state.assessments[course.course_id].justification = longText(ASSESSMENT_JUSTIFICATION_MIN_CHARS);
  state.assessments[course.course_id].rubric['2'] = false;
  assert.equal(courseProgress(course, state).assessment, false);
});

test('avaliação final libera o fechamento sem exigir Books ou quizzes', () => {
  const progress = courseProgress(course, completeState());
  assert.deepEqual(progress, { modules: 7, books: 7, total: 7, assessment: true, complete: true });
  const state = completeState();
  state.modules = {};
  state.books = {};
  assert.equal(courseProgress(course, state).complete, true);
});

test('respostas antigas sem evidência escrita permanecem salvas, mas não contam como conclusão', () => {
  const state = completeState();
  state.assessments[course.course_id] = { completed: true };
  assert.equal(courseProgress(course, state).assessment, false);
  assert.equal(state.assessments[course.course_id].completed, true);
});

test('verificação de mínimo ignora espaços externos e rejeita conteúdo em branco', () => {
  assert.equal(hasMinimumText(`  ${longText(BOOK_MIN_CHARS)}  `, BOOK_MIN_CHARS), true);
  assert.equal(hasMinimumText(' '.repeat(BOOK_MIN_CHARS + 1), BOOK_MIN_CHARS), false);
});

test('embaralhamento preserva o índice de origem de cada alternativa', () => {
  const options = ['A', 'B', 'C', 'D'];
  const order = shuffleOptionOrder(options.length, () => 0.75);
  assert.equal(new Set(order).size, options.length);
  assert.deepEqual([...order].sort(), [0, 1, 2, 3]);
  const shuffled = shuffleQuizOptions(options, () => 0.75);
  shuffled.forEach(({ text, originalIndex }) => assert.equal(text, options[originalIndex]));
  assert.equal(new Set(shuffled.map((item) => item.originalIndex)).size, options.length);
});
