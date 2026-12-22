(() => {
  'use strict';

  const STORAGE_KEY = 'euplus.empreender.progress.v1';
  const app = document.getElementById('app');
  const saveStatus = document.getElementById('save-status');
  let courses = [];
  let accessMode = 'temporary';
  // Não há serviço de validação ativo comprovado neste ambiente.
  const CERTIFICATE_VALIDATION_ENABLED = false;
  let accountIdentity = null;
  let state = emptyState();
  const BOOK_MIN_CHARS = EUPlusProgress.BOOK_MIN_CHARS;
  const ASSESSMENT_MIN_CHARS = EUPlusProgress.ASSESSMENT_MIN_CHARS;
  const ASSESSMENT_JUSTIFICATION_MIN_CHARS = EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS;
  const TRAIL_WORKLOAD_TEXT = 'Dedicação estimada: 50–60h para toda a trilha (10 cursos e 70 módulos); não há carga horária atribuída por curso.';

  const CONTRIBUTION_MESSAGE = 'Você recebeu aqui conteúdo de qualidade, do tipo que normalmente custaria alto. Nós disponibilizamos para você crescer, com o EU+ ao seu lado, sem colocar preço no valor do seu desenvolvimento. Se a gratidão pelo que aprendeu te move, faça uma contribuição voluntária pelo link. E compartilhe e divulgue nossas trilhas de formação, para que outras pessoas também recebam.';
  const CONTRIBUTION_URL = 'https://www.asaas.com/000/c/sn1pse2obv3fpi7w';

  function emptyState() {
    return { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  }

  const TEMPORARY_SESSION_WARNING = 'Conteúdo aberto. Nesta versão, o andamento, as respostas e os Books ficam somente na memória desta página: não são gravados em localStorage, não sincronizam com servidor e podem desaparecer ao recarregar ou fechar. Também não acompanham troca de navegador, perfil, dispositivo ou navegação privada. Use “Baixar cópia” quando disponível ou imprima/salve em PDF antes de sair.';

  function temporarySessionWarning() {
    return accessMode === 'temporary' ? TEMPORARY_SESSION_WARNING : '';
  }

  function persist(message) {
    recordCompletionDates();
    if (accessMode === 'account') {
      // Progresso de conta só é persistido pelo servidor após consentimento e confirmação.
      // A chave histórica local não é associada a uma identidade verificada: não ler nem gravar nela.
      saveStatus.textContent = message || 'Andamento atualizado apenas neste navegador; sincronização de conta não está disponível.';
    } else {
      saveStatus.textContent = accessMode === 'temporary' ? 'Conteúdo aberto. Nesta versão, o andamento, as respostas e os Books ficam somente na memória desta página: não são gravados em localStorage, não sincronizam com servidor e podem desaparecer ao recarregar ou fechar. Também não acompanham troca de navegador, perfil, dispositivo ou navegação privada. Use “Baixar cópia” quando disponível ou imprima/salve em PDF antes de sair.' : 'Conteúdo aberto. Nesta versão, o andamento, as respostas e os Books ficam somente na memória desta página: não são gravados em localStorage, não sincronizam com servidor e podem desaparecer ao recarregar ou fechar. Também não acompanham troca de navegador, perfil, dispositivo ou navegação privada. Use “Baixar cópia” quando disponível ou imprima/salve em PDF antes de sair.';
    }
    dispatchLearningChange('persist');
  }


  const LEARNING_SECTIONS = ['modules', 'books', 'assessments', 'certificates', 'profile', 'journey'];

  function cloneLearningState(value) { return JSON.parse(JSON.stringify(value)); }
  function isLearningSection(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
  function validateLearningState(snapshot) {
    return snapshot !== null && typeof snapshot === 'object' && !Array.isArray(snapshot)
      && LEARNING_SECTIONS.every((section) => Object.prototype.hasOwnProperty.call(snapshot, section) && isLearningSection(snapshot[section]));
  }
  // Shared/legacy localStorage copies are never attributable to a verified identity.

  function dispatchLearningChange(source, requiresConsent = false) {
    window.dispatchEvent(new CustomEvent('euplus:learning-change', {
      detail: { source, requiresConsent }
    }));
  }

  function getLearningState() {
    return cloneLearningState(state);
  }

  function replaceLearningState(snapshot, isCurrent) {
    if (typeof isCurrent === 'function' && !isCurrent()) return false;
    if (!validateLearningState(snapshot)) return false;
    let nextState;
    try {
      nextState = cloneLearningState(snapshot);
    } catch (error) {
      saveStatus.textContent = 'O navegador não conseguiu restaurar os dados. O estado atual foi preservado.';
      return false;
    }
    if (typeof isCurrent === 'function' && !isCurrent()) return false;
    state = nextState;
    render();
    return true;
  }

  function el(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }

  function link(label, href, className = 'button button-secondary') {
    const a = el('a', className, label);
    a.href = href;
    return a;
  }

  function actionButton(label, className, callback) {
    const button = el('button', className, label);
    button.type = 'button';
    button.addEventListener('click', callback);
    return button;
  }

  async function shareCurrentTrail() {
    const url = `${window.location.origin}${window.location.pathname}`;
    try {
      if (window.navigator.share) {
        await window.navigator.share({ title: document.title, text: CONTRIBUTION_MESSAGE, url });
        return 'Obrigado por compartilhar as trilhas de formação EU+.';
      }
      if (window.navigator.clipboard?.writeText) {
        await window.navigator.clipboard.writeText(url);
        return 'Link da trilha copiado; compartilhe com quem possa se interessar.';
      }
      window.prompt('Copie o link da trilha para compartilhar:', url);
      return 'Link da trilha pronto para copiar.';
    } catch (error) {
      return error?.name === 'AbortError' ? 'Compartilhamento cancelado.' : 'Não foi possível compartilhar agora. Tente copiar o endereço da página.';
    }
  }

  function contributionInvitation() {
    const section = el('section', 'contribution-panel no-print');
    section.setAttribute('aria-label', 'Contribuição voluntária e compartilhamento');
    section.appendChild(el('p', 'contribution-message', CONTRIBUTION_MESSAGE));
    const actions = el('div', 'contribution-actions');
    const contribute = link('Contribuição voluntária', CONTRIBUTION_URL, 'button button-primary');
    const note = el('p', 'contribution-link-note', 'Contribuir é opcional; não é requisito para avançar ou receber o certificado.');
    note.id = 'contribution-link-note';
    contribute.setAttribute('aria-describedby', note.id);
    const status = el('p', 'status-line');
    status.setAttribute('role', 'status');
    const share = actionButton('Compartilhar esta trilha', 'button button-primary', async () => {
      status.textContent = await shareCurrentTrail();
    });
    actions.append(contribute, share);
    section.append(actions, note, status);
    return section;
  }

  function sectionHeading(eyebrow, title, copy) {
    const header = el('div', 'section-head');
    const lead = document.createElement('div');
    lead.append(el('p', 'eyebrow', eyebrow), el('h2', '', title));
    header.appendChild(lead);
    if (copy) header.appendChild(el('p', '', copy));
    return header;
  }

  function courseById(id) {
    return courses.find((course) => course.course_id === id);
  }

  function moduleState(courseId, moduleNumber) {
    return state.modules[courseId]?.[String(moduleNumber)] || {};
  }

  function ensureObject(parent, key, childKey) {
    if (!parent[key] || typeof parent[key] !== 'object') parent[key] = {};
    if (childKey && (!parent[key][childKey] || typeof parent[key][childKey] !== 'object')) parent[key][childKey] = {};
    return childKey ? parent[key][childKey] : parent[key];
  }

  function bookValue(courseId, moduleNumber) {
    return state.books[courseId]?.[String(moduleNumber)] || '';
  }

  function courseProgress(course) {
    return EUPlusProgress.courseProgress(course, state);
  }

  function recordCompletionDates() {
    if (!courses.length) return;
    const certificates = ensureObject(state, 'certificates');
    courses.forEach((course) => {
      if (courseProgress(course).complete && !certificates[course.course_id]?.completedAt) {
        certificates[course.course_id] = { ...certificates[course.course_id], completedAt: new Date().toISOString() };
      }
    });
  }

  function hasLearningActivity(course) {
    return course.modules.some((module) => {
      const savedModule = moduleState(course.course_id, module.number);
      return Object.keys(savedModule).length > 0 || String(bookValue(course.course_id, module.number)).trim().length > 0;
    }) || Boolean(state.assessments[course.course_id]?.text || state.assessments[course.course_id]?.justification || state.assessments[course.course_id]?.completed);
  }

  function nextStepForCourse(course) {
    for (const module of course.modules) {
      if (moduleState(course.course_id, module.number).passed !== true) {
        return { hash: `#curso/${course.course_id}/modulo/${module.number}`, label: `${course.title} · Módulo ${module.number}: ${module.title}` };
      }
    }
    for (const module of course.modules) {
      if (!EUPlusProgress.hasMinimumText(bookValue(course.course_id, module.number), BOOK_MIN_CHARS)) {
        return { hash: `#curso/${course.course_id}/modulo/${module.number}`, label: `${course.title} · completar o registro do Módulo ${module.number}` };
      }
    }
    if (!courseProgress(course).assessment) {
      return { hash: `#prova/${course.course_id}`, label: `${course.title} · mini-prova aplicada` };
    }
    return null;
  }

  function resumeTarget() {
    const activeCourse = courses.find(hasLearningActivity);
    const activeStep = activeCourse && nextStepForCourse(activeCourse);
    if (activeStep) return activeStep;
    const nextCourse = courses.find((course) => !courseProgress(course).complete);
    return nextCourse ? nextStepForCourse(nextCourse) : { hash: '#volume', label: 'Todos os cursos concluídos · abrir o volume final' };
  }

  function recordCompletionDate(course) {
    if (!courseProgress(course).complete) return false;
    const certificates = ensureObject(state, 'certificates');
    if (!certificates[course.course_id] || typeof certificates[course.course_id] !== 'object') certificates[course.course_id] = {};
    if (certificates[course.course_id].completedAt) return false;
    certificates[course.course_id].completedAt = new Date().toISOString();
    return true;
  }

  function progressBar(value, label) {
    const wrapper = el('div', 'progress-wrap');
    const track = el('div', 'progress-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', label);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(value));
    const fill = el('div', 'progress-fill');
    fill.style.width = `${value}%`;
    track.appendChild(fill);
    wrapper.appendChild(track);
    return wrapper;
  }

  function setMain(content) {
    app.replaceChildren(content);
    if (location.hash && location.hash !== '#trilha') app.scrollIntoView({ block: 'start', behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
    app.focus({ preventScroll: true });
  }

  function renderHome() {
    const page = document.createElement('div');
    const hero = el('section', 'hero');
    const inner = el('div', 'hero-inner');
    const heroCopy = document.createElement('div');
    heroCopy.append(
      el('p', 'eyebrow', 'UMA JORNADA EU+ EMPREENDER'),
      el('h1', '', 'Uma ideia por vez. Um projeto em movimento.'),
      el('p', 'hero-intro', 'Uma trilha prática para observar problemas reais, conversar com clientes, testar soluções e construir um pequeno negócio com os recursos que você tem hoje. Aprenda no seu ritmo, aplique no seu projeto e registre suas descobertas nos Books.'),
    );
    const actions = el('div', 'hero-actions');
    if (courses.some(hasLearningActivity)) {
      const target = resumeTarget();
      actions.append(link('Continuar de onde parei →', target.hash, 'button button-primary'), el('span', 'resume-caption', target.label));
    } else {
      actions.append(link('Começar pelo Curso 1 →', `#curso/${courses[0].course_id}`, 'button button-primary'));
    }
    actions.append(actionButton('Ver os 10 cursos', 'button button-dark', () => document.getElementById('lista-cursos')?.scrollIntoView({ behavior: 'smooth' })));
    heroCopy.appendChild(actions);
    const totalPassed = courses.reduce((sum, course) => sum + courseProgress(course).modules, 0);
    const totalModules = courses.reduce((sum, course) => sum + course.modules.length, 0);
    const finishedCourses = courses.filter((course) => courseProgress(course).complete).length;
    const stat = el('aside', 'hero-stat');
    stat.setAttribute('aria-label', 'Resumo da jornada');
    stat.append(el('strong', '', '10'), el('span', '', 'cursos para transformar intenção em prática'), el('small', '', `${finishedCourses} de 10 cursos com requisitos do certificado concluídos · ${totalPassed} de ${totalModules} testes aprovados · ${TRAIL_WORKLOAD_TEXT}`));
    inner.append(heroCopy, stat);
    hero.appendChild(inner);
    page.appendChild(hero);

    const summary = el('section', 'overview-panel');
    const overviewTop = el('div', 'overview-top');
    const totalText = el('strong', '', `${totalPassed} de ${totalModules} testes de módulo aprovados`);
    const percent = totalModules ? Math.round((totalPassed / totalModules) * 100) : 0;
    overviewTop.append(totalText, el('span', '', `${percent}% da trilha`));
    summary.append(overviewTop, progressBar(percent, 'Progresso total dos testes de módulo'), el('p', 'progress-label', 'Cada curso também inclui uma mini-prova aplicada e um certificado próprio.'));
    page.appendChild(summary);

    const content = el('div', 'content-wrap');
    content.id = 'lista-cursos';
    content.appendChild(sectionHeading('O PERCURSO', 'De uma ideia inicial a um plano de crescimento', 'Os cursos avançam do entendimento do problema e do cliente até vendas, operação, finanças e crescimento. Você pode seguir a sequência ou abrir o tema que mais ajuda agora.'));
    const grid = el('div', 'course-grid');
    courses.forEach((course, index) => {
      const progress = courseProgress(course);
      const card = el('article', 'course-card');
      const top = el('div', 'course-card-top');
      top.append(el('span', 'course-number', `CURSO ${String(index + 1).padStart(2, '0')} · ${course.modules.length} MÓDULOS`), el('span', 'pill', progress.complete ? 'Concluído' : `${progress.modules}/${progress.total} testes`));
      card.append(top, el('h3', '', course.title), el('p', '', course.summary));
      const mini = el('div', 'progress-mini');
      const activityStatus = progress.complete ? 'Atividades concluídas. O certificado ainda não está disponível para emissão.' : `${progress.books}/7 atividades do Book · mini-prova ${progress.assessment ? 'concluída' : 'pendente'}`;
      mini.append(progressBar(Math.round(progress.modules / progress.total * 100), `Progresso em ${course.title}`), el('p', 'progress-label', activityStatus));
      card.append(mini, link(progress.complete ? 'Revisar curso' : 'Abrir curso →', `#curso/${course.course_id}`, 'button button-secondary'));
      grid.appendChild(card);
    });
    content.appendChild(grid);

    const steps = el('section', 'learning-steps');
    [['01 · Observe','Encontre um problema real e entenda quem o vive.'],['02 · Teste','Converse, experimente e registre o que a evidência mostra.'],['03 · Construa','Transforme aprendizados em escolhas, rotina e próximos passos.']].forEach(([title, copy]) => {
      const card = el('article', 'step-card');
      card.append(el('strong', '', title), el('p', '', copy));
      steps.appendChild(card);
    });
    content.appendChild(steps);
    page.appendChild(content);
    setMain(page);
  }

  function renderCourse(course) {
    const progress = courseProgress(course);
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `EU+ EMPREENDER · ${course.course_id.replace('curso-', 'CURSO ')}`), el('h1', '', course.title), el('p', '', course.summary), el('p', '', course.objective));
    const meta = el('div', 'course-meta');
    meta.append(el('span', 'pill', '7 módulos'), el('span', 'pill', '1 teste por módulo'), el('span', 'pill', 'Book preenchível'), el('span', 'pill', 'Mini-prova aplicada'));
    heading.appendChild(meta);
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('Abrir o Book do curso', `#book/${course.course_id}`), link(progress.complete ? 'Ver certificado' : 'Requisitos do certificado', `#certificado/${course.course_id}`), link('Voltar à trilha', '#trilha'));
    heading.appendChild(actions);
    page.appendChild(heading);

    const wrap = el('div', 'content-wrap narrow');
    const percent = Math.round(progress.modules / progress.total * 100);
    const summary = el('section', 'panel');
    summary.append(el('div', 'overview-top'), progressBar(percent, `Progresso em ${course.title}`), el('p', 'progress-label', `${progress.modules} de 7 testes aprovados · ${progress.books} de 7 atividades do Book preenchidas · mini-prova ${progress.assessment ? 'concluída' : 'pendente'}`));
    wrap.appendChild(summary);
    wrap.appendChild(sectionHeading('SETE PASSOS', 'Escolha um módulo e coloque a ideia em prática', 'Leia a microaula, experimente a atividade e responda ao teste. Suas anotações ficam no Book deste curso.'));
    const list = el('div', 'module-list');
    course.modules.forEach((module) => {
      const passed = moduleState(course.course_id, module.number).passed;
      const card = el('article', `module-card${passed ? ' is-done' : ''}`);
      card.append(el('span', 'module-index', passed ? '✓' : String(module.number)));
      const info = document.createElement('div');
      info.append(el('h3', '', module.title), el('p', '', module.outcome));
      card.append(info, link(passed ? 'Revisar módulo' : 'Abrir módulo →', `#curso/${course.course_id}/modulo/${module.number}`, 'button button-secondary'));
      list.appendChild(card);
    });
    wrap.appendChild(list);
    const assessment = el('section', 'assessment-card');
    assessment.append(el('p', 'eyebrow', 'FECHAMENTO DO CURSO'), el('h2', '', course.final_assessment.title), el('p', '', course.final_assessment.challenge), el('p', '', 'A mini-prova é uma aplicação do seu projeto: registre uma entrega concreta e faça uma autoavaliação pelos critérios apresentados.'));
    assessment.appendChild(link(progress.assessment ? 'Revisar mini-prova' : 'Fazer mini-prova aplicada →', `#prova/${course.course_id}`, 'button button-secondary'));
    wrap.appendChild(assessment);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderModule(course, module) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `${course.title} · MÓDULO ${module.number} DE 7`), el('h1', '', module.title), el('p', '', module.outcome));
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('← Voltar ao curso', `#curso/${course.course_id}`), link('Abrir Book', `#book/${course.course_id}`));
    heading.appendChild(actions);
    page.appendChild(heading);

    const wrap = el('div', 'content-wrap');
    const layout = el('div', 'module-layout');
    const main = el('article', 'panel lesson-copy');
    main.append(el('p', 'eyebrow', 'MICROAULA'), el('h2', '', 'Uma ideia para levar à prática'));
    module.lesson.split(/\n\s*\n/).filter(Boolean).forEach((paragraph) => main.appendChild(el('p', '', paragraph)));
    const activity = el('section', 'callout');
    activity.append(el('h3', '', 'Experimente agora'), el('p', '', module.activity));
    main.appendChild(activity);
    if (Array.isArray(module.references) && module.references.length) {
      const references = el('section', 'reference-panel');
      references.appendChild(el('h3', '', 'Fontes oficiais para consulta'));
      const referenceList = el('ul', 'reference-list');
      module.references.forEach((reference) => {
        try {
          const url = new URL(reference.url);
          if (url.protocol !== 'https:') return;
          const item = document.createElement('li');
          const anchor = el('a', 'reference-link', reference.label || url.hostname);
          anchor.href = url.href;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          item.appendChild(anchor);
          if (reference.description) item.appendChild(el('p', 'field-help', reference.description));
          referenceList.appendChild(item);
        } catch (error) {
          return;
        }
      });
      if (referenceList.childElementCount) references.appendChild(referenceList);
      if (referenceList.childElementCount) main.appendChild(references);
    }
    const bookLabel = el('label', 'field-label', 'Registre no Book deste curso');
    const bookHelp = el('p', 'field-help', `${temporarySessionWarning()}${temporarySessionWarning() ? ' ' : ''}Para contar como atividade concluída, registre ao menos ${BOOK_MIN_CHARS} caracteres; você pode editar depois e imprimir ou salvar o Book em PDF.`);
    const bookArea = el('textarea', 'text-area');
    bookArea.id = 'book-answer';
    bookArea.value = bookValue(course.course_id, module.number);
    bookArea.minLength = BOOK_MIN_CHARS;
    bookLabel.htmlFor = bookArea.id;
    const bookCount = el('p', 'char-count');
    bookCount.setAttribute('role', 'status');
    bookCount.setAttribute('aria-live', 'polite');
    const updateBookCount = () => {
      const length = bookArea.value.trim().length;
      bookCount.textContent = `${length} de ${BOOK_MIN_CHARS} caracteres mínimos`;
      bookCount.className = length >= BOOK_MIN_CHARS ? 'char-count is-valid' : 'char-count';
    };
    updateBookCount();
    main.append(bookLabel, el('p', 'book-prompt', module.book_prompt), bookArea, bookCount, bookHelp);
    bookArea.addEventListener('input', () => {
      const book = ensureObject(state, 'books');
      ensureObject(book, course.course_id)[String(module.number)] = bookArea.value;
      updateBookCount();
      persist();
    });

    const side = el('aside', 'panel');
    side.append(el('p', 'eyebrow', 'TESTE DO MÓDULO'), el('h2', '', 'Confira seu entendimento'));
    const form = document.createElement('form');
    const quizId = `quiz-${course.course_id}-${module.number}`;
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'quiz-options';
    const legend = el('legend', '', module.quiz.question);
    fieldset.appendChild(legend);
    const saved = moduleState(course.course_id, module.number);
    const pendingNotice = el('p', 'status-line pending-test-notice', 'Teste do módulo pendente. Você pode avançar sem concluí-lo; os testes dos módulos são exigidos apenas para elegibilidade ao certificado.');
    pendingNotice.setAttribute('role', 'note');
    pendingNotice.hidden = saved.passed === true;
    const quizOrder = EUPlusProgress.isValidOptionOrder(saved.order, module.quiz.options.length)
      ? saved.order
      : EUPlusProgress.shuffleOptionOrder(module.quiz.options.length);
    quizOrder.forEach((optionIndex) => {
      const option = module.quiz.options[optionIndex];
      const label = el('label', 'quiz-option');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = quizId;
      input.value = String(optionIndex);
      input.checked = Number(saved.selected) === optionIndex;
      label.append(input, el('span', '', option));
      fieldset.appendChild(label);
    });
    const feedback = el('p', 'status-line');
    feedback.setAttribute('role', 'status');
    const priorFeedback = () => {
      if (saved.passed) {
        feedback.className = 'feedback';
        feedback.textContent = `Teste aprovado. ${module.quiz.explanation}`;
      } else if (saved.selected !== undefined && saved.selected !== null) {
        feedback.className = 'feedback error';
        feedback.textContent = `Resposta registrada. ${module.quiz.explanation} Revise a microaula e tente novamente.`;
      }
    };
    priorFeedback();
    form.append(fieldset, actionButton('Conferir resposta', 'button', () => {}), feedback);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const checked = form.querySelector('input[type="radio"]:checked');
      if (!checked) {
        feedback.className = 'status-line';
        feedback.textContent = 'Escolha uma opção para conferir.';
        return;
      }
      const selected = Number(checked.value);
      const progress = ensureObject(state, 'modules');
      const courseModules = ensureObject(progress, course.course_id);
      const old = courseModules[String(module.number)] || {};
      const correct = selected === module.quiz.answer_index;
      courseModules[String(module.number)] = { ...old, order: quizOrder, selected, passed: old.passed === true || correct };
      const passed = courseModules[String(module.number)].passed;
      persist(correct ? 'Teste aprovado e progresso atualizado neste navegador.' : 'Resposta registrada. Revise e tente novamente.');
      feedback.className = correct ? 'feedback' : 'feedback error';
      feedback.textContent = correct ? `Resposta adequada. ${module.quiz.explanation}` : `Ainda não. ${module.quiz.explanation} Revise a microaula e tente outra opção.`;
      const index = side.querySelector('.module-status');
      if (index) index.textContent = passed ? 'Módulo concluído' : 'Teste pendente';
      if (correct) pendingNotice.hidden = true;
      if (correct) checked.focus();
    });
    const submit = form.querySelector('button');
    submit.type = 'submit';
    side.appendChild(form);
    const moduleStatus = el('p', 'module-status status-line', saved.passed ? 'Módulo concluído' : 'Teste pendente');
    side.appendChild(moduleStatus);
    layout.append(main, side);
    wrap.appendChild(layout);
    wrap.appendChild(pendingNotice);

    const nav = el('div', 'actions-row no-print');
    const prev = course.modules.find((item) => item.number === module.number - 1);
    const next = course.modules.find((item) => item.number === module.number + 1);
    if (prev) nav.appendChild(link('← Módulo anterior', `#curso/${course.course_id}/modulo/${prev.number}`));
    if (next) nav.appendChild(link('Próximo módulo →', `#curso/${course.course_id}/modulo/${next.number}`));
    else nav.appendChild(link('Mini-prova aplicada →', `#prova/${course.course_id}`));
    wrap.appendChild(nav);
    page.appendChild(wrap);
    setMain(page);
  }

  function profileField(labelText, key, placeholder = '') {
    const label = el('label', 'field-label', labelText);
    const input = el('input', 'text-input');
    input.type = 'text';
    input.value = state.profile[key] || '';
    input.placeholder = placeholder;
    input.addEventListener('input', () => {
      state.profile[key] = input.value;
      persist();
    });
    label.htmlFor = `profile-${key}`;
    input.id = `profile-${key}`;
    const group = document.createElement('div');
    group.append(label, input);
    return group;
  }

  function textAreaField(labelText, value, placeholder, onInput, id, minimum = 0) {
    const group = document.createElement('div');
    const label = el('label', 'field-label', labelText);
    const area = el('textarea', 'text-area');
    area.id = id;
    area.value = value || '';
    if (placeholder) area.placeholder = placeholder;
    if (minimum > 0) area.minLength = minimum;
    label.htmlFor = id;
    if (minimum > 0) {
      const count = el('p', 'char-count');
      count.setAttribute('role', 'status');
      count.setAttribute('aria-live', 'polite');
      const updateCount = () => {
        const length = area.value.trim().length;
        count.textContent = `${length} de ${minimum} caracteres mínimos`;
        count.className = length >= minimum ? 'char-count is-valid' : 'char-count';
      };
      updateCount();
      area.addEventListener('input', () => { updateCount(); onInput(area.value); });
      group.append(label, area, count, el('p', 'field-help', `Registre uma resposta própria com pelo menos ${minimum} caracteres para concluir esta atividade.`));
    } else {
      area.addEventListener('input', () => onInput(area.value));
      group.append(label, area);
    }
    return group;
  }

  function renderBook(course) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.classList.add('no-print');
    const bookIntro = temporarySessionWarning();
    heading.append(el('p', 'eyebrow', `EU+ EMPREENDER · BOOK DO CURSO`), el('h1', '', course.title), el('p', '', `Este caderno reúne suas respostas dos sete módulos.${bookIntro ? ` ${bookIntro}` : ''}`));
    const actions = el('div', 'heading-actions no-print');
    actions.append(actionButton('Imprimir / salvar em PDF', 'button button-primary', () => window.print()), link('Voltar ao curso', `#curso/${course.course_id}`));
    heading.appendChild(actions);
    page.appendChild(heading);

    const wrap = el('div', 'content-wrap narrow');
    const cover = el('section', 'book-cover print-document');
    cover.append(el('p', 'eyebrow', 'CADERNO DE TRABALHO'), el('h2', '', `Book · ${course.title}`), el('p', '', 'Preencha em etapas. Não é necessário ter todas as respostas hoje: registre o que sabe, o que está supondo e o que ainda precisa descobrir.'));
    const coverGrid = el('div', 'book-cover-grid');
    const nameGroup = profileField('Nome (opcional)', 'name', 'Como gostaria de identificar este caderno');
    const projectGroup = profileField('Projeto / negócio (opcional)', 'project', 'Nome provisório também vale');
    coverGrid.append(nameGroup, projectGroup);
    cover.appendChild(coverGrid);
    wrap.appendChild(cover);
    course.modules.forEach((module) => {
      const section = el('section', 'book-module print-document');
      section.append(el('p', 'eyebrow', `MÓDULO ${String(module.number).padStart(2, '0')}`), el('h3', '', module.title), el('p', 'book-prompt', module.book_prompt));
      const label = el('label', 'field-label', 'Minha resposta / registro');
      const area = el('textarea', 'text-area');
      area.id = `book-${course.course_id}-${module.number}`;
      area.value = bookValue(course.course_id, module.number);
      area.minLength = BOOK_MIN_CHARS;
      label.htmlFor = area.id;
      const count = el('p', 'char-count');
      count.setAttribute('role', 'status');
      count.setAttribute('aria-live', 'polite');
      const updateCount = () => {
        const length = area.value.trim().length;
        count.textContent = `${length} de ${BOOK_MIN_CHARS} caracteres mínimos`;
        count.className = length >= BOOK_MIN_CHARS ? 'char-count is-valid' : 'char-count';
      };
      updateCount();
      area.addEventListener('input', () => {
        ensureObject(state, 'books', course.course_id)[String(module.number)] = area.value;
        updateCount();
        persist();
      });
      section.append(label, area, count, el('p', 'field-help', `A atividade conta como concluída a partir de ${BOOK_MIN_CHARS} caracteres.`));
      wrap.appendChild(section);
    });
    const closing = el('section', 'book-module print-document');
    closing.append(el('p', 'eyebrow', 'SÍNTESE DO CURSO'), el('h3', '', 'O que mudou no meu entendimento?'));
    closing.appendChild(textAreaField('O que aprendi, o que continua incerto e qual será meu próximo passo?', state.journey[course.course_id] || '', 'Registre sua síntese e uma ação que pretende experimentar.', (value) => { state.journey[course.course_id] = value; persist(); }, `journey-${course.course_id}`));
    wrap.appendChild(closing);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderAssessment(course) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `EU+ EMPREENDER · MINI-PROVA APLICADA`), el('h1', '', course.final_assessment.title), el('p', '', course.final_assessment.challenge), el('p', '', `Entregável: ${course.final_assessment.deliverable}`));
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('← Voltar ao curso', `#curso/${course.course_id}`), link('Abrir Book', `#book/${course.course_id}`));
    heading.appendChild(actions);
    page.appendChild(heading);
    const wrap = el('div', 'content-wrap narrow');
    const panel = el('section', 'assessment-card');
    panel.append(el('p', 'eyebrow', 'APLIQUE AO SEU PROJETO'), el('h2', '', 'Prepare uma entrega pequena e concreta'), el('p', '', 'Use o projeto em que está trabalhando. A mini-prova é uma atividade de aprendizagem e autoavaliação, não uma nota externa.'));
    const saved = state.assessments[course.course_id] || {};
    const status = el('p', 'status-line');
    status.setAttribute('role', 'status');
    let finish;
    const updateDraft = (field, value) => {
      const assessments = ensureObject(state, 'assessments');
      assessments[course.course_id] = { ...assessments[course.course_id], [field]: value, completed: false };
      persist();
      status.textContent = 'Mini-prova alterada. Revise a entrega, a justificativa e os critérios antes de concluir novamente.';
      if (finish) finish.textContent = 'Concluir mini-prova';
    };
    panel.appendChild(textAreaField('Sua entrega', saved.text || '', 'Descreva o artefato, a decisão, o teste ou o plano que produziu. Inclua contexto suficiente para você retomar depois.', (value) => {
      updateDraft('text', value);
    }, `assessment-${course.course_id}`, ASSESSMENT_MIN_CHARS));
    panel.appendChild(textAreaField('Justificativa: como as evidências e os critérios sustentam sua decisão?', saved.justification || '', 'Explique o que observou, o que ainda é incerto e por que escolheu esse próximo passo.', (value) => {
      updateDraft('justification', value);
    }, `assessment-justification-${course.course_id}`, ASSESSMENT_JUSTIFICATION_MIN_CHARS));
    panel.appendChild(el('h3', '', 'Revise sua entrega'));
    panel.appendChild(el('p', '', 'Marque os critérios que sua entrega atende. Você pode voltar, editar e revisar a mini-prova.'));
    const rubric = el('div', 'rubric');
    course.final_assessment.rubric.forEach((criterion, index) => {
      const label = el('label', '');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = Boolean(saved.rubric?.[String(index)]);
      input.addEventListener('change', () => {
        const assessment = ensureObject(state, 'assessments');
        if (!assessment[course.course_id]) assessment[course.course_id] = { text: '', rubric: {}, completed: false };
        if (!assessment[course.course_id].rubric) assessment[course.course_id].rubric = {};
        assessment[course.course_id].rubric[String(index)] = input.checked;
        assessment[course.course_id].completed = false;
        persist();
        status.textContent = 'Critérios alterados. Revise a entrega e conclua a mini-prova novamente.';
        if (finish) finish.textContent = 'Concluir mini-prova';
      });
      label.append(input, el('span', '', criterion));
      rubric.appendChild(label);
    });
    panel.appendChild(rubric);
    const assessmentComplete = courseProgress(course).assessment;
    status.textContent = assessmentComplete
      ? 'Mini-prova concluída com entrega, justificativa e critérios registrados.'
      : `Para concluir, registre uma entrega com pelo menos ${ASSESSMENT_MIN_CHARS} caracteres, uma justificativa com ${ASSESSMENT_JUSTIFICATION_MIN_CHARS} caracteres e marque os critérios atendidos.`;
    finish = actionButton(assessmentComplete ? 'Atualizar conclusão' : 'Concluir mini-prova', 'button button-primary', () => {
      const text = panel.querySelector(`#assessment-${course.course_id}`).value.trim();
      const justification = panel.querySelector(`#assessment-justification-${course.course_id}`).value.trim();
      const checks = Array.from(rubric.querySelectorAll('input[type="checkbox"]'));
      if (!EUPlusProgress.hasMinimumText(text, ASSESSMENT_MIN_CHARS)) { status.textContent = `Escreva uma entrega própria com pelo menos ${ASSESSMENT_MIN_CHARS} caracteres.`; panel.querySelector(`#assessment-${course.course_id}`).focus(); return; }
      if (!EUPlusProgress.hasMinimumText(justification, ASSESSMENT_JUSTIFICATION_MIN_CHARS)) { status.textContent = `Escreva uma justificativa própria com pelo menos ${ASSESSMENT_JUSTIFICATION_MIN_CHARS} caracteres.`; panel.querySelector(`#assessment-justification-${course.course_id}`).focus(); return; }
      if (checks.some((input) => !input.checked)) { status.textContent = 'Revise os critérios e marque os que sua entrega atende antes de concluir.'; return; }
      const assessment = ensureObject(state, 'assessments');
      assessment[course.course_id] = { ...assessment[course.course_id], text, justification, completed: true };
      persist('Mini-prova concluída e salva neste navegador.');
      status.textContent = 'Mini-prova concluída. Para liberar o certificado, aprove os sete testes e complete os sete registros do Book.';
      renderAssessment(course);
    });
    panel.append(status, finish);
    const certificate = link('Ver requisitos do certificado →', `#certificado/${course.course_id}`, 'button button-secondary');
    const actionsRow = el('div', 'actions-row no-print');
    actionsRow.appendChild(certificate);
    panel.appendChild(actionsRow);
    if (courseProgress(course).assessment) {
      const invitation = contributionInvitation();
      panel.appendChild(invitation);
      const hideInvitation = () => {
        invitation.remove();
        panel.removeEventListener('input', hideInvitation);
        panel.removeEventListener('change', hideInvitation);
      };
      panel.addEventListener('input', hideInvitation);
      panel.addEventListener('change', hideInvitation);
    }
    wrap.appendChild(panel);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderCertificate(course) {
    const page = document.createElement('div');
    const wrap = el('div', 'certificate-wrap');
    recordCompletionDates();
    const progress = courseProgress(course);
    const heading = el('div', 'no-print');
    heading.append(el('p', 'eyebrow', 'EU+ EMPREENDER · RECONHECIMENTO'), el('h1', '', 'Registro de conclusão de aprendizagem'), el('p', '', `Os requisitos de aprendizagem de ${course.title} continuam visíveis. A emissão só será liberada quando o serviço de validação estiver ativo e puder gerar um código verificável.`));
    const req = el('section', 'panel');
    req.append(el('h2', '', 'Requisitos'), el('p', '', `${progress.modules} de 7 testes de módulo aprovados.`), el('p', '', `${progress.books} de 7 registros do Book com pelo menos ${BOOK_MIN_CHARS} caracteres.`), el('p', '', `Mini-prova escrita: ${progress.assessment ? 'concluída' : `pendente (entrega ${ASSESSMENT_MIN_CHARS}+ caracteres, justificativa ${ASSESSMENT_JUSTIFICATION_MIN_CHARS}+ caracteres e critérios marcados)`}.`));
    const status = el('p', progress.complete ? 'feedback' : 'feedback error', progress.complete ? (CERTIFICATE_VALIDATION_ENABLED ? 'Requisitos concluídos nesta trilha. Informe o nome para solicitar o certificado.' : 'Requisitos concluídos, mas a emissão está bloqueada: o serviço de validação precisa ser ativado.') : 'Continue pelo curso: complete os testes, os registros escritos do Book e a mini-prova aplicada.');
    req.appendChild(status);
    wrap.append(heading, req);
    if (progress.complete) {
      const form = el('section', 'panel no-print');
      const consentLabel = el('label', 'consent-check');
      const consent = document.createElement('input');
      consent.type = 'checkbox';
      consent.required = true;
      consentLabel.append(consent, el('span', '', 'Li e concordo com a emissão e o registro permanente dos dados mínimos do certificado, quando o serviço de validação estiver ativo.'));
      const label = el('label', 'field-label', 'Nome para o certificado');
      label.htmlFor = `certificate-name-${course.course_id}`;
      const input = el('input', 'text-input');
      input.id = label.htmlFor;
      input.type = 'text';
      input.autocomplete = 'name';
      input.value = state.certificates[course.course_id]?.name || '';
      const certStatus = el('p', 'status-line');
      const paper = el('section', 'certificate-paper print-document hidden');
      paper.setAttribute('aria-label', `Certificado EU+ Empreender: ${course.title}`);
      const print = actionButton('Imprimir / salvar em PDF', 'button button-secondary', () => window.print());
      print.classList.add('hidden');
      function updatePaper(certificate) {
        const completedAt = certificate.completedAt || new Date().toISOString();
        const signatures = el('div', 'certificate-signatures');
        const signature = el('div', 'certificate-signature');
        const signatureImage = document.createElement('img');
        signatureImage.className = 'certificate-signature-image';
        signatureImage.src = 'assets/bruno-vieira-signature.png';
        signatureImage.alt = 'Assinatura de Bruno Vieira';
        signature.append(signatureImage, el('div', 'signature-line'), el('strong', '', 'Bruno Vieira'), el('span', '', 'Administrador · CRA-ES 28692 · registro em 22/09/2020'));
        signatures.appendChild(signature);
        const watermark = el('div', 'certificate-watermark');
        watermark.setAttribute('aria-hidden', 'true');
        const wordmark = el('span', 'watermark-eu', 'EU');
        wordmark.appendChild(el('sup', 'watermark-plus', '+'));
        watermark.appendChild(wordmark);
        paper.replaceChildren(
          watermark,
          el('div', 'certificate-mark', 'EU+'),
          el('p', 'certificate-title', 'Registro de conclusão · trilha de formação'),
          el('h1', '', 'Certificado de Formação Empreendedora'),
          el('p', 'certificate-track', 'Trilha de formação: EU+ Empreender'),
          el('p', 'certificate-note', 'Este certificado registra a conclusão, por'),
          el('p', 'certificate-name', certificate.name),
          el('p', 'certificate-note', 'das atividades formativas do curso'),
          el('p', 'certificate-course', course.title),
          el('p', 'certificate-workload', 'A carga horária é estimada para a trilha inteira; não há carga atribuída por curso.'),
          el('p', 'certificate-date', `Data de conclusão registrada: ${new Date(completedAt).toLocaleDateString('pt-BR')}`),
          signatures,
          el('div', 'certificate-verification-reservation', 'Código de verificação: reservado para geração pelo Apps Script · Página de validação: URL do Apps Script pendente.'),
          el('p', 'certificate-legal', 'Certificado emitido nos termos do art. 42 da Lei nº 9.394/1996 (LDB).'),
          el('p', 'certificate-footnote', 'Registro de conclusão das atividades de aprendizagem. Não equivale a diploma ou credencial acadêmica oficial, não implica credenciamento pelo MEC e não habilita ao exercício profissional.')
        );
        paper.nextElementSibling?.classList.contains('certificate-learning') && paper.nextElementSibling.remove();
        const learning = el('section', 'certificate-learning print-document');
        learning.append(el('h2', '', 'Registro de aprendizagem · 7 módulos'), el('p', 'learning-intro', 'Resultados de aprendizagem registrados a partir dos módulos reais deste curso:'));
        const list = el('ol', 'certificate-learning-list');
        course.modules.forEach((module) => {
          const item = el('li', 'certificate-learning-item');
          item.append(el('strong', '', `${module.number}. ${module.title}`), el('span', '', module.outcome));
          list.appendChild(item);
        });
        learning.appendChild(list);
        learning.appendChild(el('p', 'learning-contribution-message', CONTRIBUTION_MESSAGE));
        const learningActions = el('div', 'contribution-actions');
        const learningContribute = link('Contribuição voluntária', CONTRIBUTION_URL, 'button button-primary');
        learningActions.append(learningContribute, actionButton('Compartilhar esta trilha', 'button button-primary', () => shareCurrentTrail()));
        learning.append(learningActions, el('p', 'contribution-link-note', 'Contribuir é opcional; não é requisito para avançar ou receber o certificado.'));
        paper.after(learning);
      }
      const show = actionButton('Solicitar certificado', 'button button-primary', () => {
        if (!consent.checked) { certStatus.textContent = 'Marque o consentimento explícito para solicitar o certificado.'; consent.focus(); return; }
        if (!CERTIFICATE_VALIDATION_ENABLED) { certStatus.textContent = 'A emissão está bloqueada porque o serviço de validação precisa ser ativado.'; return; }
        const name = input.value.trim();
        if (name.length < 3) { certStatus.textContent = 'Informe um nome com pelo menos 3 caracteres.'; input.focus(); return; }
        recordCompletionDates();
        const current = state.certificates[course.course_id] || {};
        const certificate = { ...current, name, completedAt: current.completedAt || new Date().toISOString(), prepared: true, preparedAt: new Date().toISOString() };
        state.certificates[course.course_id] = certificate;
        persist('Registro de conclusão preparado neste navegador.');
        updatePaper(certificate);
        paper.classList.remove('hidden');
        print.classList.remove('hidden');
        certStatus.textContent = 'Registro preparado. Use “Imprimir / salvar em PDF” para guardar uma cópia.';
      });
      input.addEventListener('input', () => {
        const current = state.certificates[course.course_id] || {};
        state.certificates[course.course_id] = { ...current, name: input.value, prepared: false };
        paper.classList.add('hidden');
        print.classList.add('hidden');
        certStatus.textContent = 'O nome foi alterado. Prepare novamente o registro atualizado.';
        persist();
      });
      form.append(consentLabel, label, input, el('p', 'field-help', `O cadastro é opcional para estudar, mas necessário para solicitar o certificado; o recurso de cadastro e validação ainda não está disponível. O nome fica somente neste navegador. ${TRAIL_WORKLOAD_TEXT}`), el('div', 'actions-row no-print'));
        form.querySelector('.actions-row').append(show, print);
        form.appendChild(certStatus);
        wrap.append(form, paper);
        const savedCertificate = state.certificates[course.course_id];
        if (CERTIFICATE_VALIDATION_ENABLED && savedCertificate?.prepared && savedCertificate.name) {
          updatePaper(savedCertificate);
          paper.classList.remove('hidden');
          print.classList.remove('hidden');
        certStatus.textContent = 'Registro preparado. Você pode imprimir ou salvar em PDF.';
      }
    }
    const nav = el('div', 'actions-row no-print');
    nav.append(link('Voltar ao curso', `#curso/${course.course_id}`), link('Voltar à trilha', '#trilha'));
    wrap.appendChild(nav);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderVolume() {
    const missingCourses = courses.filter((course) => !course.modulesLoaded);
    if (missingCourses.length) {
      renderVolumeLoading();
      if (!volumeLoadingPromise) {
        volumeLoadingPromise = Promise.all(missingCourses.map((course) => loadCourseModules(course)))
          .then(() => { if (location.hash.startsWith('#volume')) render(); })
          .catch((error) => { if (location.hash.startsWith('#volume')) renderVolumeLoading(error.message); })
          .finally(() => { volumeLoadingPromise = null; });
      }
      return;
    }
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', 'EU+ EMPREENDER · VOLUME FINAL'), el('h1', '', 'Minha jornada empreendedora'), el('p', '', 'Os dez Books reunidos em um volume só. As respostas são puxadas dos Books de cada curso; acrescente uma síntese final para registrar como sua ideia e suas escolhas evoluíram.'));
    const actions = el('div', 'heading-actions no-print');
    actions.append(actionButton('Imprimir / salvar volume em PDF', 'button button-primary', () => window.print()), link('Voltar à trilha', '#trilha'));
    heading.appendChild(actions);
    page.appendChild(heading);
    const wrap = el('div', 'content-wrap');
    const cover = el('section', 'book-cover print-document');
    cover.append(el('p', 'eyebrow', 'EU+ EMPREENDER'), el('h2', '', 'Volume da jornada'), el('p', '', 'Um registro de perguntas, evidências, experiências e decisões reunido ao longo dos dez cursos.'));
    const grid = el('div', 'book-cover-grid');
    grid.append(profileField('Nome (opcional)', 'name', 'Como gostaria de identificar seu volume'), profileField('Projeto / negócio', 'project', 'Nome provisório também vale'));
    cover.appendChild(grid);
    wrap.appendChild(cover);
    courses.forEach((course, index) => {
      const chapter = el('section', 'volume-chapter print-document');
      chapter.append(el('p', 'eyebrow', `CURSO ${String(index + 1).padStart(2, '0')}`), el('h2', '', course.title), el('p', '', course.summary));
      course.modules.forEach((module) => {
        const entry = el('div', 'book-module');
        entry.append(el('h3', '', `M${module.number} · ${module.title}`), el('p', 'book-prompt', module.book_prompt), el('p', '', bookValue(course.course_id, module.number) || 'Resposta ainda não registrada.'));
        chapter.appendChild(entry);
      });
      const synthesisLabel = el('label', 'field-label', 'Síntese deste curso');
      const synthesisArea = el('textarea', 'text-area');
      synthesisArea.id = `synthesis-${course.course_id}`;
      synthesisArea.value = state.journey[course.course_id] || '';
      synthesisLabel.htmlFor = synthesisArea.id;
      synthesisArea.addEventListener('input', () => { state.journey[course.course_id] = synthesisArea.value; persist(); });
      chapter.append(synthesisLabel, synthesisArea);
      wrap.appendChild(chapter);
    });
    const final = el('section', 'volume-chapter print-document');
    final.append(el('p', 'eyebrow', 'SÍNTESE DA JORNADA'), el('h2', '', 'O que vou levar para os próximos 90 dias?'));
    const prompts = [
      ['A ideia e o público que escolhi', 'journeyIdea'],
      ['As evidências mais importantes que reuni', 'journeyEvidence'],
      ['O que mudei de opinião — e por quê', 'journeyLearning'],
      ['Três próximos passos, com datas ou sinais de conclusão', 'journeyNext']
    ];
    prompts.forEach(([label, key]) => final.appendChild(textAreaField(label, state.journey[key] || '', 'Escreva sua síntese.', (value) => { state.journey[key] = value; persist(); }, `journey-${key}`)));
    wrap.appendChild(final);
    page.appendChild(wrap);
    setMain(page);
  }

  function renderNotFound() {
    const page = el('section', 'loading-panel');
    page.append(el('p', 'eyebrow', 'EU+ EMPREENDER'), el('h1', '', 'Página não encontrada'), el('p', '', 'Esse endereço não corresponde a uma página desta trilha.'), link('Voltar ao catálogo de cursos', '#trilha', 'button button-primary'));
    setMain(page);
  }

  function activeCourseContentRoute(courseId) {
    const parts = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
    return parts[1] === courseId && ['curso', 'book', 'prova', 'certificado'].includes(parts[0]);
  }

  function renderCourseContentLoading(course, error) {
    const page = el('section', 'loading-panel');
    const failed = Boolean(error);
    const loaded = Number(course.modulesLoadedCount) || 0;
    page.append(
      el('p', 'eyebrow', 'EU+ EMPREENDER'),
      el('h1', '', failed ? 'Não foi possível carregar o curso' : `Preparando ${course.title}`),
      Object.assign(el('p', '', failed ? `${error} Verifique sua conexão e tente novamente.` : `Acesso liberado. ${loaded} de ${course.module_files.length} módulos prontos.`), { id: 'course-loading-status' })
    );
    page.querySelector('#course-loading-status').setAttribute('role', 'status');
    page.querySelector('#course-loading-status').setAttribute('aria-live', 'polite');
    if (failed) page.appendChild(actionButton('Tentar novamente', 'button button-primary', () => {
      course.moduleLoadError = '';
      ensureCourseContent(course);
    }));
    page.appendChild(link('Voltar à trilha', '#trilha'));
    setMain(page);
  }

  function renderVolumeLoading(error) {
    const page = el('section', 'loading-panel');
    const total = courses.reduce((sum, course) => sum + (course.module_files?.length || 0), 0);
    const loaded = courses.reduce((sum, course) => sum + (course.modulesLoaded ? course.module_files.length : Number(course.modulesLoadedCount) || 0), 0);
    page.append(
      el('p', 'eyebrow', 'EU+ EMPREENDER · VOLUME FINAL'),
      el('h1', '', error ? 'Não foi possível carregar o volume' : 'Preparando seu volume'),
      Object.assign(el('p', '', error ? `${error} Verifique sua conexão e tente novamente.` : `Acesso liberado. ${loaded} de ${total} módulos prontos.`), { id: 'volume-loading-status' })
    );
    page.querySelector('#volume-loading-status').setAttribute('role', 'status');
    page.querySelector('#volume-loading-status').setAttribute('aria-live', 'polite');
    if (error) page.appendChild(actionButton('Tentar novamente', 'button button-primary', () => {
      courses.forEach((course) => { course.moduleLoadError = ''; });
      render();
    }));
    page.appendChild(link('Voltar à trilha', '#trilha'));
    setMain(page);
  }

  function updateLoadingProgress(course) {
    if (course.moduleLoadError) return;
    if (activeCourseContentRoute(course.course_id)) {
      const status = document.getElementById('course-loading-status');
      if (status) status.textContent = `Acesso liberado. ${course.modulesLoadedCount} de ${course.module_files.length} módulos prontos.`;
      return;
    }
    if (location.hash.startsWith('#volume') && !courses.some((item) => item.moduleLoadError)) {
      const status = document.getElementById('volume-loading-status');
      if (status) {
        const total = courses.reduce((sum, item) => sum + (item.module_files?.length || 0), 0);
        const loaded = courses.reduce((sum, item) => sum + (item.modulesLoaded ? item.module_files.length : Number(item.modulesLoadedCount) || 0), 0);
        status.textContent = `Acesso liberado. ${loaded} de ${total} módulos prontos.`;
      }
    }
  }

  function ensureCourseContent(course) {
    renderCourseContentLoading(course, course.moduleLoadError);
    if (course.modulesPromise) return;
    loadCourseModules(course)
      .then(() => { if (activeCourseContentRoute(course.course_id)) render(); })
      .catch((error) => { if (activeCourseContentRoute(course.course_id)) renderCourseContentLoading(course, error.message); });
  }

  function render() {
    if (!courses.length) {
      const page = el('section', 'loading-panel');
      page.append(el('p', 'eyebrow', 'EU+'), el('h1', '', 'Acesso liberado'), el('p', '', 'Carregando o catálogo. Os módulos completos serão carregados ao abrir cada curso.'));
      setMain(page);
      return;
    }
    document.querySelectorAll('[data-nav]').forEach((item) => {
      const current = item.dataset.nav === (location.hash.startsWith('#volume') ? 'volume' : 'trilha');
      if (current) item.setAttribute('aria-current', 'page'); else item.removeAttribute('aria-current');
    });
    const parts = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
    if (parts[0] === 'volume') { renderVolume(); return; }
    if (parts[1] && ['curso', 'book', 'prova', 'certificado'].includes(parts[0])) {
      const course = courseById(parts[1]);
      if (course && !course.modulesLoaded) { ensureCourseContent(course); return; }
    }
    if (parts[0] === 'curso' && parts[1]) {
      const course = courseById(parts[1]);
      if (!course) { renderNotFound(); return; }
      if (parts[2] === 'modulo' && parts[3]) {
        const module = course.modules.find((item) => item.number === Number(parts[3]));
        if (module) { renderModule(course, module); return; }
        renderNotFound();
        return;
      }
      renderCourse(course);
      return;
    }
    if (parts[0] === 'book' && parts[1]) {
      const course = courseById(parts[1]);
      if (course) { renderBook(course); return; }
    }
    if (parts[0] === 'prova' && parts[1]) {
      const course = courseById(parts[1]);
      if (course) { renderAssessment(course); return; }
    }
    if (parts[0] === 'certificado' && parts[1]) {
      const course = courseById(parts[1]);
      if (course) { renderCertificate(course); return; }
    }
    if (!location.hash || parts[0] === '' || parts[0] === 'trilha') renderHome();
    else renderNotFound();
  }

  const exportButton = document.getElementById('export-backup');
  const clearButton = document.getElementById('clear-data');
  function clearLearningState(reason) {
    state = emptyState();
    if (reason) saveStatus.textContent = reason;
    render();
    dispatchLearningChange('identity-clear', true);
    return true;
  }
  function updateAccountControls() {
    exportButton.hidden = false;
    clearButton.hidden = false;
    saveStatus.textContent = accessMode === 'account' ? 'Cadastro e salvamento em conta ainda não estão disponíveis ou comprovados; o andamento fica neste navegador.' : TEMPORARY_SESSION_WARNING;
  }
  exportButton.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), app: 'EU+ Empreender', state }, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'euplus-empreender-meu-progresso.json';
    a.click();
    URL.revokeObjectURL(url);
    saveStatus.textContent = 'Cópia do progresso baixada para este dispositivo.';
  });

  clearButton.addEventListener('click', () => {
    if (!window.confirm('Apagar o andamento desta sessão? Isso não apaga os dados da sua conta EU+ nem cópias legadas deste navegador.')) return;
    // O estado de conta não é mantido em localStorage; apenas descarte a sessão em memória.
    clearLearningState('Seus dados locais foram apagados.');
    dispatchLearningChange('clear-data', true);
  });

  window.addEventListener('hashchange', () => {
    if (saveStatus.textContent.includes('Teste aprovado')) saveStatus.textContent = accessMode === 'account' ? 'Cadastro e salvamento em conta ainda não estão confirmados; o andamento fica neste navegador.' : 'Conteúdo aberto. Nesta versão, o andamento, as respostas e os Books ficam somente na memória desta página: não são gravados em localStorage, não sincronizam com servidor e podem desaparecer ao recarregar ou fechar. Também não acompanham troca de navegador, perfil, dispositivo ou navegação privada. Use “Baixar cópia” quando disponível ou imprima/salve em PDF antes de sair.';
    render();
  });
  let curriculumLoading = false;
  let curriculumLoaded = false;
  let volumeLoadingPromise = null;
  function syncCourseList() {
    return courses.map((course) => ({
      course_id: course.course_id,
      modules: (Array.isArray(course.modules) ? course.modules : []).map((module) => ({ number: module.number, leadership_profile_tool: module.leadership_profile_tool === true })),
      final_assessment: { rubric: Array.isArray(course.final_assessment && course.final_assessment.rubric) ? course.final_assessment.rubric.map(() => true) : [] }
    }));
  }
  function normalizeLegacyState(legacy) {
    const normalized = {};
    LEARNING_SECTIONS.forEach((section) => { normalized[section] = cloneLearningState(legacy[section] || {}); });
    return normalized;
  }
  window.EUPlusFrontStagingBridge = {
    getCourses: function () { return syncCourseList(); },
    getProgress: function (course) { return window.EUPlusCourseSyncProgress.deriveCourseMarkers(course, state, 'empreender'); },
    getLearningState: getLearningState,
    clearLearningState: clearLearningState,
    replaceLearningState: replaceLearningState,
    getMode: function () { return accessMode; },
    normalizeLegacy: normalizeLegacyState
  };
  function loadCourseModules(course) {
    if (course.modulesLoaded) return Promise.resolve(course);
    if (course.modulesPromise) return course.modulesPromise;
    course.modulesLoadedCount = 0;
    course.moduleLoadError = '';
    course.modulesPromise = Promise.all(course.module_files.map(async (file, index) => {
      const response = await fetch(`./data/${file}`);
      if (!response.ok) throw new Error(`Não foi possível carregar ${course.course_id}, módulo ${index + 1}.`);
      const module = await response.json();
      if (module.number !== index + 1) throw new Error(`A ordem dos arquivos de ${course.course_id} está inconsistente.`);
      course.modulesLoadedCount += 1;
      updateLoadingProgress(course);
      return module;
    }))
    .then((modules) => {
      course.modules = modules;
      course.modulesLoaded = true;
      course.moduleLoadError = '';
      return course;
    })
    .catch((error) => {
      course.moduleLoadError = error.message;
      throw error;
    })
    .finally(() => { course.modulesPromise = null; });
    return course.modulesPromise;
  }
  function loadCurriculum() {
    if (curriculumLoading) return;
    if (curriculumLoaded) { render(); return; }
    curriculumLoading = true;
    fetch('./data/cursos.json')
    .then((response) => { if (!response.ok) throw new Error('Não foi possível carregar o manifesto dos cursos.'); return response.json(); })
    .then((manifest) => {
      if (!Array.isArray(manifest) || manifest.length !== 10) throw new Error('A trilha precisa conter os 10 cursos previstos.');
      courses = manifest.map((course) => {
        if (!Array.isArray(course.module_files) || course.module_files.length !== 7) {
          throw new Error(`${course.course_id} precisa apontar para os sete arquivos de módulo.`);
        }
        return {
          ...course,
          modules: course.module_files.map((file, index) => ({ number: index + 1, title: `Módulo ${index + 1}` })),
          modulesLoaded: false,
          modulesLoadedCount: 0,
          modulesPromise: null,
          moduleLoadError: ''
        };
      });
      curriculumLoaded = true;
      curriculumLoading = false;
      render();
    })
    .catch((error) => {
      curriculumLoading = false;
      const panel = el('section', 'loading-panel');
      panel.append(el('p', 'eyebrow', 'EU+ EMPREENDER'), el('h1', '', 'Não foi possível abrir os cursos'), el('p', '', `${error.message} Se você abriu o arquivo diretamente, inicie um servidor local conforme as instruções do README.`), link('Recarregar', '#trilha'));
      setMain(panel);
    });
  }
  window.addEventListener('euplus:access-mode-changed', (event) => {
    const detail = event.detail || {};
    if (detail.frontId && detail.frontId !== 'empreender') return;
    const nextMode = detail.mode === 'account' ? 'account' : 'temporary';
    const nextIdentity = typeof detail.identityKey === 'string' ? detail.identityKey : '';
    if (accessMode === 'account' && nextMode !== 'account') {
      clearLearningState('A sessão da conta foi encerrada; o estado local foi limpo.');
      accountIdentity = null;
    } else if (nextMode === 'account' && accountIdentity && nextIdentity && accountIdentity !== nextIdentity) {
      clearLearningState('A conta ativa mudou; o estado anterior foi removido.');
    }
    if (nextMode === 'account') accountIdentity = nextIdentity || accountIdentity;
    accessMode = nextMode;
    updateAccountControls();
    // clearLearningState() may render while the previous mode is still active.
    // Render again after committing the new mode so logout/expiration cannot leave
    // a previously visible Book (or any other learning screen) in the main area.
    render();
    if (accessMode === 'account' && detail.isNewAccount === true) saveStatus.textContent = 'Cadastro e salvamento em conta ainda não estão disponíveis ou comprovados; o andamento fica neste navegador.';
    if (accessMode === 'temporary') saveStatus.textContent = 'Conteúdo aberto. Nesta versão, o andamento, as respostas e os Books ficam somente na memória desta página: não são gravados em localStorage, não sincronizam com servidor e podem desaparecer ao recarregar ou fechar. Também não acompanham troca de navegador, perfil, dispositivo ou navegação privada. Use “Baixar cópia” quando disponível ou imprima/salve em PDF antes de sair.';
    loadCurriculum();
  });
  updateAccountControls();
  render();
  // O acesso aberto não precisa emitir euplus:access-mode-changed; carregue o catálogo na inicialização.
  loadCurriculum();
  window.dispatchEvent(new CustomEvent('euplus:front-ready'));
})();
