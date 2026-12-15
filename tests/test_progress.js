const assert = require('node:assert/strict');
const test = require('node:test');
const { courseProgress } = require('../progress.js');

const course = {
  course_id: 'curso-teste',
  modules: Array.from({ length: 7 }, (_, index) => ({ number: index + 1 })),
};

function completeState() {
  return {
    modules: {
      [course.course_id]: Object.fromEntries(course.modules.map((module) => [String(module.number), { passed: true }])),
    },
    books: {
      [course.course_id]: Object.fromEntries(course.modules.map((module) => [String(module.number), `Resposta ${module.number}`])),
    },
    assessments: { [course.course_id]: { completed: true } },
  };
}

test('curso vazio não libera certificado', () => {
  const progress = courseProgress(course, {});
  assert.equal(progress.complete, false);
  assert.equal(progress.modules, 0);
  assert.equal(progress.books, 0);
  assert.equal(progress.assessment, false);
});

test('testes e mini-prova aprovados não liberam sem as atividades do Book', () => {
  const state = completeState();
  delete state.books;
  const progress = courseProgress(course, state);
  assert.equal(progress.modules, 7);
  assert.equal(progress.books, 0);
  assert.equal(progress.assessment, true);
  assert.equal(progress.complete, false);
});

test('resposta em branco ou só com espaços deixa a atividade do Book pendente', () => {
  const state = completeState();
  state.books[course.course_id]['4'] = '  \n ';
  const progress = courseProgress(course, state);
  assert.equal(progress.books, 6);
  assert.equal(progress.complete, false);
});

test('todos os Books e testes aprovados ainda exigem a mini-prova concluída', () => {
  const state = completeState();
  state.assessments[course.course_id].completed = false;
  const progress = courseProgress(course, state);
  assert.equal(progress.modules, 7);
  assert.equal(progress.books, 7);
  assert.equal(progress.complete, false);
});

test('todos os requisitos concluem o curso e liberam o certificado', () => {
  const progress = courseProgress(course, completeState());
  assert.deepEqual(progress, { modules: 7, books: 7, total: 7, assessment: true, complete: true });
});

test('dados de outro curso não contam para este curso', () => {
  const state = completeState();
  state.modules['outro-curso'] = state.modules[course.course_id];
  state.books['outro-curso'] = state.books[course.course_id];
  state.assessments['outro-curso'] = state.assessments[course.course_id];
  delete state.modules[course.course_id];
  delete state.books[course.course_id];
  delete state.assessments[course.course_id];
  assert.equal(courseProgress(course, state).complete, false);
});
