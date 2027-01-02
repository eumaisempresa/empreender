(() => {
  'use strict';

  const STORAGE_KEY = 'euplus.empreender.progress.v1';
  const app = document.getElementById('app');
  const saveStatus = document.getElementById('save-status');
  let courses = [];
  let accessMode = 'temporary';
  let accountIdentity = null;
  let accountSessionGeneration = 0;
  // A credencial privada nunca entra no estado de aprendizagem, URL, exportação ou logs.
  // Credenciais entregues ficam somente em memória durante esta sessão; não entram no estado de aprendizagem.
  let privateRevocationCredentials = [];
  // Resultado de emissão confirmado pelo servidor: somente em memória, nunca inventado nem persistido.
  const issuedCertificateResults = {};
  // Confirmações de emissão ficam somente nesta aba e somente para a identidade
  // e geração exatas da sessão que recebeu a confirmação do servidor.
  const certificateIssueConsentBySession = new Map();
  // A exibição e a impressão também exigem confirmação explícita na identidade
  // e geração atuais; marcar a caixa, por si só, nunca libera o documento.
  const certificateDisplayConsentBySession = new Map();
  let state = emptyState();
  const BOOK_MIN_CHARS = EUPlusProgress.BOOK_MIN_CHARS;
  const ASSESSMENT_MIN_CHARS = EUPlusProgress.ASSESSMENT_MIN_CHARS;
  const ASSESSMENT_JUSTIFICATION_MIN_CHARS = EUPlusProgress.ASSESSMENT_JUSTIFICATION_MIN_CHARS;
  const TRAIL_WORKLOAD_TEXT = 'Dedicação estimada: 57h50 para toda a trilha (10 cursos e 70 módulos).';

  const CONTRIBUTION_MESSAGE = 'Você recebeu aqui conteúdo de qualidade, do tipo que normalmente custaria alto. Nós disponibilizamos para você crescer, com o EU+ ao seu lado, sem colocar preço no valor do seu desenvolvimento. Se a gratidão pelo que aprendeu te move, faça uma contribuição voluntária pelo link. E compartilhe e divulgue nossas trilhas de formação, para que outras pessoas também recebam.';
  const CONTRIBUTION_URL = 'https://www.asaas.com/000/c/sn1pse2obv3fpi7w';

  function emptyState() {
    return { modules: {}, books: {}, assessments: {}, certificates: {}, profile: {}, journey: {} };
  }

  const TEMPORARY_SESSION_WARNING = 'Seu progresso fica somente nesta sessão. Se fechar ou recarregar esta página, as respostas podem se perder. Você pode baixar uma cópia dos dados; Books podem ser impressos ou salvos em PDF.';
  const ACCOUNT_SESSION_WARNING = 'O progresso desta conta só é salvo após consentimento e confirmação do servidor; uma integração configurada não prova que o serviço esteja saudável.';

  function temporarySessionWarning() {
    return accessMode === 'temporary' ? TEMPORARY_SESSION_WARNING : '';
  }

  function sessionWarning() {
    return accessMode === 'account' ? ACCOUNT_SESSION_WARNING : TEMPORARY_SESSION_WARNING;
  }

  function persist(message) {
    recordCompletionDates();
    if (accessMode === 'account') {
      // Progresso de conta só é persistido pelo servidor após consentimento e confirmação.
      // A chave histórica local não é associada a uma identidade verificada: não ler nem gravar nela.
      saveStatus.textContent = sessionWarning();
    } else {
      saveStatus.textContent = sessionWarning();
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

  function validRevocationCredential(value) {
    return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value.trim());
  }

  function issuedRevocationCredential(result) {
    const source = result && typeof result === 'object' ? result : {};
    const certificate = source.certificate && typeof source.certificate === 'object' ? source.certificate : {};
    const issued = source.issued && typeof source.issued === 'object' ? source.issued : {};
    const token = [source.displayRevocationToken, issued.displayRevocationToken, source.revocationToken, source.revocationCredential, certificate.displayRevocationToken, certificate.revocationToken, certificate.revocationCredential]
      .find(validRevocationCredential);
    return token ? token.trim().toLowerCase() : '';
  }

  function rememberRevocationTokens(result) {
    const tokens = [];
    const single = issuedRevocationCredential(result);
    if (single) tokens.push(single);
    if (Array.isArray(result?.revocationTokens)) result.revocationTokens.forEach((token) => {
      if (validRevocationCredential(token)) tokens.push(token.trim().toLowerCase());
    });
    tokens.forEach((token) => {
      if (!privateRevocationCredentials.includes(token)) privateRevocationCredentials = [...privateRevocationCredentials, token];
    });
  }

  function clearIssuedCertificateDisplay(discardResult = false) {
    if (discardResult) Object.keys(issuedCertificateResults).forEach((courseId) => { delete issuedCertificateResults[courseId]; });
    const paper = document.querySelector('.certificate-paper');
    if (paper) {
      const printActions = paper.nextElementSibling;
      const contribution = printActions && printActions.nextElementSibling;
      paper.remove();
      if (printActions?.classList.contains('actions-row')) printActions.remove();
      if (contribution?.classList.contains('contribution-panel')) contribution.remove();
    }
  }

  function copyPrivateCredential(token, status) {
    if (!validRevocationCredential(token)) return;
    if (window.navigator.clipboard?.writeText) {
      window.navigator.clipboard.writeText(token).then(() => { status.textContent = 'Credencial copiada. Guarde-a em local privado.'; })
        .catch(() => { status.textContent = 'Não foi possível copiar automaticamente; use o botão de baixar.'; });
      return;
    }
    window.prompt('Copie a credencial privada e guarde-a em local privado:', token);
    status.textContent = 'Credencial pronta para copiar. Não a publique.';
  }

  function downloadPrivateCredential(token, status) {
    if (!validRevocationCredential(token)) return;
    const blob = new Blob([`${token}\n`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'euplus-credencial-revogacao.txt';
    anchor.click();
    URL.revokeObjectURL(url);
    status.textContent = 'Credencial baixada. Guarde o arquivo em local privado e não o compartilhe.';
  }

  function privateCredentialPanel() {
    const section = el('section', 'panel private-credential-panel no-print');
    section.setAttribute('aria-labelledby', 'private-credential-title');
    section.append(el('h2', '', 'Revogar exibição pública dos certificados desta conta'), el('p', '', 'As credenciais abaixo são privadas. Elas não são códigos públicos, não devem ser publicadas e não são salvas no andamento desta trilha. Usar qualquer credencial revoga a exibição pública de todos os certificados associados a esta conta; isso não apaga certificados nem seus registros.'), el('p', 'field-help', 'Para usar depois, sem sessão ou conta, digite a credencial no campo abaixo. O envio só será feito quando um serviço de revogação explicitamente conectado e validado estiver disponível.'));
    const title = section.querySelector('h2');
    title.id = 'private-credential-title';
    const status = el('p', 'status-line');
    status.setAttribute('role', 'status');
    const reveal = el('div', 'private-credential-reveal');
    if (privateRevocationCredentials.length) {
      privateRevocationCredentials.forEach((token, index) => {
        const item = el('div', 'private-credential-item');
        const code = el('code', 'private-credential-value', token);
        code.setAttribute('aria-label', `Credencial privada de revogação ${index + 1}`);
        item.append(code, actionButton('Copiar credencial', 'button button-secondary', () => copyPrivateCredential(token, status)), actionButton('Baixar credencial', 'button button-secondary', () => downloadPrivateCredential(token, status)));
        reveal.appendChild(item);
      });
    } else {
      reveal.append(el('p', 'field-help', 'Nenhuma credencial está sendo exibida nesta tela. A credencial só aparece imediatamente após uma emissão que a devolva explicitamente.'));
    }
    const label = el('label', 'field-label', 'Credencial privada para usar depois');
    const input = el('input', 'text-input');
    input.type = 'password';
    input.autocomplete = 'off';
    input.maxLength = 64;
    input.spellcheck = false;
    label.htmlFor = 'revocation-credential-input';
    input.id = label.htmlFor;
    const revoke = actionButton('Revogar exibição pública', 'button button-secondary', () => {
      const token = input.value.trim();
      if (!validRevocationCredential(token)) { status.textContent = 'Informe uma credencial privada válida de 64 caracteres hexadecimais.'; input.focus(); return; }
      const handler = window.EUPlusCertificateRevocationClient;
      const revokeByToken = handler && (typeof handler.revokeByToken === 'function' ? handler.revokeByToken : handler.revokeCertificateDisplayByToken);
      if (typeof revokeByToken !== 'function') { status.textContent = 'A integração de revogação está desabilitada no momento; a credencial não foi enviada.'; return; }
      revoke.disabled = true;
      Promise.resolve(revokeByToken.call(handler, token)).then((result) => {
        if (result && result.revoked === true) { status.textContent = 'Exibição pública revogada.'; }
        else status.textContent = 'A credencial não foi aceita; nada foi alterado.';
      }).catch(() => { status.textContent = 'Não foi possível revogar agora; a credencial não foi registrada nesta página.'; }).finally(() => { revoke.disabled = false; });
    });
    section.append(reveal, label, input, revoke, status);
    return section;
  }

  function validCertificateDate(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    const date = new Date(value);
    return !Number.isNaN(date.getTime()) && date.toISOString() === value;
  }

  function normalizedCertificateDelivery(result, courseId) {
    if (!courseId || !result || typeof result !== 'object' || result.issued !== true) return null;
    const code = typeof result.verificationCode === 'string' ? result.verificationCode.trim() : '';
    const issuedAt = typeof result.issuedAt === 'string' ? result.issuedAt.trim() : '';
    const printedName = typeof result.printedName === 'string' ? result.printedName.trim() : '';
    const token = issuedRevocationCredential(result);
    return { courseId, code, issuedAt, printedName, message: serverText(result, 'Registro de conclusão recebido do servidor.'), token, printableReady: exactIssuedResponse(result) };
  }

  function applyCertificateDelivery(delivery) {
    if (!delivery || !delivery.courseId) return false;
    const isNewToken = Boolean(delivery.token && !privateRevocationCredentials.includes(delivery.token));
    if (isNewToken) privateRevocationCredentials = [...privateRevocationCredentials, delivery.token];
    // Resposta incompleta nunca vira documento imprimível; a credencial privada é preservada.
    const previous = issuedCertificateResults[delivery.courseId];
    const printableChanged = Boolean(delivery.printableReady && (!previous || previous.code !== delivery.code || previous.issuedAt !== delivery.issuedAt || previous.printedName !== delivery.printedName || previous.message !== delivery.message));
    if (printableChanged) issuedCertificateResults[delivery.courseId] = { code: delivery.code, issuedAt: delivery.issuedAt, printedName: delivery.printedName, message: delivery.message };
    if (location.hash.startsWith('#certificado/') && (isNewToken || printableChanged)) render();
    return isNewToken || printableChanged;
  }

  function receiveIssuedCertificate(result, courseId, issuedForIdentity, issuedForGeneration) {
    const delivery = normalizedCertificateDelivery(result, courseId);
    if (!delivery) return false;
    const identity = typeof issuedForIdentity === 'string' ? issuedForIdentity : '';
    // Emissão é uma resposta autenticada da sessão e geração que a solicitaram.
    // Sem ambos, ou depois de logout e login (inclusive na mesma conta), nunca
    // revelar, guardar a credencial ou renderizar o documento.
    if (!identity || !Number.isInteger(issuedForGeneration) || !accountContextIsCurrent(identity, issuedForGeneration)) return false;
    return applyCertificateDelivery(delivery);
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

  function courseWorkload(course) {
    const minutes = course.estimated_minutes;
    if (!Number.isInteger(minutes) || minutes < 1) return 'Dedicação a estimar';
    return `Dedicação estimada: ${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}min`;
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

  // O catálogo inicial preserva o skip-link; rotas reais solicitam foco após
  // o conteúdo final estar disponível. Acesso usa o painel, ou main como fallback.
  let pendingRouteFocusHash = location.hash && location.hash !== '#trilha' ? location.hash : null;

  function setMain(content) {
    app.replaceChildren(content);
    if (['#euplus-sync-root', '#acesso'].includes(location.hash)) {
      const accessRoot = document.getElementById('euplus-sync-root');
      if (accessRoot) {
        accessRoot.scrollIntoView({ block: 'start', behavior: 'instant' });
        accessRoot.setAttribute('tabindex', '-1');
        accessRoot.focus({ preventScroll: true });
        pendingRouteFocusHash = null;
        return;
      }
      if (!content.classList.contains('loading-panel')) {
        app.focus({ preventScroll: true });
        pendingRouteFocusHash = null;
      }
      return;
    }
    if (location.hash && location.hash !== '#trilha') app.scrollIntoView({ block: 'start', behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
    if (pendingRouteFocusHash === location.hash && !content.classList.contains('loading-panel')) {
      app.focus({ preventScroll: true });
      pendingRouteFocusHash = null;
    }
  }
  function updateGlobalSections() {
    const hash = decodeURIComponent(location.hash.replace(/^#/, ''));
    const parts = hash.split('/');
    const internalRoute = parts[1] && ['curso', 'book', 'prova', 'certificado'].includes(parts[0]);
    const presentation = document.getElementById('public-course-summary');
    const access = document.getElementById('euplus-sync-root');
    if (presentation) presentation.hidden = Boolean(internalRoute);
    if (access) access.hidden = Boolean(internalRoute);
  }

  function renderHome() {
    const page = document.createElement('div');
    const hero = el('section', 'hero');
    const inner = el('div', 'hero-inner');
    const heroCopy = document.createElement('div');
    heroCopy.append(
      el('p', 'eyebrow', 'UMA JORNADA EU+ EMPREENDER'),
      el('h1', '', 'Uma ideia por vez. Um projeto em movimento.'),
      el('p', 'hero-intro', 'Uma trilha prática para observar problemas reais, conversar com clientes, testar soluções e construir um pequeno negócio com os recursos que você tem hoje. Aprenda no seu ritmo e aplique no seu projeto.'),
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
    stat.append(el('strong', '', '10'), el('span', '', 'cursos para transformar intenção em prática'), el('small', '', `${finishedCourses} de 10 cursos com atividades de estudo concluídas · ${totalPassed} de ${totalModules} testes aprovados · ${TRAIL_WORKLOAD_TEXT}`));
    inner.append(heroCopy, stat);
    hero.appendChild(inner);
    page.appendChild(hero);

    const summary = el('section', 'overview-panel');
    const overviewTop = el('div', 'overview-top');
    const totalText = el('strong', '', `${totalPassed} de ${totalModules} testes de módulo aprovados`);
    const percent = totalModules ? Math.round((totalPassed / totalModules) * 100) : 0;
    overviewTop.append(totalText, el('span', '', `${percent}% da trilha`));
    summary.append(overviewTop, progressBar(percent, 'Progresso total dos testes de módulo'), el('p', 'progress-label', `Cada curso inclui uma mini-prova aplicada. ${certificateAvailabilityText()}`));
    page.appendChild(summary);

    const content = el('div', 'content-wrap');
    content.id = 'lista-cursos';
    content.appendChild(sectionHeading('O PERCURSO', 'De uma ideia inicial a um plano de crescimento', 'Os cursos avançam do entendimento do problema e do cliente até vendas, operação, finanças e crescimento. Você pode seguir a sequência ou abrir o tema que mais ajuda agora. As durações são estimativas de dedicação ativa para leitura, atividades, Book, testes e mini-prova; variam conforme seu ritmo e não incluem espera por outras pessoas.'));
    const grid = el('div', 'course-grid');
    courses.forEach((course, index) => {
      const progress = courseProgress(course);
      const card = el('article', 'course-card');
      const top = el('div', 'course-card-top');
      top.append(el('span', 'course-number', `CURSO ${String(index + 1).padStart(2, '0')} · ${course.modules.length} MÓDULOS`), el('span', 'pill', progress.complete ? 'Concluído' : `${progress.modules}/${progress.total} testes`));
      card.append(top, el('h3', '', course.title), el('p', '', course.summary), el('p', 'course-workload', courseWorkload(course)));
      const mini = el('div', 'progress-mini');
      const activityStatus = progress.complete ? 'Atividades de estudo concluídas.' : `${progress.books}/7 registros do Book · mini-prova de estudo ${progress.assessment ? 'concluída' : 'pendente'}`;
      mini.append(progressBar(Math.round(progress.modules / progress.total * 100), `Progresso em ${course.title}`), el('p', 'progress-label', activityStatus));
      card.append(mini, link(progress.complete ? 'Revisar curso' : 'Abrir curso →', `#curso/${course.course_id}`, 'button button-secondary'));
      makeCardClickable(card, `#curso/${course.course_id}`);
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
    meta.append(el('span', 'pill', '7 módulos'), el('span', 'pill', '1 teste por módulo'), el('span', 'pill', 'Book preenchível'), el('span', 'pill', 'Mini-prova aplicada'), el('span', 'pill', courseWorkload(course)));
    heading.appendChild(meta);
    const actions = el('div', 'heading-actions no-print');
    actions.append(link('Abrir o Book do curso', `#book/${course.course_id}`), link('Requisitos do certificado', `#certificado/${course.course_id}`), link('Voltar à trilha', '#trilha'));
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
      makeCardClickable(card, `#curso/${course.course_id}/modulo/${module.number}`);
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

  function assessmentClient() {
    const client = window.EUPlusAssessmentClient || window.EUPlusCertificateClient;
    if (!client || typeof client.startFinalAssessment !== 'function' || typeof client.submitFinalAssessment !== 'function') return null;
    return client;
  }
  function certificateClient() {
    const client = window.EUPlusCertificateClient;
    if (!client || typeof client.hasSession !== 'function') return null;
    try { return client.hasSession() ? client : null; } catch (error) { return null; }
  }

  function certificateServiceEnabled() {
    return window.EUPlusMF_CERTIFICATE_ENABLED === true;
  }

  function makeCardClickable(card, href) {
    card.setAttribute('tabindex', '0');
    card.addEventListener('click', (event) => {
      if (event.target.closest('a,button,input,textarea,select,label')) return;
      location.hash = href;
    });
    card.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (event.target.closest('a,button,input,textarea,select,label')) return;
      event.preventDefault();
      location.hash = href;
    });
  }

  function accountContextIsCurrent(identity, generation) {
    return accessMode === 'account' && accountIdentity === identity && accountSessionGeneration === generation;
  }

  function certificateConsentSessionKey(identity, generation) {
    return identity ? `${identity}\u0000${generation}` : '';
  }

  function forgetCertificateIssueConsent(identity) {
    if (!identity) return;
    const prefix = `${identity}\u0000`;
    [...certificateIssueConsentBySession.keys()].forEach((key) => {
      if (key.startsWith(prefix)) certificateIssueConsentBySession.delete(key);
    });
    [...certificateDisplayConsentBySession.keys()].forEach((key) => {
      if (key.startsWith(prefix)) certificateDisplayConsentBySession.delete(key);
    });
  }

  function serviceUnavailableText() { return 'Serviço não conectado/validado.'; }

  function certificateAvailabilityText() {
    return certificateServiceEnabled() && window.EUPlusCertificateClient
      ? 'Certificados dependem de conta ativa, consentimento separado e confirmação do servidor.'
      : 'A solicitação e a emissão de certificados ainda não estão disponíveis.';
  }

  function serverText(result, fallback) {
    if (!result || typeof result !== 'object') return fallback;
    const value = [result.message, result.status, result.feedback, result.detail]
      .find((item) => typeof item === 'string' && item.trim() && item.trim().toLowerCase() !== 'server_side');
    return value ? value.trim() : fallback;
  }

  function backendConsentConfirmed(result, requestedConsent, field) {
    return Boolean(result && typeof result === 'object' && result.saved === true && result[field] === requestedConsent);
  }
  function validPrintedName(value) {
    return typeof value === 'string' && value.trim().split(/\s+/).filter(Boolean).length >= 2 && value.trim().length <= 120;
  }
  function exactIssuedResponse(result) {
    if (!result || typeof result !== 'object' || result.issued !== true) return false;
    const code = typeof result.verificationCode === 'string' ? result.verificationCode.trim() : '';
    const issuedAt = typeof result.issuedAt === 'string' ? result.issuedAt.trim() : '';
    const tokenValue = result.displayRevocationToken;
    const tokenValid = tokenValue == null || (typeof tokenValue === 'string' && (!tokenValue.trim() || validRevocationCredential(tokenValue.trim())));
    return validPrintedName(result.printedName) && Boolean(code) && validCertificateDate(issuedAt) && tokenValid;
  }
  function officialAssessmentComplete(status) {
    const assessment = status && typeof status.finalAssessment === 'object' ? status.finalAssessment : status && typeof status.assessment === 'object' ? status.assessment : status;
    if (!assessment || typeof assessment !== 'object') return false;
    const known = ['submitted', 'complete', 'completed', 'passed', 'score'].some((key) => Object.prototype.hasOwnProperty.call(assessment, key));
    if (!known) return false;
    return assessment.submitted === true && (assessment.complete === undefined || assessment.complete === true) && assessment.passed === true && Number.isFinite(assessment.score) && assessment.score >= 70 && assessment.score <= 100;
  }
  function statusAllowsIssuance(status, courseId) {
    if (!status || typeof status !== 'object' || status.eligible !== true) return false;
    const knownCourse = status.courseId ?? status.course_id;
    if (knownCourse !== undefined && knownCourse !== courseId) return false;
    const knownStatus = status.status ?? status.courseStatus;
    if (knownStatus !== undefined && !['eligible', 'approved', 'ready', 'complete', 'completed'].includes(String(knownStatus).trim().toLowerCase())) return false;
    const consent = status.certificateConsent ?? status.issueConsent;
    if (consent !== true) return false;
    if (!officialAssessmentComplete(status)) return false;
    if (Object.prototype.hasOwnProperty.call(status, 'assessmentSubmitted') || Object.prototype.hasOwnProperty.call(status, 'assessmentPassed') || Object.prototype.hasOwnProperty.call(status, 'assessmentScore')) {
      if (status.assessmentSubmitted !== true || status.assessmentPassed !== true || !Number.isFinite(status.assessmentScore) || status.assessmentScore < 70 || status.assessmentScore > 100) return false;
    }
    return true;
  }

  function clientFailureText(error, fallback) {
    const message = error && typeof error.message === 'string' ? error.message : '';
    if (/aceite separadamente a emissão do certificado/i.test(message)) {
      return 'Para enviar avaliações ao servidor sem salvar progresso, primeiro registre separadamente o consentimento de emissão em Requisitos do certificado. O teste local e o estudo continuam abertos.';
    }
    return fallback;
  }

  function renderQuizFeedback(content, result) {
    const feedback = result && Array.isArray(result.feedback) ? result.feedback : [];
    const prior = content.querySelector('.official-quiz-feedback');
    if (prior) prior.remove();
    if (!feedback.length) return false;
    const panel = el('div', 'official-quiz-feedback');
    panel.setAttribute('role', 'status');
    feedback.forEach((item, index) => {
      const correct = item && item.correct === true;
      const explanation = item && typeof item.explanation === 'string' ? item.explanation : '';
      const line = el('p', correct ? 'feedback' : 'feedback error');
      line.append(el('strong', '', `Questão ${index + 1}: ${correct ? 'correta' : 'incorreta'}`));
      if (explanation) line.append(document.createTextNode(` — ${explanation}`));
      panel.appendChild(line);
    });
    content.appendChild(panel);
    return true;
  }

  function quizOptionText(option) {
    if (option && typeof option === 'object') {
      const text = option.text;
      return text === undefined || text === null ? '' : String(text);
    }
    return option === undefined || option === null ? '' : String(option);
  }

  function officialModuleQuiz(course, module, side) {
    const panel = el('section', 'official-quiz-panel');
    if (!certificateServiceEnabled() || !window.EUPlusCertificateClient) return panel;
    panel.append(el('p', 'eyebrow', 'QUIZ OFICIAL DO SERVIDOR'), el('h3', '', 'Avaliação transitória'), el('p', '', 'Esta avaliação é independente do teste local: perguntas, opções e resultado vêm do servidor e não alteram seu progresso nesta trilha.'), el('p', 'field-help', 'Para usar avaliações do servidor como evidência de certificação sem salvar progresso, entre na conta e registre separadamente o consentimento de emissão. O estudo e os testes locais continuam abertos.'), link('Ver requisitos e consentimentos do certificado →', `#certificado/${course.course_id}`, 'button button-secondary'));
    const status = el('p', 'status-line', 'Ainda não iniciado.'); status.setAttribute('role', 'status');
    const content = el('div', 'official-quiz-content');
    const start = actionButton('Iniciar quiz oficial', 'button button-secondary', async () => {
      const client = certificateClient();
      if (!client || typeof client.startModuleQuiz !== 'function') { status.textContent = serviceUnavailableText(); return; }
      renderAssessmentInvitation(panel, false);
      start.disabled = true;
      try {
        const result = await client.startModuleQuiz(course.course_id, module.number);
        const questions = Array.isArray(result?.questions) ? result.questions : (result?.question ? [result] : []);
        if (!questions.length) { status.textContent = serverText(result, 'O servidor não retornou perguntas.'); return; }
        content.replaceChildren();
        const attemptToken = result.attemptToken || result.attempt_token;
        if (!attemptToken) { status.textContent = 'A sessão do quiz expirou ou não foi validada.'; return; }
        questions.forEach((question, index) => {
          const fieldset = document.createElement('fieldset'); fieldset.className = 'quiz-options';
          fieldset.appendChild(el('legend', '', question.prompt || question.question || `Questão ${index + 1}`));
          const options = Array.isArray(question.options) ? question.options : [];
          const order = EUPlusProgress.shuffleOptionOrder(options.length);
          order.forEach((optionIndex) => {
            const label = el('label', 'quiz-option'); const input = document.createElement('input');
            input.type = 'radio'; input.name = `official-${course.course_id}-${module.number}-${index}`; input.value = String(optionIndex);
            label.append(input, el('span', '', quizOptionText(options[optionIndex]))); fieldset.appendChild(label);
          });
          content.appendChild(fieldset);
        });
        const submit = actionButton('Enviar seleção ao servidor', 'button button-primary', async () => {
          const answers = questions.map((question, index) => {
            const checked = content.querySelector(`input[name="official-${course.course_id}-${module.number}-${index}"]:checked`);
            return checked ? Number(checked.value) : null;
          });
          if (answers.some((answer) => answer === null)) { status.textContent = 'Selecione uma opção em cada questão.'; return; }
          submit.disabled = true;
          try {
            const response = await client.submitModuleQuiz(course.course_id, attemptToken, answers.length === 1 ? answers[0] : answers);
            const hasQuestionFeedback = renderQuizFeedback(content, response);
            status.textContent = hasQuestionFeedback ? 'Resultado recebido por questão.' : serverText(response, response?.passed === true ? 'Resultado recebido: aprovado.' : 'Resultado recebido pelo servidor.');
          } catch (error) { status.textContent = clientFailureText(error, 'Não foi possível enviar o quiz; verifique a sessão ou tente novamente.'); }
          finally { submit.disabled = false; }
        });
        content.appendChild(submit); status.textContent = 'Perguntas carregadas pelo servidor. Selecione as opções e envie.';
      } catch (error) { status.textContent = clientFailureText(error, 'Não foi possível iniciar o quiz; verifique a sessão ou tente novamente.'); }
      finally { start.disabled = false; }
    });
    panel.append(start, content, status); return panel;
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
    const pendingNotice = el('p', 'status-line pending-test-notice', 'Teste do módulo pendente. Você pode avançar sem concluí-lo; os testes dos módulos não são exigidos para o certificado.');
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
    side.appendChild(officialModuleQuiz(course, module, side));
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
    heading.append(el('p', 'eyebrow', `EU+ EMPREENDER · BOOK DO CURSO`), el('h1', '', course.title), el('p', 'book-optional-badge', 'BOOK OPCIONAL · atividade de estudo, sem requisito de certificado'), el('p', '', `Este caderno reúne suas respostas dos sete módulos.${bookIntro ? ` ${bookIntro}` : ''}`));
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

  function renderLocalAssessment(course) {
    const panel = el('section', 'assessment-card local-assessment-card');
    const saved = state.assessments[course.course_id] || {};
    const criteria = Array.isArray(course.final_assessment.rubric) ? course.final_assessment.rubric : [];
    const local = () => ensureObject(state, 'assessments')[course.course_id] || (ensureObject(state, 'assessments')[course.course_id] = {});
    const localStatus = el('p', 'status-line', saved.completed === true ? 'Autoavaliação aberta concluída neste navegador.' : 'Ainda não concluída. Você pode editar as respostas e voltar quando quiser.');
    localStatus.setAttribute('role', 'status');
    const updateStatus = () => {
      const current = local();
      const answer = typeof current.text === 'string' ? current.text.trim() : '';
      const justification = typeof current.justification === 'string' ? current.justification.trim() : '';
      const rubricComplete = criteria.length > 0 && criteria.every((_, index) => current.rubric && current.rubric[String(index)] === true);
      localStatus.textContent = current.completed === true && answer.length >= ASSESSMENT_MIN_CHARS && justification.length >= ASSESSMENT_JUSTIFICATION_MIN_CHARS && rubricComplete
        ? 'Autoavaliação aberta concluída neste navegador. Isso não é aprovação oficial nem comprova validade para certificado.'
        : 'Ainda não concluída. Você pode editar as respostas e voltar quando quiser.';
    };
    panel.append(
      el('p', 'eyebrow', 'AUTOAVALIAÇÃO ABERTA'),
      el('h2', '', 'Mini-prova para seu estudo'),
      el('p', '', course.final_assessment.challenge),
      el('p', 'field-help', 'Use este formulário para praticar e registrar uma entrega concreta. A resposta fica somente nesta sessão e pode se perder ao recarregar; você pode baixar uma cópia dos dados. Isso não é aprovação oficial nem promete validade para certificado.'),
    );
    const form = document.createElement('form');
    const answer = textAreaField('Sua entrega', saved.text || '', 'Descreva a entrega concreta que você realizou.', (value) => { local().text = value; local().completed = false; persist(); updateStatus(); }, `local-assessment-${course.course_id}`, ASSESSMENT_MIN_CHARS);
    const justification = textAreaField('Justificativa', saved.justification || '', 'Explique evidências, incertezas e sua decisão.', (value) => { local().justification = value; local().completed = false; persist(); updateStatus(); }, `local-justification-${course.course_id}`, ASSESSMENT_JUSTIFICATION_MIN_CHARS);
    form.append(answer, justification, el('h3', '', 'Rubrica para autoavaliação'));
    const rubric = el('div', 'rubric');
    criteria.forEach((criterion, index) => {
      const label = el('label', '');
      const input = document.createElement('input');
      input.type = 'checkbox'; input.name = `local-rubric-${index}`;
      input.checked = Boolean(saved.rubric && saved.rubric[String(index)] === true);
      input.addEventListener('change', () => { ensureObject(local(), 'rubric')[String(index)] = input.checked; local().completed = false; persist(); updateStatus(); });
      label.append(input, el('span', '', typeof criterion === 'string' ? criterion : (criterion.label || criterion.description || `Critério ${index + 1}`)));
      rubric.appendChild(label);
    });
    form.appendChild(rubric);
    const complete = actionButton('Concluir autoavaliação local', 'button button-primary', () => {
      const current = local();
      const answerValue = typeof current.text === 'string' ? current.text.trim() : '';
      const justificationValue = typeof current.justification === 'string' ? current.justification.trim() : '';
      const rubricComplete = criteria.length > 0 && criteria.every((_, index) => current.rubric && current.rubric[String(index)] === true);
      if (answerValue.length < ASSESSMENT_MIN_CHARS || justificationValue.length < ASSESSMENT_JUSTIFICATION_MIN_CHARS || !rubricComplete) {
        current.completed = false;
        localStatus.textContent = `Para concluir localmente, informe uma entrega com pelo menos ${ASSESSMENT_MIN_CHARS} caracteres, uma justificativa com pelo menos ${ASSESSMENT_JUSTIFICATION_MIN_CHARS} e marque todos os critérios da rubrica.`;
        return;
      }
      current.completed = true;
      persist('Autoavaliação aberta concluída neste navegador; isso não é aprovação oficial.');
      updateStatus();
    });
    const updateCompleteState = () => {
      const current = local();
      const answerValue = typeof current.text === 'string' ? current.text.trim() : '';
      const justificationValue = typeof current.justification === 'string' ? current.justification.trim() : '';
      const rubricComplete = criteria.length > 0 && criteria.every((_, index) => current.rubric && current.rubric[String(index)] === true);
      complete.disabled = answerValue.length < ASSESSMENT_MIN_CHARS || justificationValue.length < ASSESSMENT_JUSTIFICATION_MIN_CHARS || !rubricComplete;
    };
    answer.querySelector('textarea').addEventListener('input', updateCompleteState);
    justification.querySelector('textarea').addEventListener('input', updateCompleteState);
    rubric.addEventListener('change', updateCompleteState);
    form.appendChild(complete);
    panel.append(form, localStatus);
    updateStatus();
    updateCompleteState();
    return panel;
  }

  function renderAssessmentInvitation(panel, passed) {
    const prior = panel.querySelector('.assessment-contribution-invitation');
    if (prior) prior.remove();
    if (passed !== true) return;
    const invitation = contributionInvitation();
    invitation.classList.add('assessment-contribution-invitation');
    panel.appendChild(invitation);
  }

  function showFinalAvailabilityStatus(course, heading, onState) {
    const status = el('p', 'status-line', 'Consultando disponibilidade da prova final…');
    status.setAttribute('role', 'status');
    heading.appendChild(status);
    const setState = (state, message) => {
      status.textContent = message;
      if (typeof onState === 'function') onState(state);
    };
    const client = window.EUPlusFinalAvailabilityClient;
    if (!client || typeof client.getFinalAvailabilityReadOnly !== 'function') {
      setState('unknown', 'Não foi possível confirmar a disponibilidade da prova final agora.');
      return;
    }
    try {
      Promise.resolve(client.getFinalAvailabilityReadOnly(course.course_id)).then((result) => {
        if (result && result.available === true) setState('available', 'Disponibilidade da prova final confirmada pela ponte.');
        else if (result && result.available === false) setState('unavailable', 'A prova final não está disponível para consulta neste curso.');
        else setState('unknown', 'Não foi possível confirmar a disponibilidade da prova final agora.');
      }).catch(() => {
        setState('unknown', 'Não foi possível confirmar a disponibilidade da prova final agora.');
      });
    } catch (_) {
      setState('unknown', 'Não foi possível confirmar a disponibilidade da prova final agora.');
    }
  }

  function renderAssessment(course) {
    const page = document.createElement('div');
    const heading = el('section', 'page-heading');
    heading.append(el('p', 'eyebrow', `EU+ EMPREENDER · PROVA FINAL`), el('h1', '', course.final_assessment.title), el('p', '', course.final_assessment.challenge), el('p', '', `Entregável: ${course.final_assessment.deliverable}`));
    heading.appendChild(el('div', 'heading-actions no-print', ''));
    heading.querySelector('.heading-actions').append(link('← Voltar ao curso', `#curso/${course.course_id}`), link('Abrir Book', `#book/${course.course_id}`));
    page.appendChild(heading);
    const wrap = el('div', 'content-wrap narrow');
    const panel = el('section', 'assessment-card official-assessment-card');
    panel.append(el('p', 'eyebrow', 'PROVA OFICIAL DO SERVIÇO'), el('h2', '', 'Prova final oficial'), el('p', '', 'O conteúdo, a tentativa e a pontuação vêm do serviço oficial. A autoavaliação local abaixo é apenas estudo e não substitui este resultado.'), el('p', 'field-help', 'É necessário entrar em uma conta. A tentativa expira em 15 minutos; não repita chamadas automaticamente. A aprovação da prova é um requisito de elegibilidade, mas não emite o certificado sozinha: a emissão também exige consentimento explícito, status elegível e confirmação do serviço.'), link('Ver requisitos do certificado →', `#certificado/${course.course_id}`, 'button button-secondary'));
    const status = el('p', 'status-line', 'Consultando disponibilidade antes de liberar a prova oficial…'); status.setAttribute('role', 'status');
    const content = el('div', 'official-assessment-content');
    let availabilityState = 'pending';
    const canStart = () => {
      const client = assessmentClient();
      try { return availabilityState === 'available' && Boolean(client && typeof client.hasSession === 'function' && client.hasSession() === true); } catch (_) { return false; }
    };
    const start = actionButton('Carregar prova oficial', 'button button-primary', async () => {
      const client = assessmentClient();
      if (availabilityState !== 'available') { status.textContent = 'A disponibilidade da prova oficial não foi confirmada; a ação permanece bloqueada.'; return; }
      if (!client) { status.textContent = 'Serviço oficial não conectado/validado; a prova permanece bloqueada.'; return; }
      if (typeof client.hasSession !== 'function' || client.hasSession() !== true) { status.textContent = 'Entre na conta autenticada para carregar a prova oficial.'; return; }
      renderAssessmentInvitation(panel, false);
      start.disabled = true;
      try {
        const official = typeof client.getFinalAssessment === 'function' ? await client.getFinalAssessment(course.course_id) : { available: true };
        if (!official || official.available !== true) { status.textContent = 'A prova oficial não está disponível para este curso.'; return; }
        const result = await client.startFinalAssessment(course.course_id);
        const assessment = Object.assign({}, official, result || {});
        const attemptToken = assessment.attemptToken || assessment.attempt_token;
        if (!attemptToken || (Object.prototype.hasOwnProperty.call(assessment, 'started') && assessment.started !== true)) { status.textContent = 'O serviço não confirmou o início da tentativa.'; return; }
        content.replaceChildren();
        content.append(el('p', 'assessment-prompt', assessment.challenge || assessment.prompt || course.final_assessment.challenge));
        if (assessment.deliverable) content.append(el('p', 'field-help', `Entregável oficial: ${assessment.deliverable}`));
        const text = textAreaField('Sua entrega', '', 'Descreva a entrega concreta.', () => {}, `official-assessment-${course.course_id}`, ASSESSMENT_MIN_CHARS);
        const justification = textAreaField('Justificativa', '', 'Explique evidências, incertezas e decisão.', () => {}, `official-justification-${course.course_id}`, ASSESSMENT_JUSTIFICATION_MIN_CHARS);
        content.append(text, justification, el('h3', '', 'Critérios oficiais'));
        const rubric = el('div', 'rubric');
        const marks = Array.isArray(assessment.rubric) ? assessment.rubric : [];
        const scoring = assessment.rubricScoring && assessment.rubricScoring.mode === 'criteria_scaled' ? assessment.rubricScoring : null;
        const numericScoring = scoring && Number.isSafeInteger(scoring.maxScorePerCriterion) && Number.isSafeInteger(scoring.criterionCount) && scoring.criterionCount === marks.length;
        // Mínimo: 70% é a regra oficial de referência; o valor exibido continua vindo do servidor.
        if (numericScoring) rubric.appendChild(el('p', 'field-help', `Dê uma nota de ${scoring.minScore} a ${scoring.maxScorePerCriterion} para cada critério. Aprovação a partir de ${scoring.passScorePercent || 70}%. Mínimo: ${scoring.passScorePercent || 70}%. A pontuação oficial será calculada pelo servidor.`));
        marks.forEach((criterion, index) => {
          const criterionText = typeof criterion === 'string' ? criterion : (criterion && (criterion.criterion || criterion.description || criterion.label)) || `Critério ${index + 1}`;
          const label = el('label', 'field-label', `${index + 1}. ${criterionText}`);
          if (numericScoring) {
            const select = document.createElement('select'); select.className = 'text-input'; select.name = `official-rubric-${index}`;
            const blank = document.createElement('option'); blank.value = ''; blank.textContent = 'Selecione uma nota'; select.appendChild(blank);
            const min = Number.isSafeInteger(scoring.minScore) ? scoring.minScore : 0, max = scoring.maxScorePerCriterion, step = Number.isSafeInteger(scoring.step) && scoring.step > 0 ? scoring.step : 1;
            for (let score = min; score <= scoring.maxScorePerCriterion; score += step) { const option = document.createElement('option'); option.value = String(score); option.textContent = `${score} / ${max}`; select.appendChild(option); }
            label.appendChild(select);
          } else {
            const input = document.createElement('input'); input.type = 'checkbox'; input.name = `official-rubric-${index}`; label.append(input);
          }
          rubric.appendChild(label);
        });
        content.appendChild(rubric);
        const submit = actionButton('Enviar prova ao serviço oficial', 'button button-primary', async () => {
          const delivery = content.querySelector(`#official-assessment-${course.course_id}`).value.trim();
          const justificationValue = content.querySelector(`#official-justification-${course.course_id}`).value.trim();
          if (!EUPlusProgress.hasMinimumText(delivery, 150) || !EUPlusProgress.hasMinimumText(justificationValue, 80)) { status.textContent = 'A entrega precisa ter pelo menos 150 caracteres e a justificativa pelo menos 80.'; return; }
          const rubricMarks = numericScoring ? Array.from(rubric.querySelectorAll('select')).map((select) => select.value === '' ? null : Number(select.value)) : Array.from(rubric.querySelectorAll('input[type="checkbox"]')).map((input) => input.checked);
          if (rubricMarks.some((value) => value === null)) { status.textContent = 'Informe uma nota em cada critério.'; return; }
          submit.disabled = true;
          try {
            const fields = numericScoring ? { text: delivery, justification: justificationValue, rubricScores: rubricMarks } : { text: delivery, justification: justificationValue, rubricSelections: rubricMarks };
            const response = await client.submitFinalAssessment(course.course_id, attemptToken, fields);
            const officialPassed = response?.submitted === true && response?.passed === true && Number.isFinite(response?.score) && response.score >= 70 && response.score <= 100;
            renderAssessmentInvitation(panel, officialPassed);
            status.textContent = response && response.submitted === true && typeof response.score === 'number' ? `${officialPassed ? 'Prova aprovada' : 'Prova não aprovada'}: ${response.score}%. Resultado confirmado pelo servidor.` : `${response && response.passed === false ? 'Prova não aprovada.' : 'Prova não aprovada: o serviço não confirmou uma submissão válida.'}`;
            submit.disabled = true;
          } catch (error) { renderAssessmentInvitation(panel, false); status.textContent = clientFailureText(error, 'Não foi possível enviar a prova; verifique a sessão ou a expiração da tentativa.'); submit.disabled = false; }
        });
        const updateSubmitState = () => {
          const delivery = content.querySelector(`#official-assessment-${course.course_id}`).value.trim();
          const justificationValue = content.querySelector(`#official-justification-${course.course_id}`).value.trim();
          const rubricReady = numericScoring
            ? Array.from(rubric.querySelectorAll('select')).every((select) => select.value !== '')
            : Array.from(rubric.querySelectorAll('input[type="checkbox"]')).length === marks.length;
          submit.disabled = !attemptToken
            || !EUPlusProgress.hasMinimumText(delivery, ASSESSMENT_MIN_CHARS)
            || !EUPlusProgress.hasMinimumText(justificationValue, ASSESSMENT_JUSTIFICATION_MIN_CHARS)
            || !rubricReady;
        };
        content.querySelector(`#official-assessment-${course.course_id}`).addEventListener('input', updateSubmitState);
        content.querySelector(`#official-justification-${course.course_id}`).addEventListener('input', updateSubmitState);
        rubric.addEventListener('change', updateSubmitState);
        updateSubmitState();
        content.appendChild(submit); status.textContent = 'Conteúdo oficial carregado e tentativa iniciada; você tem 15 minutos para responder.';
      } catch (error) { status.textContent = clientFailureText(error, 'Não foi possível carregar a prova oficial; verifique a sessão autenticada e tente novamente.'); }
      finally { start.disabled = false; }
    });
    start.disabled = true;
    panel.append(start, content, status);
    showFinalAvailabilityStatus(course, heading, (nextState) => {
      availabilityState = nextState;
      if (nextState === 'available') {
        let hasSession = false;
        try { hasSession = Boolean(assessmentClient() && assessmentClient().hasSession() === true); } catch (_) {}
        status.textContent = hasSession ? 'Disponibilidade confirmada. Você pode carregar a prova oficial.' : 'Entre na conta autenticada para iniciar após a disponibilidade confirmada.';
      } else if (nextState === 'unavailable') status.textContent = 'A prova oficial não está disponível para este curso; a ação permanece bloqueada.';
      else status.textContent = 'Não foi possível confirmar a disponibilidade; a ação permanece bloqueada.';
      start.disabled = !canStart();
    });
    wrap.appendChild(panel);
    wrap.appendChild(renderLocalAssessment(course));
    page.appendChild(wrap); setMain(page);
  }

  function renderCertificate(course) {
    recordCompletionDates();
    const page = document.createElement('div'); const wrap = el('div', 'certificate-wrap');
    const ruleText = 'Para solicitar o certificado: cadastro, consentimento explícito de emissão e aprovação na prova final deste curso com pelo menos 70%. Books, testes de módulo, atividades adicionais e consentimento para salvar progresso não são condições de emissão.';
    const heading = el('div', 'no-print'); heading.append(el('p', 'eyebrow', 'EU+ EMPREENDER · RECONHECIMENTO'), el('h1', '', 'Requisitos do certificado'), el('p', '', ruleText)); wrap.appendChild(heading);
    if (!certificateServiceEnabled() || !window.EUPlusCertificateClient) {
      const unavailable = el('section', 'panel certificate-unavailable-panel');
      unavailable.append(el('h2', '', 'Serviço de certificados'), el('p', 'status-line', 'A certificação está desligada no momento. Este formulário não está disponível; o estudo e a autoavaliação local continuam abertos.'), link('Voltar ao curso', `#curso/${course.course_id}`));
      wrap.appendChild(unavailable); page.appendChild(wrap); setMain(page); return;
    }
    const issued = issuedCertificateResults[course.course_id];
    const issueConsentKey = certificateConsentSessionKey(accountIdentity, accountSessionGeneration);
    const issueConsentAllowed = Boolean(accessMode === 'account' && accountIdentity && issueConsentKey && certificateIssueConsentBySession.get(issueConsentKey) === true);
    if (issued && issueConsentAllowed) {
      const paper = el('section', 'certificate-paper print-document');
      paper.setAttribute('aria-label', 'Certificado de Formação EU+ Empreender');
      const mark = el('div', 'certificate-mark'); mark.append(document.createTextNode('EU'), el('span', '', '+')); mark.querySelector('span').setAttribute('aria-label', 'mais');
      const watermark = el('div', 'certificate-watermark'); const watermarkMark = el('span', 'watermark-eu'); watermarkMark.append(document.createTextNode('EU'), el('sup', '', '+')); watermark.appendChild(watermarkMark); watermark.setAttribute('aria-hidden', 'true');
      const date = issued.issuedAt ? new Date(issued.issuedAt) : null;
      const formattedDate = date && !Number.isNaN(date.getTime()) ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'America/Sao_Paulo' }).format(date) : 'data retornada pelo servidor não disponível';
      paper.append(watermark, mark, el('p', 'certificate-title', 'Certificado de Formação EU+ Empreender'), el('h1', '', 'Certificado de Formação EU+ Empreender'), el('p', 'certificate-course', course.title), el('p', 'certificate-name', issued.printedName || 'Nome impresso não retornado pelo servidor'), el('p', 'certificate-workload', courseWorkload(course)));
      paper.append(el('p', 'certificate-note', 'Este documento registra, de forma simples, a conclusão que o servidor confirmou para o curso acima. Não é diploma oficial nem substitui certificação acadêmica ou profissional.'), el('p', 'certificate-date', `Registro de conclusão confirmado pelo servidor em ${formattedDate}`));
      const learning = el('section', 'certificate-learning'); learning.append(el('h2', '', 'Módulos e aprendizados')); const list = el('ul', 'certificate-learning-list');
      course.modules.forEach((module) => { const item = el('li', 'certificate-learning-item'); item.append(el('strong', '', `Módulo ${module.number} · ${module.title}`), el('span', '', module.outcome)); list.appendChild(item); }); learning.appendChild(list); paper.appendChild(learning);
      const signatures = el('div', 'certificate-signatures'); const issuer = el('div', 'certificate-signature');
      const signatureImage = document.createElement('img'); signatureImage.className = 'certificate-signature-image'; signatureImage.src = 'assets/bruno-vieira-signature.png'; signatureImage.alt = 'Assinatura de Bruno Vieira';
      issuer.append(signatureImage, el('div', 'signature-line'), el('strong', '', 'Bruno Vieira'), el('span', 'signature-caption', 'Administrador · CRA-ES 28692 · registro em 22/09/2020')); signatures.appendChild(issuer); paper.appendChild(signatures);
      if (issued.code) {
        paper.appendChild(el('p', 'certificate-code', `Código de verificação: ${issued.code}`));
        const verificationUrl = `https://trilhas.eumaisempresa.com.br/empreender/validar-certificado.html?serial=${encodeURIComponent(issued.code)}`;
        const verification = el('p', 'certificate-verification'); verification.append('Consulta pública: ', link(verificationUrl, verificationUrl, 'certificate-validation-link')); paper.appendChild(verification);
      }
      paper.append(el('p', 'certificate-legal', 'Certificado emitido nos termos do art. 42 da Lei nº 9.394/1996 (LDB)'), el('p', 'certificate-footnote', 'Registro de conclusão das atividades de aprendizagem; não é diploma oficial. A consulta pública mostra somente o primeiro nome e a data quando houver autorização específica para exibição.'));
      const printActions = el('div', 'actions-row no-print'); printActions.appendChild(actionButton('Imprimir / salvar em PDF', 'button button-primary', () => window.print()));
      wrap.append(paper, printActions, contributionInvitation());
    }
    const panel = el('section', 'panel'); const status = el('p', 'status-line', 'Consulte o status do curso para começar.'); status.setAttribute('role', 'status');
    const statusBox = el('p', 'feedback');
    const issueGate = el('p', 'status-line', 'Emissão bloqueada: entre na conta, confirme o consentimento, informe o nome completo e aguarde a aprovação da prova oficial (mínimo de 70%).');
    issueGate.setAttribute('role', 'status');
    let eligibilityConfirmed = false;
    let eligibilityGeneration = 0;
    const consultEligibility = async () => {
      const client = certificateClient(); if (!client || typeof client.getCourseCertificationStatus !== 'function') { status.textContent = serviceUnavailableText(); return false; }
      const request = ++eligibilityGeneration;
      const identity = accountIdentity;
      const session = accountSessionGeneration;
      const currentRequest = () => request === eligibilityGeneration && accountContextIsCurrent(identity, session);
      consult.disabled = true; eligibilityConfirmed = false; statusBox.dataset.eligible = 'false'; updateIssueGate();
      try {
        const result = await client.getCourseCertificationStatus(course.course_id);
        if (!currentRequest()) return false;
        const eligible = statusAllowsIssuance(result, course.course_id);
        eligibilityConfirmed = eligible;
        statusBox.textContent = serverText(result, eligible ? 'Elegível segundo o servidor.' : 'Não elegível segundo o servidor.');
        statusBox.dataset.eligible = eligible ? 'true' : 'false';
        return eligible;
      } catch (error) { if (currentRequest()) { eligibilityConfirmed = false; statusBox.dataset.eligible = 'false'; status.textContent = 'Não foi possível consultar o status remoto; emissão bloqueada.'; } return false; }
      finally { if (currentRequest()) { consult.disabled = false; updateIssueGate(); } }
    };
    const consult = actionButton('Consultar elegibilidade no servidor', 'button button-secondary', consultEligibility);
    const issueLabel = el('label', 'consent-check'); const issueConsent = document.createElement('input'); issueConsent.type = 'checkbox'; issueLabel.append(issueConsent, el('span', '', 'Li e aceito os termos de emissão do certificado e autorizo, separadamente, sua emissão e o registro permanente mínimo necessário para validar a credencial. '), link('Consultar termos e privacidade (seção 4)', 'https://ails.eumaisempresa.com.br/privacidade/', 'legal-link'));
    const displayLabel = el('label', 'consent-check'); const displayConsent = document.createElement('input'); displayConsent.type = 'checkbox'; displayLabel.append(displayConsent, el('span', '', 'Autorizo, separadamente e de forma opcional, que a validação pública mostre somente meu primeiro nome e a data do certificado; posso revogar esta autorização.'));
    const nameLabel = el('label', 'field-label', 'Nome impresso (dois nomes)'); const name = el('input', 'text-input'); name.id = `certificate-name-${course.course_id}`; nameLabel.htmlFor = name.id; name.autocomplete = 'name'; name.required = true; name.setAttribute('aria-required', 'true');
    const consentIdentity = accountIdentity;
    const consentSession = accountSessionGeneration;
    const consentSessionKey = certificateConsentSessionKey(consentIdentity, consentSession);
    // O servidor não expõe leitura desse consentimento. A única lembrança local
    // é a confirmação explícita já recebida nesta identidade e geração exatas.
    let issueConsentConfirmed = Boolean(consentSessionKey && certificateIssueConsentBySession.get(consentSessionKey) === true);
    let displayConsentConfirmed = Boolean(consentSessionKey && certificateDisplayConsentBySession.get(consentSessionKey) === true);
    let consentOperationGeneration = 0;
    issueConsent.checked = issueConsentConfirmed;
    displayConsent.checked = displayConsentConfirmed;
    issueConsent.addEventListener('change', () => {
      // Alterar a caixa torna a confirmação anterior inaplicável; marcar de novo
      // exige novo registro explícito, sem inferência a partir da escolha visual.
      issueConsentConfirmed = false;
      if (consentSessionKey) certificateIssueConsentBySession.delete(consentSessionKey);
      clearIssuedCertificateDisplay();
    });
    displayConsent.addEventListener('change', () => {
      displayConsentConfirmed = false;
      if (consentSessionKey) certificateDisplayConsentBySession.delete(consentSessionKey);
    });
    const saveConsent = actionButton('Registrar consentimento de emissão', 'button button-secondary', async () => { const client = certificateClient(); if (!client || typeof client.setCertificateConsent !== 'function') { status.textContent = serviceUnavailableText(); return; } const requestedConsent = issueConsent.checked; const operation = ++consentOperationGeneration; const currentOperation = () => operation === consentOperationGeneration && consentSession === accountSessionGeneration && accessMode === 'account' && accountIdentity === consentIdentity && issueConsent.checked === requestedConsent; issueConsent.disabled = true; saveConsent.disabled = true; try { const result = await client.setCertificateConsent(requestedConsent); if (!currentOperation()) return; if (!backendConsentConfirmed(result, requestedConsent, 'certificateConsent')) { issueConsentConfirmed = false; if (consentSessionKey) certificateIssueConsentBySession.delete(consentSessionKey); clearIssuedCertificateDisplay(); status.textContent = 'O servidor não confirmou o consentimento de emissão; nada foi considerado registrado.'; return; } issueConsentConfirmed = requestedConsent; if (consentSessionKey) { if (requestedConsent) certificateIssueConsentBySession.set(consentSessionKey, true); else certificateIssueConsentBySession.delete(consentSessionKey); } if (!requestedConsent) clearIssuedCertificateDisplay(); status.textContent = serverText(result, requestedConsent ? 'Consentimento de emissão registrado.' : 'Consentimento de emissão retirado.'); if (requestedConsent && issuedCertificateResults[course.course_id] && location.hash === `#certificado/${course.course_id}`) render(); if (requestedConsent) await consultEligibility(); } catch (error) { if (!currentOperation()) return; issueConsentConfirmed = false; if (consentSessionKey) certificateIssueConsentBySession.delete(consentSessionKey); clearIssuedCertificateDisplay(); status.textContent = 'Não foi possível registrar o consentimento de emissão.'; } finally { if (currentOperation()) { issueConsent.disabled = false; saveConsent.disabled = false; } } });
    const saveDisplayConsent = actionButton('Registrar consentimento de exibição', 'button button-secondary', async () => { const client = certificateClient(); if (!client || typeof client.setCertificateDisplayConsent !== 'function') { status.textContent = serviceUnavailableText(); return; } const requestedConsent = displayConsent.checked; const operation = ++consentOperationGeneration; const currentOperation = () => operation === consentOperationGeneration && consentSession === accountSessionGeneration && accessMode === 'account' && accountIdentity === consentIdentity && displayConsent.checked === requestedConsent; displayConsent.disabled = true; saveDisplayConsent.disabled = true; try { const result = await client.setCertificateDisplayConsent(requestedConsent); if (!currentOperation()) return; rememberRevocationTokens(result); if (!backendConsentConfirmed(result, requestedConsent, 'certificateDisplayConsent')) { displayConsentConfirmed = false; if (consentSessionKey) certificateDisplayConsentBySession.delete(consentSessionKey); status.textContent = 'O servidor não confirmou o consentimento de exibição; nada foi considerado registrado.'; return; } displayConsentConfirmed = requestedConsent; if (consentSessionKey) { if (requestedConsent) certificateDisplayConsentBySession.set(consentSessionKey, true); else certificateDisplayConsentBySession.delete(consentSessionKey); } status.textContent = serverText(result, requestedConsent ? 'Consentimento de exibição registrado.' : 'Consentimento de exibição retirado.'); } catch (error) { if (!currentOperation()) return; displayConsentConfirmed = false; if (consentSessionKey) certificateDisplayConsentBySession.delete(consentSessionKey); status.textContent = 'Não foi possível registrar o consentimento de exibição.'; } finally { if (currentOperation()) { displayConsent.disabled = false; saveDisplayConsent.disabled = false; } } });
    const issue = actionButton('Emitir certificado', 'button button-primary', async () => {
      const client = certificateClient(); if (!client || typeof client.issueCourseCertificate !== 'function') { status.textContent = serviceUnavailableText(); return; }
      if (accessMode !== 'account' || !accountIdentity) { status.textContent = 'É necessário estar em uma sessão de conta ativa para emitir o certificado.'; return; }
      if (!issueConsent.checked || !issueConsentConfirmed) { status.textContent = 'Registre e confirme o consentimento explícito de emissão antes de emitir.'; return; }
      const printedName = name.value.trim(); if (printedName.split(/\s+/).filter(Boolean).length < 2) { status.textContent = 'Informe um nome impresso com dois nomes.'; name.focus(); return; }
      const issuanceIdentity = accountIdentity;
      const issuanceGeneration = accountSessionGeneration;
      const currentIssuance = () => accountContextIsCurrent(issuanceIdentity, issuanceGeneration);
      issue.disabled = true;
      try {
        if (typeof client.getCourseCertificationStatus !== 'function') { status.textContent = serviceUnavailableText(); return; }
        const eligibility = await client.getCourseCertificationStatus(course.course_id);
        if (!currentIssuance()) return;
        statusBox.textContent = serverText(eligibility, statusAllowsIssuance(eligibility, course.course_id) ? 'Elegível segundo o servidor.' : 'Não elegível segundo o servidor.');
        statusBox.dataset.eligible = statusAllowsIssuance(eligibility, course.course_id) ? 'true' : 'false';
        if (!statusAllowsIssuance(eligibility, course.course_id)) { status.textContent = 'O servidor ainda não confirmou o status exato do curso, o consentimento remoto e a prova oficial aprovada; o certificado não foi emitido.'; return; }
        if (!currentIssuance() || !issueConsent.checked || !issueConsentConfirmed) return;
        const result = await client.issueCourseCertificate(course.course_id, printedName, true);
        if (!currentIssuance()) return;
        // Preserve a valid private revocation credential even when the server's
        // response is too incomplete to prepare a printable certificate.
        receiveIssuedCertificate(result, course.course_id, issuanceIdentity, issuanceGeneration);
        if (exactIssuedResponse(result)) {
          const delivery = normalizedCertificateDelivery(result, course.course_id);
          // Mesmo que a sessão mude enquanto a última chamada aguardava, a entrega
          // confirmada continua separada e é atribuída apenas à identidade original.
          if (!currentIssuance()) return;
          if (!delivery || !delivery.printableReady) { status.textContent = 'A resposta de emissão não contém os campos oficiais completos; nenhum documento foi preparado.'; return; }
          status.textContent = serverText(result, `Registro de conclusão recebido. Código: ${delivery.code}`);
        } else if (currentIssuance()) {
          status.textContent = serverText(result, 'O servidor não confirmou a emissão.');
        }
      } catch (error) { if (currentIssuance()) status.textContent = 'Não foi possível emitir; a sessão pode ter expirado.'; } finally { if (currentIssuance()) issue.disabled = false; }
    });
    const updateIssueGate = () => {
      const printedNameValid = validPrintedName(name.value); // !validPrintedName(name.value) permanece parte do gate de emissão.
      const reason = accessMode !== 'account' || !accountIdentity
        ? 'Emissão bloqueada: é necessário estar em uma sessão autenticada.'
        : !issueConsent.checked || !issueConsentConfirmed
          ? 'Emissão bloqueada: registre e confirme o consentimento específico de emissão.'
          : !eligibilityConfirmed
            ? 'Emissão bloqueada: o servidor ainda não confirmou a prova oficial aprovada com mínimo de 70%.'
            : !printedNameValid
              ? 'Emissão bloqueada: informe o nome completo para o certificado.'
              : '';
      issue.disabled = Boolean(reason);
      issueGate.textContent = reason || 'Emissão liberada: todos os requisitos confirmados pelo servidor.';
    };
    name.addEventListener('input', updateIssueGate);
    issueConsent.addEventListener('change', updateIssueGate);
    issue.disabled = true;
    panel.append(el('h2', '', 'Status remoto'), consult, statusBox, status, el('h2', '', 'Consentimentos separados'), issueLabel, saveConsent, displayLabel, saveDisplayConsent, nameLabel, name, issueGate, issue); wrap.appendChild(panel); wrap.appendChild(privateCredentialPanel());
    updateIssueGate();
    const nav = el('div', 'actions-row no-print'); nav.append(link('Voltar ao curso', `#curso/${course.course_id}`), link('Voltar à trilha', '#trilha')); wrap.appendChild(nav); page.appendChild(wrap); setMain(page);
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
      Object.assign(el('p', '', failed ? `${error} Verifique sua conexão e tente novamente.` : 'Acesso liberado. Carregando os módulos do curso…'), { id: 'course-loading-status' })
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
      if (status) status.textContent = `${course.modulesLoadedCount} de ${course.module_files.length} módulos carregados.`;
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
    updateGlobalSections();
    // Acesso e cadastro é uma âncora da página, não uma rota de curso.
    // Preserve a home enquanto o navegador rola até o painel, sem 404.
    if (['#euplus-sync-root', '#acesso'].includes(location.hash)) {
      if (courses.length) renderHome();
      return;
    }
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
    privateRevocationCredentials = [];
    Object.keys(issuedCertificateResults).forEach((courseId) => { delete issuedCertificateResults[courseId]; });
    certificateDisplayConsentBySession.clear();
    if (reason) saveStatus.textContent = reason;
    render();
    dispatchLearningChange('identity-clear', true);
    return true;
  }
  function updateAccountControls() {
    exportButton.hidden = false;
    clearButton.hidden = false;
    saveStatus.textContent = sessionWarning();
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
    if (saveStatus.textContent.includes('Teste aprovado')) saveStatus.textContent = sessionWarning();
    pendingRouteFocusHash = location.hash;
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
    getAccountIdentity: function () { return accessMode === 'account' ? accountIdentity : ''; },
    getAccountSessionGeneration: function () { return accessMode === 'account' ? accountSessionGeneration : 0; },
    normalizeLegacy: normalizeLegacyState
  };
  // O adaptador de emissão deve chamar esta função com o retorno bruto da emissão.
  // Ela aceita apenas a credencial esperada e nunca devolve o segredo ao chamador.
  window.EUPlusCertificateDelivery = { receiveIssueResult: receiveIssuedCertificate };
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
    fetch('./data/cursos.json', { cache: 'no-cache' })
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
    // Cada evento de acesso inaugura uma geração nova. Nunca reutilize uma
    // confirmação, inclusive ao entrar novamente com a mesma identidade.
    forgetCertificateIssueConsent(accountIdentity);
    accountSessionGeneration += 1;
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
    if (accessMode === 'account' && detail.isNewAccount === true) saveStatus.textContent = sessionWarning();
    if (accessMode === 'temporary') saveStatus.textContent = sessionWarning();
    loadCurriculum();
  });
  updateAccountControls();
  render();
  // O acesso aberto não precisa emitir euplus:access-mode-changed; carregue o catálogo na inicialização.
  loadCurriculum();
  window.dispatchEvent(new CustomEvent('euplus:front-ready'));
})();
