/* EU+ access adapter: conteúdo público; integração opcional e desabilitada sem backend validado. */
(function (root) {
  'use strict';
  var script = document.currentScript, frontId = script && script.dataset.frontId, rootNode = document.getElementById('euplus-sync-root');
  var enabled = root.EUPlusMF_STAGING_ENABLED === true;
  var certificateEnabled = root.EUPlusMF_CERTIFICATE_ENABLED === true;

  function removeCertificateFacade() {
    if (root.EUPlusCertificateClient) {
      try { delete root.EUPlusCertificateClient; } catch (_) { root.EUPlusCertificateClient = undefined; }
    }
  }

  function createCertificateFacade(client) {
    function forward(method, args) {
      if (!client || typeof client[method] !== 'function') return Promise.reject(new Error('Operação de certificado não disponível.'));
      return client[method].apply(client, args);
    }
    return {
      hasSession: function () { return Boolean(client && typeof client.getSessionToken === 'function' && client.getSessionToken()); },
      setCertificateConsent: function (consent) { return forward('setCertificateConsent', [consent]); },
      setCertificateDisplayConsent: function (consent) { return forward('setCertificateDisplayConsent', [consent]); },
      startModuleQuiz: function (courseId, moduleNumber) { return forward('startModuleQuiz', [courseId, moduleNumber]); },
      submitModuleQuiz: function (courseId, attemptToken, answerOptionIndex) { return forward('submitModuleQuiz', [courseId, attemptToken, answerOptionIndex]); },
      saveCertificateEvidence: function (courseId, books) { return forward('saveCertificateEvidence', [courseId, books]); },
      startFinalAssessment: function (courseId) { return forward('startFinalAssessment', [courseId]); },
      submitFinalAssessment: function (courseId, attemptToken, fields) { return forward('submitFinalAssessment', [courseId, attemptToken, fields]); },
      getCourseCertificationStatus: function (courseId) { return forward('getCourseCertificationStatus', [courseId]); },
      issueCourseCertificate: function (courseId, printedName) { return forward('issueCourseCertificate', [courseId, printedName, true]); }
    };
  }

  function mount() {
    removeCertificateFacade();
    if (!rootNode || !root.EUPlusFrontStagingBridge || rootNode.dataset.mounted === 'true') return;
    rootNode.dataset.mounted = 'true';
    if (!enabled) {
      rootNode.innerHTML = '<section class="euplus-sync-panel euplus-access-panel" aria-labelledby="euplus-sync-title"><p class="euplus-eyebrow">EU+ · acesso aberto</p><h2 id="euplus-sync-title">Acesso e andamento</h2><p>Você pode estudar sem cadastro, código ou pagamento. O cadastro e o salvamento em conta ainda não estão disponíveis.</p><p>O progresso e as respostas ficam apenas nesta sessão e serão perdidos ao recarregar ou fechar a página. Você pode imprimir ou salvar o Book em PDF e baixar uma cópia dos dados; esta cópia não pode ser importada automaticamente.</p><p>A solicitação e a emissão de certificados também não estão disponíveis.</p><p><a href="https://ails.eumaisempresa.com.br/privacidade/">Política de privacidade AILs</a></p></section>';
      return;
    }
    var bridge = root.EUPlusFrontStagingBridge;
    var legacyRoot = document.getElementById('euplus-legacy-recovery');
    var legacyStorage = root.localStorage;
    var legacyKey = 'euplus.' + String(frontId || '').trim().toLowerCase() + '.progress.v1';
    var hasLegacyCopy = false;
    if (legacyStorage && typeof legacyStorage.length === 'number' && typeof legacyStorage.key === 'function') {
      for (var legacyIndex = 0; legacyIndex < legacyStorage.length; legacyIndex += 1) {
        if (legacyStorage.key(legacyIndex) === legacyKey) { hasLegacyCopy = true; break; }
      }
    }
    if (legacyRoot && root.EUPlusLegacyRecovery && hasLegacyCopy) root.EUPlusLegacyRecovery.mountLegacyRecovery({
      root: legacyRoot,
      frontId: frontId,
      storage: legacyStorage,
      eventTarget: root,
      getMode: function () { return { mode: bridge.getMode() }; },
      getState: function () { return bridge.getLearningState(); },
      replaceState: function (value, isCurrent) { return bridge.replaceLearningState(value, isCurrent); },
      normalizeLegacy: function (value) { return bridge.normalizeLegacy(value); }
    });
    else if (legacyRoot) legacyRoot.hidden = true;
    var client = root.EUPlusCourseClient.createClient({ enabled: enabled, bridgeUrl: root.EUPlusMF_BRIDGE_URL, bridgeOrigin: root.EUPlusMF_BRIDGE_ORIGIN, frontId: frontId, consent: false });
    if (root.location && root.location.origin === root.EUPlusMF_SITE_ORIGIN && typeof client.getFinalAvailabilityReadOnly === 'function') root.EUPlusFinalAvailabilityClient = Object.freeze({ getFinalAvailabilityReadOnly: function (courseId) { return client.getFinalAvailabilityReadOnly(courseId); } });
    if (typeof client.startFinalAssessment === 'function' && typeof client.submitFinalAssessment === 'function') root.EUPlusAssessmentClient = Object.freeze({
      hasSession: function () { return Boolean(client && typeof client.getSessionToken === 'function' && client.getSessionToken()); },
      getFinalAssessment: function (courseId) { return typeof client.getFinalAssessment === 'function' ? client.getFinalAssessment(courseId) : Promise.reject(new Error('Prova oficial não disponível.')); },
      startFinalAssessment: function (courseId) { return client.startFinalAssessment(courseId); },
      submitFinalAssessment: function (courseId, attemptToken, fields) { return client.submitFinalAssessment(courseId, attemptToken, fields); }
    });
    if (certificateEnabled && typeof client.revokeCertificateDisplayByToken === 'function') {
      root.EUPlusCertificateRevocationClient = {
        revokeCertificateDisplayByToken: function (token) { return client.revokeCertificateDisplayByToken(token); }
      };
    }
    ['issueCourseCertificate', 'issueGuestCourseCertificate'].forEach(function (method) {
      if (!certificateEnabled) return;
      if (typeof client[method] !== 'function') return;
      var issue = client[method];
      client[method] = function () {
        var issuanceIdentity = bridge.getAccountIdentity ? bridge.getAccountIdentity() : '';
        var issuanceGeneration = bridge.getAccountSessionGeneration ? bridge.getAccountSessionGeneration() : 0;
        var courseId = arguments[0];
        return issue.apply(client, arguments).then(function (result) {
          if (root.EUPlusCertificateDelivery && typeof root.EUPlusCertificateDelivery.receiveIssueResult === 'function') {
            root.EUPlusCertificateDelivery.receiveIssueResult(result, courseId, issuanceIdentity, issuanceGeneration);
          }
          return result;
        });
      };
    });
    if (certificateEnabled) root.EUPlusCertificateClient = createCertificateFacade(client);
    var dispose = client.dispose;
    client.dispose = function () {
      removeCertificateFacade();
      return typeof dispose === 'function' ? dispose.apply(client, arguments) : undefined;
    };
    var mounted = root.EUPlusSyncUI.mount({
      root: rootNode,
      client: client,
      frontId: frontId,
      title: 'Acesso e andamento · EU+ ' + frontId,
      getCourses: function () { return bridge.getCourses(); },
      getState: function () { return bridge.getLearningState(); },
      clearState: function () { return bridge.clearLearningState ? bridge.clearLearningState() : false; },
      replaceState: function (value, isCurrent) { return bridge.replaceLearningState(value, isCurrent); },
      getProgress: function (course) { return bridge.getProgress(course); },
      eventTarget: root
    });
    if (mounted && typeof mounted.destroy === 'function') {
      var destroy = mounted.destroy;
      mounted.destroy = function () {
        removeCertificateFacade();
        return destroy.apply(mounted, arguments);
      };
    }
  }
  root.addEventListener('euplus:front-ready', mount, { once: true });
  mount();
})(window);
