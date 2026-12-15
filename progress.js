(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.EUPlusProgress = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function courseProgress(course, state = {}) {
    const modules = Array.isArray(course.modules) ? course.modules : [];
    const courseId = course.course_id;
    const passedModules = modules.filter((module) => state.modules?.[courseId]?.[String(module.number)]?.passed === true).length;
    const savedBookAnswers = state.books?.[courseId];
    const bookAnswers = savedBookAnswers && typeof savedBookAnswers === 'object' ? savedBookAnswers : {};
    const completedBooks = modules.filter((module) => {
      const answer = bookAnswers[String(module.number)];
      return typeof answer === 'string' && answer.trim().length > 0;
    }).length;
    const assessment = state.assessments?.[courseId]?.completed === true;

    return {
      modules: passedModules,
      books: completedBooks,
      total: modules.length,
      assessment,
      complete: modules.length > 0 && passedModules === modules.length && completedBooks === modules.length && assessment,
    };
  }

  return { courseProgress };
});
